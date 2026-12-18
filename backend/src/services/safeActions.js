import { getDbConfigStatus } from '../config/db.js';
import {
  getVerifiedAvailability,
  getAvailabilityByRange,
  findNextAvailableDate,
  summarizeDaySlots,
  evaluateDateSlots,
  findAlternativeAvailability
} from './availabilityService.js';
import { getBooksCatalog } from './bookstoreService.js';
import { queryMvrBiography } from './mvrBiographyData.js';
import {
  extractDateFromText,
  extractAvailabilityRangeOrQuery,
  extractTimeAndSlot,
  formatExactDate
} from './dateParserService.js';
import { OFFICIAL_SERVICES, BOOKING_PRICING_POLICY, normalizeServiceType } from './serviceCatalog.js';
import {
  updateServerBookingDraft,
  confirmServerBooking,
  cancelServerBooking
} from './conversationalBookingService.js';
import {
  handleGetBookingPolicies,
  handleExistingBookingLookup,
  handleExistingBookingModification,
  handleExistingBookingCancellation,
  rememberSessionAvailability,
  isReferencingPreviousSlot
} from './bookingLifecycleService.js';

/**
 * Strict allow-list of safe, permitted assistant actions.
 * Arbitrary SQL, shell commands, or unknown actions will be rejected.
 */
export const ALLOWED_ACTIONS = [
  'getServices',
  'checkAvailability',
  'prepareBookingSummary',
  'updateBookingDraft',
  'confirmBooking',
  'cancelBooking',
  'getBookingPolicies',
  'getExistingBookings',
  'modifyExistingBooking',
  'cancelExistingBooking',
  'getContactInfo',
  'navigateToSection',
  'scrollPage',
  'getWebsiteOverview',
  'getCurrentPageContent',
  'getBookCatalog',
  'searchBooks',
  'getMvrBiography'
];

/**
 * Verified list of internal section anchors.
 * Arbitrary URLs, external links, and javascript: URIs are prohibited.
 */
export const ALLOWED_NAV_SECTIONS = [
  '#hero',
  '#achievements',
  '#services',
  '#bookstore',
  '#events',
  '#availability',
  '#booking',
  '#media',
  '#about',
  '#contact'
];

/**
 * Human-readable mapping of sections to labels.
 */
export const SECTION_METADATA = {
  '#hero': {
    title: 'Home / Hero',
    tamilTitle: 'முகப்பு',
    summary: 'Introduction to motivational speaker Madurai V Ramakrishnan, creed ("Inspire Empower Transform"), and primary actions.'
  },
  '#achievements': {
    title: 'Impact & Achievements',
    tamilTitle: 'தாக்கம் & சாதனைகள்',
    summary: '15+ Years Speaking Experience, 500+ Speeches Delivered, 1.2M+ Youth & Emerging Leaders Reached, 98.4% Audience Empowerment Rating.'
  },
  '#services': {
    title: 'Speaking Services & Workshops',
    tamilTitle: 'முதன்மைச் சேவைகள்',
    summary: 'Corporate Workshops (culture & leadership), Youth Motivation (self-belief & career resilience), Team Building (collaborative synergy).'
  },
  '#events': {
    title: 'Upcoming Events Tour',
    tamilTitle: 'வரவிருக்கும் நிகழ்வுகள்',
    summary: 'Upcoming tour stops including National Leadership Conclave (Mumbai), Youth Summit (Chennai), and Executive Mastery Retreat (Bengaluru).'
  },
  '#availability': {
    title: 'Speaking Calendar & Availability',
    tamilTitle: 'நேர அட்டவணை',
    summary: 'Interactive calendar previewing open speaking slots for Q4 2026 with real-time verification.'
  },
  '#booking': {
    title: 'Session Booking Inquiry',
    tamilTitle: 'அமர்வு முன்பதிவு',
    summary: 'Interactive form to request speaking engagements with format, slot preference, audience size, and verified summary preview.'
  },
  '#media': {
    title: 'Media & Press Gallery',
    tamilTitle: 'ஊடகம் மற்றும் பத்திரிகை தொகுப்பு',
    summary: 'High-energy speech video reels, national press coverage (The Hindu, Forbes India), broadcast interviews, official high-res photographs, and downloadable speaker press kit.'
  },
  '#about': {
    title: 'Speaker Story & Philosophy',
    tamilTitle: 'பேச்சாளர் வரலாறு & நோக்கம்',
    summary: '15+ years background of Madurai V Ramakrishnan, mentoring journey, and 3 core pillars: Multilingual Impact (Tamil & English), Actionable Frameworks, Tailored Programs.'
  },
  '#bookstore': {
    title: 'Book Purchase',
    tamilTitle: 'புத்தகங்கள் வாங்க',
    summary: 'Official online bookstore of Madurai V Ramakrishnan (MVR) featuring authored masterworks on leadership, youth empowerment, public speaking, and self-transformation with verified doorstep delivery.'
  },
  '#contact': {
    title: 'Official Inquiries & Coordination Desk',
    tamilTitle: 'தொடர்பு விவரங்கள்',
    summary: 'Direct organizer inquiries, office desk in Chennai & Madurai, email eethalentertainers@gmail.com, and phone +91 9751815145.'
  }
};

/**
 * Official verified services catalog for InspireUp.
 */
const VERIFIED_SERVICES = OFFICIAL_SERVICES;

/**
 * Official verified contact channels.
 */
const VERIFIED_CONTACT_INFO = {
  inquiryEmail: 'eethalentertainers@gmail.com',
  bookingDeskPhone: '+91 9751815145',
  officeLocations: ['Chennai, Tamil Nadu, India', 'Madurai, Tamil Nadu, India'],
  responseTimeHours: 24,
  note: 'Contact details represent official communication channels. Personal speaker phone numbers are confidential.'
};

/**
 * Executes an allow-listed action safely with strict server-side validation.
 *
 * @param {string} actionName
 * @param {object} args
 * @returns {Promise<object>} Action result
 */
export async function executeSafeAction(actionName, args = {}, context = {}) {
  // 1. Strict Allow-list Check
  if (!ALLOWED_ACTIONS.includes(actionName)) {
    return {
      success: false,
      error: `Action '${actionName}' is prohibited or unsupported. Permitted actions: ${ALLOWED_ACTIONS.join(', ')}`
    };
  }

  // 2. Reject any attempt to pass SQL or shell commands
  const rawPayload = JSON.stringify(args || {});
  const sqlPatterns = [/select\s+/i, /drop\s+table/i, /insert\s+into/i, /delete\s+from/i, /update\s+.*set/i, /--/, /;\s*$/];
  for (const pattern of sqlPatterns) {
    if (pattern.test(rawPayload)) {
      return {
        success: false,
        error: 'Execution rejected: SQL keywords or dangerous injection patterns detected in action arguments.'
      };
    }
  }

  // 3. Dispatch to specific safe handler
  switch (actionName) {
    case 'getServices':
      return handleGetServices(args);

    case 'checkAvailability':
      return handleCheckAvailability(args, context);

    case 'prepareBookingSummary':
      return handlePrepareBookingSummary(args);

    case 'updateBookingDraft':
      return handleUpdateBookingDraft(args, context);

    case 'confirmBooking':
      return handleConfirmBooking(args, context);

    case 'cancelBooking':
      return handleCancelBooking(args, context);

    case 'getContactInfo':
      return handleGetContactInfo(args);

    case 'navigateToSection':
      return handleNavigateToSection(args);

    case 'scrollPage':
      return handleScrollPage(args);

    case 'getWebsiteOverview':
      return handleGetWebsiteOverview(args);

    case 'getCurrentPageContent':
      return handleGetCurrentPageContent(args);

    case 'getBookCatalog':
      return handleGetBookCatalog(args);

    case 'searchBooks':
      return handleSearchBooks(args);

    case 'getMvrBiography':
      return handleGetMvrBiography(args, context);

    case 'getBookingPolicies':
      return handleSafeGetBookingPolicies(args, context);

    case 'getExistingBookings':
      return handleSafeGetExistingBookings(args, context);

    case 'modifyExistingBooking':
      return handleSafeModifyExistingBooking(args, context);

    case 'cancelExistingBooking':
      return handleSafeCancelExistingBooking(args, context);

    default:
      return {
        success: false,
        error: `Handler for action '${actionName}' is not defined.`
      };
  }
}

/**
 * Returns verified services catalog.
 */
function handleGetServices(args) {
  const categoryFilter = typeof args.category === 'string' ? args.category.toLowerCase() : null;

  let services = VERIFIED_SERVICES;
  if (categoryFilter) {
    services = services.filter(
      (s) => s.category.toLowerCase().includes(categoryFilter) || s.title.toLowerCase().includes(categoryFilter)
    );
  }

  return {
    success: true,
    action: 'getServices',
    count: services.length,
    services,
    pricingPolicy: BOOKING_PRICING_POLICY,
    note: 'Official speaking services from the MVR website. Booking requests have a ₹0 confirmation fee.'
  };
}

/**
 * Checks availability safely via verified database records.
 * Resolves relative/ambiguous dates in Asia/Kolkata and returns real alternative slots when unavailable.
 */
async function handleCheckAvailability(args = {}, context = {}) {
  const rawDateInput = args.date || args.eventDateText || null;
  const preferredSlotInput = args.preferredSlot || null;
  const serviceType = args.serviceType ? (normalizeServiceType(String(args.serviceType)) || String(args.serviceType).trim()) : null;
  const explicitQueryType = typeof args.queryType === 'string' ? args.queryType.trim() : null;
  const referenceDate = args.referenceDate || null;

  let normalizedSlot = preferredSlotInput
    ? (extractTimeAndSlot(String(preferredSlotInput)).slot || String(preferredSlotInput).trim())
    : null;

  // Support explicit date range / next_available / natural language range expressions
  let resolvedQueryType = explicitQueryType || null;
  let rangeStart = args.startDate || null;
  let rangeEnd = args.endDate || null;
  let targetDate = rawDateInput;
  let dateMeta = null;

  if (!resolvedQueryType && rangeStart && rangeEnd) {
    resolvedQueryType = 'range';
  }

  if (!resolvedQueryType && rawDateInput && !/^\d{4}-\d{2}-\d{2}$/.test(String(rawDateInput).trim())) {
    const parsedRange = extractAvailabilityRangeOrQuery(String(rawDateInput), {
      referenceDate,
      language: args.language || context?.language
    });
    if (parsedRange.requiresClarification) {
      return {
        success: false,
        action: 'checkAvailability',
        requiresClarification: true,
        isAmbiguous: Boolean(parsedRange.isAmbiguous),
        isPastDate: Boolean(parsedRange.isPastDate),
        isInvalidDate: Boolean(parsedRange.isInvalidDate),
        isBeyondHorizon: Boolean(parsedRange.isBeyondHorizon),
        error: parsedRange.clarificationPrompt
      };
    }
    if (!normalizedSlot && parsedRange.preferredSlot) {
      normalizedSlot = parsedRange.preferredSlot;
    }
    if (parsedRange.queryType === 'next_available' || parsedRange.queryType === 'range' || parsedRange.queryType === 'list_open') {
      resolvedQueryType = parsedRange.queryType;
      rangeStart = parsedRange.startDate;
      rangeEnd = parsedRange.endDate;
      targetDate = null;
    } else if (parsedRange.queryType === 'specific' && parsedRange.targetDate) {
      targetDate = parsedRange.targetDate;
      dateMeta = parsedRange.dateResult || null;
    }
  } else if (rawDateInput && /^\d{4}-\d{2}-\d{2}$/.test(String(rawDateInput).trim())) {
    const parsed = extractDateFromText(String(rawDateInput).trim(), { referenceDate });
    if (parsed.found && !parsed.isValid) {
      return {
        success: false,
        action: 'checkAvailability',
        requiresClarification: true,
        isPastDate: Boolean(parsed.isPastDate),
        isInvalidDate: Boolean(parsed.isInvalidDate),
        error: parsed.clarificationPrompt
      };
    }
    targetDate = String(rawDateInput).trim();
    dateMeta = parsed;
  }

  if (!normalizedSlot && dateMeta?.preferredSlot) {
    normalizedSlot = dateMeta.preferredSlot;
  }

  // Handle range / list_open / next_available queries strictly from live PostgreSQL speaking_slots
  if (resolvedQueryType === 'next_available') {
    const nextRes = await findNextAvailableDate({
      fromDate: rangeStart,
      preferredSlot: normalizedSlot,
      serviceType,
      referenceDate
    });
    if (!nextRes.success) {
      return {
        success: false,
        action: 'checkAvailability',
        queryType: 'next_available',
        lookupFailed: true,
        availabilityVerified: false,
        error: nextRes.error
      };
    }
    if (!nextRes.dbConnected || !nextRes.availabilityVerified) {
      return {
        success: true,
        action: 'checkAvailability',
        queryType: 'next_available',
        dbConnected: Boolean(nextRes.dbConnected),
        availabilityVerified: false,
        available: false,
        requestedSlotAvailable: false,
        searchedRange: nextRes.searchedRange || null,
        message: nextRes.message || 'Live database is not connected.',
        slots: [],
        count: 0,
        calendarSection: '#availability'
      };
    }
    const nextMatch = nextRes.nextAvailableDate || null;
    if (nextMatch && context?.session) {
      rememberSessionAvailability(context.session, {
        eventDate: nextMatch.date,
        preferredSlot: normalizedSlot || (nextMatch.availableSlots?.length === 1 ? nextMatch.availableSlots[0].slot_time : null)
      });
    }
    return {
      success: true,
      action: 'checkAvailability',
      queryType: 'next_available',
      dbConnected: true,
      availabilityVerified: true,
      available: Boolean(nextMatch),
      requestedSlotAvailable: Boolean(nextMatch),
      requestedSlot: normalizedSlot,
      serviceType,
      searchedRange: nextRes.searchedRange,
      nextAvailableDate: nextMatch,
      earliestAnySlotDate: nextRes.earliestAnySlotDate || null,
      availableDatesCount: nextRes.matchingDates?.length || 0,
      slots: nextMatch?.availableSlots || [],
      availableSlots: nextMatch?.availableSlots || [],
      calendarSection: '#availability',
      message: nextMatch
        ? `Earliest verified open date is ${nextMatch.date}.`
        : `No bookable dates found between ${nextRes.searchedRange?.startDate} and ${nextRes.searchedRange?.endDate}.`
    };
  }

  if (resolvedQueryType === 'range' || resolvedQueryType === 'list_open') {
    const rangeRes = await getAvailabilityByRange({
      startDate: rangeStart,
      endDate: rangeEnd,
      preferredSlot: normalizedSlot,
      serviceType,
      referenceDate
    });
    if (!rangeRes.success) {
      return {
        success: false,
        action: 'checkAvailability',
        queryType: resolvedQueryType,
        lookupFailed: true,
        availabilityVerified: false,
        searchedRange: rangeRes.searchedRange || null,
        error: rangeRes.error
      };
    }
    if (!rangeRes.dbConnected || !rangeRes.availabilityVerified) {
      return {
        success: true,
        action: 'checkAvailability',
        queryType: resolvedQueryType,
        dbConnected: Boolean(rangeRes.dbConnected),
        availabilityVerified: false,
        available: false,
        requestedSlotAvailable: false,
        searchedRange: rangeRes.searchedRange || null,
        message: rangeRes.message || 'Live database is not connected.',
        slots: [],
        count: 0,
        calendarSection: '#availability'
      };
    }
    if (rangeRes.available && rangeRes.matchingDates?.length === 1 && context?.session) {
      const onlyDay = rangeRes.matchingDates[0];
      rememberSessionAvailability(context.session, {
        eventDate: onlyDay.date,
        preferredSlot: normalizedSlot || (onlyDay.availableSlots?.length === 1 ? onlyDay.availableSlots[0].slot_time : null)
      });
    }
    return {
      success: true,
      action: 'checkAvailability',
      queryType: resolvedQueryType,
      dbConnected: true,
      availabilityVerified: true,
      available: Boolean(rangeRes.available),
      requestedSlotAvailable: Boolean(rangeRes.available),
      requestedSlot: normalizedSlot,
      serviceType,
      searchedRange: rangeRes.searchedRange,
      clampedByHorizon: Boolean(rangeRes.clampedByHorizon),
      entireRangePast: Boolean(rangeRes.entireRangePast),
      beyondHorizon: Boolean(rangeRes.beyondHorizon),
      availableDates: rangeRes.availableDates || [],
      matchingDates: rangeRes.matchingDates || [],
      unavailablePublishedDates: rangeRes.unavailablePublishedDates || [],
      slots: (rangeRes.matchingDates || []).flatMap((d) => d.availableSlots),
      count: rangeRes.matchingDates?.length || 0,
      calendarSection: '#availability',
      message: rangeRes.matchingDates?.length
        ? `Found ${rangeRes.matchingDates.length} verified open date(s) in range ${rangeRes.searchedRange.startDate} to ${rangeRes.searchedRange.endDate}.`
        : `No bookable dates found between ${rangeRes.searchedRange.startDate} and ${rangeRes.searchedRange.endDate}.`
    };
  }

  // Specific date lookup (or default upcoming list)
  const result = await getVerifiedAvailability(targetDate);

  if (!result.success) {
    return {
      success: false,
      action: 'checkAvailability',
      lookupFailed: true,
      availabilityVerified: false,
      error: result.error
    };
  }

  if (!result.dbConnected || !result.availabilityVerified) {
    return {
      success: true,
      action: 'checkAvailability',
      dbConnected: Boolean(result.dbConnected),
      availabilityVerified: false,
      available: false,
      requestedSlotAvailable: false,
      message: result.message || 'Live database is not connected.',
      targetDate: targetDate || 'Upcoming',
      slots: [],
      count: 0,
      calendarSection: '#availability'
    };
  }

  const evalRes = evaluateDateSlots(result.slots || [], normalizedSlot);
  const daySummary = targetDate
    ? summarizeDaySlots(targetDate, result.slots || [], {
        requestedSlot: normalizedSlot,
        serviceType,
        referenceDate
      })
    : null;

  const hasMatchingOpen = daySummary
    ? (normalizedSlot ? daySummary.requestedSlotAvailable : daySummary.availableSlots.length > 0)
    : evalRes.hasAvailableSlots;

  const needsAlternatives = targetDate && !hasMatchingOpen;
  const alternatives = needsAlternatives
    ? await findAlternativeAvailability({ requestedDate: targetDate, preferredSlot: normalizedSlot })
    : null;

  if (targetDate && hasMatchingOpen && context?.session) {
    rememberSessionAvailability(context.session, {
      eventDate: targetDate,
      preferredSlot: normalizedSlot || (daySummary?.availableSlots?.length === 1 ? daySummary.availableSlots[0].slot_time : null)
    });
  }

  return {
    success: true,
    action: 'checkAvailability',
    queryType: targetDate ? 'specific' : 'list_open',
    dbConnected: true,
    availabilityVerified: true,
    available: Boolean(hasMatchingOpen),
    date: targetDate || null,
    targetDate: targetDate || 'Upcoming',
    exactDateDisplay: targetDate ? formatExactDate(targetDate, context?.userStyle || 'english') : null,
    requestedSlot: normalizedSlot,
    serviceType,
    requestedSlotAvailable: targetDate ? hasMatchingOpen : evalRes.hasAvailableSlots,
    dayState: daySummary?.dayState || (evalRes.hasAvailableSlots ? 'available' : 'unavailable'),
    isPartiallyAvailable: Boolean(daySummary?.isPartiallyAvailable),
    isEmptyUnpublished: Boolean(daySummary?.isEmptyUnpublished),
    bookedCount: daySummary?.bookedCount || 0,
    blockedCount: daySummary?.blockedCount || 0,
    availableCount: daySummary ? daySummary.availableSlots.length : evalRes.availableSlots.length,
    slots: result.slots || [],
    availableSlots: daySummary ? daySummary.availableSlots : evalRes.availableSlots,
    alternatives,
    count: result.count !== undefined ? result.count : (result.slots?.length || 0),
    message: result.message || `Found ${result.count} verified speaking slot record(s).`,
    calendarSection: '#availability'
  };
}

/**
 * Updates the server-owned conversational booking draft with any fields extracted by Gemini/user,
 * validates date & DB availability immediately, returns missing fields or summary with ₹0 fee.
 */
async function handleUpdateBookingDraft(args = {}, context = {}) {
  if (!context.session) {
    return {
      success: false,
      action: 'updateBookingDraft',
      error: 'Active booking session is required to update a draft.'
    };
  }

  const seededUpdates = { ...(args || {}) };
  if (
    !seededUpdates.eventDate &&
    (!context.session.draft || !context.session.draft.eventDate) &&
    context.session.lastAvailability?.eventDate &&
    isReferencingPreviousSlot(context.userMessage || '')
  ) {
    seededUpdates.eventDate = context.session.lastAvailability.eventDate;
    if (!seededUpdates.preferredSlot && context.session.lastAvailability.preferredSlot) {
      seededUpdates.preferredSlot = context.session.lastAvailability.preferredSlot;
    }
  }

  const res = await updateServerBookingDraft({
    draft: context.session.draft,
    updates: seededUpdates,
    rawText: context.userMessage || '',
    style: context.userStyle || context.session.style || 'english'
  });

  if (Object.hasOwn(res, 'draft')) {
    context.session.draft = res.draft;
  }

  return {
    success: res.success,
    action: 'updateBookingDraft',
    type: res.action?.type || 'updateBookingDraft',
    readyForConfirmation: Boolean(res.readyForConfirmation),
    requiresDateClarification: Boolean(res.requiresDateClarification),
    slotUnavailable: Boolean(res.slotUnavailable),
    dbConnected: res.dbConnected,
    availabilityVerified: res.availabilityVerified,
    missingFields: res.missingFields || res.draft?.missingFields || [],
    summary: res.summary || null,
    alternatives: res.alternatives || null,
    draftRevised: Boolean(res.draftRevised),
    applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
    message: res.replyText,
    clarificationPrompt: res.clarificationPrompt || null
  };
}

/**
 * Executes the server-side booking transaction ONLY after strict confirmation & fresh availability checks.
 */
async function handleConfirmBooking(_args = {}, context = {}) {
  const res = await confirmServerBooking({
    draft: context.session?.draft || null,
    userMessage: context.userMessage || '',
    style: context.userStyle || context.session?.style || 'english',
    sessionExists: Boolean(context.session)
  });

  if (Object.hasOwn(res, 'draft')) {
    context.session.draft = res.draft;
  }

  return {
    success: res.success,
    action: res.confirmed ? 'bookingConfirmed' : 'confirmBooking',
    type: res.confirmed ? 'bookingConfirmed' : 'confirmBooking',
    confirmed: Boolean(res.confirmed),
    bookingConfirmed: Boolean(res.confirmed),
    duplicate: Boolean(res.duplicate),
    code: res.code || null,
    booking: res.booking || null,
    referenceCode: res.referenceCode || null,
    applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
    emailDelivery: res.emailDelivery || null,
    alternatives: res.alternatives || null,
    targetSection: res.confirmed ? '#booking' : undefined,
    message: res.replyText
  };
}

/**
 * Cancels the active booking draft cleanly without touching DB bookings.
 */
function handleCancelBooking(_args = {}, context = {}) {
  const res = cancelServerBooking({
    draft: context.session?.draft || null,
    style: context.userStyle || context.session?.style || 'english'
  });

  if (context.session) {
    context.session.draft = res.draft;
  }

  return {
    success: true,
    action: 'bookingCancelled',
    type: 'bookingCancelled',
    cancelled: true,
    message: res.replyText
  };
}

/**
 * Prepares a booking summary preview for user review.
 * CRITICAL: This prepares and validates a summary only. It NEVER creates a booking record!
 */
function handlePrepareBookingSummary(args) {
  const {
    serviceType,
    eventDate,
    preferredSlot,
    organizerName,
    email,
    phone,
    organization,
    city
  } = args;

  const errors = [];

  if (!serviceType || typeof serviceType !== 'string' || !serviceType.trim()) {
    errors.push('serviceType is required');
  }
  if (!eventDate || typeof eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    errors.push('eventDate is required in YYYY-MM-DD format');
  }
  if (!organizerName || typeof organizerName !== 'string' || !organizerName.trim()) {
    errors.push('organizerName is required');
  }
  if (!email || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
    errors.push('A valid email address is required');
  }
  if (!phone || typeof phone !== 'string' || phone.trim().length < 7) {
    errors.push('A valid contact phone number is required');
  }
  if (!organization || typeof organization !== 'string' || !organization.trim()) {
    errors.push('organization is required');
  }

  if (errors.length > 0) {
    return {
      success: false,
      action: 'prepareBookingSummary',
      validationErrors: errors,
      error: `Validation failed: ${errors.join(', ')}`
    };
  }

  // Booking is explicitly NOT created
  return {
    success: true,
    action: 'prepareBookingSummary',
    bookingCreated: false,
    requiresExplicitConfirmation: true,
    summary: {
      serviceType: serviceType.trim(),
      eventDate,
      preferredSlot: preferredSlot || 'First Slot',
      organizerName: organizerName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      organization: organization.trim(),
      city: (city || 'To be specified').trim(),
      applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
      priceDisplay: BOOKING_PRICING_POLICY.displayEnglish,
      preparedAt: new Date().toISOString()
    },
    disclaimer: 'Booking preview summary successfully validated on server. No database booking has been created. Explicit confirmation and authorized API submission are required to finalize.'
  };
}

/**
 * Returns verified contact information.
 */
function handleGetContactInfo() {
  return {
    success: true,
    action: 'getContactInfo',
    contact: VERIFIED_CONTACT_INFO,
    navigationAnchor: '#contact'
  };
}

/**
 * Validates internal section navigation target.
 * Rejects arbitrary URLs, script injections, or external redirections.
 */
function handleNavigateToSection(args) {
  const section = args.section;

  if (!section || typeof section !== 'string') {
    return {
      success: false,
      action: 'navigateToSection',
      error: 'Section parameter must be a non-empty string starting with #'
    };
  }

  const normalizedSection = section.toLowerCase().trim();

  if (!ALLOWED_NAV_SECTIONS.includes(normalizedSection)) {
    return {
      success: false,
      action: 'navigateToSection',
      error: `Navigation target '${section}' is not permitted. Permitted sections are: ${ALLOWED_NAV_SECTIONS.join(', ')}`,
      permittedSections: ALLOWED_NAV_SECTIONS
    };
  }

  const metadata = SECTION_METADATA[normalizedSection];

  return {
    success: true,
    action: 'navigateToSection',
    targetSection: normalizedSection,
    sectionTitle: metadata ? metadata.title : normalizedSection,
    note: 'Valid on-page navigation target.'
  };
}

/**
 * Validates page scrolling actions.
 */
function handleScrollPage(args) {
  const direction = typeof args.direction === 'string' ? args.direction.toLowerCase().trim() : '';
  const validDirections = ['top', 'bottom', 'previous'];

  if (!validDirections.includes(direction)) {
    return {
      success: false,
      action: 'scrollPage',
      error: `Scroll direction '${direction}' is invalid. Allowed: ${validDirections.join(', ')}`
    };
  }

  return {
    success: true,
    action: 'scrollPage',
    direction,
    note: `Triggered smooth scroll to ${direction}.`
  };
}

/**
 * Returns a complete, grounded overview of the website.
 */
function handleGetWebsiteOverview() {
  return {
    success: true,
    action: 'getWebsiteOverview',
    speaker: {
      name: 'Madurai V Ramakrishnan',
      monogram: 'MVR',
      role: 'Motivational Speaker, Leadership Coach & Youth Mentor',
      creed: 'Inspire Empower Transform',
      experienceYears: '15+',
      speechesDelivered: '500+',
      youthEmpowered: '1.2M+'
    },
    sections: Object.entries(SECTION_METADATA).map(([anchor, meta]) => ({
      anchor,
      title: meta.title,
      tamilTitle: meta.tamilTitle,
      summary: meta.summary
    })),
    capabilities: [
      'Navigate to any section via voice or menu',
      'Check speaking availability for upcoming tour dates',
      'Submit and preview booking inquiries',
      'Contact the speaker coordination desk in Chennai & Madurai'
    ]
  };
}

/**
 * Returns grounded content for a specific section or all sections.
 */
function handleGetCurrentPageContent(args) {
  const targetSection = typeof args.section === 'string' ? args.section.toLowerCase().trim() : null;

  if (targetSection && SECTION_METADATA[targetSection]) {
    const meta = SECTION_METADATA[targetSection];
    return {
      success: true,
      action: 'getCurrentPageContent',
      section: targetSection,
      title: meta.title,
      tamilTitle: meta.tamilTitle,
      content: meta.summary
    };
  }

  return {
    success: true,
    action: 'getCurrentPageContent',
    title: 'Madurai V Ramakrishnan (MVR) Official Platform',
    sections: Object.entries(SECTION_METADATA).map(([anchor, meta]) => ({
      anchor,
      title: meta.title,
      tamilTitle: meta.tamilTitle,
      content: meta.summary
    }))
  };
}

/**
 * Returns verified books catalogue from bookstore service.
 */
async function handleGetBookCatalog(args = {}) {
  const category = typeof args.category === 'string' ? args.category.trim() : null;
  const books = await getBooksCatalog({ category });
  return {
    success: true,
    action: 'getBookCatalog',
    count: books.length,
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      title_tamil: b.title_tamil,
      author: b.author,
      category: b.category,
      price: b.price,
      mrp: b.mrp,
      stock: b.stock_quantity,
      format: b.format,
      badge: b.badge
    })),
    disclaimer: 'Official verified publications authored by Madurai V Ramakrishnan (MVR).'
  };
}

/**
 * Searches books catalogue by keyword or topic.
 */
async function handleSearchBooks(args = {}) {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const books = await getBooksCatalog({ query });
  return {
    success: true,
    action: 'searchBooks',
    query,
    count: books.length,
    results: books.map((b) => ({
      id: b.id,
      title: b.title,
      title_tamil: b.title_tamil,
      price: b.price,
      stock: b.stock_quantity,
      description: b.description
    }))
  };
}

/**
 * Retrieves verified facts from official MVR biography knowledge base.
 */
function handleGetMvrBiography(args = {}, context = {}) {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const category = typeof args.category === 'string' ? args.category.trim() : null;
  const language = typeof args.language === 'string' ? args.language.trim() : (context?.language || 'ta-IN');
  const history = Array.isArray(args.history) ? args.history : (Array.isArray(context?.history) ? context.history : []);

  const result = queryMvrBiography({
    query,
    category,
    language,
    history,
    style: context?.userStyle || null
  });

  return {
    success: true,
    action: 'getMvrBiography',
    category: result.category,
    availableInProfile: result.availableInProfile !== false,
    requiresClarification: Boolean(result.requiresClarification),
    categoryTitleTamil: result.categoryTitleTamil,
    categoryTitleEnglish: result.categoryTitleEnglish,
    replyTamil: result.replyTamil,
    replyEnglish: result.replyEnglish,
    replyTanglish: result.replyTanglish,
    facts: result.facts,
    liveProfileSnapshot: result.liveProfileSnapshot || null,
    sourcesLoaded: result.sourcesLoaded || [],
    missingSources: result.missingSources || [],
    source: result.source
  };
}

/**
 * Returns grounded booking, pricing, cancellation, and modification policy information
 * without triggering cancellation or starting a booking.
 */
function handleSafeGetBookingPolicies(args, context) {
  const style = typeof args.style === 'string' && args.style.trim()
    ? args.style.trim()
    : (context?.userStyle || 'english');
  return handleGetBookingPolicies({ style });
}

/**
 * Safely rejects unauthenticated existing-booking lookup (never trusts reference alone)
 * and identifies exact missing backend/auth dependencies.
 */
function handleSafeGetExistingBookings(args, context) {
  const referenceCode = typeof args.referenceCode === 'string' ? args.referenceCode.trim() : null;
  const style = context?.userStyle || 'english';
  return handleExistingBookingLookup({ referenceCode, style });
}

/**
 * Safely rejects unauthenticated/unsupported existing-booking modification, preserves original
 * bookings (never creating a replacement booking), checks proposed availability read-only when given,
 * and reports missing backend/policy/auth dependencies.
 */
async function handleSafeModifyExistingBooking(args, context) {
  const referenceCode = typeof args.referenceCode === 'string' ? args.referenceCode.trim() : null;
  const proposedDateText = typeof args.proposedDateText === 'string' ? args.proposedDateText.trim() : null;
  const proposedSlot = typeof args.proposedSlot === 'string' ? args.proposedSlot.trim() : null;
  const message = typeof args.message === 'string' ? args.message.trim() : (proposedDateText || '');
  const style = context?.userStyle || 'english';
  return handleExistingBookingModification({
    message,
    referenceCode,
    proposedDateText,
    proposedSlot,
    style
  });
}

/**
 * Safely rejects unauthenticated/unsupported existing-booking cancellation, preserves original
 * bookings, promises no unverified refunds, and reports missing backend/policy/auth dependencies.
 */
function handleSafeCancelExistingBooking(args, context) {
  const referenceCode = typeof args.referenceCode === 'string' ? args.referenceCode.trim() : null;
  const style = context?.userStyle || 'english';
  return handleExistingBookingCancellation({ referenceCode, style });
}

