import { randomUUID } from 'node:crypto';
import { processAssistantChat } from './aiOrchestrator.js';
import { registerAvailabilityInvalidationHook } from './availabilityEvents.js';

// Opaque, expiring server-owned drafts. Restarting safely invalidates consent.
// A shared session store is required before running multiple server instances.
const sessions = new Map();
const TTL = 30 * 60 * 1000;
const ID = /^[a-f0-9-]{36}$/i;

export function invalidateAllSessionAvailability() {
  for (const session of sessions.values()) {
    if (session.lastAvailability) {
      session.lastAvailability = { ...session.lastAvailability, stale: true };
    }
    if (session.draft && session.draft.stage !== 'confirmed') {
      session.draft.availabilityStale = true;
      session.draft.availabilityChecked = false;
    }
  }
}

registerAvailabilityInvalidationHook(() => {
  invalidateAllSessionAvailability();
});

export function resetAssistantSessions() { sessions.clear(); }
export async function processSessionTurn(input) {
  const now = Date.now();
  for (const [id, session] of sessions) if (now - session.touched > TTL && !session.busy) sessions.delete(id);
  let id = input.conversationId;
  if (id && (!ID.test(id) || !sessions.has(id))) return {
    success: false, conversationExpired: true, bookingDraft: null,
    reply: { text: input.language === 'ta-IN' ? 'உரையாடல் காலாவதியானது. Booking உருவாக்கப்படவில்லை. தேதியைச் சொல்லி மீண்டும் தொடங்குங்கள்.' : 'The conversation expired. No new booking was created. Please start again with the event date.' },
  };
  if (!id) {
    if (sessions.size >= 2000) return { success: false, reply: { text: 'The assistant is busy. Please try again shortly.' } };
    id = randomUUID();
    sessions.set(id, { draft: null, history: [], style: null, lastAvailability: null, touched: now, queue: Promise.resolve(), responses: new Map(), busy: 0 });
  }
  const session = sessions.get(id);
  session.busy++;
  const work = session.queue.then(async () => {
    const requestId = ID.test(input.requestId || '') ? input.requestId : null;
    const fingerprint = JSON.stringify([input.message, input.language]);
    if (requestId && session.responses.has(requestId)) {
      const previous = session.responses.get(requestId);
      if (previous.fingerprint !== fingerprint) return { success: false, conversationId: id, reply: { text: 'Please send the revised request as a new message.' } };
      return previous.response;
    }
    const response = await processAssistantChat({
      ...input,
      history: session.history,
      bookingDraft: session.draft,
      session
    });
    if (Object.hasOwn(response, 'bookingDraft')) session.draft = response.bookingDraft;
    if (response.meta?.style) session.style = response.meta.style;
    session.touched = Date.now();
    const reply = response.reply?.text || response.reply?.tanglish || response.reply?.english || response.reply?.tamil || '';
    session.history = [...session.history, { role: 'user', text: input.message }, { role: 'model', text: reply }].slice(-12);
    // Keep private consent and idempotency data out of browser-owned state.
    const publicDraft = (session.draft && session.draft.stage !== 'confirmed') ? Object.fromEntries(Object.entries(session.draft).filter(([key]) =>
      !['idempotencyKey', 'summaryExpiresAt', 'draftId', 'submittedBooking'].includes(key))) : null;
    const result = { ...response, conversationId: id, bookingDraft: publicDraft };
    if (requestId) {
      session.responses.set(requestId, { fingerprint, response: result });
      if (session.responses.size > 12) session.responses.delete(session.responses.keys().next().value);
    }
    return result;
  });
  session.queue = work.catch(() => {}).finally(() => { session.busy--; });
  return work;
}
