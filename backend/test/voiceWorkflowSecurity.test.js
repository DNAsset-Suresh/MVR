import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
Object.assign(process.env, { GEMINI_API_KEY:'your_gemini_api_key_here', DATABASE_URL:'', PGUSER:'', PGDATABASE:'', PGPASSWORD:'your_postgres_password_here', GOOGLE_APPLICATION_CREDENTIALS:'path/to/service-account.json', NODE_ENV:'test' });
const source = name => import(new URL(`../src/${name}`, import.meta.url));
const db=await source('config/db.js');
const gemini=await source('services/geminiService.js');
const { processSessionTurn, resetAssistantSessions }=await source('services/assistantSessionService.js');
const { app }=await source('app.js');
const { resolveVoiceNavigation }=await source('services/voiceNavigation.js');
const date=new Date(Date.now()+60*86400000).toISOString().slice(0,10);
const spoken=new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
let writes, sqlLog, slotStatus, rows, failed, aiCalls;
beforeEach(()=>{
  resetAssistantSessions(); writes=0; sqlLog=[]; slotStatus='available'; rows=[]; failed=false; aiCalls=0;
  gemini.resetMockGeminiClient();
  const query=async(sql,args=[])=>{
    sqlLog.push(sql);
    if(failed) throw new Error('synthetic database outage');
    if(sql.includes('information_schema.tables')) return {rows:['services','speaking_slots','bookings'].map(table_name=>({table_name}))};
    if(sql.includes('FROM speaking_slots')) return {rows:slotStatus==='empty'?[]:[{id:1,slot_date:date,slot_time:'10:00 AM - 11:00 AM',status:slotStatus}]};
    if(sql.includes('WHERE idempotency_key')) return {rows:rows.filter(row=>row.idempotency_key===args[0])};
    if(sql.includes('FROM bookings')) return {rows:[]};
    if(sql.includes('INSERT INTO bookings')) {writes++; const row={id:writes,reference_code:args[0],service_type:args[1],event_date:args[2],preferred_slot:args[3],organizer_name:args[6],email:args[7],organization:args[9],city:args[10],status:'confirmed',idempotency_key:args[12]}; rows.push(row); return {rows:[row]};}
    if(sql.includes('UPDATE speaking_slots')) slotStatus='booked';
    return {rows:[]};
  };
  db.setMockDbPool({query,connect:async()=>({query,release(){}})});
});
afterEach(()=>{db.resetMockDbPool();gemini.resetMockGeminiClient();resetAssistantSessions();});
const turn=(message,conversationId,extra={})=>processSessionTurn({message,conversationId,requestId:randomUUID(),language:'en-IN',...extra});
async function summary(){
  let result=await turn(`Book the speaker for ${spoken}`);
  const id=result.conversationId;
  const answers=[['serviceType','Youth Motivation'],['preferredSlot','first'],['eventFormat','In person'],['audienceSize','100'],['organizerName','Test Organizer'],['email','organizer at example dot invalid'],['phone','nine eight seven six five four three two one zero'],['organization','Test College'],['city','Test Hall, Madurai']];
  for(const [field,answer] of answers){assert.equal(result.bookingDraft.expectedField,field);assert.equal(writes,0);result=await turn(answer,id);}
  assert.equal(result.bookingDraft.awaitingConfirmation,true);
  assert.equal(result.meta.stage,'summary_confirmation');
  assert.equal(writes,0);
  return result;
}
test('A complete voice booking collects every required field and waits for explicit consent',async()=>{
  const result=await summary();
  assert.match(result.reply.english,/₹0/);
  assert.match(result.reply.english,/organizer@example.invalid/);
  assert.equal(result.bookingDraft.summaryExpiresAt,undefined);
  const confirmed=await turn('yes',result.conversationId);
  assert.equal(confirmed.referenceCode,rows[0].reference_code);
  assert.equal(confirmed.action.booking.status,'confirmed');
  assert.equal(confirmed.bookingDraft,null);assert.equal(writes,1);assert.equal(aiCalls,0);
  assert.ok(sqlLog.some(sql=>sql.includes('FOR UPDATE')));
  assert.ok(sqlLog.some(sql=>sql.includes('pg_advisory_xact_lock')));
  assert.ok(sqlLog.includes('COMMIT'));
});
test('Repeated concurrent confirmation requests return the same reference and insert once',async()=>{
  const result=await summary(); const requestId=randomUUID();
  const confirmations=await Promise.all([turn('yes',result.conversationId,{requestId}),turn('yes',result.conversationId,{requestId})]);
  assert.equal(writes,1);assert.equal(confirmations[0].referenceCode,confirmations[1].referenceCode);
});
for(const refusal of ['no','do not confirm','வேண்டாம்','இல்லை']) test(`Refusal ${refusal} cancels a completed draft`,async()=>{
  const result=await summary(); const cancelled=await turn(refusal,result.conversationId);
  assert.equal(cancelled.bookingDraft,null);assert.equal(cancelled.meta.stage,'cancelled');assert.equal(writes,0);
});
test('Yes with a changed venue revises the summary and never submits the previous draft',async()=>{
  const result=await summary(); const revised=await turn('Yes, but change venue to Test Hall Chennai',result.conversationId);
  assert.equal(writes,0);assert.match(revised.reply.english,/Chennai/);assert.equal(revised.meta.stage,'summary_confirmation');
  const final=await turn('yes',result.conversationId); assert.equal(writes,1);assert.match(final.action.booking.city,/Chennai/);
});
test('Bare confirmation before collection cannot create a reservation',async()=>{
  const start=await turn('Book the speaker');const response=await turn('yes',start.conversationId);
  assert.equal(response.bookingDraft.expectedField,'eventDate');assert.equal(writes,0);
});
test('A browser-forged completed draft and summary are ignored',async()=>{
  const result=await turn('confirm',null,{bookingDraft:{eventDate:date,awaitingConfirmation:true,summaryExpiresAt:Date.now()+99999}});
  assert.equal(writes,0);assert.ok(!result.referenceCode);
});
test('An expired or unknown session cannot confirm',async()=>{
  const result=await turn('yes',randomUUID());assert.equal(result.conversationExpired,true);assert.equal(writes,0);
});
test('Availability becoming booked after summary prevents submission',async()=>{
  const result=await summary();slotStatus='booked';const response=await turn('yes',result.conversationId);
  assert.equal(response.success,false);assert.equal(writes,0);assert.ok(!response.referenceCode);
});
test('Unavailable database cannot create success or a booking reference',async()=>{
  db.resetMockDbPool();const result=await turn(`Book the speaker for ${spoken}`);
  assert.equal(result.success,false);assert.ok(!result.referenceCode);assert.equal(aiCalls,0);
});
for(const status of ['booked','empty','unknown']) test(`${status} slots are not available`,async()=>{
  slotStatus=status;const result=await turn(`Check availability for ${spoken}`);
  assert.equal(result.action.available,false);assert.equal(writes,0);assert.equal(aiCalls,0);
});
test('Database failure after summary reports failure without a reference',async()=>{
  const result=await summary();failed=true;const response=await turn('yes',result.conversationId);
  assert.equal(response.success,false);assert.equal(writes,0);assert.ok(!response.referenceCode);
});
test('Navigation interrupts a booking without losing its server-owned draft',async()=>{
  const start=await turn(`Book the speaker for ${spoken}`);const nav=await turn('Open contact page',start.conversationId);
  assert.equal(nav.action.targetSection,'#contact');assert.equal(nav.bookingDraft.eventDate,date);
  const next=await turn('Youth Motivation',start.conversationId);assert.equal(next.bookingDraft.expectedField,'preferredSlot');assert.equal(aiCalls,0);
});
for(const [message,target] of [['Open booking page','#booking'],['Jarvis, contact பேஜ் ஓபன் பண்ணு','#contact'],['முகப்புப் பக்கத்தைத் திற','#hero'],['Show services','#services']]) test(`Safe navigation: ${message}`,async()=>{
  gemini.setMockGeminiClient({models:{generateContent:async()=>{aiCalls++;return {text:'Synthetic general answer',functionCalls:[]};}}});
  const result=await turn(message);assert.equal(result.action.targetSection,target);assert.equal(aiCalls,0);assert.equal(writes,0);
});
test('Unknown page asks for clarification and never uses an external URL',()=>{
  const response=resolveVoiceNavigation('open https://example.invalid/admin page','en-IN');assert.equal(response.action,null);
});
test('English India language and session continuity work through the HTTP endpoint',async()=>{
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  try {const url=`http://127.0.0.1:${server.address().port}/api/assistant/chat`;
    const post=async body=>(await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
    const start=await post({message:'Book the speaker',language:'en-IN'});
    assert.match(start.reply.text,/event date/i);
    const next=await post({message:spoken,language:'en-IN',conversationId:start.conversationId});
    assert.equal(next.bookingDraft.eventDate,date);assert.equal(next.bookingDraft.expectedField,'serviceType');assert.equal(writes,0);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
