import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  GEMINI_API_KEY: 'your_gemini_api_key_here',
  DATABASE_URL: '',
  PGUSER: '',
  PGDATABASE: '',
  PGPASSWORD: 'your_postgres_password_here',
  NODE_ENV: 'test'
});

const { processAssistantChat } = await import('../src/services/aiOrchestrator.js');
const { processSessionTurn, resetAssistantSessions } = await import('../src/services/assistantSessionService.js');
const { setMockDbPool, resetMockDbPool } = await import('../src/config/db.js');
const { resetMockGeminiClient } = await import('../src/services/geminiService.js');
afterEach(()=>{resetMockDbPool();resetAssistantSessions();resetMockGeminiClient();});
const future=new Date(Date.now()+60*86400000),date=future.toISOString().slice(0,10);
const spoken=future.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
function slots(status='available') {setMockDbPool({query:async(sql,args)=>sql.includes('information_schema')?{rows:[{table_name:'speaking_slots'},{table_name:'bookings'}]}:{rows:[{id:1,slot_date:args?.[0]||date,slot_time:'10:00 AM - 11:00 AM',status}]}});}
const turn=(message,extra={})=>processSessionTurn({message,language:'en-IN',...extra});
test('A future date is available only when published slots are verified',async()=>{slots();const r=await turn(`Check availability for ${spoken}`);assert.equal(r.action.available,true);assert.equal(r.action.availabilityVerified,true);assert.equal(r.action.date,date);});
test('Without a database the date is unverified, never marked available',async()=>{const r=await turn(`Check availability for ${spoken}`);assert.equal(r.action.available,false);assert.equal(r.action.availabilityVerified,false);});
for(const message of [`Book the speaker for ${spoken}`,'Book the speaker tomorrow at 6 PM','Jarvis, November 15 2027 date book பண்ணுங்க','நவம்பர் 11 2027 அன்று நிகழ்ச்சிக்கு booking செய்யுங்கள்','I want to schedule an event on March 3, 2027']) test(`Date collection: ${message}`,async()=>{
  slots();const r=await turn(message);assert.equal(r.intent,'voice_booking');assert.ok(r.bookingDraft.eventDate);assert.equal(r.referenceCode,undefined);
  if (message.includes('6 PM')) { assert.equal(r.bookingDraft.expectedField,'preferredSlot'); }
  else { assert.equal(r.bookingDraft.expectedField,'serviceType');assert.equal(r.bookingDraft.preferredSlot,null); }
});
for(const message of ['Book for 05/06','Book for February 30 2027','Book for January 1 2000']) test(`Clarify invalid, past, or ambiguous date: ${message}`,async()=>{
  slots();const r=await turn(message);assert.equal(r.meta.stage,'needs_clarification');assert.ok(!r.referenceCode);assert.ok(!r.bookingDraft.awaitingConfirmation);
});
test('A booked date is never offered as available',async()=>{slots('booked');const r=await turn(`Check availability for ${spoken}`);assert.equal(r.action.available,false);assert.match(r.reply.english,/unavailable/i);});
test('A changed date is held in the same server-owned conversation',async()=>{
  slots();const start=await turn(`Book for ${spoken}`);const r=await turn('Change date to January 15, 2027',{conversationId:start.conversationId});assert.equal(r.bookingDraft.eventDate,'2027-01-15');assert.equal(r.bookingDraft.expectedField,'serviceType');assert.ok(!r.referenceCode);
});
test('A cancellation clears the server-owned draft',async()=>{slots();const start=await turn(`Book for ${spoken}`);const r=await turn('வேண்டாம்',{conversationId:start.conversationId});assert.equal(r.bookingDraft,null);assert.equal(r.action.type,'bookingCancelled');});
test('No default organization, email, venue, or program is invented',async()=>{slots();const r=await turn(`Book for ${spoken}`);for(const field of ['organization','email','city','serviceType'])assert.ok(!r.bookingDraft[field]);});
