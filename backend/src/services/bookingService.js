import { getPool, isDbConfigured, verifySchema, isUsingMockDbPool } from '../config/db.js';
import { sendBookingConfirmationEmail } from './emailService.js';
import { BOOKING_PRICING_POLICY } from './serviceCatalog.js';
import { publishAvailabilityUpdate } from './availabilityEvents.js';

/**
 * Validates booking submission fields strictly.
 *
 * @param {object} data
 * @returns {{ isValid: boolean, errors: string[] }}
 */
export function validateBookingPayload(data = {}) {
  const errors = [];
  const {
    serviceType,
    eventDate,
    preferredSlot,
    eventFormat,
    audienceSize,
    organizerName,
    email,
    phone,
    organization,
    city
  } = data;

  if (!serviceType || typeof serviceType !== 'string' || !serviceType.trim()) {
    errors.push('serviceType is required and must be a string.');
  }

  if (!eventDate || typeof eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())) {
    errors.push('eventDate is required in YYYY-MM-DD format.');
  } else {
    const trimmedDate = eventDate.trim();
    const [yStr, mStr, dStr] = trimmedDate.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const d = parseInt(dStr, 10);
    const parsed = new Date(`${trimmedDate}T00:00:00Z`);
    if (
      isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== y ||
      parsed.getUTCMonth() + 1 !== m ||
      parsed.getUTCDate() !== d
    ) {
      errors.push('eventDate must be a valid calendar date.');
    } else {
      const todayIST = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (trimmedDate < todayIST) {
        errors.push('eventDate cannot be in the past.');
      }
    }
  }

  if (!preferredSlot || typeof preferredSlot !== 'string' || !preferredSlot.trim()) {
    errors.push('preferredSlot is required.');
  }

  if (!eventFormat || typeof eventFormat !== 'string' || !eventFormat.trim()) {
    errors.push('eventFormat is required.');
  }

  if (!audienceSize || typeof audienceSize !== 'string' || !audienceSize.trim()) {
    errors.push('audienceSize is required.');
  }

  if (!organizerName || typeof organizerName !== 'string' || organizerName.trim().length < 2) {
    errors.push('organizerName must be at least 2 characters long.');
  }

  if (!email || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
    errors.push('A valid email address is required.');
  }

  if (!phone || typeof phone !== 'string' || phone.trim().length < 7) {
    errors.push('A valid phone number (at least 7 characters) is required.');
  }

  if (!organization || typeof organization !== 'string' || organization.trim().length < 2) {
    errors.push('organization must be at least 2 characters long.');
  }

  if (!city || typeof city !== 'string' || city.trim().length < 2) {
    errors.push('city must be at least 2 characters long.');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Executes a transactional booking workflow in PostgreSQL.
 * Guarantees:
 * 1. Duplicate submission protection (idempotency key & temporal deduplication).
 * 2. Slot row locking (`FOR UPDATE`) to prevent double-booking.
 * 3. Atomic `BEGIN ... COMMIT / ROLLBACK` transaction.
 * 4. Never marks a booking confirmed unless the transaction succeeds.
 *
 * @param {object} bookingData
 * @param {string} [idempotencyKey]
 * @returns {Promise<object>}
 */
export async function createBookingWithTransaction(bookingData, idempotencyKey = null) {
  // 1. Server-side Payload Validation
  const validation = validateBookingPayload(bookingData);
  if (!validation.isValid) {
    return {
      success: false,
      code: 'VALIDATION_FAILED',
      errors: validation.errors,
      error: `Validation failed: ${validation.errors.join('; ')}`
    };
  }

  // 2. Check Database Configuration & Readiness
  if (!isDbConfigured()) {
    return {
      success: false,
      code: 'DB_UNCONFIGURED',
      error: 'PostgreSQL database is not configured. Real bookings cannot be finalized without a verified database connection (see .env.example).'
    };
  }

  const pool = getPool();
  const schemaStatus = await verifySchema(pool);
  if (!schemaStatus.verified) {
    return {
      success: false,
      code: 'SCHEMA_NOT_MIGRATED',
      error: 'PostgreSQL schema is not initialized. Please run migration script (npm run db:migrate) before confirming bookings.'
    };
  }

  // 2b. Check whether manual availability_blocks table is present (outside TX to avoid 42P01 abort)
  let hasAvailabilityBlocksTable = false;
  try {
    await pool.query('SELECT block_date FROM availability_blocks LIMIT 0');
    hasAvailabilityBlocksTable = true;
  } catch {
    hasAvailabilityBlocksTable = false;
  }

  // 3. Begin Transaction
  let client;
  try {
    client = await pool.connect();
  } catch (connErr) {
    console.error('[DB Connection Error during Booking]:', connErr.message);
    return {
      success: false,
      code: 'DB_CONNECTION_ERROR',
      error: 'Database connection failed. Please try again later.'
    };
  }

  try {
    await client.query('BEGIN');

    // 4. Duplicate Submission Protection
    if (idempotencyKey && typeof idempotencyKey === 'string' && idempotencyKey.trim()) {
      // Serialize requests with the same key before checking for an existing booking.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [idempotencyKey.trim()]);
      const existingRes = await client.query(
        `SELECT id, reference_code, service_type, event_date::text AS event_date, preferred_slot, status, created_at 
         FROM bookings 
         WHERE idempotency_key = $1`,
        [idempotencyKey.trim()]
      );

      if (existingRes.rows.length > 0) {
        await client.query('ROLLBACK');
        const emailDelivery = await sendBookingConfirmationEmail(existingRes.rows[0], { isDuplicate: true });
        return {
          success: true,
          duplicate: true,
          booking: existingRes.rows[0],
          applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
          emailDelivery,
          message: 'Booking request was already processed with this idempotency key.'
        };
      }
    }

    // Temporal Duplicate Protection: Check if identical booking was submitted in last 10 minutes
    const duplicateCheckRes = await client.query(
      `SELECT id, reference_code, status 
       FROM bookings 
       WHERE email = $1 
         AND event_date = $2::date 
         AND preferred_slot = $3 
         AND created_at > NOW() - INTERVAL '10 minutes'`,
      [bookingData.email.trim().toLowerCase(), bookingData.eventDate.trim(), bookingData.preferredSlot.trim()]
    );

    if (duplicateCheckRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return {
        success: false,
        code: 'DUPLICATE_SUBMISSION',
        error: 'A duplicate booking inquiry for this date and slot was already received recently. Please allow our desk time to review.'
      };
    }

    // 5. Row-level Lock on Speaking Slot (`FOR UPDATE`) to Prevent Overlapping Bookings
    const slotRes = await client.query(
      `SELECT id, status, slot_date::text AS slot_date, slot_time 
       FROM speaking_slots 
       WHERE slot_date = $1::date AND (slot_time = $2 OR LOWER(COALESCE(label, '')) = LOWER($2)) 
       FOR UPDATE`,
      [bookingData.eventDate.trim(), bookingData.preferredSlot.trim()]
    );

    if (slotRes.rows.length === 0) {
      // Auto-provision standard speaking slots if not already generated on this future date
      await client.query(
        `INSERT INTO speaking_slots (slot_date, slot_time, label, status)
         VALUES 
           ($1::date, '10:00 AM - 01:00 PM', 'First Slot', 'available'),
           ($1::date, '05:30 PM - 08:30 PM', 'Second Slot', 'available')
         ON CONFLICT (slot_date, slot_time) DO NOTHING;`,
        [bookingData.eventDate.trim()]
      );
      const recheckSlotRes = await client.query(
        `SELECT id, status, slot_date::text AS slot_date, slot_time 
         FROM speaking_slots 
         WHERE slot_date = $1::date AND (slot_time = $2 OR LOWER(COALESCE(label, '')) = LOWER($2)) 
         FOR UPDATE`,
        [bookingData.eventDate.trim(), bookingData.preferredSlot.trim()]
      );
      if (recheckSlotRes.rows.length > 0) {
        slotRes.rows = recheckSlotRes.rows;
      }
    }

    if (slotRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return {
        success: false,
        code: 'SLOT_NOT_FOUND',
        error: `No speaking slot exists for ${bookingData.eventDate} at '${bookingData.preferredSlot}'.`
      };
    }

    const slot = slotRes.rows[0];
    if (hasAvailabilityBlocksTable) {
      const manualBlockRes = await client.query(
        `SELECT block_date::text AS block_date, is_blocked, reason
         FROM availability_blocks
         WHERE block_date = $1::date
         LIMIT 1`,
        [bookingData.eventDate.trim()]
      );
      if (manualBlockRes.rows?.[0]?.is_blocked) {
        await client.query('ROLLBACK');
        const reasonNote = manualBlockRes.rows[0].reason ? ` (${manualBlockRes.rows[0].reason})` : '';
        return {
          success: false,
          code: 'DATE_MANUALLY_BLOCKED',
          error: `The date ${bookingData.eventDate.trim()} is currently marked Unavailable${reasonNote}. Please select an available date.`
        };
      }
    }

    if (slot.status !== 'available') {
      await client.query('ROLLBACK');
      return {
        success: false,
        code: 'SLOT_UNAVAILABLE',
        error: `The speaking slot on ${bookingData.eventDate} (${bookingData.preferredSlot}) is already ${slot.status}. Please select an alternate slot.`
      };
    }

    // 6. Generate Reference Code
    const year = new Date(bookingData.eventDate).getFullYear();
    const randPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    const referenceCode = `INSP-${year}-${randPart}`;

    // 7. Insert Confirmed Booking Record
    const insertRes = await client.query(
      `INSERT INTO bookings (
        reference_code, service_type, event_date, preferred_slot, event_format,
        audience_size, organizer_name, email, phone, organization, city,
        theme_notes, status, idempotency_key, created_at, updated_at
      ) VALUES (
        $1, $2, $3::date, $4, $5,
        $6, $7, $8, $9, $10, $11,
        $12, 'confirmed', $13, NOW(), NOW()
      ) RETURNING id, reference_code, service_type, event_date::text AS event_date, preferred_slot, organizer_name, email, organization, city, status, created_at`,
      [
        referenceCode,
        bookingData.serviceType.trim(),
        bookingData.eventDate.trim(),
        bookingData.preferredSlot.trim(),
        bookingData.eventFormat.trim(),
        bookingData.audienceSize.trim(),
        bookingData.organizerName.trim(),
        bookingData.email.trim().toLowerCase(),
        bookingData.phone.trim(),
        bookingData.organization.trim(),
        bookingData.city.trim(),
        bookingData.themeNotes ? bookingData.themeNotes.trim() : null,
        idempotencyKey ? idempotencyKey.trim() : null
      ]
    );

    const confirmedBooking = insertRes.rows[0];

    // 8. Update Slot Status to Booked
    await client.query(
      `UPDATE speaking_slots 
       SET status = 'booked', booking_id = $1, updated_at = NOW() 
       WHERE id = $2`,
      [confirmedBooking.id, slot.id]
    );

    // 9. Commit Transaction
    await client.query('COMMIT');

    // 10. Attempt real confirmation email delivery (non-fatal if SMTP fails/unconfigured)
    const bookingForEmail = {
      ...confirmedBooking,
      event_format: confirmedBooking.event_format || bookingData.eventFormat.trim(),
      audience_size: confirmedBooking.audience_size || bookingData.audienceSize.trim(),
      theme_notes: confirmedBooking.theme_notes ?? (bookingData.themeNotes ? bookingData.themeNotes.trim() : null),
      email: confirmedBooking.email || bookingData.email.trim().toLowerCase(),
      organizer_name: confirmedBooking.organizer_name || bookingData.organizerName.trim(),
      organization: confirmedBooking.organization || bookingData.organization.trim(),
      city: confirmedBooking.city || bookingData.city.trim()
    };

    const emailDelivery = await sendBookingConfirmationEmail(bookingForEmail, {
      isDuplicate: false,
      skipRealSmtp: isUsingMockDbPool()
    });

    return {
      success: true,
      confirmed: true,
      booking: confirmedBooking,
      applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
      emailDelivery,
      message: 'Booking confirmed successfully through database transaction.'
    };
  } catch (txErr) {
    await client.query('ROLLBACK');
    console.error('[Booking Transaction Rollback Exception]:', txErr.message);
    return {
      success: false,
      code: 'TRANSACTION_ROLLBACK',
      error: 'Transaction failed. No changes were committed to the database.'
    };
  } finally {
    client.release();
  }
}

/**
 * Checks whether a booking already exists for an idempotency key before retrying an uncertain request.
 * Read-only and non-fatal if DB lookup is unavailable.
 *
 * @param {string} idempotencyKey
 * @returns {Promise<{ checked: boolean, found: boolean, booking: object | null }>}
 */
export async function lookupBookingByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || !isDbConfigured()) {
    return { checked: false, found: false, booking: null };
  }
  try {
    const pool = getPool();
    const res = await pool.query(
      `SELECT id, reference_code, service_type, event_date::text AS event_date, preferred_slot,
              organizer_name, email, organization, city, status, created_at
       FROM bookings
       WHERE idempotency_key = $1
       LIMIT 1`,
      [idempotencyKey.trim()]
    );
    if (res.rows && res.rows.length > 0) {
      return { checked: true, found: true, booking: res.rows[0] };
    }
    return { checked: true, found: false, booking: null };
  } catch {
    return { checked: false, found: false, booking: null };
  }
}

/**
 * Releases a confirmed booking's slot safely during a cancellation workflow.
 * Guarantees that if the booking's date is manually blocked in availability_blocks,
 * the released slot remains 'blocked' and NEVER auto-reopens the blocked date.
 *
 * @param {string} referenceCode
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function cancelBookingWithManualBlockGuard(referenceCode, { reason = null, actor = 'desk' } = {}) {
  if (!referenceCode || typeof referenceCode !== 'string' || !referenceCode.trim()) {
    return { success: false, code: 'VALIDATION_FAILED', error: 'referenceCode is required.' };
  }
  if (!isDbConfigured()) {
    return { success: false, code: 'DB_UNCONFIGURED', error: 'Database is not configured.' };
  }

  const pool = getPool();
  let hasAvailabilityBlocksTable = false;
  try {
    await pool.query('SELECT block_date FROM availability_blocks LIMIT 0');
    hasAvailabilityBlocksTable = true;
  } catch {
    hasAvailabilityBlocksTable = false;
  }

  let client;
  try {
    client = await pool.connect();
  } catch {
    return { success: false, code: 'DB_CONNECTION_ERROR', error: 'Database connection failed.' };
  }

  try {
    await client.query('BEGIN');

    const bookingRes = await client.query(
      `SELECT id, reference_code, event_date::text AS event_date, preferred_slot, status
       FROM bookings
       WHERE reference_code = $1
       FOR UPDATE`,
      [referenceCode.trim()]
    );
    if (!bookingRes.rows || bookingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, code: 'BOOKING_NOT_FOUND', error: `Booking ${referenceCode.trim()} not found.` };
    }

    const booking = bookingRes.rows[0];
    if (booking.status === 'cancelled') {
      await client.query('ROLLBACK');
      return { success: true, alreadyCancelled: true, booking };
    }

    // Consistent lock order: lock speaking_slots before reading availability_blocks
    const slotRes = await client.query(
      `SELECT id, status
       FROM speaking_slots
       WHERE booking_id = $1 OR (slot_date = $2::date AND (slot_time = $3 OR LOWER(COALESCE(label, '')) = LOWER($3)))
       FOR UPDATE`,
      [booking.id, booking.event_date, booking.preferred_slot]
    );

    let manuallyBlocked = false;
    if (hasAvailabilityBlocksTable) {
      const blockRes = await client.query(
        `SELECT is_blocked
         FROM availability_blocks
         WHERE block_date = $1::date
         LIMIT 1`,
        [booking.event_date]
      );
      manuallyBlocked = Boolean(blockRes.rows?.[0]?.is_blocked);
    }

    const updatedBookingRes = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1
       RETURNING id, reference_code, event_date::text AS event_date, preferred_slot, status`,
      [booking.id]
    );

    const targetSlotStatus = manuallyBlocked ? 'blocked' : 'available';
    for (const slot of slotRes.rows || []) {
      await client.query(
        `UPDATE speaking_slots
         SET status = $1, booking_id = NULL, updated_at = NOW()
         WHERE id = $2`,
        [targetSlotStatus, slot.id]
      );
    }

    await client.query('COMMIT');
    publishAvailabilityUpdate({
      type: 'booking_cancelled',
      dates: [booking.event_date].filter(Boolean),
      reason,
      changedBy: actor
    });
    return {
      success: true,
      booking: updatedBookingRes.rows?.[0] || { ...booking, status: 'cancelled' },
      manuallyBlockedPreserved: manuallyBlocked,
      releasedSlotStatus: targetSlotStatus,
      reason,
      actor
    };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Cancellation Transaction Rollback]:', err.message);
    return { success: false, code: 'TRANSACTION_ROLLBACK', error: 'Cancellation transaction failed.' };
  } finally {
    client.release();
  }
}
