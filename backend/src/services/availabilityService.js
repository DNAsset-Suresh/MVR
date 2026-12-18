import { getPool, isDbConfigured, verifySchema } from '../config/db.js';
import {
  addDaysToIso,
  diffIsoDays,
  formatDateIso,
  getNowIST,
  MAX_BOOKING_HORIZON_DAYS
} from './dateParserService.js';
import { normalizeServiceType } from './serviceCatalog.js';

async function loadManualBlocksMap(pool, startDate = null, endDate = null) {
  const blocksMap = new Map();
  if (!pool) return blocksMap;

  try {
    let query;
    let params;
    if (startDate && endDate) {
      query = `
        SELECT block_date::text AS block_date, is_blocked, reason, changed_by, changed_at::text AS changed_at
        FROM availability_blocks
        WHERE block_date >= $1::date AND block_date <= $2::date;
      `;
      params = [startDate, endDate];
    } else if (startDate) {
      query = `
        SELECT block_date::text AS block_date, is_blocked, reason, changed_by, changed_at::text AS changed_at
        FROM availability_blocks
        WHERE block_date = $1::date;
      `;
      params = [startDate];
    } else {
      query = `
        SELECT block_date::text AS block_date, is_blocked, reason, changed_by, changed_at::text AS changed_at
        FROM availability_blocks
        WHERE block_date >= CURRENT_DATE AND is_blocked = TRUE;
      `;
      params = [];
    }

    const res = await pool.query(query, params);
    for (const row of res?.rows || []) {
      const iso = row?.block_date ? String(row.block_date).split('T')[0] : null;
      if (!iso) continue;
      blocksMap.set(iso, {
        block_date: iso,
        isBlocked: Boolean(row.is_blocked),
        reason: row.reason || null,
        changedBy: row.changed_by || null,
        changedAt: row.changed_at || null
      });
    }
  } catch (err) {
    // Gracefully skip if schema 003 hasn't been applied in an older environment
    if (err?.code !== '42P01' && !/availability_blocks/i.test(String(err?.message || ''))) {
      throw err;
    }
  }

  return blocksMap;
}

function applyManualBlockToSlotRow(row, manualBlock) {
  if (!manualBlock?.isBlocked) return row;
  if (String(row.status).toLowerCase() === 'booked') return row;
  return { ...row, status: 'blocked' };
}

async function ensureAvailabilityDbReady() {
  if (!isDbConfigured()) {
    return {
      ready: false,
      response: {
        success: true,
        dbConnected: false,
        availabilityVerified: false,
        available: false,
        slots: [],
        message: 'Live schedule database is not configured (PostgreSQL PGPASSWORD is missing). Availability cannot be verified until connected.'
      }
    };
  }

  const pool = getPool();
  const schemaStatus = await verifySchema();
  if (!schemaStatus.verified) {
    return {
      ready: false,
      response: {
        success: true,
        dbConnected: true,
        availabilityVerified: false,
        available: false,
        slots: [],
        message: schemaStatus.error || 'Database tables are missing. Run `npm run migrate` first.'
      }
    };
  }

  return { ready: true, pool };
}

/**
 * Retrieves verified keynote speaking availability from PostgreSQL.
 * Strictly uses parameterized queries and never invents fake slots.
 *
 * @param {string} [targetDate] - Optional target date in YYYY-MM-DD format
 * @returns {Promise<object>}
 */
export async function getVerifiedAvailability(targetDate = null) {
  // 1. Validate date format if specified
  if (targetDate) {
    if (typeof targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate.trim())) {
      return {
        success: false,
        error: 'Invalid date format. Expected YYYY-MM-DD.'
      };
    }

    const parsedDate = new Date(targetDate);
    if (isNaN(parsedDate.getTime())) {
      return {
        success: false,
        error: 'Invalid calendar date specified.'
      };
    }
  }

  // 2. Check if database credentials exist
  if (!isDbConfigured()) {
    return {
      success: true,
      dbConnected: false,
      availabilityVerified: false,
      message: 'Speaking calendar is in preview mode. Live slot verification requires PostgreSQL configuration in backend environment (see .env.example).',
      targetDate: targetDate || null,
      slots: []
    };
  }

  const pool = getPool();

  // 3. Verify that the required speaking_slots schema table exists
  const schemaStatus = await verifySchema(pool);
  if (!schemaStatus.verified || !schemaStatus.existingTables.includes('speaking_slots')) {
    return {
      success: true,
      dbConnected: true,
      availabilityVerified: false,
      message: 'PostgreSQL connection detected, but speaking_slots table has not been migrated yet. Please run migration script upon approval.',
      targetDate: targetDate || null,
      slots: []
    };
  }

  // 4. Parameterized query for actual database records
  try {
    let query;
    let params;

    if (targetDate) {
      query = `
        SELECT id, slot_date::text AS slot_date, slot_time, label, service_type, status
        FROM speaking_slots
        WHERE slot_date = $1::date
        ORDER BY slot_time ASC;
      `;
      params = [targetDate.trim()];
    } else {
      query = `
        SELECT id, slot_date::text AS slot_date, slot_time, label, service_type, status
        FROM speaking_slots
        WHERE slot_date >= CURRENT_DATE
        ORDER BY slot_date ASC, slot_time ASC
        LIMIT 50;
      `;
      params = [];
    }

    const res = await pool.query(query, params);
    const manualBlocksMap = await loadManualBlocksMap(pool, targetDate ? targetDate.trim() : null, targetDate ? targetDate.trim() : null);

    const sanitizedSlots = (res.rows || []).map((raw) => {
      const clean = sanitizePublicSlot(raw);
      const mb = clean.slot_date ? manualBlocksMap.get(clean.slot_date) : null;
      return applyManualBlockToSlotRow(clean, mb);
    });

    let daySummary = null;
    if (targetDate) {
      const targetIso = targetDate.trim();
      const targetBlock = manualBlocksMap.get(targetIso) || null;
      daySummary = summarizeDaySlots(targetIso, sanitizedSlots, { manualBlock: targetBlock });
    }

    return {
      success: true,
      dbConnected: true,
      availabilityVerified: true,
      count: sanitizedSlots.length,
      slots: sanitizedSlots,
      targetDate: targetDate || null,
      ...(daySummary
        ? {
            daySummary,
            calendarColor: daySummary.calendarColor,
            colorLabel: daySummary.colorLabel,
            statusReason: daySummary.statusReason,
            manualBlock: daySummary.manualBlock,
            bookable: daySummary.bookable
          }
        : {}),
      retrievedAt: new Date().toISOString()
    };
  } catch (err) {
    console.error('[Availability Query Error]:', err.message);
    return {
      success: false,
      dbConnected: true,
      availabilityVerified: false,
      lookupFailed: true,
      error: 'An internal error occurred while querying availability records from the database.'
    };
  }
}

function getSlotPeriod(slotText) {
  if (!slotText || typeof slotText !== 'string') return null;
  const lower = slotText.toLowerCase();
  if (
    lower.includes('first slot') ||
    lower.includes('morning') ||
    lower.includes('forenoon') ||
    lower.includes('காலை') ||
    /\b(8|9|10|11)(?::\d{2})?\s*am\b/.test(lower)
  ) {
    return 'morning';
  }
  if (
    lower.includes('second slot') ||
    lower.includes('afternoon') ||
    lower.includes('evening') ||
    lower.includes('night') ||
    lower.includes('மதியம்') ||
    lower.includes('மாலை') ||
    /\b(12|1|2|3|4|5|6|7|8|9)(?::\d{2})?\s*pm\b/.test(lower)
  ) {
    return 'evening';
  }
  return null;
}

/**
 * Checks whether a requested slot label/time matches a database speaking_slots row.
 */
export function isSlotMatchingRow(requestedSlot, row) {
  if (!requestedSlot || !row) return false;
  const reqLower = String(requestedSlot).trim().toLowerCase();
  const slotTimeLower = String(row.slot_time || '').trim().toLowerCase();
  const labelLower = String(row.label || '').trim().toLowerCase();

  if (reqLower === slotTimeLower || (labelLower && reqLower === labelLower)) {
    return true;
  }

  const reqPeriod = getSlotPeriod(reqLower);
  if (!reqPeriod) return false;
  const rowPeriod = getSlotPeriod(`${row.slot_time || ''} ${row.label || ''}`);
  return reqPeriod === rowPeriod;
}

/**
 * Resolves a requested slot against actual DB rows for a given date.
 */
export function evaluateDateSlots(slots = [], requestedSlot = null) {
  const safeSlots = Array.isArray(slots) ? slots : [];
  const availableSlots = safeSlots.filter((s) => s.status === 'available');

  if (!requestedSlot) {
    return {
      hasPublishedSlots: safeSlots.length > 0,
      hasAvailableSlots: availableSlots.length > 0,
      requestedSlotAvailable: availableSlots.length > 0,
      matchedRow: availableSlots[0] || null,
      availableSlots,
      allSlots: safeSlots
    };
  }

  const matchingRows = safeSlots.filter((s) => isSlotMatchingRow(requestedSlot, s));
  const availableMatch = matchingRows.find((s) => s.status === 'available') || null;
  const unavailableMatch = !availableMatch && matchingRows.length > 0 ? matchingRows[0] : null;

  return {
    hasPublishedSlots: safeSlots.length > 0,
    hasAvailableSlots: availableSlots.length > 0,
    requestedSlotAvailable: Boolean(availableMatch),
    matchedRow: availableMatch || unavailableMatch || null,
    matchedStatus: availableMatch ? 'available' : (unavailableMatch ? unavailableMatch.status : (safeSlots.length === 0 ? 'empty' : 'unknown')),
    availableSlots,
    allSlots: safeSlots
  };
}

/**
 * Finds real alternative available slots from PostgreSQL (same date + upcoming dates).
 * Never fabricates slots when the database is unconfigured or empty.
 */
export async function findAlternativeAvailability({ requestedDate = null, preferredSlot = null, limit = 5 } = {}) {
  const sameDateAlternatives = [];
  if (requestedDate) {
    const dayRes = await getVerifiedAvailability(requestedDate);
    if (!dayRes.success) {
      return {
        success: false,
        dbConnected: Boolean(dayRes.dbConnected),
        sameDateAlternatives: [],
        upcomingAlternatives: [],
        error: dayRes.error
      };
    }
    if (!dayRes.dbConnected || !dayRes.availabilityVerified) {
      return {
        success: true,
        dbConnected: Boolean(dayRes.dbConnected),
        availabilityVerified: false,
        sameDateAlternatives: [],
        upcomingAlternatives: [],
        message: dayRes.message
      };
    }
    for (const row of dayRes.slots || []) {
      if (row.status === 'available' && (!preferredSlot || !isSlotMatchingRow(preferredSlot, row))) {
        sameDateAlternatives.push(sanitizePublicSlot(row));
      }
    }
  }

  const upcomingRes = await getVerifiedAvailability(null);
  if (!upcomingRes.success || !upcomingRes.dbConnected || !upcomingRes.availabilityVerified) {
    return {
      success: Boolean(upcomingRes.success),
      dbConnected: Boolean(upcomingRes.dbConnected),
      availabilityVerified: Boolean(upcomingRes.availabilityVerified),
      sameDateAlternatives,
      upcomingAlternatives: [],
      message: upcomingRes.message || upcomingRes.error
    };
  }

  const todayIST = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const upcomingAlternatives = [];
  for (const row of upcomingRes.slots || []) {
    const cleanRow = sanitizePublicSlot(row);
    const rowDate = cleanRow.slot_date || '';
    if (
      cleanRow.status === 'available' &&
      rowDate >= todayIST &&
      rowDate !== requestedDate
    ) {
      upcomingAlternatives.push(cleanRow);
      if (upcomingAlternatives.length >= limit) break;
    }
  }

  return {
    success: true,
    dbConnected: true,
    availabilityVerified: true,
    sameDateAlternatives,
    upcomingAlternatives
  };
}

/**
 * Strips any non-schedule fields so availability outputs never leak customer/booking PII.
 */
export function sanitizePublicSlot(row = {}) {
  return {
    id: row.id ?? null,
    slot_date: row.slot_date ? String(row.slot_date).split('T')[0] : null,
    slot_time: row.slot_time || '',
    label: row.label || '',
    service_type: row.service_type || null,
    status: row.status || 'unknown'
  };
}

export function isRowCompatibleWithService(row, serviceType = null) {
  if (!serviceType) return true;
  const rowService = row?.service_type ? String(row.service_type).trim() : '';
  if (!rowService) return true;
  const normalizedRequested = normalizeServiceType(serviceType) || String(serviceType).trim();
  const normalizedRow = normalizeServiceType(rowService) || rowService;
  return normalizedRow.toLowerCase() === normalizedRequested.toLowerCase();
}

/**
 * Evaluates all published slot rows for a single ISO calendar date against MVR business rules:
 * - Asia/Kolkata advance-booking horizon (todayIST .. +MAX_BOOKING_HORIZON_DAYS)
 * - Empty/unpublished dates are NOT automatically bookable
 * - Distinguishes full availability, partial availability, fully booked, and blocked dates
 */
export function summarizeDaySlots(
  isoDate,
  rows = [],
  { requestedSlot = null, serviceType = null, referenceDate = null, manualBlock = null } = {}
) {
  const normalizedBlock = manualBlock
    ? {
        isBlocked: Boolean(manualBlock.isBlocked ?? manualBlock.is_blocked),
        reason: manualBlock.reason || null,
        changedBy: manualBlock.changedBy || manualBlock.changed_by || null,
        changedAt: manualBlock.changedAt || manualBlock.changed_at || null
      }
    : { isBlocked: false, reason: null, changedBy: null, changedAt: null };

  const effectiveRows = (Array.isArray(rows) ? rows : []).map((r) => applyManualBlockToSlotRow(sanitizePublicSlot(r), normalizedBlock));
  const todayIST = formatDateIso(getNowIST(referenceDate));
  const horizonDiff = isoDate ? diffIsoDays(todayIST, isoDate) : null;
  const isPast = horizonDiff !== null && horizonDiff < 0;
  const isBeyondHorizon = horizonDiff !== null && horizonDiff > MAX_BOOKING_HORIZON_DAYS;
  const withinBookingHorizon = Boolean(isoDate) && !isPast && !isBeyondHorizon;

  const bookedSlots = effectiveRows.filter((r) => String(r.status).toLowerCase() === 'booked');
  const blockedSlots = effectiveRows.filter((r) => {
    const st = String(r.status).toLowerCase();
    return st !== 'available' && st !== 'booked';
  });

  const compatibleOpen = withinBookingHorizon && !normalizedBlock.isBlocked
    ? effectiveRows.filter((r) => String(r.status).toLowerCase() === 'available' && isRowCompatibleWithService(r, serviceType))
    : [];

  let dayState = 'unpublished';
  let calendarColor = 'yellow';
  let colorLabel = 'Unavailable';
  let statusReason = 'No speaking slots are currently open for booking on this date.';

  if (isPast) {
    dayState = 'past';
    calendarColor = 'past';
    colorLabel = 'Past';
    statusReason = 'This date has already passed.';
  } else if (bookedSlots.length > 0 && blockedSlots.length === 0 && compatibleOpen.length === 0) {
    // Precedence: Fully booked dates ALWAYS remain red (even if an admin manually toggled blocks).
    dayState = 'booked';
    calendarColor = 'red';
    colorLabel = 'Booked';
    statusReason = 'All published speaking slots on this date are booked.';
  } else if (normalizedBlock.isBlocked) {
    dayState = bookedSlots.length > 0 ? 'blocked_with_bookings' : 'blocked';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = normalizedBlock.reason
      ? `Unavailable: ${normalizedBlock.reason}`
      : 'This date has been marked Unavailable by the scheduling desk.';
  } else if (isBeyondHorizon) {
    dayState = 'beyond_horizon';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = `Dates beyond the ${MAX_BOOKING_HORIZON_DAYS}-day advance booking window are not open.`;
  } else if (effectiveRows.length === 0) {
    dayState = 'unpublished';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = 'No slots are published on this date.';
  } else if (compatibleOpen.length > 0) {
    dayState = (bookedSlots.length > 0 || blockedSlots.length > 0) ? 'available_partial' : 'available_full';
    calendarColor = 'green';
    colorLabel = 'Available';
    statusReason = bookedSlots.length > 0
      ? `${compatibleOpen.length} open slot${compatibleOpen.length > 1 ? 's' : ''} remaining (${bookedSlots.length} already booked).`
      : `${compatibleOpen.length} slot${compatibleOpen.length > 1 ? 's' : ''} available for booking.`;
  } else if (blockedSlots.length > 0 && bookedSlots.length === 0) {
    dayState = 'blocked';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = 'All slots on this date are currently closed or blocked.';
  } else if (bookedSlots.length > 0) {
    dayState = 'unavailable_mixed';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = 'Remaining slots on this partially booked date are unavailable or blocked.';
  } else {
    dayState = 'service_unavailable';
    calendarColor = 'yellow';
    colorLabel = 'Unavailable';
    statusReason = 'No slots matching the selected service are available on this date.';
  }

  const slotEval = requestedSlot
    ? evaluateDateSlots(
        effectiveRows.map((r) => (
          r.status === 'available' && !compatibleOpen.includes(r)
            ? { ...r, status: 'unavailable' }
            : r
        )),
        requestedSlot
      )
    : {
        hasPublishedSlots: effectiveRows.length > 0,
        hasAvailableSlots: compatibleOpen.length > 0,
        requestedSlotAvailable: compatibleOpen.length > 0,
        matchedRow: compatibleOpen[0] || null,
        availableSlots: compatibleOpen
      };

  const bookable = withinBookingHorizon && !normalizedBlock.isBlocked && (requestedSlot ? slotEval.requestedSlotAvailable : compatibleOpen.length > 0);

  return {
    date: isoDate,
    withinBookingHorizon,
    isPast,
    isBeyondHorizon,
    dayState,
    calendarColor,
    colorLabel,
    statusReason,
    manualBlock: normalizedBlock,
    bookable,
    isEmptyUnpublished: effectiveRows.length === 0,
    isCompletelyFree: dayState === 'available_full',
    isPartiallyAvailable: dayState === 'available_partial',
    totalPublishedSlots: effectiveRows.length,
    slots: effectiveRows,
    availableSlots: compatibleOpen,
    bookedCount: bookedSlots.length,
    blockedCount: blockedSlots.length,
    requestedSlotAvailable: Boolean(!normalizedBlock.isBlocked && (requestedSlot ? slotEval.requestedSlotAvailable : compatibleOpen.length > 0)),
    matchedRow: !normalizedBlock.isBlocked ? (slotEval.matchedRow || null) : null,
    otherSameDateAvailable: requestedSlot
      ? compatibleOpen.filter((r) => !isSlotMatchingRow(requestedSlot, r))
      : compatibleOpen
  };
}

export function parseMonthDateRange(monthParam) {
  if (!monthParam || typeof monthParam !== 'string' || !/^\d{4}-\d{2}$/.test(monthParam.trim())) {
    return null;
  }
  const [yStr, mStr] = monthParam.trim().split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    month: `${yStr}-${mStr}`,
    startDate: `${yStr}-${mStr}-01`,
    endDate: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`
  };
}

function buildCalendarDaysMap({
  rawStart,
  rawEnd,
  groupedByDate,
  manualBlocksMap,
  preferredSlot = null,
  serviceType = null,
  referenceDate = null
}) {
  const days = {};
  const spanDays = diffIsoDays(rawStart, rawEnd);
  if (spanDays === null || spanDays < 0 || spanDays > 62) {
    return days;
  }
  for (let i = 0; i <= spanDays; i += 1) {
    const isoDate = addDaysToIso(rawStart, i);
    const dayRows = groupedByDate.get(isoDate) || [];
    const manualBlock = manualBlocksMap.get(isoDate) || null;
    days[isoDate] = summarizeDaySlots(isoDate, dayRows, {
      requestedSlot: preferredSlot,
      serviceType,
      referenceDate,
      manualBlock
    });
  }
  return days;
}

/**
 * Live parameterized DB lookup across a date range [startDate, endDate] in Asia/Kolkata timezone.
 * Reads directly from PostgreSQL speaking_slots + availability_blocks with zero caching and zero customer PII.
 */
export async function getAvailabilityByRange({
  startDate = null,
  endDate = null,
  preferredSlot = null,
  serviceType = null,
  referenceDate = null,
  includeCalendarDays = false
} = {}) {
  const readiness = await ensureAvailabilityDbReady();
  if (!readiness.ready) {
    return readiness.response;
  }

  const todayIST = formatDateIso(getNowIST(referenceDate));
  const maxHorizonIso = addDaysToIso(todayIST, MAX_BOOKING_HORIZON_DAYS);

  const rawStart = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : todayIST;
  const rawEnd = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : maxHorizonIso;
  const shouldBuildDays = Boolean(includeCalendarDays) || (Boolean(startDate && endDate) && (diffIsoDays(rawStart, rawEnd) ?? 999) <= 62);

  if (rawEnd < todayIST) {
    let pastDays = {};
    if (shouldBuildDays) {
      try {
        const pastSlotRes = await readiness.pool.query(
          `SELECT id, slot_date::text AS slot_date, slot_time, label, service_type, status
           FROM speaking_slots
           WHERE slot_date >= $1::date AND slot_date <= $2::date
           ORDER BY slot_date ASC, slot_time ASC;`,
          [rawStart, rawEnd]
        );
        const pastBlocks = await loadManualBlocksMap(readiness.pool, rawStart, rawEnd);
        const pastGrouped = new Map();
        for (const r of pastSlotRes.rows || []) {
          const clean = sanitizePublicSlot(r);
          if (!clean.slot_date) continue;
          if (!pastGrouped.has(clean.slot_date)) pastGrouped.set(clean.slot_date, []);
          pastGrouped.get(clean.slot_date).push(clean);
        }
        pastDays = buildCalendarDaysMap({
          rawStart,
          rawEnd,
          groupedByDate: pastGrouped,
          manualBlocksMap: pastBlocks,
          preferredSlot,
          serviceType,
          referenceDate
        });
      } catch (err) {
        console.error('[Availability Service] Past calendar range lookup failed:', err.message);
        return {
          success: false,
          dbConnected: true,
          availabilityVerified: false,
          lookupFailed: true,
          available: false,
          searchedRange: { startDate: rawStart, endDate: rawEnd },
          error: `Failed to verify live availability schedule: ${err.message}`
        };
      }
    }

    return {
      success: true,
      dbConnected: true,
      availabilityVerified: true,
      available: false,
      searchedRange: { startDate: rawStart, endDate: rawEnd },
      entireRangePast: true,
      clampedByHorizon: false,
      availableDates: [],
      matchingDates: [],
      unavailablePublishedDates: [],
      days: pastDays,
      slots: []
    };
  }

  const effectiveStart = rawStart < todayIST ? todayIST : rawStart;
  if (diffIsoDays(todayIST, effectiveStart) > MAX_BOOKING_HORIZON_DAYS) {
    let futureDays = {};
    if (shouldBuildDays) {
      futureDays = buildCalendarDaysMap({
        rawStart,
        rawEnd,
        groupedByDate: new Map(),
        manualBlocksMap: new Map(),
        preferredSlot,
        serviceType,
        referenceDate
      });
    }
    return {
      success: true,
      dbConnected: true,
      availabilityVerified: true,
      available: false,
      searchedRange: { startDate: effectiveStart, endDate: rawEnd },
      beyondHorizon: true,
      maxBookingHorizonDays: MAX_BOOKING_HORIZON_DAYS,
      availableDates: [],
      matchingDates: [],
      unavailablePublishedDates: [],
      days: futureDays,
      slots: []
    };
  }

  const clampedByHorizon = rawEnd > maxHorizonIso;
  const effectiveEnd = clampedByHorizon ? maxHorizonIso : rawEnd;
  const queryStart = shouldBuildDays ? rawStart : effectiveStart;
  const queryEnd = shouldBuildDays ? rawEnd : effectiveEnd;

  try {
    const query = `
      SELECT id, slot_date::text AS slot_date, slot_time, label, service_type, status
      FROM speaking_slots
      WHERE slot_date >= $1::date AND slot_date <= $2::date
      ORDER BY slot_date ASC, slot_time ASC;
    `;
    const { rows } = await readiness.pool.query(query, [queryStart, queryEnd]);
    const manualBlocksMap = await loadManualBlocksMap(readiness.pool, queryStart, queryEnd);

    const groupedByDate = new Map();
    const sanitizedAll = [];
    for (const rawRow of rows || []) {
      const clean = sanitizePublicSlot(rawRow);
      if (!clean.slot_date) continue;
      const mb = manualBlocksMap.get(clean.slot_date) || null;
      const effectiveRow = applyManualBlockToSlotRow(clean, mb);
      if (effectiveRow.slot_date >= effectiveStart && effectiveRow.slot_date <= effectiveEnd) {
        sanitizedAll.push(effectiveRow);
      }
      if (!groupedByDate.has(effectiveRow.slot_date)) {
        groupedByDate.set(effectiveRow.slot_date, []);
      }
      groupedByDate.get(effectiveRow.slot_date).push(effectiveRow);
    }

    const availableDates = [];
    const matchingDates = [];
    const unavailablePublishedDates = [];

    const allKnownDates = new Set([
      ...Array.from(groupedByDate.keys()),
      ...Array.from(manualBlocksMap.keys())
    ]);

    for (const isoDate of Array.from(allKnownDates).sort((a, b) => a.localeCompare(b))) {
      if (isoDate < effectiveStart || isoDate > effectiveEnd) continue;
      const dayRows = groupedByDate.get(isoDate) || [];
      const manualBlock = manualBlocksMap.get(isoDate) || null;
      const summary = summarizeDaySlots(isoDate, dayRows, {
        requestedSlot: preferredSlot,
        serviceType,
        referenceDate,
        manualBlock
      });
      if (summary.availableSlots.length > 0) {
        availableDates.push(summary);
        if (!preferredSlot || summary.requestedSlotAvailable) {
          matchingDates.push(summary);
        }
      } else {
        unavailablePublishedDates.push({
          date: isoDate,
          dayState: summary.dayState,
          calendarColor: summary.calendarColor,
          colorLabel: summary.colorLabel,
          statusReason: summary.statusReason,
          bookedCount: summary.bookedCount,
          blockedCount: summary.blockedCount
        });
      }
    }

    const days = shouldBuildDays
      ? buildCalendarDaysMap({
          rawStart,
          rawEnd,
          groupedByDate,
          manualBlocksMap,
          preferredSlot,
          serviceType,
          referenceDate
        })
      : {};

    return {
      success: true,
      dbConnected: true,
      availabilityVerified: true,
      available: matchingDates.length > 0,
      hasAnyOpenDatesInRange: availableDates.length > 0,
      searchedRange: { startDate: effectiveStart, endDate: effectiveEnd },
      calendarRange: { startDate: rawStart, endDate: rawEnd },
      clampedByHorizon,
      maxBookingHorizonDays: MAX_BOOKING_HORIZON_DAYS,
      availableDates,
      matchingDates,
      unavailablePublishedDates,
      days,
      slots: sanitizedAll
    };
  } catch (err) {
    console.error('[Availability Service] Live range lookup failed:', err.message);
    return {
      success: false,
      dbConnected: true,
      availabilityVerified: false,
      lookupFailed: true,
      available: false,
      searchedRange: { startDate: effectiveStart, endDate: effectiveEnd },
      error: `Failed to verify live availability schedule: ${err.message}`
    };
  }
}

/**
 * Finds the earliest verified bookable date within the supported advance-booking horizon.
 */
export async function findNextAvailableDate({
  fromDate = null,
  maxDays = MAX_BOOKING_HORIZON_DAYS,
  preferredSlot = null,
  serviceType = null,
  referenceDate = null
} = {}) {
  const todayIST = formatDateIso(getNowIST(referenceDate));
  const startDate = fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) && fromDate > todayIST ? fromDate : todayIST;
  const endDate = addDaysToIso(startDate, Math.min(Math.max(Number(maxDays) || MAX_BOOKING_HORIZON_DAYS, 1), MAX_BOOKING_HORIZON_DAYS));

  const rangeRes = await getAvailabilityByRange({
    startDate,
    endDate,
    preferredSlot,
    serviceType,
    referenceDate
  });

  if (!rangeRes.success || !rangeRes.dbConnected || !rangeRes.availabilityVerified) {
    return rangeRes;
  }

  const nextMatch = (rangeRes.matchingDates && rangeRes.matchingDates[0]) || null;
  const earliestOpen = (rangeRes.availableDates && rangeRes.availableDates[0]) || null;

  return {
    ...rangeRes,
    available: Boolean(nextMatch),
    nextAvailableDate: nextMatch,
    earliestAnySlotDate: earliestOpen
  };
}
