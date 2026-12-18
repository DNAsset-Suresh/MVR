import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { setMockDbPool, resetMockDbPool } from '../src/config/db.js';
import { setMockGeminiClient, resetMockGeminiClient } from '../src/services/geminiService.js';
import { setMockEmailTransporter, resetMockEmailTransporter } from '../src/services/emailService.js';
import { resetAssistantSessions } from '../src/services/assistantSessionService.js';
import { ALLOWED_ACTIONS } from '../src/services/safeActions.js';
import { resolveVoiceNavigation } from '../src/services/voiceNavigation.js';
import { addDaysToIso, formatDateIso, getNowIST } from '../src/services/dateParserService.js';

function getNextWeekdayIso(targetDow) {
  const now = getNowIST();
  const todayIso = formatDateIso(now);
  const dow = now.getDay();
  let delta = (targetDow - dow + 7) % 7;
  if (delta === 0) delta = 7;
  return addDaysToIso(todayIso, delta);
}

function createLifecycleMockDb({ initialSlots = [], initialBookings = [], failFirstInsertAfterWrite = false } = {}) {
  const slots = initialSlots.map((s, idx) => ({
    id: s.id ?? idx + 1,
    slot_date: s.slot_date,
    slot_time: s.slot_time,
    label: s.label || '',
    status: s.status || 'available'
  }));
  const bookings = initialBookings.map((b, idx) => ({
    id: b.id ?? idx + 1,
    reference_code: b.reference_code,
    service_type: b.service_type || 'Corporate Workshops',
    event_date: b.event_date,
    preferred_slot: b.preferred_slot || 'Evening Session',
    event_format: b.event_format || 'In-Person Keynote',
    audience_size: b.audience_size || '150',
    organizer_name: b.organizer_name || 'Test Organizer',
    email: b.email || 'organizer@example.com',
    phone: b.phone || '9876543210',
    organization: b.organization || 'Test Corp',
    city: b.city || 'Chennai',
    idempotency_key: b.idempotency_key || `init-key-${idx + 1}`,
    status: b.status || 'confirmed',
    created_at: b.created_at || new Date().toISOString()
  }));

  let nextBookingId = bookings.length + 1;
  let insertCount = 0;
  let simulatedTimeoutTriggered = false;

  const findSlot = (dateStr, preferredSlot) => {
    const p = String(preferredSlot || '').trim().toLowerCase();
    return slots.find(
      (s) =>
        s.slot_date === dateStr &&
        (s.slot_time.trim().toLowerCase() === p || String(s.label || '').trim().toLowerCase() === p)
    );
  };

  setMockDbPool({
    query: async (sql, params = []) => {
      if (sql.includes('information_schema.tables')) {
        return {
          rows: [{ table_name: 'services' }, { table_name: 'speaking_slots' }, { table_name: 'bookings' }]
        };
      }
      if (sql.includes('FROM bookings') && sql.includes('WHERE idempotency_key = $1')) {
        const match = bookings.find((b) => b.idempotency_key === params[0]);
        return { rows: match ? [match] : [] };
      }
      if (sql.includes('FROM speaking_slots')) {
        if (sql.includes('WHERE slot_date = $1::date')) {
          const target = String(params[0] || '').trim();
          return { rows: slots.filter((s) => s.slot_date === target) };
        }
        return { rows: [...slots] };
      }
      return { rows: [] };
    },
    connect: async () => ({
      query: async (sql, params = []) => {
        if (sql.includes('BEGIN') || sql.includes('COMMIT') || sql.includes('ROLLBACK')) {
          return { rows: [] };
        }
        if (sql.includes('FROM bookings') && sql.includes('WHERE idempotency_key = $1')) {
          const match = bookings.find((b) => b.idempotency_key === params[0]);
          return { rows: match ? [match] : [] };
        }
        if (sql.includes('created_at > NOW() - INTERVAL')) {
          const dup = bookings.find(
            (b) =>
              b.email === params[0] &&
              b.event_date === params[1] &&
              b.preferred_slot === params[2] &&
              b.status !== 'cancelled'
          );
          return { rows: dup ? [dup] : [] };
        }
        if (sql.includes('FOR UPDATE')) {
          const match = findSlot(String(params[0] || '').trim(), params[1]);
          return { rows: match ? [match] : [] };
        }
        if (sql.includes('INSERT INTO bookings')) {
          insertCount += 1;
          const row = {
            id: nextBookingId++,
            reference_code: params[0],
            service_type: params[1],
            event_date: params[2],
            preferred_slot: params[3],
            event_format: params[4],
            audience_size: params[5],
            organizer_name: params[6],
            email: params[7],
            phone: params[8],
            organization: params[9],
            city: params[10],
            theme_notes: params[11],
            idempotency_key: params[12],
            status: 'confirmed',
            created_at: new Date().toISOString()
          };
          bookings.push(row);
          if (failFirstInsertAfterWrite && !simulatedTimeoutTriggered) {
            simulatedTimeoutTriggered = true;
            throw new Error('Simulated post-write gateway timeout');
          }
          return { rows: [row] };
        }
        if (sql.includes('UPDATE speaking_slots')) {
          const target = slots.find((s) => s.id === params[0]);
          if (target) target.status = 'booked';
          return { rowCount: target ? 1 : 0 };
        }
        return { rows: [] };
      },
      release: () => {}
    })
  });

  return { slots, bookings, getInsertCount: () => insertCount };
}

async function postChat(port, payload) {
  const res = await fetch(`http://localhost:${port}/api/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return { status: res.status, data: await res.json() };
}

function withClearedGeminiEnv(fn) {
  return async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    resetMockGeminiClient();
    resetAssistantSessions();
    try {
      await fn();
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
      resetMockDbPool();
      resetMockGeminiClient();
      resetMockEmailTransporter();
      resetAssistantSessions();
    }
  };
}

test('Navigation guard never hijacks existing-booking or policy questions to #booking', () => {
  assert.equal(resolveVoiceNavigation('Show my bookings', 'en-US'), null);
  assert.equal(resolveVoiceNavigation('Cancel my booking', 'en-US'), null);
  assert.equal(resolveVoiceNavigation('Change my booking time', 'en-US'), null);
  assert.equal(resolveVoiceNavigation('What is your cancellation policy?', 'en-US'), null);
});

test(
  'Policy questions in English, Tamil, and Tanglish never trigger cancellation and keep mid-draft state intact',
  withClearedGeminiEnv(async () => {
    const futureDate = getNextWeekdayIso(4);
    const db = createLifecycleMockDb({
      initialSlots: [{ id: 1, slot_date: futureDate, slot_time: '05:30 PM - 08:30 PM', label: 'Evening Keynote', status: 'available' }]
    });
    const server = app.listen(0);
    const port = server.address().port;

    try {
      // 1. Standalone policy questions across all 3 languages
      for (const [msg, lang] of [
        ['What is your cancellation policy?', 'en-US'],
        ['ரத்து விதிகள் என்ன?', 'ta-IN'],
        ['Booking cancel policy enna?', 'ta-IN']
      ]) {
        const res = await postChat(port, { message: msg, language: lang });
        assert.equal(res.status, 200);
        assert.equal(res.data.intent, 'booking_policy');
        assert.equal(res.data.action?.policyConfigured, false);
        assert.ok(res.data.reply.text.includes('eethalentertainers@gmail.com') || res.data.reply.text.includes('9751815145'));
      }

      // 2. Start a booking draft, then ask cancellation fee/policy & MVR bio mid-draft without losing details
      const step1 = await postChat(port, {
        message: `Book Corporate Workshops on ${futureDate} evening in Chennai`,
        language: 'en-US'
      });
      const convId = step1.data.conversationId;
      assert.equal(step1.data.bookingDraft?.active, true);
      assert.equal(step1.data.bookingDraft?.serviceType, 'Corporate Workshops');

      const policyInterrupt = await postChat(port, {
        conversationId: convId,
        message: 'Are there any cancellation charges or refund rules?',
        language: 'en-US'
      });
      assert.equal(policyInterrupt.data.intent, 'booking_policy');
      assert.equal(policyInterrupt.data.bookingDraft?.active, true);
      assert.equal(policyInterrupt.data.bookingDraft?.serviceType, 'Corporate Workshops');
      assert.equal(policyInterrupt.data.bookingDraft?.eventDate, futureDate);
      assert.equal(policyInterrupt.data.bookingDraft?.preferredSlot, 'Second Slot');

      const tamilPolicyInterrupt = await postChat(port, {
        conversationId: convId,
        message: 'ரத்து விதிகள் என்ன?',
        language: 'ta-IN'
      });
      assert.equal(tamilPolicyInterrupt.data.intent, 'booking_policy');
      assert.equal(tamilPolicyInterrupt.data.bookingDraft?.active, true);
      assert.equal(tamilPolicyInterrupt.data.bookingDraft?.city, 'Chennai');

      const bioInterrupt = await postChat(port, {
        conversationId: convId,
        message: 'MVR யார்?',
        language: 'ta-IN'
      });
      assert.equal(bioInterrupt.data.intent, 'mvr_biography');
      assert.equal(bioInterrupt.data.bookingDraft?.active, true);
      assert.equal(bioInterrupt.data.bookingDraft?.serviceType, 'Corporate Workshops');
      assert.equal(db.bookings.length, 0);
    } finally {
      server.close();
    }
  })
);

test(
  'Existing booking lookup, modification, and cancellation refuse unverified access, preserve originals, never create new bookings, and inspect proposed Friday availability read-only',
  withClearedGeminiEnv(async () => {
    const fridayIso = getNextWeekdayIso(5);
    const existingIso = getNextWeekdayIso(2);
    const db = createLifecycleMockDb({
      initialSlots: [
        { id: 10, slot_date: fridayIso, slot_time: 'Evening Session', label: '06:00 PM', status: 'available' },
        { id: 11, slot_date: existingIso, slot_time: 'Morning Keynote', label: '09:30 AM', status: 'booked' }
      ],
      initialBookings: [
        {
          id: 50,
          reference_code: 'INSP-2026-EXISTING1',
          event_date: existingIso,
          preferred_slot: 'Morning Keynote',
          status: 'confirmed'
        }
      ]
    });
    const server = app.listen(0);
    const port = server.address().port;

    try {
      // 1. Lookup with reference alone is denied safely
      const lookupRes = await postChat(port, {
        message: 'Show my bookings for INSP-2026-EXISTING1',
        language: 'en-US'
      });
      assert.equal(lookupRes.data.intent, 'existing_booking_lookup');
      assert.equal(lookupRes.data.action?.authorized, false);
      assert.equal(lookupRes.data.action?.code, 'AUTH_VERIFICATION_REQUIRED');
      assert.deepEqual(lookupRes.data.action?.bookings, []);
      assert.ok(lookupRes.data.reply.text.includes('reference'));

      // 2. Modification request in Tamil naming Friday inspects live Friday availability read-only without creating replacement booking
      const taMod = await postChat(port, {
        message: 'என்னோட booking-ஐ Friday-க்கு மாற்றணும்.',
        language: 'ta-IN'
      });
      assert.equal(taMod.data.intent, 'existing_booking_modification');
      assert.equal(taMod.data.action?.authorized, false);
      assert.equal(taMod.data.action?.modified, false);
      assert.equal(taMod.data.action?.originalBookingPreserved, true);
      assert.equal(taMod.data.action?.bookingCreated, false);
      assert.equal(taMod.data.action?.proposedAvailability?.checkedReadOnly, true);
      assert.equal(taMod.data.action?.proposedAvailability?.date, fridayIso);
      assert.equal(taMod.data.action?.proposedAvailability?.available, true);
      assert.equal(db.slots.find((s) => s.id === 10).status, 'available');

      // 3. Modification request in English & Tamil generic date-change phrase
      for (const [msg, lang] of [
        ['Change my booking time.', 'en-US'],
        ['வேற date-க்கு மாற்ற முடியுமா?', 'ta-IN']
      ]) {
        const mod = await postChat(port, { message: msg, language: lang });
        assert.equal(mod.data.intent, 'existing_booking_modification');
        assert.equal(mod.data.action?.bookingCreated, false);
        assert.equal(mod.data.action?.originalBookingPreserved, true);
      }

      // 4. Existing booking cancellation in Tamil & English never cancels DB row and promises no refund
      for (const [msg, lang] of [
        ['என் booking cancel பண்ணணும்.', 'ta-IN'],
        ['Cancel my booking INSP-2026-EXISTING1.', 'en-US']
      ]) {
        const cancel = await postChat(port, { message: msg, language: lang });
        assert.equal(cancel.data.intent, 'existing_booking_cancellation');
        assert.equal(cancel.data.action?.authorized, false);
        assert.equal(cancel.data.action?.cancelled, false);
        assert.equal(cancel.data.action?.originalBookingPreserved, true);
        assert.equal(cancel.data.action?.refundStatus, 'not_applicable');
        assert.equal(cancel.data.action?.applicablePriceInr, 0);
        assert.ok(cancel.data.action?.missingDependencies?.length >= 3);
      }

      // 5. Explicit confirmed-booking cancel command while an unconfirmed draft exists leaves unconfirmed draft untouched
      const draftStart = await postChat(port, {
        message: `Book Youth Motivation on ${fridayIso} evening in Madurai`,
        language: 'en-US'
      });
      assert.equal(draftStart.data.bookingDraft?.active, true);

      const confirmedCancelMidDraft = await postChat(port, {
        conversationId: draftStart.data.conversationId,
        message: 'Cancel confirmed booking INSP-2026-EXISTING1',
        language: 'en-US'
      });
      assert.equal(confirmedCancelMidDraft.data.intent, 'existing_booking_cancellation');
      assert.equal(confirmedCancelMidDraft.data.bookingDraft?.active, true);
      assert.equal(confirmedCancelMidDraft.data.bookingDraft?.serviceType, 'Youth Motivation');

      // Confirm DB records were never duplicated, altered, or cancelled
      assert.equal(db.bookings.length, 1);
      assert.equal(db.bookings[0].status, 'confirmed');
      assert.equal(db.bookings[0].event_date, existingIso);
    } finally {
      server.close();
    }
  })
);

test(
  'Booking summary includes duration/timezone/terms, SMTP reports accepted-not-verified delivery, and uncertain retries inspect idempotency key first',
  withClearedGeminiEnv(async () => {
    const targetIso = getNextWeekdayIso(6);
    const db = createLifecycleMockDb({
      initialSlots: [{ id: 1, slot_date: targetIso, slot_time: '05:30 PM - 08:30 PM', label: 'Evening Keynote', status: 'available' }],
      failFirstInsertAfterWrite: true
    });

    setMockEmailTransporter({
      sendMail: async () => ({ messageId: 'smtp-msg-999' })
    });

    const server = app.listen(0);
    const port = server.address().port;

    try {
      const turn0 = await postChat(port, {
        message: `Book Corporate Workshops on ${targetIso} evening in-person 200 attendees, my name is Arjun Kumar`,
        language: 'en-US'
      });
      const convId = turn0.data.conversationId;

      const turn1 = await postChat(port, {
        conversationId: convId,
        message: 'email arjun@acme.in, phone 9876543210, organization Acme Tech, city Chennai',
        language: 'en-US'
      });

      assert.equal(turn1.data.bookingDraft?.awaitingConfirmation, true);
      const summary = turn1.data.action?.summary;
      assert.ok(summary?.duration);
      assert.equal(summary.timezone, 'Asia/Kolkata (IST)');
      assert.equal(summary.applicablePriceInr, 0);
      assert.ok(summary.cancellationTerms);
      assert.ok(turn1.data.reply.text.includes(summary.duration));
      assert.ok(turn1.data.reply.text.includes('Asia/Kolkata'));
      assert.ok(turn1.data.reply.text.includes('₹0'));

      // Attempt 1 throws after writing row into DB -> uncertain outcome flagged
      const attempt1 = await postChat(port, {
        conversationId: convId,
        message: 'Yes, confirm booking',
        language: 'en-US'
      });
      assert.notEqual(attempt1.data.action?.type, 'bookingConfirmed');
      assert.equal(attempt1.data.bookingDraft?.lastAttemptUncertain, true);
      assert.equal(db.bookings.length, 1);

      // Attempt 2 recovers via idempotency key lookup BEFORE trying a second INSERT
      const attempt2 = await postChat(port, {
        conversationId: convId,
        message: 'Yes, confirm',
        language: 'en-US'
      });
      assert.equal(attempt2.data.action?.type, 'bookingConfirmed');
      assert.equal(attempt2.data.action?.idempotentRetry, true);
      assert.equal(attempt2.data.referenceCode, db.bookings[0].reference_code);
      assert.equal(db.bookings.length, 1);
      assert.equal(db.getInsertCount(), 1);
    } finally {
      server.close();
    }
  })
);

test(
  'SMTP email delivery result distinguishes acceptedForDelivery from independently verified inbox delivery',
  withClearedGeminiEnv(async () => {
    const targetIso = getNextWeekdayIso(3);
    const db = createLifecycleMockDb({
      initialSlots: [{ id: 1, slot_date: targetIso, slot_time: '09:30 AM - 12:30 PM', label: 'Morning Keynote', status: 'available' }]
    });

    setMockEmailTransporter({
      sendMail: async () => ({ messageId: 'smtp-accepted-001', accepted: ['priya@college.edu', 'eethalentertainers@gmail.com'] })
    });

    const server = app.listen(0);
    const port = server.address().port;

    try {
      const turn0 = await postChat(port, {
        message: `Book Youth Motivation on ${targetIso} morning online 400 students, my name is Priya Devi`,
        language: 'en-US'
      });
      const turn1 = await postChat(port, {
        conversationId: turn0.data.conversationId,
        message: 'email priya@college.edu, phone 9876543211, PSG College of Technology, city Coimbatore',
        language: 'en-US'
      });
      assert.equal(turn1.data.bookingDraft?.awaitingConfirmation, true);

      const turn2 = await postChat(port, {
        conversationId: turn0.data.conversationId,
        message: 'Confirm',
        language: 'en-US'
      });
      assert.equal(turn2.data.action?.type, 'bookingConfirmed');
      assert.equal(turn2.data.emailDelivery?.status, 'sent');
      assert.equal(turn2.data.emailDelivery?.acceptedForDelivery, true);
      assert.equal(turn2.data.emailDelivery?.deliveryVerified, false);
      assert.ok(/accepted for sending/i.test(turn2.data.reply.text));
      assert.equal(db.bookings.length, 1);
    } finally {
      server.close();
    }
  })
);

test('ALLOWED_ACTIONS and Gemini function calling dispatch policy and existing-booking lifecycle tools safely', async () => {
  for (const action of ['getBookingPolicies', 'getExistingBookings', 'modifyExistingBooking', 'cancelExistingBooking']) {
    assert.ok(ALLOWED_ACTIONS.includes(action), `Expected ${action} in ALLOWED_ACTIONS`);
  }

  createLifecycleMockDb();
  resetAssistantSessions();

  let phase = 0;
  setMockGeminiClient({
    models: {
      generateContent: async ({ contents }) => {
        const last = contents[contents.length - 1];
        const toolPart = last?.parts?.find((p) => p.functionResponse);
        if (!toolPart) {
          phase += 1;
          if (phase === 1) {
            return { functionCalls: [{ name: 'getBookingPolicies', args: { style: 'english' } }] };
          }
          return { functionCalls: [{ name: 'cancelExistingBooking', args: { referenceCode: 'INSP-2026-DEMO9' } }] };
        }
        return { text: toolPart.functionResponse.response.message, functionCalls: [] };
      }
    }
  });

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const r1 = await postChat(port, { message: 'What is your cancellation policy?', language: 'en-US' });
    assert.equal(r1.data.intent, 'booking_policy');
    assert.equal(r1.data.meta.provider, 'google_gemini');
    assert.equal(r1.data.action?.policyConfigured, false);

    const r2 = await postChat(port, { message: 'Cancel my booking INSP-2026-DEMO9', language: 'en-US' });
    assert.equal(r2.data.intent, 'existing_booking_cancellation');
    assert.equal(r2.data.action?.authorized, false);
    assert.equal(r2.data.action?.cancelled, false);
  } finally {
    server.close();
    resetMockDbPool();
    resetMockGeminiClient();
    resetAssistantSessions();
  }
});

test(
  'Availability check followed by "Book that available slot" pre-fills verified date/slot cleanly, and unconfigured office hours report missing info with desk contact',
  withClearedGeminiEnv(async () => {
    const saturdayIso = getNextWeekdayIso(6);
    const db = createLifecycleMockDb({
      initialSlots: [{ id: 1, slot_date: saturdayIso, slot_time: '05:30 PM - 08:30 PM', label: 'Evening Keynote', status: 'available' }]
    });
    const server = app.listen(0);
    const port = server.address().port;

    try {
      // 1. Check availability -> no draft created yet
      const availTurn = await postChat(port, {
        message: `${saturdayIso} evening slot இருக்கா?`,
        language: 'ta-IN'
      });
      assert.equal(availTurn.data.intent, 'availability');
      assert.equal(availTurn.data.bookingDraft, null);
      assert.equal(availTurn.data.action?.available, true);

      // 2. Contextual follow-up: "Book that available slot."
      const bookFollowUp = await postChat(port, {
        conversationId: availTurn.data.conversationId,
        message: 'Book that available slot.',
        language: 'en-US'
      });
      assert.equal(bookFollowUp.data.intent, 'voice_booking');
      assert.equal(bookFollowUp.data.bookingDraft?.active, true);
      assert.equal(bookFollowUp.data.bookingDraft?.eventDate, saturdayIso);
      assert.equal(bookFollowUp.data.bookingDraft?.preferredSlot, 'Second Slot');
      assert.equal(db.bookings.length, 0);

      // 3. Unconfigured opening/office hours question reports missing info honestly and offers desk contact
      const hoursTurn = await postChat(port, {
        message: 'What are MVR office opening hours?',
        language: 'en-US'
      });
      assert.equal(hoursTurn.data.intent, 'mvr_biography');
      assert.ok(/does not list specific office or opening hours/i.test(hoursTurn.data.reply.text));
      assert.ok(hoursTurn.data.reply.text.includes('eethalentertainers@gmail.com'));
    } finally {
      server.close();
    }
  })
);


