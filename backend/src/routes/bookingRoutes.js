import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  getVerifiedAvailability,
  getAvailabilityByRange,
  parseMonthDateRange
} from '../services/availabilityService.js';
import { createBookingWithTransaction } from '../services/bookingService.js';
import {
  getAvailabilityVersion,
  handleAvailabilityStream,
  publishAvailabilityUpdate
} from '../services/availabilityEvents.js';

export const bookingRouter = Router();

// Rate limiter for availability checks: 60 requests per 15 min
export const availabilityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many availability requests. Please try again after 15 minutes.'
  }
});

// Rate limiter for booking submissions: 20 requests per 15 min
export const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many booking requests from this IP. Please try again after 15 minutes.'
  }
});

/**
 * GET /api/availability/stream
 * Server-Sent Events stream pushing real-time availability updates cleanly.
 */
bookingRouter.get('/availability/stream', (req, res) => {
  return handleAvailabilityStream(req, res);
});

/**
 * GET /api/availability
 * Queries verified keynote availability from PostgreSQL database (single date, month, or date range).
 */
bookingRouter.get('/availability', availabilityLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { date, month, startDate, endDate } = req.query || {};

    if (month || startDate || endDate) {
      let resolvedStart = null;
      let resolvedEnd = null;

      if (month) {
        const parsedMonth = parseMonthDateRange(String(month));
        if (!parsedMonth) {
          return res.status(400).json({
            success: false,
            error: 'Invalid month format. Expected YYYY-MM.'
          });
        }
        resolvedStart = parsedMonth.startDate;
        resolvedEnd = parsedMonth.endDate;
      } else {
        const isoRe = /^\d{4}-\d{2}-\d{2}$/;
        if (
          !startDate ||
          !isoRe.test(String(startDate).trim()) ||
          isNaN(new Date(`${String(startDate).trim()}T00:00:00Z`).getTime()) ||
          (endDate && (!isoRe.test(String(endDate).trim()) || isNaN(new Date(`${String(endDate).trim()}T00:00:00Z`).getTime())))
        ) {
          return res.status(400).json({
            success: false,
            error: 'Invalid date range. Expected startDate and endDate in YYYY-MM-DD format.'
          });
        }
        resolvedStart = String(startDate).trim();
        resolvedEnd = endDate ? String(endDate).trim() : resolvedStart;
      }

      const rangeResult = await getAvailabilityByRange({
        startDate: resolvedStart,
        endDate: resolvedEnd,
        includeCalendarDays: true
      });
      const statusCode = !rangeResult.success || rangeResult.lookupFailed ? 503 : 200;
      return res.status(statusCode).json({
        ...rangeResult,
        availabilityVersion: getAvailabilityVersion()
      });
    }

    const result = await getVerifiedAvailability(date);
    let statusCode = 200;
    if (!result.success) {
      statusCode = result.lookupFailed ? 503 : 400;
    }
    return res.status(statusCode).json({
      ...result,
      availabilityVersion: getAvailabilityVersion()
    });
  } catch (err) {
    console.error('[Availability Route Error]:', err.message);
    return res.status(503).json({
      success: false,
      availabilityVerified: false,
      lookupFailed: true,
      error: 'An internal error occurred while fetching availability.'
    });
  }
});

/**
 * POST /api/bookings
 * Submits confirmed booking inquiry backed by PostgreSQL transactions and row-level locking.
 */
bookingRouter.post('/bookings', bookingLimiter, async (req, res) => {
  try {
    const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotencyKey;
    const result = await createBookingWithTransaction(req.body, idempotencyKey);

    if (result.success) {
      let availabilityVersion = getAvailabilityVersion();
      if (!result.duplicate) {
        const updateEvt = publishAvailabilityUpdate({
          type: 'booking_created',
          dates: [result.booking?.event_date || req.body?.eventDate].filter(Boolean),
          changedBy: 'customer_booking'
        });
        availabilityVersion = updateEvt.version;
      }
      return res.status(201).json({
        ...result,
        availabilityVersion
      });
    }

    // Map error code to semantic HTTP status codes
    let status = 400;
    switch (result.code) {
      case 'VALIDATION_FAILED':
        status = 400;
        break;
      case 'DUPLICATE_SUBMISSION':
      case 'SLOT_UNAVAILABLE':
      case 'DATE_MANUALLY_BLOCKED':
        status = 409;
        break;
      case 'SLOT_NOT_FOUND':
        status = 404;
        break;
      case 'DB_UNCONFIGURED':
      case 'SCHEMA_NOT_MIGRATED':
      case 'DB_CONNECTION_ERROR':
        status = 503;
        break;
      case 'TRANSACTION_ROLLBACK':
        status = 500;
        break;
      default:
        status = 400;
    }

    return res.status(status).json(result);
  } catch (err) {
    console.error('[Booking Route Error]:', err.message);
    return res.status(500).json({
      success: false,
      error: 'An internal server error occurred while processing your booking.'
    });
  }
});
