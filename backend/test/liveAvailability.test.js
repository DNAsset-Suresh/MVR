import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  GEMINI_API_KEY: 'your_gemini_api_key_here',
  DATABASE_URL: '',
  PGUSER: '',
  PGDATABASE: '',
  PGPASSWORD: 'your_postgres_password_here',
  NODE_ENV: 'test'
});

const { app } = await import('../src/app.js');
const { setMockDbPool, resetMockDbPool } = await import('../src/config/db.js');
const { setMockGeminiClient, resetMockGeminiClient } = await import('../src/services/geminiService.js');
const { resetAssistantSessions } = await import('../src/services/assistantSessionService.js');
const { addDaysToIso, formatDateIso, getNowIST } = await import('../src/services/dateParserService.js');

function getTodayIST() {
  return formatDateIso(getNowIST());
}

function getNextSaturdayFromIST() {
  const now = getNowIST();
  const dow = now.getDay();
  const delta = (6 - dow + 7) % 7;
  return addDaysToIso(formatDateIso(now), delta);
}

function getEndOfMonthIST(isoDate) {
  const [y, m] = isoDate.split('-').map(Number);
  const last = new Date(y, m, 0, 12, 0, 0).getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

function installSlotsDb(slotList = [], { shouldFailQuery = false } = {}) {
  setMockDbPool({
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

      if (shouldFailQuery && sql.includes('FROM speaking_slots')) {
        throw new Error('PostgreSQL read timeout');
      }

      if (sql.includes('FROM speaking_slots')) {
        // Specific date lookup: WHERE slot_date = $1::date
        if (sql.includes('WHERE slot_date = $1::date')) {
          const target = String(params[0] || '');
          return {
            rows: slotList.filter((r) => r.slot_date === target)
          };
        }
        // Range lookup: WHERE slot_date >= $1::date AND slot_date <= $2::date
        if (sql.includes('slot_date >= $1::date AND slot_date <= $2::date')) {
          const start = String(params[0] || '');
          const end = String(params[1] || '');
          return {
            rows: slotList.filter((r) => r.slot_date >= start && r.slot_date <= end)
          };
        }
        // Upcoming alternatives
        const today = getTodayIST();
        return {
          rows: slotList.filter((r) => r.slot_date >= today)
        };
      }

      return { rows: [] };
    }
  });
}

async function chatTurn(port, body) {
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
  resetAssistantSessions();
});

test.afterEach(() => {
  resetMockDbPool();
  resetMockGeminiClient();
  resetAssistantSessions();
});

test('Specific date available-ஆ returns live slots without creating a booking draft', async () => {
  const targetDate = addDaysToIso(getTodayIST(), 5);
  installSlotsDb([
    { id: 1, slot_date: targetDate, slot_time: '09:30 AM - 12:30 PM', label: 'Morning Keynote', status: 'available' },
    { id: 2, slot_date: targetDate, slot_time: '05:30 PM - 08:30 PM', label: 'Evening Session', status: 'available' }
  ]);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const { status, data } = await chatTurn(port, {
      message: `${targetDate} available-ஆ?`,
      language: 'ta-IN'
    });
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.intent, 'availability');
    assert.equal(data.action.available, true);
    assert.equal(data.action.availabilityVerified, true);
    assert.equal(data.action.date, targetDate);
    assert.equal(data.action.isPartiallyAvailable, false);
    assert.equal(data.bookingDraft, null);
    assert.match(data.reply.text, /09:30 AM|05:30 PM/);
  } finally {
    server.close();
  }
});

test('Partially available day explicitly clarifies partial state and hides customer PII', async () => {
  const targetDate = addDaysToIso(getTodayIST(), 4);
  installSlotsDb([
    {
      id: 1,
      slot_date: targetDate,
      slot_time: '09:30 AM - 12:30 PM',
      label: 'First Slot',
      status: 'booked',
      organizer_name: 'Secret Customer Corp'
    },
    {
      id: 2,
      slot_date: targetDate,
      slot_time: '05:30 PM - 08:30 PM',
      label: 'Second Slot',
      status: 'available'
    }
  ]);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const { data } = await chatTurn(port, {
      message: `Is ${targetDate} available?`,
      language: 'en-US'
    });
    assert.equal(data.success, true);
    assert.equal(data.action.available, true);
    assert.equal(data.action.isPartiallyAvailable, true);
    assert.equal(data.action.dayState, 'available_partial');
    assert.match(data.reply.english, /partially available|not completely free/i);
    assert.ok(data.reply.english.includes('05:30 PM - 08:30 PM'));
    assert.ok(!JSON.stringify(data).includes('Secret Customer Corp'));
  } finally {
    server.close();
  }
});

test('Fully booked, blocked, and empty unpublished dates are not offered as bookable', async () => {
  const bookedDate = addDaysToIso(getTodayIST(), 6);
  const blockedDate = addDaysToIso(getTodayIST(), 7);
  const emptyUnpublishedDate = addDaysToIso(getTodayIST(), 8);
  const openAltDate = addDaysToIso(getTodayIST(), 9);

  installSlotsDb([
    { id: 1, slot_date: bookedDate, slot_time: '09:30 AM - 12:30 PM', label: 'Morning', status: 'booked' },
    { id: 2, slot_date: blockedDate, slot_time: '09:30 AM - 12:30 PM', label: 'Holiday Block', status: 'blocked' },
    { id: 3, slot_date: openAltDate, slot_time: '05:30 PM - 08:30 PM', label: 'Evening', status: 'available' }
  ]);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const rBooked = await chatTurn(port, { message: `Check ${bookedDate} availability`, language: 'en-US' });
    assert.equal(rBooked.data.action.available, false);
    assert.equal(rBooked.data.action.dayState, 'booked');
    assert.match(rBooked.data.reply.english, /booked/i);
    assert.ok(rBooked.data.reply.english.includes(openAltDate));

    const rBlocked = await chatTurn(port, { message: `Check ${blockedDate} availability`, language: 'en-US' });
    assert.equal(rBlocked.data.action.available, false);
    assert.equal(rBlocked.data.action.dayState, 'blocked');
    assert.match(rBlocked.data.reply.english, /blocked/i);

    const rEmpty = await chatTurn(port, { message: `Is ${emptyUnpublishedDate} available?`, language: 'en-US' });
    assert.equal(rEmpty.data.action.available, false);
    assert.equal(rEmpty.data.action.dayState, 'unpublished');
    assert.equal(rEmpty.data.action.isEmptyUnpublished, true);
    assert.match(rEmpty.data.reply.english, /no published bookable slots|unavailable/i);
  } finally {
    server.close();
  }
});

test('Range queries ("இந்த மாதம் எந்த dates free?") and "எந்தெந்த தேதிகள் available?" return accurate partial/open lists', async () => {
  const today = getTodayIST();
  const d1 = addDaysToIso(today, 1);
  const d2 = addDaysToIso(today, 2);
  const monthEnd = getEndOfMonthIST(today);
  const inThisMonth = d2 <= monthEnd;

  installSlotsDb([
    { id: 1, slot_date: d1, slot_time: '09:30 AM - 12:30 PM', status: 'available' },
    { id: 2, slot_date: d1, slot_time: '05:30 PM - 08:30 PM', status: 'booked' },
    { id: 3, slot_date: d2, slot_time: '09:30 AM - 12:30 PM', status: 'available' }
  ]);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const rListTa = await chatTurn(port, {
      message: 'எந்தெந்த தேதிகள் available?',
      language: 'ta-IN'
    });
    assert.equal(rListTa.data.success, true);
    assert.equal(rListTa.data.action.available, true);
    assert.ok(rListTa.data.reply.text.includes(d1));
    assert.ok(rListTa.data.reply.text.includes('பகுதி நேரம் காலி'));
    assert.equal(rListTa.data.bookingDraft, null);

    const rMonthTg = await chatTurn(port, {
      message: 'இந்த மாதம் எந்த dates free?',
      language: 'ta-IN'
    });
    assert.equal(rMonthTg.data.success, true);
    if (inThisMonth) {
      assert.equal(rMonthTg.data.action.available, true);
      assert.ok(rMonthTg.data.reply.text.includes(d1));
    } else {
      assert.ok(rMonthTg.data.reply.text.includes(today));
    }
  } finally {
    server.close();
  }
});

test('Saturday evening slot lookup ("Saturday evening slot இருக்கா?") and Next Available Date ("அடுத்த available date எது?")', async () => {
  const nextSat = getNextSaturdayFromIST();
  const earliestOpen = addDaysToIso(getTodayIST(), 10);

  installSlotsDb([
    { id: 1, slot_date: nextSat, slot_time: '09:30 AM - 12:30 PM', label: 'Morning', status: 'available' },
    { id: 2, slot_date: nextSat, slot_time: '05:30 PM - 08:30 PM', label: 'Evening', status: 'booked' },
    { id: 3, slot_date: earliestOpen, slot_time: '05:30 PM - 08:30 PM', label: 'Evening', status: 'available' }
  ]);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const rSat = await chatTurn(port, {
      message: 'Saturday evening slot இருக்கா?',
      language: 'ta-IN'
    });
    assert.equal(rSat.data.success, true);
    assert.equal(rSat.data.action.date, nextSat);
    assert.equal(rSat.data.action.available, false);
    assert.ok(rSat.data.reply.text.includes(nextSat));
    assert.ok(rSat.data.reply.text.includes('09:30 AM - 12:30 PM') || rSat.data.reply.text.includes(earliestOpen));

    const rNext = await chatTurn(port, {
      message: 'அடுத்த available date எது?',
      language: 'ta-IN'
    });
    assert.equal(rNext.data.success, true);
    assert.equal(rNext.data.action.queryType, 'next_available');
    assert.equal(rNext.data.action.available, true);
    assert.equal(rNext.data.action.date, nextSat);
    assert.match(rNext.data.reply.tamil, /பகுதி நேரம் மட்டும் காலி/);
  } finally {
    server.close();
  }
});

test('Re-checks live DB on every request without caching previous turn results', async () => {
  const targetDate = addDaysToIso(getTodayIST(), 12);
  const dynamicSlots = [
    { id: 1, slot_date: targetDate, slot_time: '09:30 AM - 12:30 PM', status: 'available' }
  ];
  installSlotsDb(dynamicSlots);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const r1 = await chatTurn(port, { message: `Is ${targetDate} available?`, language: 'en-US' });
    assert.equal(r1.data.action.available, true);

    // Underlying DB changes without starting a new session
    dynamicSlots[0].status = 'booked';
    const r2 = await chatTurn(port, {
      conversationId: r1.data.conversationId,
      message: `Is ${targetDate} still available?`,
      language: 'en-US'
    });
    assert.equal(r2.data.action.available, false);
    assert.equal(r2.data.action.dayState, 'booked');
  } finally {
    server.close();
  }
});

test('Empty range explicitly states checked range; Ambiguous requests ask clarification', async () => {
  installSlotsDb([]);
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const rEmptyRange = await chatTurn(port, {
      message: 'Is any date free next month?',
      language: 'en-US'
    });
    assert.equal(rEmptyRange.data.action.available, false);
    assert.ok(rEmptyRange.data.action.searchedRange?.startDate);
    assert.ok(rEmptyRange.data.reply.english.includes(rEmptyRange.data.action.searchedRange.startDate));
    assert.match(rEmptyRange.data.reply.english, /another month or date range/i);

    const rAmbig = await chatTurn(port, {
      message: 'Evening slot இருக்கா?',
      language: 'ta-IN'
    });
    assert.equal(rAmbig.data.intent, 'availability_clarification');
    assert.match(rAmbig.data.reply.text, /எந்த தேதி|அடுத்த available/i);
  } finally {
    server.close();
  }
});

test('Lookup failure and unconfigured DB never claim dates are fully booked, including under Gemini tool calling', async () => {
  const futureDate = addDaysToIso(getTodayIST(), 14);
  installSlotsDb([], { shouldFailQuery: true });

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const rFail = await chatTurn(port, {
      message: `Is ${futureDate} available?`,
      language: 'en-US'
    });
    assert.equal(rFail.data.action.lookupFailed, true);
    assert.equal(rFail.data.action.availabilityVerified, false);
    assert.match(rFail.data.reply.english, /could not be verified|lookup failed/i);
    assert.ok(!/is fully booked/i.test(rFail.data.reply.english));

    // Also test Gemini calling checkAvailability during DB outage where model attempts "fully booked"
    let step = 0;
    setMockGeminiClient({
      models: {
        generateContent: async () => {
          step += 1;
          if (step === 1) {
            return {
              functionCalls: [{ name: 'checkAvailability', args: { queryType: 'next_available' } }],
              candidates: [{ content: { parts: [{ text: '' }] } }]
            };
          }
          return { text: 'All dates are fully booked!', functionCalls: [] };
        }
      }
    });

    const rGemFail = await chatTurn(port, {
      message: 'அடுத்த available date எது?',
      language: 'en-US'
    });
    assert.equal(rGemFail.data.action.lookupFailed, true);
    assert.match(rGemFail.data.reply.text, /could not be verified/i);

    // Unconfigured DB (mock cleared)
    resetMockDbPool();
    resetMockGeminiClient();
    const rUnconf = await chatTurn(port, {
      message: `Check ${futureDate} availability`,
      language: 'en-US'
    });
    assert.equal(rUnconf.data.action.availabilityVerified, false);
    assert.match(rUnconf.data.reply.english, /could not be verified|not configured|preview mode|requires PostgreSQL/i);
  } finally {
    server.close();
  }
});

