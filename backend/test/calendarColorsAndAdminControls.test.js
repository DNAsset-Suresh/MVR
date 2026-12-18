import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../src/app.js';
import { setMockDbPool, resetMockDbPool } from '../src/config/db.js';
import {
  addDaysToIso,
  formatDateIso,
  getNowIST,
  MAX_BOOKING_HORIZON_DAYS
} from '../src/services/dateParserService.js';
import { summarizeDaySlots } from '../src/services/availabilityService.js';
import { cancelBookingWithManualBlockGuard } from '../src/services/bookingService.js';
import { resetAssistantSessions } from '../src/services/assistantSessionService.js';
import { resetAvailabilityVersionForTests } from '../src/services/availabilityEvents.js';

function createAdminAndCalendarMockDb({ initialSlots = [], initialBookings = [], initialBlocks = [], simulateFailure = false } = {}) {
  const slots = initialSlots.map((s, idx) => ({
    id: s.id ?? idx + 1,
    slot_date: s.slot_date,
    slot_time: s.slot_time,
    label: s.label || '',
    service_type: s.service_type || null,
    status: s.status || 'available',
    booking_id: s.booking_id ?? null
  }));
  let nextSlotId = slots.reduce((m, s) => Math.max(m, Number(s.id) || 0), 0) + 1;

  const bookings = initialBookings.map((b, idx) => ({
    id: b.id ?? idx + 1,
    reference_code: b.reference_code,
    service_type: b.service_type || 'Corporate Workshops',
    event_date: b.event_date,
    preferred_slot: b.preferred_slot || 'First Slot',
    event_format: b.event_format || 'In-Person Address',
    audience_size: b.audience_size || '100 - 500 Attendees',
    organizer_name: b.organizer_name || 'Verified Organizer',
    email: b.email || 'organizer@example.org',
    phone: b.phone || '9876543210',
    organization: b.organization || 'Chennai Leadership Council',
    city: b.city || 'Chennai',
    theme_notes: b.theme_notes || null,
    status: b.status || 'confirmed',
    idempotency_key: b.idempotency_key || null,
    created_at: b.created_at || new Date().toISOString()
  }));
  let nextBookingId = bookings.reduce((m, b) => Math.max(m, Number(b.id) || 0), 0) + 1;

  const blocks = new Map();
  for (const bl of initialBlocks) {
    blocks.set(bl.block_date, {
      block_date: bl.block_date,
      is_blocked: Boolean(bl.is_blocked),
      reason: bl.reason || null,
      changed_by: bl.changed_by || 'admin@inspireup.com',
      changed_at: bl.changed_at || new Date().toISOString()
    });
  }

  const auditLogs = [];
  let nextAuditId = 1;

  const runQuery = async (sql, params = []) => {
    const q = String(sql).trim();
    const upper = q.toUpperCase();

    if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK' || upper.startsWith('SELECT PG_ADVISORY_XACT_LOCK')) {
      return { rows: [] };
    }

    if (q.includes('information_schema.tables')) {
      return {
        rows: [
          { table_name: 'services' },
          { table_name: 'speaking_slots' },
          { table_name: 'bookings' },
          { table_name: 'availability_blocks' },
          { table_name: 'availability_audit_logs' }
        ]
      };
    }

    if (simulateFailure && (q.includes('FROM speaking_slots') || q.includes('FROM availability_blocks'))) {
      throw new Error('Synthetic PostgreSQL read outage');
    }

    if (q.includes('SELECT block_date FROM availability_blocks LIMIT 0') || q.includes('SELECT id FROM availability_audit_logs LIMIT 0')) {
      return { rows: [] };
    }

    // availability_blocks SELECT range / single
    if (q.includes('FROM availability_blocks')) {
      if (q.includes('block_date >= $1::date AND block_date <= $2::date')) {
        const [start, end] = params;
        return {
          rows: Array.from(blocks.values())
            .filter((b) => b.block_date >= start && b.block_date <= end)
            .sort((a, b) => a.block_date.localeCompare(b.block_date))
        };
      }
      if (q.includes('WHERE block_date = $1::date')) {
        const b = blocks.get(params[0]);
        return { rows: b ? [b] : [] };
      }
      if (q.includes('WHERE block_date >= CURRENT_DATE')) {
        const todayIso = formatDateIso(getNowIST());
        return {
          rows: Array.from(blocks.values()).filter((b) => b.block_date >= todayIso && b.is_blocked)
        };
      }
    }

    // availability_blocks UPSERT
    if (q.includes('INSERT INTO availability_blocks')) {
      const [blockDate, isBlocked, reason, changedBy] = params;
      const entry = {
        block_date: blockDate,
        is_blocked: Boolean(isBlocked),
        reason: reason || null,
        changed_by: changedBy,
        changed_at: new Date().toISOString()
      };
      blocks.set(blockDate, entry);
      return { rows: [entry] };
    }

    // speaking_slots SELECT
    if (q.includes('FROM speaking_slots')) {
      if (q.includes('slot_date >= $1::date AND slot_date <= $2::date')) {
        const [start, end] = params;
        return {
          rows: slots
            .filter((s) => s.slot_date >= start && s.slot_date <= end)
            .sort((a, b) => a.slot_date.localeCompare(b.slot_date) || a.slot_time.localeCompare(b.slot_time))
            .map((s) => ({ ...s }))
        };
      }
      if (q.includes('WHERE slot_date = $1::date AND')) {
        const [dateIso, requestedSlot] = params;
        const reqLower = String(requestedSlot || '').toLowerCase();
        const matched = slots.filter(
          (s) => s.slot_date === dateIso && (String(s.slot_time).toLowerCase() === reqLower || String(s.label).toLowerCase() === reqLower)
        );
        return { rows: matched.map((s) => ({ ...s })) };
      }
      if (q.includes('WHERE slot_date = $1::date')) {
        const dateIso = params[0];
        return {
          rows: slots.filter((s) => s.slot_date === dateIso).map((s) => ({ ...s }))
        };
      }
      if (q.includes('WHERE booking_id = $1')) {
        const [bookingId, eventDate, prefSlot] = params;
        const matched = slots.filter(
          (s) =>
            s.booking_id === bookingId ||
            (s.slot_date === eventDate &&
              (String(s.slot_time).toLowerCase() === String(prefSlot || '').toLowerCase() ||
                String(s.label).toLowerCase() === String(prefSlot || '').toLowerCase()))
        );
        return { rows: matched.map((s) => ({ ...s })) };
      }
      const todayIso = formatDateIso(getNowIST());
      return {
        rows: slots.filter((s) => s.slot_date >= todayIso).map((s) => ({ ...s }))
      };
    }

    // speaking_slots INSERT
    if (q.includes('INSERT INTO speaking_slots')) {
      const [slotDate, slotTime, label] = params;
      const exists = slots.find((s) => s.slot_date === slotDate && s.slot_time === slotTime);
      if (!exists) {
        slots.push({
          id: nextSlotId++,
          slot_date: slotDate,
          slot_time: slotTime,
          label,
          service_type: null,
          status: 'available',
          booking_id: null
        });
      }
      return { rows: [] };
    }

    // speaking_slots UPDATE
    if (q.includes('UPDATE speaking_slots')) {
      if (q.includes("SET status = 'booked', booking_id = $1")) {
        const [bookingId, slotId] = params;
        const found = slots.find((s) => s.id === slotId);
        if (found) {
          found.status = 'booked';
          found.booking_id = bookingId;
        }
        return { rows: [] };
      }
      if (q.includes("SET status = 'blocked'")) {
        const found = slots.find((s) => s.id === params[0]);
        if (found) found.status = 'blocked';
        return { rows: [] };
      }
      if (q.includes("SET status = 'available'")) {
        const found = slots.find((s) => s.id === params[0]);
        if (found) found.status = 'available';
        return { rows: [] };
      }
      if (q.includes('SET status = $1, booking_id = NULL')) {
        const [targetStatus, slotId] = params;
        const found = slots.find((s) => s.id === slotId);
        if (found) {
          found.status = targetStatus;
          found.booking_id = null;
        }
        return { rows: [] };
      }
    }

    // bookings SELECT
    if (q.includes('FROM bookings')) {
      if (q.includes('WHERE idempotency_key = $1')) {
        const b = bookings.find((x) => x.idempotency_key === params[0]);
        return { rows: b ? [b] : [] };
      }
      if (q.includes('WHERE reference_code = $1')) {
        const b = bookings.find((x) => x.reference_code === params[0]);
        return { rows: b ? [b] : [] };
      }
      if (q.includes('event_date >= $1::date AND event_date <= $2::date')) {
        const [start, end] = params;
        return {
          rows: bookings.filter((b) => b.event_date >= start && b.event_date <= end && b.status !== 'cancelled')
        };
      }
      if (q.includes("created_at > NOW() - INTERVAL '10 minutes'")) {
        return { rows: [] };
      }
      return { rows: [...bookings] };
    }

    // bookings INSERT
    if (q.includes('INSERT INTO bookings')) {
      const [
        reference_code,
        service_type,
        event_date,
        preferred_slot,
        event_format,
        audience_size,
        organizer_name,
        email,
        phone,
        organization,
        city,
        theme_notes,
        idempotency_key
      ] = params;
      const row = {
        id: nextBookingId++,
        reference_code,
        service_type,
        event_date,
        preferred_slot,
        event_format,
        audience_size,
        organizer_name,
        email,
        phone,
        organization,
        city,
        theme_notes,
        status: 'confirmed',
        idempotency_key,
        created_at: new Date().toISOString()
      };
      bookings.push(row);
      return { rows: [row] };
    }

    // bookings UPDATE cancel
    if (q.includes("UPDATE bookings") && q.includes("SET status = 'cancelled'")) {
      const b = bookings.find((x) => x.id === params[0]);
      if (b) b.status = 'cancelled';
      return { rows: b ? [b] : [] };
    }

    // availability_audit_logs
    if (q.includes('INSERT INTO availability_audit_logs')) {
      const [actionType, startDate, endDate, reason, changedBy, affectedCount, affectedRefsJson] = params;
      const entry = {
        id: nextAuditId++,
        action_type: actionType,
        start_date: startDate,
        end_date: endDate,
        reason,
        changed_by: changedBy,
        changed_at: new Date().toISOString(),
        affected_bookings_count: affectedCount,
        affected_booking_refs: JSON.parse(affectedRefsJson || '[]')
      };
      auditLogs.unshift(entry);
      return { rows: [entry] };
    }

    if (q.includes('FROM availability_audit_logs')) {
      return { rows: [...auditLogs] };
    }

    return { rows: [] };
  };

  const pool = {
    query: runQuery,
    connect: async () => ({
      query: runQuery,
      release: () => {}
    })
  };
  setMockDbPool(pool);
  return { slots, bookings, blocks, auditLogs };
}

function withAdminEnv(envOverrides, fn) {
  return async (t) => {
    const prev = {
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      ADMIN_PIN: process.env.ADMIN_PIN,
      ADMIN_AUTH_SECRET: process.env.ADMIN_AUTH_SECRET,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY
    };
    Object.entries(envOverrides).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
    try {
      await fn(t);
    } finally {
      Object.entries(prev).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      });
      resetMockDbPool();
      resetAssistantSessions();
      resetAvailabilityVersionForTests();
    }
  };
}

test('Calendar color logic matches Green/Yellow/Red precedence, partial bookings, blocked cancellation guard, and failed lookup errors', async () => {
  const todayIso = formatDateIso(getNowIST());
  const dGreenFull = addDaysToIso(todayIso, 2);
  const dGreenPartial = addDaysToIso(todayIso, 3);
  const dYellowPartialBlocked = addDaysToIso(todayIso, 4);
  const dYellowManualEmpty = addDaysToIso(todayIso, 5);
  const dRedBooked = addDaysToIso(todayIso, 6);
  const dUnpublished = addDaysToIso(todayIso, 7);

  try {
    createAdminAndCalendarMockDb({
      initialSlots: [
        { id: 1, slot_date: dGreenFull, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'available' },
        { id: 2, slot_date: dGreenFull, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' },
        { id: 3, slot_date: dGreenPartial, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'booked', booking_id: 10 },
        { id: 4, slot_date: dGreenPartial, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' },
        { id: 5, slot_date: dYellowPartialBlocked, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'booked', booking_id: 11 },
        { id: 6, slot_date: dYellowPartialBlocked, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' },
        { id: 7, slot_date: dRedBooked, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'booked', booking_id: 12 },
        { id: 8, slot_date: dRedBooked, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'booked', booking_id: 13 }
      ],
      initialBookings: [
        { id: 11, reference_code: 'INSP-2026-PART1', event_date: dYellowPartialBlocked, preferred_slot: 'First Slot', status: 'confirmed' }
      ],
      initialBlocks: [
        { block_date: dYellowPartialBlocked, is_blocked: true, reason: 'Evening capacity held by admin', changed_by: 'admin@inspireup.com' },
        { block_date: dYellowManualEmpty, is_blocked: true, reason: 'Public Holiday', changed_by: 'admin@inspireup.com' },
        // Precedence test: fully booked date remains Red even if a manual block flag exists
        { block_date: dRedBooked, is_blocked: true, reason: 'Admin block on already full day', changed_by: 'admin@inspireup.com' }
      ]
    });

    const server = app.listen(0);
    const port = server.address().port;

    try {
      const rangeRes = await fetch(`http://localhost:${port}/api/availability?startDate=${todayIso}&endDate=${addDaysToIso(todayIso, 10)}`);
      assert.equal(rangeRes.status, 200);
      const data = await rangeRes.json();

      // Green: fully open & partially open (without block)
      assert.equal(data.days[dGreenFull].calendarColor, 'green');
      assert.equal(data.days[dGreenFull].colorLabel, 'Available');
      assert.equal(data.days[dGreenFull].availableSlots.length, 2);

      assert.equal(data.days[dGreenPartial].calendarColor, 'green');
      assert.equal(data.days[dGreenPartial].dayState, 'available_partial');
      assert.equal(data.days[dGreenPartial].availableSlots.length, 1);
      assert.equal(data.days[dGreenPartial].availableSlots[0].label, 'Second Slot');

      // Yellow: partially booked + remaining blocked, manually blocked empty, and unpublished empty
      assert.equal(data.days[dYellowPartialBlocked].calendarColor, 'yellow');
      assert.equal(data.days[dYellowPartialBlocked].colorLabel, 'Unavailable');
      assert.equal(data.days[dYellowPartialBlocked].bookable, false);
      assert.equal(data.days[dYellowPartialBlocked].availableSlots.length, 0);

      assert.equal(data.days[dYellowManualEmpty].calendarColor, 'yellow');
      assert.ok(data.days[dYellowManualEmpty].statusReason.includes('Public Holiday'));

      assert.equal(data.days[dUnpublished].calendarColor, 'yellow');

      // Red precedence: fully booked ALWAYS stays red
      assert.equal(data.days[dRedBooked].calendarColor, 'red');
      assert.equal(data.days[dRedBooked].colorLabel, 'Booked');
      assert.equal(data.days[dRedBooked].bookable, false);

      // Direct booking submission to manually blocked Yellow date MUST fail cleanly with 409
      const blockedBookRes = await fetch(`http://localhost:${port}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceType: 'Corporate Workshops',
          eventDate: dYellowPartialBlocked,
          preferredSlot: 'Second Slot',
          eventFormat: 'In-Person Address',
          audienceSize: '100 - 500 Attendees',
          organizerName: 'Blocked Day Tester',
          email: 'blocked@example.com',
          phone: '9876543210',
          organization: 'Test Org',
          city: 'Madurai'
        })
      });
      assert.equal(blockedBookRes.status, 409);
      const blockedBookData = await blockedBookRes.json();
      assert.equal(blockedBookData.code, 'DATE_MANUALLY_BLOCKED');

      // Cancelling the existing booking on a manually blocked date MUST NOT reopen that blocked date!
      const cancelRes = await cancelBookingWithManualBlockGuard('INSP-2026-PART1', { reason: 'Customer withdrew', actor: 'desk' });
      assert.equal(cancelRes.success, true);
      assert.equal(cancelRes.manuallyBlockedPreserved, true);
      assert.equal(cancelRes.releasedSlotStatus, 'blocked');

      const postCancelRes = await fetch(`http://localhost:${port}/api/availability?date=${dYellowPartialBlocked}`);
      const postCancelData = await postCancelRes.json();
      assert.equal(postCancelData.calendarColor, 'yellow');
      assert.equal(postCancelData.bookable, false);
      assert.equal(postCancelData.daySummary.availableSlots.length, 0);

      // Failed availability check returns 503 lookupFailed and NEVER masquerades as unavailable/booked
      createAdminAndCalendarMockDb({ simulateFailure: true });
      const failRes = await fetch(`http://localhost:${port}/api/availability?month=${todayIso.slice(0, 7)}`);
      assert.equal(failRes.status, 503);
      const failData = await failRes.json();
      assert.equal(failData.success, false);
      assert.equal(failData.lookupFailed, true);

      // Pure unit check on summarizeDaySlots past / beyond horizon rules
      const beyondIso = addDaysToIso(todayIso, MAX_BOOKING_HORIZON_DAYS + 5);
      const beyondSummary = summarizeDaySlots(beyondIso, [{ id: 99, slot_date: beyondIso, slot_time: '10:00 AM', status: 'available' }]);
      assert.equal(beyondSummary.calendarColor, 'yellow');
      assert.equal(beyondSummary.bookable, false);
    } finally {
      server.close();
    }
  } finally {
    resetMockDbPool();
    resetAvailabilityVersionForTests();
  }
});

test(
  'Server-side admin authentication enforces fail-closed security, range overrides preserve bookings, and audit log tracks who & when',
  withAdminEnv(
    {
      ADMIN_EMAIL: 'admin@inspireup.com',
      ADMIN_PASSWORD: 'TestStrongPassword#2026',
      ADMIN_PIN: '654321',
      ADMIN_AUTH_SECRET: '0123456789abcdef0123456789abcdef'
    },
    async () => {
      const todayIso = formatDateIso(getNowIST());
      const d1Partial = addDaysToIso(todayIso, 3);
      const d2Empty = addDaysToIso(todayIso, 4);
      const d3Full = addDaysToIso(todayIso, 5);

      const db = createAdminAndCalendarMockDb({
        initialSlots: [
          { id: 1, slot_date: d1Partial, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'booked', booking_id: 101 },
          { id: 2, slot_date: d1Partial, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' },
          { id: 3, slot_date: d3Full, slot_time: '10:00 AM - 01:00 PM', label: 'First Slot', status: 'booked', booking_id: 102 },
          { id: 4, slot_date: d3Full, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'booked', booking_id: 103 }
        ],
        initialBookings: [
          { id: 101, reference_code: 'INSP-2026-KEEP1', event_date: d1Partial, preferred_slot: 'First Slot', organization: 'Keep Org 1' },
          { id: 102, reference_code: 'INSP-2026-KEEP2', event_date: d3Full, preferred_slot: 'First Slot', organization: 'Keep Org 2' },
          { id: 103, reference_code: 'INSP-2026-KEEP3', event_date: d3Full, preferred_slot: 'Second Slot', organization: 'Keep Org 3' }
        ]
      });

      const server = app.listen(0);
      const port = server.address().port;

      try {
        // 1. Unauthenticated / forged / bad credentials rejected
        const unauthRes = await fetch(`http://localhost:${port}/api/admin/availability?startDate=${d1Partial}&endDate=${d3Full}`);
        assert.equal(unauthRes.status, 401);

        const forgedUpdateRes = await fetch(`http://localhost:${port}/api/admin/availability`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer SEC-ADM-FORGED123'
          },
          body: JSON.stringify({ startDate: d2Empty, status: 'unavailable' })
        });
        assert.equal(forgedUpdateRes.status, 403);

        const wrongLoginRes = await fetch(`http://localhost:${port}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@inspireup.com', password: 'TestStrongPassword#2026', pin: '000000' })
        });
        assert.equal(wrongLoginRes.status, 401);

        // 2. Valid admin login returns HMAC bearer token
        const loginRes = await fetch(`http://localhost:${port}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@inspireup.com', password: 'TestStrongPassword#2026', pin: '654321' })
        });
        assert.equal(loginRes.status, 200);
        const loginData = await loginRes.json();
        assert.equal(loginData.success, true);
        assert.ok(loginData.token);

        // 3. Mark range [d1Partial .. d3Full] Unavailable with reason
        const markUnavailRes = await fetch(`http://localhost:${port}/api/admin/availability`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${loginData.token}`
          },
          body: JSON.stringify({
            startDate: d1Partial,
            endDate: d3Full,
            status: 'unavailable',
            reason: 'MVR Executive Tour Break'
          })
        });
        assert.equal(markUnavailRes.status, 200);
        const unavailData = await markUnavailRes.json();
        assert.equal(unavailData.changedBy, 'admin@inspireup.com');
        assert.ok(unavailData.changedAt);
        assert.equal(unavailData.existingBookingsPreserved, true);
        assert.equal(unavailData.affectedBookings.length, 3);
        assert.equal(db.bookings.length, 3);
        assert.ok(db.bookings.every((b) => b.status === 'confirmed'));

        // Verify d1Partial -> Yellow, d2Empty -> Yellow, d3Full -> STILL Red!
        assert.equal(unavailData.days[d1Partial].calendarColor, 'yellow');
        assert.equal(unavailData.days[d2Empty].calendarColor, 'yellow');
        assert.equal(unavailData.days[d3Full].calendarColor, 'red');

        // 4. Mark range [d1Partial .. d3Full] Available again
        const markAvailRes = await fetch(`http://localhost:${port}/api/admin/availability`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${loginData.token}`
          },
          body: JSON.stringify({
            startDate: d1Partial,
            endDate: d3Full,
            status: 'available',
            reason: 'Dates re-opened for bookings'
          })
        });
        assert.equal(markAvailRes.status, 200);
        const availData = await markAvailRes.json();

        // d1Partial keeps booked slot #1 booked & opens slot #2 -> Green (1 left)
        assert.equal(availData.days[d1Partial].calendarColor, 'green');
        assert.equal(availData.days[d1Partial].bookedCount, 1);
        assert.equal(availData.days[d1Partial].availableSlots.length, 1);
        assert.equal(db.slots.find((s) => s.id === 1).status, 'booked');

        // d2Empty gets standard slots -> Green
        assert.equal(availData.days[d2Empty].calendarColor, 'green');
        assert.equal(availData.days[d2Empty].availableSlots.length, 2);

        // d3Full had ALL slots booked -> NEVER converts booked slots to free -> stays Red!
        assert.equal(availData.days[d3Full].calendarColor, 'red');
        assert.equal(availData.days[d3Full].bookedCount, 2);
        assert.equal(availData.days[d3Full].availableSlots.length, 0);

        // Audit logs recorded both actions
        assert.equal(db.auditLogs.length, 2);
        assert.equal(db.auditLogs[0].action_type, 'available');
        assert.equal(db.auditLogs[1].action_type, 'unavailable');
        assert.equal(db.auditLogs[1].changed_by, 'admin@inspireup.com');
      } finally {
        server.close();
      }
    }
  )
);

test(
  'Real-time SSE stream, assistant live revalidation, and pre-selected slot invalidation update immediately on admin changes',
  withAdminEnv(
    {
      ADMIN_EMAIL: 'admin@inspireup.com',
      ADMIN_PASSWORD: 'SyncPassword#2026',
      ADMIN_PIN: undefined,
      ADMIN_AUTH_SECRET: 'fedcba9876543210fedcba9876543210',
      GEMINI_API_KEY: undefined
    },
    async () => {
      const todayIso = formatDateIso(getNowIST());
      const dOpenTarget = addDaysToIso(todayIso, 3);
      const dFallbackGreen = addDaysToIso(todayIso, 4);

      const db = createAdminAndCalendarMockDb({
        initialSlots: [
          { id: 1, slot_date: dOpenTarget, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' },
          { id: 2, slot_date: dFallbackGreen, slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot', status: 'available' }
        ]
      });

      const server = app.listen(0);
      const port = server.address().port;

      try {
        // 1. Open SSE stream and capture live broadcast events
        const sseEvents = [];
        const sseAbort = new AbortController();
        const ssePromise = new Promise((resolve) => {
          const req = http.get(`http://localhost:${port}/api/availability/stream`, (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              sseEvents.push(chunk);
              if (sseEvents.join('').includes('event: availability-updated')) {
                req.destroy();
                resolve();
              }
            });
          });
          sseAbort.signal.addEventListener('abort', () => {
            req.destroy();
            resolve();
          });
        });

        // Wait briefly for SSE 'connected' handshake
        await new Promise((r) => setTimeout(r, 80));

        // 2. Visitor checks availability and pre-selects dOpenTarget via assistant
        const checkRes = await fetch(`http://localhost:${port}/api/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `${dOpenTarget} evening slot available-ஆ?`,
            language: 'en-US'
          })
        });
        const checkData = await checkRes.json();
        assert.equal(checkData.intent, 'availability');
        assert.equal(checkData.action?.available, true);
        const conversationId = checkData.conversationId;

        // 3. Admin authenticates and marks dOpenTarget Unavailable BEFORE visitor proceeds!
        const loginRes = await fetch(`http://localhost:${port}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@inspireup.com', password: 'SyncPassword#2026' })
        });
        const { token } = await loginRes.json();

        const adminBlockRes = await fetch(`http://localhost:${port}/api/admin/availability`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            startDate: dOpenTarget,
            endDate: dOpenTarget,
            status: 'unavailable',
            reason: 'Emergency schedule lock'
          })
        });
        assert.equal(adminBlockRes.status, 200);

        await Promise.race([ssePromise, new Promise((r) => setTimeout(r, 1000))]);
        sseAbort.abort();
        assert.ok(sseEvents.join('').includes('event: connected'));
        assert.ok(sseEvents.join('').includes('event: availability-updated'));

        // 4. Visitor next turn asks "Book that available slot." — assistant MUST revalidate live DB, reject dOpenTarget, and suggest dFallbackGreen
        const followUpRes = await fetch(`http://localhost:${port}/api/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            message: 'Book that available slot.',
            language: 'en-US'
          })
        });
        const followUpData = await followUpRes.json();
        assert.equal(db.bookings.length, 0);
        assert.equal(followUpData.bookingDraft?.slotAvailable, false);
        assert.ok(followUpData.reply.text.includes(dFallbackGreen));
      } finally {
        server.close();
      }
    }
  )
);

