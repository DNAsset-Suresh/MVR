import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { setMockDbPool, resetMockDbPool } from '../src/config/db.js';
import { setMockGeminiClient, resetMockGeminiClient } from '../src/services/geminiService.js';
import { setMockEmailTransporter, resetMockEmailTransporter } from '../src/services/emailService.js';
import { resetAssistantSessions } from '../src/services/assistantSessionService.js';

function getISTDateString(daysOffset = 0) {
  const nowStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const base = new Date(`${nowStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + daysOffset);
  return base.toISOString().slice(0, 10);
}

function getNov20OrUpcomingTarget() {
  const todayIST = getISTDateString(0);
  if (todayIST < '2026-11-20') {
    return { date: '2026-11-20', spoken: 'November 20' };
  }
  const d = getISTDateString(9);
  const dt = new Date(`${d}T12:00:00Z`);
  const spoken = dt.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
  return { date: d, spoken };
}

function createStatefulMockDb(initialSlots = []) {
  const slots = initialSlots.map((s, idx) => ({
    id: s.id ?? idx + 1,
    slot_date: s.slot_date,
    slot_time: s.slot_time,
    label: s.label || '',
    status: s.status || 'available'
  }));
  const bookings = [];
  let nextBookingId = 1;

  const findMatchingSlot = (dateStr, preferredSlot) => {
    const p = String(preferredSlot || '').trim().toLowerCase();
    return slots.find(
      (s) =>
        s.slot_date === dateStr &&
        (s.slot_time.trim().toLowerCase() === p ||
          String(s.label || '').trim().toLowerCase() === p)
    );
  };

  const pool = {
    slots,
    bookings,
    query: async (sql, params = []) => {
      if (sql.includes('information_schema.tables')) {
        return {
          rows: [
            { table_name: 'services' },
            { table_name: 'speaking_slots' },
            { table_name: 'bookings' }
          ]
        };
      }
      if (sql.includes('FROM speaking_slots')) {
        if (sql.includes('WHERE slot_date = $1::date')) {
          const target = String(params[0] || '').trim();
          return {
            rows: slots
              .filter((s) => s.slot_date === target)
              .sort((a, b) => a.slot_time.localeCompare(b.slot_time))
          };
        }
        return {
          rows: [...slots].sort((a, b) =>
            `${a.slot_date}_${a.slot_time}`.localeCompare(`${b.slot_date}_${b.slot_time}`)
          )
        };
      }
      return { rows: [] };
    },
    connect: async () => ({
      query: async (sql, params = []) => {
        if (sql.includes('BEGIN') || sql.includes('COMMIT') || sql.includes('ROLLBACK')) {
          return { rows: [] };
        }
        if (sql.includes('WHERE idempotency_key = $1')) {
          const existing = bookings.find((b) => b.idempotency_key === params[0]);
          return { rows: existing ? [existing] : [] };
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
          const match = findMatchingSlot(String(params[0] || '').trim(), params[1]);
          return { rows: match ? [match] : [] };
        }
        if (sql.includes('INSERT INTO bookings')) {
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
          return { rows: [row] };
        }
        if (sql.includes('UPDATE speaking_slots')) {
          const slotId = params[0];
          const target = slots.find((s) => s.id === slotId);
          if (target) target.status = 'booked';
          return { rowCount: target ? 1 : 0 };
        }
        return { rows: [] };
      },
      release: () => {}
    })
  };

  return pool;
}

async function postChat(port, body) {
  const res = await fetch(`http://localhost:${port}/api/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json() };
}

test.beforeEach(() => {
  resetMockDbPool();
  resetMockGeminiClient();
  resetMockEmailTransporter();
  resetAssistantSessions();
});

test.afterEach(() => {
  resetMockDbPool();
  resetMockGeminiClient();
  resetMockEmailTransporter();
  resetAssistantSessions();
});

test('Tanglish multi-field booking handles memory, pre-confirm correction, Rs.0 summary, email delivery, and duplicate confirm prevention', async () => {
  const { date: targetDate, spoken } = getNov20OrUpcomingTarget();
  const db = createStatefulMockDb([
    {
      id: 1,
      slot_date: targetDate,
      slot_time: '05:30 PM - 08:30 PM',
      label: 'Evening Keynote',
      status: 'available'
    }
  ]);
  setMockDbPool(db);

  const sentEmails = [];
  setMockEmailTransporter({
    sendMail: async (mailOptions) => {
      sentEmails.push(mailOptions);
      return { messageId: 'mock-msg-001' };
    }
  });

  const server = app.listen(0);
  const port = server.address().port;

  try {
    // 1. User opens with Tanglish partial booking ("November 20 evening book pannanum")
    const turn1 = await postChat(port, {
      message: `${spoken} evening book pannanum`,
      language: 'en-IN'
    });
    assert.equal(turn1.status, 200);
    assert.equal(turn1.data.success, true);
    assert.equal(turn1.data.bookingDraft.eventDate, targetDate);
    assert.equal(turn1.data.bookingDraft.matchedDbSlotTime, '05:30 PM - 08:30 PM');
    assert.match(turn1.data.reply.text, /Corporate Workshops|service/i);
    assert.ok(!/[\u0B80-\u0BFF]/.test(turn1.data.reply.text), 'Tanglish turn should not switch to Unicode Tamil script');

    const convId = turn1.data.conversationId;

    // 2. User provides service, format, audience, and organizer in a single message
    const turn2 = await postChat(port, {
      conversationId: convId,
      message: 'Youth Motivation online 250 students, my name is Karthik Subramanian',
      language: 'en-IN'
    });
    assert.equal(turn2.data.bookingDraft.serviceType, 'Youth Motivation');
    assert.equal(turn2.data.bookingDraft.eventFormat, 'Virtual Keynote');
    assert.equal(turn2.data.bookingDraft.organizerName, 'Karthik Subramanian');
    assert.equal(turn2.data.bookingDraft.eventDate, targetDate);

    // 3. Remaining organizer & venue details provided together -> exact summary with ₹0
    const turn3 = await postChat(port, {
      conversationId: convId,
      message: 'email karthik@psgtech.edu, phone 9876543210, PSG College of Technology, city Coimbatore',
      language: 'en-IN'
    });
    assert.equal(turn3.data.bookingDraft.awaitingConfirmation, true);
    assert.ok(turn3.data.reply.text.includes(targetDate), 'Summary must display exact YYYY-MM-DD date');
    assert.ok(turn3.data.reply.text.includes('₹0'), 'Summary must include applicable price ₹0');
    assert.equal(db.bookings.length, 0, 'No booking created before explicit confirmation');

    // 4. Natural pre-confirmation correction updates field & re-prompts summary
    const turn4 = await postChat(port, {
      conversationId: convId,
      message: 'change city to Madurai',
      language: 'en-IN'
    });
    assert.equal(turn4.data.bookingDraft.city, 'Madurai');
    assert.equal(turn4.data.bookingDraft.serviceType, 'Youth Motivation', 'Earlier fields remain preserved');
    assert.equal(turn4.data.bookingDraft.awaitingConfirmation, true);
    assert.ok(turn4.data.reply.text.includes('Madurai'));
    assert.ok(turn4.data.reply.text.includes('₹0'));
    assert.equal(db.bookings.length, 0);

    // 5. Explicit confirmation creates DB record & sends SMTP email
    const turn5 = await postChat(port, {
      conversationId: convId,
      message: 'Yes, confirm',
      language: 'en-IN'
    });
    assert.equal(turn5.data.success, true);
    assert.equal(turn5.data.action?.type, 'bookingConfirmed');
    assert.ok(turn5.data.referenceCode?.startsWith('INSP-'));
    assert.equal(turn5.data.emailDelivery?.status, 'sent');
    assert.equal(turn5.data.emailDelivery?.sent, true);
    assert.equal(db.bookings.length, 1);
    assert.equal(db.bookings[0].city, 'Madurai');
    assert.equal(db.slots[0].status, 'booked');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'karthik@psgtech.edu');
    assert.ok(sentEmails[0].text.includes('₹0'));

    // 6. Repeated / duplicate confirmation in the same conversation does not double-book or resend email
    const turn6 = await postChat(port, {
      conversationId: convId,
      message: 'Yes, confirm',
      language: 'en-IN'
    });
    assert.equal(turn6.data.action?.type, 'bookingConfirmed');
    assert.equal(turn6.data.referenceCode, turn5.data.referenceCode);
    assert.equal(turn6.data.action?.duplicate, true);
    assert.equal(turn6.data.emailDelivery?.status, 'skipped_duplicate');
    assert.equal(db.bookings.length, 1);
    assert.equal(sentEmails.length, 1);
  } finally {
    server.close();
  }
});

test('Tamil relative date booking ("நாளைக்கு booking வேணும்") resolves IST date and reports failed email honestly', async () => {
  const tomorrow = getISTDateString(1);
  const db = createStatefulMockDb([
    {
      id: 1,
      slot_date: tomorrow,
      slot_time: '09:30 AM - 12:30 PM',
      label: 'Morning Keynote',
      status: 'available'
    }
  ]);
  setMockDbPool(db);

  setMockEmailTransporter({
    sendMail: async () => {
      throw new Error('SMTP connection timeout');
    }
  });

  const server = app.listen(0);
  const port = server.address().port;

  try {
    const t1 = await postChat(port, {
      message: 'நாளைக்கு booking வேணும்',
      language: 'ta-IN'
    });
    assert.equal(t1.data.bookingDraft.eventDate, tomorrow);
    assert.ok(/[\u0B80-\u0BFF]/.test(t1.data.reply.text), 'Should reply in Tamil Unicode script');

    const convId = t1.data.conversationId;
    const t2 = await postChat(port, {
      conversationId: convId,
      message: 'Corporate Workshops, காலை 9:30 மணி, நேரில், 200 பேர், என் பெயர் அருண் குமார், arun@tcs.com, 9876501234, நிறுவனம் Tata Motors, சென்னை',
      language: 'ta-IN'
    });
    assert.equal(t2.data.bookingDraft.awaitingConfirmation, true);
    assert.ok(t2.data.reply.text.includes(tomorrow));
    assert.ok(/[\u0B80-\u0BFF]/.test(t2.data.reply.text));

    const t3 = await postChat(port, {
      conversationId: convId,
      message: 'ஆம், உறுதி',
      language: 'ta-IN'
    });
    assert.equal(t3.data.action?.type, 'bookingConfirmed');
    assert.ok(t3.data.referenceCode?.startsWith('INSP-'));
    assert.equal(db.bookings.length, 1);
    assert.equal(t3.data.emailDelivery?.status, 'failed');
    assert.equal(t3.data.emailDelivery?.sent, false);
    assert.match(t3.data.reply.text, /மின்னஞ்சல்|SMTP|சிக்கல்/i);
  } finally {
    server.close();
  }
});

test('Official 3-service policy rejects unsupported service and remembers prior details across turns', async () => {
  const targetDate = getISTDateString(6);
  setMockDbPool(
    createStatefulMockDb([
      {
        id: 1,
        slot_date: targetDate,
        slot_time: '02:00 PM - 05:00 PM',
        label: 'Afternoon Workshop',
        status: 'available'
      }
    ])
  );

  const server = app.listen(0);
  const port = server.address().port;

  try {
    const invalidRes = await postChat(port, {
      message: `Book Wedding DJ service for ${targetDate} afternoon`,
      language: 'en-IN'
    });
    assert.equal(invalidRes.data.success, true);
    assert.match(invalidRes.data.reply.text, /Corporate Workshops/i);
    assert.match(invalidRes.data.reply.text, /Youth Motivation/i);
    assert.match(invalidRes.data.reply.text, /Team Building/i);
    assert.ok(!invalidRes.data.bookingDraft?.serviceType);

    const validRes = await postChat(port, {
      conversationId: invalidRes.data.conversationId,
      message: 'Corporate Workshops please',
      language: 'en-IN'
    });
    assert.equal(validRes.data.bookingDraft.eventDate, targetDate, 'Previously supplied date preserved');
    assert.equal(validRes.data.bookingDraft.serviceType, 'Corporate Workshops');
  } finally {
    server.close();
  }
});

test('Ambiguous and past dates are clarified or rejected without guessing DB availability', async () => {
  const futureDate = getISTDateString(10);
  setMockDbPool(
    createStatefulMockDb([
      {
        id: 1,
        slot_date: futureDate,
        slot_time: '09:30 AM - 12:30 PM',
        label: 'Morning Keynote',
        status: 'available'
      }
    ])
  );

  const server = app.listen(0);
  const port = server.address().port;

  try {
    const pastRes = await postChat(port, {
      message: 'Book Corporate Workshops for 2020-01-15 morning',
      language: 'en-IN'
    });
    assert.match(pastRes.data.reply.text, /past|future|கடந்த/i);
    assert.ok(!pastRes.data.bookingDraft?.eventDate);

    const ambigNumeric = await postChat(port, {
      message: 'Book Corporate Workshops on 05/06',
      language: 'en-IN'
    });
    assert.match(ambigNumeric.data.reply.text, /clarify|which date|YYYY-MM-DD|MM\/DD|DD\/MM/i);
    assert.ok(!ambigNumeric.data.bookingDraft?.eventDate);

    const ambigOrdinal = await postChat(port, {
      message: 'Book on the 20th',
      language: 'en-IN'
    });
    assert.match(ambigOrdinal.data.reply.text, /month|20th|clarify|which date/i);
    assert.ok(!ambigOrdinal.data.bookingDraft?.eventDate);

    const ambigWeekend = await postChat(port, {
      message: 'Book this weekend',
      language: 'en-IN'
    });
    assert.match(ambigWeekend.data.reply.text, /Saturday|Sunday|clarify|which date/i);
    assert.ok(!ambigWeekend.data.bookingDraft?.eventDate);
  } finally {
    server.close();
  }
});

test('Unavailable requested slot suggests real DB alternatives and handles race-condition slot conflict on confirmation', async () => {
  const d1 = getISTDateString(7);
  const d2 = getISTDateString(8);
  const db = createStatefulMockDb([
    {
      id: 1,
      slot_date: d1,
      slot_time: '05:30 PM - 08:30 PM',
      label: 'Evening Keynote',
      status: 'booked'
    },
    {
      id: 2,
      slot_date: d1,
      slot_time: '09:30 AM - 12:30 PM',
      label: 'Morning Keynote',
      status: 'available'
    },
    {
      id: 3,
      slot_date: d2,
      slot_time: '05:30 PM - 08:30 PM',
      label: 'Evening Keynote',
      status: 'available'
    }
  ]);
  setMockDbPool(db);

  const server = app.listen(0);
  const port = server.address().port;

  try {
    // 1. Requested evening slot on d1 is already booked -> returns same-date Morning & d2 alternatives
    const t1 = await postChat(port, {
      message: `Book ${d1} evening`,
      language: 'en-IN'
    });
    assert.ok(t1.data.bookingDraft.suggestedAlternatives.length >= 1);
    assert.ok(t1.data.reply.text.includes('09:30 AM - 12:30 PM'));
    assert.ok(!t1.data.bookingDraft.preferredSlot);

    // 2. Pick the open Morning slot on d1 & provide full details
    const convId = t1.data.conversationId;
    const t2 = await postChat(port, {
      conversationId: convId,
      message: 'Morning Keynote, Team Building, In-Person, 120 people, my name is Meera Krishnan, meera@zoho.com, 9884011223, company Zoho Corp, Chennai',
      language: 'en-IN'
    });
    assert.equal(t2.data.bookingDraft.awaitingConfirmation, true);

    // 3. Simulate concurrent booking taking id=2 right before user says Confirm
    db.slots[1].status = 'booked';

    const t3 = await postChat(port, {
      conversationId: convId,
      message: 'Yes, confirm',
      language: 'en-IN'
    });
    assert.equal(db.bookings.length, 0, 'Must NOT insert booking when slot became unavailable');
    assert.notEqual(t3.data.action?.type, 'bookingConfirmed');
    assert.match(t3.data.reply.text, /unavailable|alternatives|மன்னிக்கவும்|slot/i);
    assert.ok(t3.data.bookingDraft.suggestedAlternatives.some((s) => String(s.slot_date || '').includes(d2)));
  } finally {
    server.close();
  }
});

test('Gemini tool-calling executes checkAvailability + updateBookingDraft + confirmBooking and blocks unverified INSP claims', async () => {
  const futureDate = getISTDateString(12);
  const db = createStatefulMockDb([
    {
      id: 1,
      slot_date: futureDate,
      slot_time: '09:30 AM - 12:30 PM',
      label: 'Morning Keynote',
      status: 'available'
    }
  ]);
  setMockDbPool(db);
  setMockEmailTransporter({
    sendMail: async () => ({ messageId: 'gemini-flow-mail-1' })
  });

  // Part A: Anti-hallucination guardrail rejects fabricated booking reference when Gemini has no tool confirmation
  setMockGeminiClient({
    models: {
      generateContent: async () => ({
        text: 'Your booking is confirmed! Your reference number is INSP-2026-9999.',
        functionCalls: []
      })
    }
  });

  const server = app.listen(0);
  const port = server.address().port;

  try {
    const blockedRes = await postChat(port, {
      message: 'Can I book MVR for an event next week?',
      language: 'en-IN'
    });
    assert.ok(
      !blockedRes.data.reply.text.includes('INSP-2026-9999'),
      'Unverified model-fabricated INSP reference must be blocked'
    );
    assert.equal(db.bookings.length, 0);

    // Part B: Full Gemini tool-calling flow
    let callPhase = 0;
    setMockGeminiClient({
      models: {
        generateContent: async ({ contents }) => {
          const lastMsg = contents[contents.length - 1];
          const hasToolResponse =
            Array.isArray(lastMsg?.parts) && lastMsg.parts.some((p) => Boolean(p.functionResponse));

          if (!hasToolResponse && callPhase === 0) {
            callPhase = 1;
            return {
              text: '',
              functionCalls: [
                { name: 'checkAvailability', args: { date: futureDate, preferredSlot: 'Morning Keynote' } },
                {
                  name: 'updateBookingDraft',
                  args: {
                    eventDate: futureDate,
                    preferredSlot: 'Morning Keynote',
                    serviceType: 'Corporate Workshops',
                    eventFormat: 'In-Person Keynote',
                    audienceSize: '300 Attendees',
                    organizerName: 'Senthil Nathan',
                    email: 'senthil@hcl.com',
                    phone: '9876511223',
                    organization: 'HCL Technologies',
                    city: 'Chennai'
                  }
                }
              ]
            };
          }

          if (hasToolResponse && callPhase === 1) {
            const draftRes = lastMsg.parts
              .find((p) => p.functionResponse?.name === 'updateBookingDraft')
              ?.functionResponse?.response;
            return {
              text: draftRes?.message || `Please confirm Corporate Workshops on ${futureDate}. Applicable Price: ₹0.`,
              functionCalls: []
            };
          }

          if (!hasToolResponse && callPhase === 1) {
            callPhase = 2;
            return {
              text: '',
              functionCalls: [{ name: 'confirmBooking', args: {} }]
            };
          }

          const confirmRes = lastMsg.parts?.find((p) => p.functionResponse?.name === 'confirmBooking')
            ?.functionResponse?.response;
          return {
            text: confirmRes?.message || `Confirmed ${confirmRes?.referenceCode}`,
            functionCalls: []
          };
        }
      }
    });

    const step1 = await postChat(port, {
      message: `Book Corporate Workshops on ${futureDate} morning for HCL Technologies Chennai, Senthil Nathan, senthil@hcl.com, 9876511223, 300 Attendees, In-Person`,
      language: 'en-IN'
    });
    assert.equal(step1.data.meta.provider, 'google_gemini');
    assert.equal(step1.data.bookingDraft.awaitingConfirmation, true);
    assert.ok(step1.data.reply.text.includes(futureDate));

    const step2 = await postChat(port, {
      conversationId: step1.data.conversationId,
      message: 'Yes, confirm',
      language: 'en-IN'
    });
    assert.equal(step2.data.meta.provider, 'google_gemini');
    assert.equal(step2.data.action?.type, 'bookingConfirmed');
    assert.ok(step2.data.referenceCode?.startsWith('INSP-'));
    assert.equal(step2.data.emailDelivery?.status, 'sent');
    assert.equal(db.bookings.length, 1);
  } finally {
    server.close();
  }
});
