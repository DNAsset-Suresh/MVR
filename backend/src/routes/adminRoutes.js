import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getPool, isDbConfigured, verifySchema } from '../config/db.js';
import {
  authenticateAdminCredentials,
  getAdminAuthConfigStatus,
  requireAdminAuth
} from '../services/adminAuthService.js';
import {
  testSmtpConnection,
  sendEmail,
  isEmailConfigured
} from '../services/emailService.js';
import { getSmtpConfigStatus } from '../config/email.js';
import {
  getAvailabilityByRange,
  parseMonthDateRange
} from '../services/availabilityService.js';
import {
  getAvailabilityVersion,
  publishAvailabilityUpdate
} from '../services/availabilityEvents.js';
import {
  addDaysToIso,
  diffIsoDays,
  formatDateIso,
  getNowIST,
  MAX_BOOKING_HORIZON_DAYS
} from '../services/dateParserService.js';

export const adminRouter = Router();

const MAX_RANGE_DAYS_PER_UPDATE = 90;
const STANDARD_ADMIN_SLOTS = [
  { slot_time: '10:00 AM - 01:00 PM', label: 'First Slot' },
  { slot_time: '05:30 PM - 08:30 PM', label: 'Second Slot' }
];

export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    error: 'Too many administrator login attempts. Please try again later.'
  }
});

function isValidIsoDate(val) {
  if (!val || typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false;
  const trimmed = val.trim();
  const [y, m, d] = trimmed.split('-').map((n) => parseInt(n, 10));
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  return (
    !isNaN(parsed.getTime()) &&
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() + 1 === m &&
    parsed.getUTCDate() === d
  );
}

function expandIsoDateRange(startIso, endIso) {
  const days = [];
  const diff = diffIsoDays(startIso, endIso);
  if (diff === null || diff < 0) return days;
  for (let i = 0; i <= diff; i += 1) {
    days.push(addDaysToIso(startIso, i));
  }
  return days;
}

/**
 * GET /api/admin/auth/status
 * Public readiness check indicating whether backend admin credentials are configured (no secrets leaked).
 */
adminRouter.get('/auth/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    ...getAdminAuthConfigStatus()
  });
});

/**
 * POST /api/admin/login
 * Authenticates admin credentials on the server and returns an HMAC-signed bearer token.
 */
adminRouter.post('/login', adminLoginLimiter, (req, res) => {
  const { email, password, pin } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'Administrator email and password are required.'
    });
  }

  const result = authenticateAdminCredentials({ email, password, pin });
  return res.status(result.statusCode || (result.success ? 200 : 401)).json(result);
});

/**
 * GET /api/admin/session
 * Verifies the active admin bearer token.
 */
adminRouter.get('/session', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    admin: req.adminUser
  });
});

/**
 * GET /api/admin/email/status
 * Protected admin diagnostic endpoint returning safe SMTP configuration status.
 */
adminRouter.get('/email/status', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    smtp: getSmtpConfigStatus()
  });
});

/**
 * POST /api/admin/email/test
 * Protected admin diagnostic endpoint to verify SMTP connection and send a test email.
 */
adminRouter.post('/email/test', requireAdminAuth, async (req, res) => {
  const { sendTestMessage = false, targetEmail } = req.body || {};

  const connResult = await testSmtpConnection();
  if (!connResult.success) {
    return res.status(503).json({
      success: false,
      tested: true,
      connectionVerified: false,
      error: connResult.error,
      smtp: getSmtpConfigStatus()
    });
  }

  let testEmailResult = null;
  if (sendTestMessage) {
    const recipient = (targetEmail || process.env.ADMIN_EMAIL || req.adminUser?.email || '').trim();
    if (!recipient) {
      return res.status(400).json({
        success: false,
        tested: true,
        connectionVerified: true,
        error: 'Target recipient email address is required to send a test message.'
      });
    }

    testEmailResult = await sendEmail({
      to: recipient,
      subject: 'MVR Official Website — SMTP Integration Diagnostic Test',
      text: `Hello Administrator,\n\nThis is an automated test message from the MVR Official Website backend confirming that Gmail SMTP is operating properly.\n\nTimestamp: ${new Date().toISOString()}\nHost: ${process.env.SMTP_HOST}\nPort: ${process.env.SMTP_PORT}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
          <h2 style="color: #0b132b; margin-top: 0;">MVR Official Website — SMTP Verified</h2>
          <p style="color: #334155;">This is an automated test confirming that Gmail SMTP is operating and authenticated properly.</p>
          <div style="background: #f8fafc; padding: 12px 16px; border-radius: 6px; font-family: monospace; font-size: 13px; color: #0f172a;">
            Timestamp: ${new Date().toISOString()}<br>
            Host: ${process.env.SMTP_HOST}<br>
            Port: ${process.env.SMTP_PORT}
          </div>
          <p style="color: #64748b; font-size: 12px; margin-top: 16px;">Sent by MVR Admin Diagnostic Tool</p>
        </div>
      `
    });

    if (!testEmailResult.success) {
      return res.status(502).json({
        success: false,
        tested: true,
        connectionVerified: true,
        emailDeliveryFailed: true,
        error: `SMTP connection succeeded, but test email delivery failed: ${testEmailResult.error}`
      });
    }
  }

  return res.json({
    success: true,
    tested: true,
    connectionVerified: true,
    testEmailSent: Boolean(sendTestMessage && testEmailResult?.success),
    recipient: sendTestMessage ? (targetEmail || process.env.ADMIN_EMAIL) : null,
    messageId: testEmailResult?.messageId || null,
    message: sendTestMessage
      ? 'SMTP connection verified and test email sent successfully.'
      : 'SMTP connection verified successfully.'
  });
});

/**
 * GET /api/admin/availability
 * Returns live calendar day statuses, affected existing bookings in range, and recent admin audit logs.
 */
adminRouter.get('/availability', requireAdminAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { month, startDate: rawStartParam, endDate: rawEndParam } = req.query || {};

  let startDate = null;
  let endDate = null;

  if (month) {
    const parsedMonth = parseMonthDateRange(month);
    if (!parsedMonth) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_MONTH',
        error: 'Invalid month parameter. Expected YYYY-MM format.'
      });
    }
    startDate = parsedMonth.startDate;
    endDate = parsedMonth.endDate;
  } else if (rawStartParam || rawEndParam) {
    if (!isValidIsoDate(rawStartParam) || (rawEndParam && !isValidIsoDate(rawEndParam))) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_DATE_RANGE',
        error: 'startDate and endDate must be valid YYYY-MM-DD dates.'
      });
    }
    startDate = rawStartParam.trim();
    endDate = (rawEndParam || rawStartParam).trim();
  } else {
    const todayIso = formatDateIso(getNowIST());
    const currentMonth = parseMonthDateRange(todayIso.slice(0, 7));
    startDate = currentMonth.startDate;
    endDate = currentMonth.endDate;
  }

  const rangeData = await getAvailabilityByRange({
    startDate,
    endDate,
    includeCalendarDays: true
  });

  if (!rangeData.success) {
    return res.status(503).json(rangeData);
  }

  if (!rangeData.dbConnected || !rangeData.availabilityVerified) {
    return res.json({
      ...rangeData,
      availabilityVersion: getAvailabilityVersion(),
      bookingsInRange: [],
      auditLogs: []
    });
  }

  const pool = getPool();
  let bookingsInRange = [];
  let auditLogs = [];

  try {
    const bookingsRes = await pool.query(
      `SELECT id, reference_code, service_type, event_date::text AS event_date, preferred_slot,
              organizer_name, email, organization, city, status, created_at
       FROM bookings
       WHERE event_date >= $1::date AND event_date <= $2::date AND status != 'cancelled'
       ORDER BY event_date ASC, id ASC;`,
      [startDate, endDate]
    );
    bookingsInRange = bookingsRes.rows || [];
  } catch (err) {
    console.warn('[Admin Availability Bookings Lookup Warning]:', err.message);
  }

  try {
    const auditRes = await pool.query(
      `SELECT id, action_type, start_date::text AS start_date, end_date::text AS end_date,
              reason, changed_by, changed_at::text AS changed_at,
              affected_bookings_count, affected_booking_refs
       FROM availability_audit_logs
       ORDER BY changed_at DESC, id DESC
       LIMIT 25;`
    );
    auditLogs = auditRes.rows || [];
  } catch (err) {
    if (err?.code !== '42P01' && !/availability_audit_logs/i.test(String(err?.message || ''))) {
      console.warn('[Admin Availability Audit Lookup Warning]:', err.message);
    }
  }

  return res.json({
    ...rangeData,
    availabilityVersion: getAvailabilityVersion(),
    bookingsInRange,
    auditLogs
  });
});

/**
 * POST /api/admin/availability
 * Authorized endpoint allowing authenticated admins to mark a date or date range
 * as 'available' or 'unavailable' with optional reason and audit trail.
 * Preserves all existing bookings and never converts 'booked' slots into 'available'.
 */
adminRouter.post('/availability', requireAdminAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { startDate: rawStart, endDate: rawEnd, status, reason } = req.body || {};

  if (!isValidIsoDate(rawStart)) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'startDate is required in valid YYYY-MM-DD format.'
    });
  }

  const startDate = rawStart.trim();
  const endDate = rawEnd ? String(rawEnd).trim() : startDate;
  if (!isValidIsoDate(endDate)) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_FAILED',
      error: 'endDate must be in valid YYYY-MM-DD format.'
    });
  }

  if (endDate < startDate) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_DATE_RANGE',
      error: 'endDate cannot be earlier than startDate.'
    });
  }

  const spanDays = diffIsoDays(startDate, endDate);
  if (spanDays === null || spanDays >= MAX_RANGE_DAYS_PER_UPDATE) {
    return res.status(400).json({
      success: false,
      code: 'RANGE_TOO_LARGE',
      error: `Please select a range of ${MAX_RANGE_DAYS_PER_UPDATE} days or fewer per update.`
    });
  }

  const todayIST = formatDateIso(getNowIST());
  if (startDate < todayIST) {
    return res.status(400).json({
      success: false,
      code: 'PAST_DATE_NOT_MODIFIABLE',
      error: `Cannot modify availability for past date (${startDate}). Choose ${todayIST} or later.`
    });
  }

  if (diffIsoDays(todayIST, endDate) > MAX_BOOKING_HORIZON_DAYS) {
    return res.status(400).json({
      success: false,
      code: 'BEYOND_BOOKING_HORIZON',
      error: `Dates more than ${MAX_BOOKING_HORIZON_DAYS} days ahead cannot be opened for booking.`
    });
  }

  const normalizedStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (normalizedStatus !== 'available' && normalizedStatus !== 'unavailable') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_STATUS',
      error: "status must be 'available' or 'unavailable'."
    });
  }

  const cleanReason = typeof reason === 'string' && reason.trim()
    ? reason.trim().slice(0, 300)
    : null;

  if (!isDbConfigured()) {
    return res.status(503).json({
      success: false,
      code: 'DB_UNCONFIGURED',
      error: 'PostgreSQL database is not configured. Admin availability updates require a connected database.'
    });
  }

  const pool = getPool();
  const schemaStatus = await verifySchema(pool);
  if (!schemaStatus.verified) {
    return res.status(503).json({
      success: false,
      code: 'SCHEMA_NOT_MIGRATED',
      error: schemaStatus.error || 'Database schema is not migrated yet. Run database migrations first.'
    });
  }

  // Probe migration 003 tables before opening the transaction so missing tables don't trigger 42P01 abort
  try {
    await pool.query('SELECT block_date FROM availability_blocks LIMIT 0');
    await pool.query('SELECT id FROM availability_audit_logs LIMIT 0');
  } catch (probeErr) {
    return res.status(503).json({
      success: false,
      code: 'MIGRATION_003_REQUIRED',
      error: 'Availability control tables are not migrated yet. Run `npm run migrate` (003_availability_controls.sql) first.',
      detail: probeErr.message
    });
  }

  const dates = expandIsoDateRange(startDate, endDate);
  const changedBy = req.adminUser.email;

  let client;
  try {
    client = await pool.connect();
  } catch {
    return res.status(503).json({
      success: false,
      code: 'DB_CONNECTION_ERROR',
      error: 'Failed to connect to PostgreSQL database.'
    });
  }

  let affectedBookings = [];
  let auditEntry = null;

  try {
    await client.query('BEGIN');

    // Consistent lock order: lock speaking_slots first before availability_blocks
    const existingSlotsRes = await client.query(
      `SELECT id, slot_date::text AS slot_date, slot_time, label, status, booking_id
       FROM speaking_slots
       WHERE slot_date >= $1::date AND slot_date <= $2::date
       ORDER BY id ASC
       FOR UPDATE;`,
      [startDate, endDate]
    );

    const affectedBookingsRes = await client.query(
      `SELECT id, reference_code, service_type, event_date::text AS event_date, preferred_slot,
              organizer_name, email, organization, city, status
       FROM bookings
       WHERE event_date >= $1::date AND event_date <= $2::date AND status != 'cancelled'
       ORDER BY event_date ASC, id ASC;`,
      [startDate, endDate]
    );
    affectedBookings = affectedBookingsRes.rows || [];

    const slotsByDate = new Map();
    for (const row of existingSlotsRes.rows || []) {
      const iso = String(row.slot_date).split('T')[0];
      if (!slotsByDate.has(iso)) slotsByDate.set(iso, []);
      slotsByDate.get(iso).push(row);
    }

    const isBlockedFlag = normalizedStatus === 'unavailable';

    for (const dateIso of dates) {
      await client.query(
        `INSERT INTO availability_blocks (block_date, is_blocked, reason, changed_by, changed_at, updated_at)
         VALUES ($1::date, $2, $3, $4, NOW(), NOW())
         ON CONFLICT (block_date)
         DO UPDATE SET
           is_blocked = EXCLUDED.is_blocked,
           reason = EXCLUDED.reason,
           changed_by = EXCLUDED.changed_by,
           changed_at = NOW(),
           updated_at = NOW();`,
        [dateIso, isBlockedFlag, cleanReason, changedBy]
      );

      const dateSlots = slotsByDate.get(dateIso) || [];

      if (normalizedStatus === 'unavailable') {
        // Never touch 'booked' slots; block only currently open/unbooked slots
        for (const slot of dateSlots) {
          if (String(slot.status).toLowerCase() === 'available') {
            await client.query(
              `UPDATE speaking_slots SET status = 'blocked', updated_at = NOW() WHERE id = $1`,
              [slot.id]
            );
          }
        }
      } else {
        // normalizedStatus === 'available':
        // Never convert 'booked' slots into available; unblock non-booked blocked/unavailable slots
        for (const slot of dateSlots) {
          const st = String(slot.status).toLowerCase();
          if (st !== 'booked' && st !== 'available') {
            await client.query(
              `UPDATE speaking_slots SET status = 'available', updated_at = NOW() WHERE id = $1`,
              [slot.id]
            );
          }
        }

        // If no slots exist yet on this date, publish standard default slots cleanly
        if (dateSlots.length === 0) {
          for (const std of STANDARD_ADMIN_SLOTS) {
            await client.query(
              `INSERT INTO speaking_slots (slot_date, slot_time, label, status, updated_at)
               VALUES ($1::date, $2, $3, 'available', NOW())
               ON CONFLICT (slot_date, slot_time) DO NOTHING;`,
              [dateIso, std.slot_time, std.label]
            );
          }
        }
      }
    }

    const affectedRefs = affectedBookings.map((b) => ({
      reference_code: b.reference_code,
      event_date: b.event_date,
      preferred_slot: b.preferred_slot,
      organizer_name: b.organizer_name,
      organization: b.organization,
      status: b.status
    }));

    const auditInsertRes = await client.query(
      `INSERT INTO availability_audit_logs (
         action_type, start_date, end_date, reason, changed_by, changed_at,
         affected_bookings_count, affected_booking_refs
       ) VALUES ($1, $2::date, $3::date, $4, $5, NOW(), $6, $7::jsonb)
       RETURNING id, action_type, start_date::text AS start_date, end_date::text AS end_date,
                 reason, changed_by, changed_at::text AS changed_at,
                 affected_bookings_count, affected_booking_refs;`,
      [
        normalizedStatus,
        startDate,
        endDate,
        cleanReason,
        changedBy,
        affectedBookings.length,
        JSON.stringify(affectedRefs)
      ]
    );
    auditEntry = auditInsertRes.rows?.[0] || null;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Admin Availability Update Rollback]:', err.message);
    return res.status(500).json({
      success: false,
      code: 'TRANSACTION_ROLLBACK',
      error: 'Failed to update availability. Database changes were rolled back.'
    });
  } finally {
    client.release();
  }

  const updateEvent = publishAvailabilityUpdate({
    type: 'admin_availability_updated',
    status: normalizedStatus,
    startDate,
    endDate,
    dates,
    reason: cleanReason,
    changedBy,
    affectedBookings
  });

  const updatedRange = await getAvailabilityByRange({
    startDate,
    endDate,
    includeCalendarDays: true
  });

  return res.json({
    success: true,
    status: normalizedStatus,
    startDate,
    endDate,
    datesUpdated: dates,
    reason: cleanReason,
    changedBy,
    changedAt: auditEntry?.changed_at || updateEvent.updatedAt,
    existingBookingsPreserved: true,
    affectedBookings,
    auditEntry,
    availabilityVersion: updateEvent.version,
    days: updatedRange.days || {}
  });
});

