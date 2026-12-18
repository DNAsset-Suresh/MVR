import { isDbConfigured } from '../config/db.js';
import { isEmailConfigured } from './emailService.js';
import { getVerifiedAvailability, summarizeDaySlots } from './availabilityService.js';
import { extractDateFromText, extractTimeAndSlot, formatExactDate } from './dateParserService.js';
import { getAvailabilityVersion } from './availabilityEvents.js';
import { BOOKING_PRICING_POLICY, OFFICIAL_SERVICES } from './serviceCatalog.js';

export const OFFICIAL_DESK_CONTACT = {
  email: 'eethalentertainers@gmail.com',
  phone: '+91 9751815145',
  location: 'Chennai & Madurai'
};

/**
 * Remembers the most recently verified open availability option on the session
 * (without holding or creating any booking) so follow-ups like "Book that available slot" work.
 */
export function rememberSessionAvailability(session, { eventDate = null, preferredSlot = null } = {}) {
  if (!session || !eventDate) return;
  session.lastAvailability = {
    eventDate,
    preferredSlot: preferredSlot || null,
    availabilityVersion: getAvailabilityVersion(),
    checkedAt: Date.now()
  };
}

/**
 * Detects natural follow-up phrases referring back to an option just shown during availability check.
 */
export function isReferencingPreviousSlot(text) {
  if (!text || typeof text !== 'string') return false;
  return /\b(?:book\s+(?:that|this)(?:\s+available)?\s*(?:slot|date|one|time)?|book\s+it|take\s+that\s+(?:slot|date))\b|அந்த\s*(?:தேதி|slot|நேரம்)|antha\s*(?:date|slot)/iu.test(text);
}

/**
 * Inspects actual configured backend/auth/policy capabilities dynamically without inventing rules.
 */
export function getBookingLifecycleCapabilities() {
  return {
    dbConfigured: isDbConfigured(),
    emailConfigured: isEmailConfigured(),
    authVerificationConfigured: false,
    existingBookingRetrievalSupported: false,
    existingBookingModificationSupported: false,
    existingBookingCancellationSupported: false,
    modificationPolicyConfigured: false,
    cancellationPolicyConfigured: false,
    timezone: 'Asia/Kolkata',
    pricingPolicy: BOOKING_PRICING_POLICY,
    officialContact: OFFICIAL_DESK_CONTACT,
    missingDependencies: [
      'Server-side user authentication and booking-ownership verification API (LoginModal currently stores local browser session only; reference code alone cannot grant access).',
      'Official post-confirmation modification policy (allowed changes, reschedule deadlines, max modifications, and applicable fees).',
      'Official cancellation and refund policy (cancellation deadlines, eligibility rules, fee schedule, and payment-verified refund workflow if paid fees are added later).',
      'Backend endpoints for authenticated booking retrieval (GET /api/bookings), modification (PATCH /api/bookings/:referenceCode), and cancellation (POST /api/bookings/:referenceCode/cancel).'
    ]
  };
}

function hasExplicitSubmittedBookingReference(text) {
  return /\b(?:INSP|MVR-BK)-\d{4}-[A-Z0-9]+\b/i.test(String(text || ''))
    || /\b(?:confirmed|existing|previous|old|submitted|already\s+booked|my\s+booked)\b|ஏற்கனவே\s*(?:புக்|முன்பதிவு)|உறுதி\s*செய்த/iu.test(String(text || ''));
}

/**
 * Detects informational questions about cancellation, rescheduling, modification, or refund policies.
 * Asking about policies must NEVER trigger cancellation or start a booking.
 */
export function isBookingPolicyQuestion(text) {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  const hasPolicyTopic = /\b(?:cancellation|reschedul(?:e|ing)|modification|refund|rebook(?:ing)?|penalty|deadlines?)\b|\b(?:cancel|change|modify|reschedule)\b.*\b(?:policy|policies|rules?|terms|conditions?|fees?|charges?|deadline|refund)\b|\b(?:policy|policies|rules?|terms|conditions?)\b.*\b(?:cancel|change|modify|booking|refund)\b|ரத்து\s*(?:விதி|விதிகள்|விதிமுறை|கட்டணம்|கொள்கை|நிபந்தனை)|மாற்றும்\s*(?:விதி|விதிகள்|விதிமுறை)|திருப்பிச்\s*செலுத்த|refund\s*policy|cancel\s*policy/iu.test(trimmed);

  const hasWhatHowQuestionAboutCancel =
    /\b(?:what\s+is|what\s+are|tell\s+me\s+about|explain|how\s+does|can\s+i|is\s+it\s+possible|what\s+happens\s+if)\b.*\b(?:cancel(?:lation)?|refund|reschedule)\b|ரத்து\s*செய்ய\s*முடியுமா|ரத்து\s*பண்ணா|பணம்\s*திரும்ப/iu.test(trimmed);

  if (/\bwhich\s+(?:date|dates|slot|slots)\b|available-ஆ/iu.test(trimmed)) {
    return false;
  }

  return hasPolicyTopic || hasWhatHowQuestionAboutCancel;
}

/**
 * Detects requests to view/retrieve previously submitted bookings.
 */
export function isExistingBookingLookupRequest(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  return (
    /\b(?:my|show|find|view|check|get|list)\s+(?:existing\s+|confirmed\s+)?bookings?\b/i.test(lower)
    || /\bbooking\s+(?:status|details|history)\b/i.test(lower)
    || /\b(?:check|track|status\s+of)\b.*\b(?:INSP|MVR-BK)-\d{4}-[A-Z0-9]+\b/i.test(text)
    || /என்னோட\s*(?:booking|முன்பதிவு)\s*(?:status|விபரம்|காட்டு|பார்க்க)|என்\s*முன்பதிவு(?:களை|களின்\s*நிலை)/iu.test(text)
    || /\ben(?:noda)?\s+booking\s*(?:status|details|kaattu|paakkanum)\b/i.test(lower)
  );
}

/**
 * Detects requests to change/reschedule an existing submitted booking (rather than an active draft).
 */
export function isExistingBookingModificationRequest(text, activeDraft = null) {
  if (!text || typeof text !== 'string') return false;
  if (isBookingPolicyQuestion(text)) return false;

  const hasActiveUnconfirmedDraft = Boolean(
    activeDraft && activeDraft.active && !activeDraft.submittedBooking
  );
  const explicitExistingRef = hasExplicitSubmittedBookingReference(text);

  // When an unconfirmed draft is in progress, normal edits target that draft unless user explicitly refers to a submitted/confirmed booking.
  if (hasActiveUnconfirmedDraft && !explicitExistingRef) {
    return false;
  }

  return (
    /\b(?:change|modify|update|reschedule|move|shift|postpone|prepone)\s+(?:my|the|an|this|that)?\s*(?:existing\s+|confirmed\s+)?(?:booking|reservation|appointment|slot|event\s*date|booking\s*time|booking\s*date)\b/i.test(text)
    || /\b(?:switch|move)\s+(?:my\s+)?booking\b/i.test(text)
    || /(?:என்னோட|என்|முன்பதிவு|புக்கிங்|booking)(?:-ஐ|-ஐயும்|\s+ஐ)?\s*(?:.*)?(?:மாற்றணும்|மாத்தணும்|மாற்றவும்|மாற்ற\s*முடியுமா|மாத்த\s*முடியுமா|தேதி\s*மாற்ற)/iu.test(text)
    || /வேற\s*(?:date|தேதி|slot|நேரம்)(?:-க்கு|க்கு)?\s*(?:மாற்ற|மாத்த)/iu.test(text)
    || /\b(?:ennoda|en)\s+booking.*(?:mathanum|maathanum|change|shift|reschedule)/i.test(text)
  );
}

/**
 * Detects requests to cancel an existing submitted booking (rather than an active draft or policy question).
 */
export function isExistingBookingCancellationRequest(text, activeDraft = null) {
  if (!text || typeof text !== 'string') return false;
  if (isBookingPolicyQuestion(text)) return false;

  const hasActiveUnconfirmedDraft = Boolean(
    activeDraft && activeDraft.active && !activeDraft.submittedBooking
  );
  const explicitExistingRef = hasExplicitSubmittedBookingReference(text);

  // If an unconfirmed draft is active and user didn't mention a confirmed reference, handle as draft cancellation.
  if (hasActiveUnconfirmedDraft && !explicitExistingRef) {
    return false;
  }

  return (
    /\b(?:cancel|revoke|call\s*off)\s+(?:my|the|an|our)?\s*(?:existing\s+|confirmed\s+)?(?:booking|reservation|appointment)\b/i.test(text)
    || /\bcancel\s+booking\s+(?:INSP|MVR-BK)-/i.test(text)
    || /(?:என்|என்னோட)?\s*(?:booking|முன்பதிவு|புக்கிங்)(?:-ஐ)?\s*(?:.*)?(?:cancel\s*(?:பண்ணணும்|பண்ணுங்க|செய்)|ரத்து\s*(?:செய்யணும்|பண்ணணும்|செய்யவும்|செய்))/iu.test(text)
    || /\b(?:en|ennoda)\s+booking\s*cancel\s*(?:pannanum|pannunga|pannu|seiyanum)/i.test(text)
  );
}

/**
 * Returns grounded booking policy, pricing, duration, timezone, and missing self-service dependencies.
 */
export function handleGetBookingPolicies({ style = 'english' } = {}) {
  const caps = getBookingLifecycleCapabilities();
  const durations = OFFICIAL_SERVICES.map((s) => `${s.title}: ${s.duration}`);

  const replyEnglish =
    `On this website, speaking booking requests are free confirmation requests (${BOOKING_PRICING_POLICY.displayEnglish}; timezone: ${caps.timezone}). ` +
    `Before submitting in chat, you can change details or cancel your unconfirmed draft anytime. ` +
    `For already-confirmed bookings, automated self-service modification/cancellation deadlines, fee rules, and refund rules are not configured online yet (so no cancellation fee or refund timeline can be promised here). ` +
    `For changes or cancellations of a confirmed booking, please contact the MVR Coordination Desk at ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone}.`;

  const replyTamil =
    `இந்த வலைத்தளத்தில் நிகழ்ச்சி முன்பதிவு கோரிக்கைகள் இலவச உறுதிப்படுத்தல் கோரிக்கைகளாகும் (${BOOKING_PRICING_POLICY.displayTamil}; நேர மண்டலம்: ${caps.timezone}). ` +
    `உறுதிப்படுத்தும் முன் இங்கே விவரங்களை மாற்றலாம் அல்லது வரைவுக் கோரிக்கையை ரத்து செய்யலாம். ` +
    `ஏற்கனவே உறுதிப்படுத்தப்பட்ட முன்பதிவுகளுக்கான ஆன்லைன் மாற்றம்/ரத்து கால வரம்புகள், கட்டண விதிகள் மற்றும் பணத்தைத் திரும்பப் பெறும் (refund) விதிகள் இன்னும் அமைப்பில் சேர்க்கப்படவில்லை. ` +
    `உறுதிப்படுத்தப்பட்ட முன்பதிவு மாற்றம் அல்லது ரத்துக்கு ${OFFICIAL_DESK_CONTACT.email} அல்லது ${OFFICIAL_DESK_CONTACT.phone} வழியாக MVR ஒருங்கிணைப்பு அலுவலகத்தைத் தொடர்பு கொள்ளவும்.`;

  const replyTanglish =
    `Intha website-la speaking booking requests free confirmation request thaan (${BOOKING_PRICING_POLICY.displayTanglish}; timezone: ${caps.timezone}). ` +
    `Confirm panrathukku munnadi neenga details change pannalam illa draft-ah cancel pannalam. ` +
    `Aana already confirm aana bookings-kku online change/cancel deadlines, fee rules, and refund rules intha system-la innum configure pannala. ` +
    `Confirmed booking update illa cancel-ku ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone} moolama MVR desk-ah contact pannunga.`;

  const message = style === 'tamil' ? replyTamil : style === 'tanglish' ? replyTanglish : replyEnglish;

  return {
    success: true,
    action: 'getBookingPolicies',
    type: 'bookingPolicies',
    policyConfigured: false,
    pricingPolicy: BOOKING_PRICING_POLICY,
    timezone: caps.timezone,
    serviceDurations: durations,
    selfServiceModificationSupported: false,
    selfServiceCancellationSupported: false,
    authVerificationConfigured: false,
    cancellationTermsSummary: replyEnglish,
    missingDependencies: caps.missingDependencies,
    officialContact: OFFICIAL_DESK_CONTACT,
    replyEnglish,
    replyTamil,
    replyTanglish,
    message
  };
}

/**
 * Safely enforces that booking lookup requires server-verified authentication/ownership
 * (never reference code alone or client-forged localStorage session), and reports missing backend support honestly.
 */
export function handleExistingBookingLookup({ referenceCode = null, style = 'english' } = {}) {
  const caps = getBookingLifecycleCapabilities();
  const providedRefOnlyNote = referenceCode
    ? 'A booking reference alone cannot verify identity or grant access to booking records. '
    : '';

  const replyEnglish =
    `${providedRefOnlyNote}I cannot retrieve existing confirmed bookings in chat because server-side identity verification (user authentication beyond local demo login) and an authenticated booking lookup endpoint are not yet connected on the backend. ` +
    `To check an existing confirmed booking safely, please contact ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone}.`;

  const replyTamil =
    `குறிப்பு எண் (booking reference) மட்டும் அடையாள சரிபார்ப்பாகப் பயன்படுத்தப்பட மாட்டாது. ` +
    `பாதுகாப்பான சர்வர் பயனர் சரிபார்ப்பு (authentication) மற்றும் முன்பதிவு பார்வை வசதி (lookup endpoint) இன்னும் இணையதள சர்வரில் அமைக்கப்படாததால், உறுதிப்படுத்தப்பட்ட முன்பதிவுகளை இங்கே காட்ட முடியாது. ` +
    `உங்கள் முன்பதிவு நிலையைத் தெரிந்துகொள்ள ${OFFICIAL_DESK_CONTACT.email} அல்லது ${OFFICIAL_DESK_CONTACT.phone} எண்ணில் தொடர்பு கொள்ளவும்.`;

  const replyTanglish =
    `Booking reference code mattum vachu identity verify panni booking details kaatta mudiyathu. ` +
    `Server-side user authentication and authenticated booking lookup endpoint innum backend-la connect aagala. ` +
    `Ungaloda confirmed booking details check panna ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone}-ku contact pannunga.`;

  return {
    success: false,
    action: 'getExistingBookings',
    type: 'existingBookingLookupBlocked',
    code: 'AUTH_VERIFICATION_REQUIRED',
    authorized: false,
    authVerificationConfigured: false,
    endpointSupported: false,
    bookings: [],
    bookingCreated: false,
    cancelled: false,
    missingDependencies: caps.missingDependencies,
    officialContact: OFFICIAL_DESK_CONTACT,
    replyEnglish,
    replyTamil,
    replyTanglish,
    message: style === 'tamil' ? replyTamil : style === 'tanglish' ? replyTanglish : replyEnglish
  };
}

/**
 * Safely handles existing-booking modification requests:
 * - Never trusts reference-only or unauthenticated client sessions
 * - Never creates a duplicate/replacement booking or cancels an original booking
 * - Optionally checks live availability (read-only) if the user proposed a target date/slot
 * - Reports exact missing auth, policy, and backend modification dependencies honestly
 */
export async function handleExistingBookingModification({
  message = '',
  referenceCode = null,
  proposedDateText = null,
  proposedSlot = null,
  style = 'english'
} = {}) {
  const caps = getBookingLifecycleCapabilities();
  const combinedText = [message, proposedDateText, proposedSlot].filter(Boolean).join(' ');
  const parsedDate = extractDateFromText(proposedDateText || combinedText, {
    language: style === 'tamil' ? 'ta-IN' : 'en-US'
  });
  const parsedTime = extractTimeAndSlot(proposedSlot || combinedText);
  const effSlot = proposedSlot || parsedTime.slot || parsedDate.preferredSlot || null;

  let proposedAvailabilityNote = null;
  if (parsedDate.found && parsedDate.isValid && !parsedDate.requiresClarification && parsedDate.normalizedDate) {
    const live = await getVerifiedAvailability(parsedDate.normalizedDate);
    if (live.success && live.dbConnected && live.availabilityVerified) {
      const summary = summarizeDaySlots(parsedDate.normalizedDate, live.slots || [], { requestedSlot: effSlot });
      const openSlotsList = summary.availableSlots.map((s) => `${s.slot_time}${s.label ? ` (${s.label})` : ''}`).join(', ');
      proposedAvailabilityNote = {
        date: parsedDate.normalizedDate,
        displayDate: formatExactDate(parsedDate.normalizedDate, style),
        checkedReadOnly: true,
        available: effSlot ? summary.requestedSlotAvailable : summary.availableSlots.length > 0,
        openSlotsList
      };
    }
  }

  const availSnippetEn = proposedAvailabilityNote
    ? (proposedAvailabilityNote.available
      ? ` Read-only calendar check: ${proposedAvailabilityNote.displayDate} currently shows open slot(s) (${proposedAvailabilityNote.openSlotsList}) — not held or booked.`
      : ` Read-only calendar check: ${proposedAvailabilityNote.displayDate} currently has no matching open slot for that request.`)
    : '';
  const availSnippetTa = proposedAvailabilityNote
    ? (proposedAvailabilityNote.available
      ? ` நேரடி அட்டவணை சரிபார்ப்பு: ${proposedAvailabilityNote.displayDate} அன்று (${proposedAvailabilityNote.openSlotsList}) காலி நேரங்கள் உள்ளன (இன்னும் முன்பதிவு செய்யப்படவில்லை).`
      : ` நேரடி அட்டவணை சரிபார்ப்பு: ${proposedAvailabilityNote.displayDate} அன்று கேட்ட நேரம் தற்போது காலியாக இல்லை.`)
    : '';
  const availSnippetTg = proposedAvailabilityNote
    ? (proposedAvailabilityNote.available
      ? ` Live availability check: ${proposedAvailabilityNote.displayDate} anru (${proposedAvailabilityNote.openSlotsList}) slots open-a irukku (innum hold/book pannala).`
      : ` Live availability check: ${proposedAvailabilityNote.displayDate} anru antha slot open-a illa.`)
    : '';

  const refNoticeEn = referenceCode ? 'A booking reference alone does not grant access. ' : '';

  const replyEnglish =
    `${refNoticeEn}I cannot modify an already-submitted booking directly in chat because automated self-service booking changes require: ` +
    `(1) server-verified user identity/ownership authentication (not yet enabled on the backend), ` +
    `(2) official modification policy rules (deadlines and fee terms, not yet configured), and ` +
    `(3) a backend booking-modification endpoint. ` +
    `Your original booking remains untouched—no cancellation or replacement booking was created.${availSnippetEn} ` +
    `Please contact our coordination desk at ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone} to request this change.`;

  const replyTamil =
    `ஏற்கனவே உறுதிப்படுத்தப்பட்ட முன்பதிவை இங்கே நேரடியாக மாற்ற முடியாது; அதற்கான: ` +
    `(1) சர்வர் பயனர் அடையாள சரிபார்ப்பு (authentication), ` +
    `(2) அதிகாரப்பூர்வ மாற்ற விதிகள்/கால வரம்புகள்/கட்டண விதிமுறைகள், மற்றும் ` +
    `(3) சர்வர் மாற்ற (modification) API இன்னும் அமைக்கப்படவில்லை. ` +
    `உங்கள் அசல் முன்பதிவு எதுவும் மாற்றப்படவோ ரத்து செய்யப்படவோ இல்லை; புதிய மாற்று முன்பதிவும் உருவாக்கப்படவில்லை.${availSnippetTa} ` +
    `தயவுசெய்து ${OFFICIAL_DESK_CONTACT.email} அல்லது ${OFFICIAL_DESK_CONTACT.phone} வழியாக ஒருங்கிணைப்பு அலுவலகத்தைத் தொடர்பு கொள்ளவும்.`;

  const replyTanglish =
    `Already submit panna booking-ah inga direct-a change panna mudiyathu, eanna ` +
    `(1) server-side identity/ownership verification, (2) official modification deadline & fee policy, and (3) backend modification endpoint innum setup pannala. ` +
    `Unga original booking appadiye irukkum — cancel-um aagala, pudhu booking-um create pannala.${availSnippetTg} ` +
    `Intha change-ku please ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone}-la MVR desk-ah contact pannunga.`;

  return {
    success: false,
    action: 'modifyExistingBooking',
    type: 'existingBookingModificationUnsupported',
    code: referenceCode ? 'AUTH_VERIFICATION_REQUIRED' : 'MODIFICATION_NOT_CONFIGURED',
    authorized: false,
    modified: false,
    originalBookingPreserved: true,
    bookingCreated: false,
    cancelled: false,
    proposedAvailability: proposedAvailabilityNote,
    missingDependencies: caps.missingDependencies,
    officialContact: OFFICIAL_DESK_CONTACT,
    replyEnglish,
    replyTamil,
    replyTanglish,
    message: style === 'tamil' ? replyTamil : style === 'tanglish' ? replyTanglish : replyEnglish
  };
}

/**
 * Safely handles existing-booking cancellation requests:
 * - Never trusts reference-only or client localStorage sessions
 * - Never claims cancellation or promises unverified refunds
 * - Preserves original records and lists exact missing auth, policy, and backend cancellation dependencies
 */
export function handleExistingBookingCancellation({ referenceCode = null, style = 'english' } = {}) {
  const caps = getBookingLifecycleCapabilities();
  const refNoticeEn = referenceCode ? 'A booking reference alone cannot authorize cancellation. ' : '';

  const replyEnglish =
    `${refNoticeEn}I cannot cancel an already-submitted booking here because automated cancellation requires: ` +
    `(1) server-verified identity/ownership authentication (not yet connected), ` +
    `(2) verified cancellation eligibility, deadline, fee, and refund policy rules (none are configured online yet; online booking requests carry a ₹0 confirmation fee with no payment/refund gateway connected), and ` +
    `(3) a backend booking-cancellation endpoint. ` +
    `No booking has been cancelled and no refund is promised or initiated. Please contact ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone} to request cancellation.`;

  const replyTamil =
    `ஏற்கனவே சமர்ப்பிக்கப்பட்ட முன்பதிவை இங்கே தானாக ரத்து செய்ய முடியாது; அதற்கான: ` +
    `(1) சர்வர் பயனர் அடையாள சரிபார்ப்பு (authentication), ` +
    `(2) ரத்து தகுதி, கால வரம்பு, கட்டணம் மற்றும் பணம் திரும்பப் பெறும் (refund) விதிகள் (ஆன்லைன் கோரிக்கைகள் ₹0 உறுதிப்படுத்தல் கோரிக்கைகள் ஆகும்; கட்டண/பணம் திரும்பப் பெறும் அமைப்பு இல்லை), மற்றும் ` +
    `(3) சர்வர் ரத்து (cancellation) API இன்னும் இணைக்கப்படவில்லை. ` +
    `எந்த முன்பதிவும் ரத்து செய்யப்படவில்லை; எந்தவொரு refund தொகையும் உறுதி செய்யப்படவில்லை. ரத்து கோர ${OFFICIAL_DESK_CONTACT.email} அல்லது ${OFFICIAL_DESK_CONTACT.phone} வழியாகத் தொடர்பு கொள்ளவும்.`;

  const replyTanglish =
    `Already submit panna booking-ah inga cancel panna mudiyathu, eanna ` +
    `(1) server-side identity/ownership verification, (2) official cancellation deadline/fee/refund policy (booking requests ₹0 confirmation requests thaan, refund system illa), and (3) backend cancellation endpoint innum configure pannala. ` +
    `Entha booking-um cancel aagala, entha refund-um promise pannala. Cancel request panna ${OFFICIAL_DESK_CONTACT.email} or ${OFFICIAL_DESK_CONTACT.phone}-la MVR desk-ah contact pannunga.`;

  return {
    success: false,
    action: 'cancelExistingBooking',
    type: 'existingBookingCancellationUnsupported',
    code: referenceCode ? 'AUTH_VERIFICATION_REQUIRED' : 'CANCELLATION_NOT_CONFIGURED',
    authorized: false,
    cancelled: false,
    originalBookingPreserved: true,
    bookingCreated: false,
    refundStatus: 'not_applicable',
    applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
    missingDependencies: caps.missingDependencies,
    officialContact: OFFICIAL_DESK_CONTACT,
    replyEnglish,
    replyTamil,
    replyTanglish,
    message: style === 'tamil' ? replyTamil : style === 'tanglish' ? replyTanglish : replyEnglish
  };
}

