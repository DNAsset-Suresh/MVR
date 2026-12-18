import { randomUUID } from 'node:crypto';
import {
  OFFICIAL_SERVICES,
  OFFICIAL_SERVICE_TITLES,
  BOOKING_PRICING_POLICY,
  REQUIRED_BOOKING_FIELDS,
  getServiceByTitle,
  normalizeServiceType,
  normalizeEventFormat,
  getApplicablePriceLabel
} from './serviceCatalog.js';
import {
  extractDateFromText,
  extractTimeAndSlot,
  formatExactDate
} from './dateParserService.js';
import {
  getVerifiedAvailability,
  evaluateDateSlots,
  findAlternativeAvailability,
  summarizeDaySlots
} from './availabilityService.js';
import {
  validateBookingPayload,
  createBookingWithTransaction,
  lookupBookingByIdempotencyKey
} from './bookingService.js';
import { getAvailabilityVersion, publishAvailabilityUpdate } from './availabilityEvents.js';
import { isBookingPolicyQuestion } from './bookingLifecycleService.js';

const KNOWN_CITIES = [
  'chennai', 'madurai', 'coimbatore', 'bengaluru', 'bangalore', 'trichy',
  'tiruchirappalli', 'salem', 'tirunelveli', 'erode', 'vellore', 'thanjavur',
  'tuticorin', 'thoothukudi', 'nagercoil', 'kanchipuram', 'hosur', 'karur',
  'dindigul', 'pollachi', 'kumbakonam', 'pondicherry', 'puducherry', 'hyderabad',
  'mumbai', 'delhi', 'pune', 'kochi', 'thiruvananthapuram', 'kolkata',
  'சென்னை', 'மதுரை', 'கோவை', 'கோயம்புத்தூர்', 'பெங்களூர்', 'திருச்சி', 'சேலம்', 'திருநெல்வேலி', 'ஈரோடு', 'வேலூர்', 'தஞ்சாவூர்'
];

const SPOKEN_DIGIT_WORDS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  'பூஜ்ஜியம்': '0', 'ஒன்று': '1', 'இரண்டு': '2', 'மூன்று': '3', 'நான்கு': '4',
  'ஐந்து': '5', 'ஆறு': '6', 'ஏழு': '7', 'எட்டு': '8', 'ஒன்பது': '9'
};

const FIELD_LABELS = {
  serviceType: {
    english: `service type (${OFFICIAL_SERVICE_TITLES.join(', ')})`,
    tamil: `நிகழ்ச்சி வகை (${OFFICIAL_SERVICES.map((s) => `${s.title} / ${s.titleTamil}`).join(', ')})`,
    tanglish: `service type (${OFFICIAL_SERVICE_TITLES.join(', ')})`
  },
  eventDate: {
    english: 'event date (including day and month, e.g., November 20, 2026)',
    tamil: 'நிகழ்ச்சி தேதி (மாதம், நாள் மற்றும் வருடத்துடன்)',
    tanglish: 'event date (day and month, e.g., November 20)'
  },
  preferredSlot: {
    english: 'preferred time slot (Morning / First Slot or Afternoon-Evening / Second Slot)',
    tamil: 'நேரம் (காலை / மதியம்-மாலை)',
    tanglish: 'time slot (Morning / Evening)'
  },
  eventFormat: {
    english: 'event format (In-Person Keynote, Virtual Keynote, Hybrid Event, or Workshop)',
    tamil: 'நிகழ்வு முறை (நேரடி / ஆன்லைன் / ஹைப்ரிட்)',
    tanglish: 'event format (In-Person / Online / Hybrid / Workshop)'
  },
  audienceSize: {
    english: 'expected audience size (for example, 150 attendees)',
    tamil: 'பார்வையாளர்கள் எண்ணிக்கை (எ.கா. 150 பேர்)',
    tanglish: 'audience size (e.g. 150 attendees)'
  },
  organizerName: {
    english: 'organizer full name',
    tamil: 'ஏற்பாட்டாளர் பெயர்',
    tanglish: 'ungal full name'
  },
  phone: {
    english: 'contact phone number',
    tamil: 'தொலைபேசி எண்',
    tanglish: 'phone number'
  },
  email: {
    english: 'email address',
    tamil: 'மின்னஞ்சல் முகவரி (email)',
    tanglish: 'email address'
  },
  organization: {
    english: 'organization or institution name',
    tamil: 'நிறுவனம் அல்லது கல்லூரி பெயர்',
    tanglish: 'organization / college name'
  },
  city: {
    english: 'city or venue location',
    tamil: 'நகரம் அல்லது இடம்',
    tanglish: 'city / venue location'
  }
};

export function createInitialBookingDraft(style = 'english') {
  return {
    draftId: randomUUID(),
    idempotencyKey: randomUUID(),
    active: true,
    stage: 'collecting',
    style,
    serviceType: null,
    eventDate: null,
    displayDate: null,
    exactEventDate: null,
    preferredSlot: null,
    matchedDbSlotTime: null,
    offeredSlots: [],
    suggestedAlternatives: [],
    eventFormat: null,
    audienceSize: null,
    organizerName: null,
    email: null,
    phone: null,
    organization: null,
    city: null,
    themeNotes: null,
    expectedField: null,
    missingFields: [...REQUIRED_BOOKING_FIELDS],
    pendingDateClarification: null,
    availabilityChecked: false,
    slotAvailable: false,
    summaryShown: false,
    awaitingConfirmation: false,
    summaryVersion: 0,
    summaryExpiresAt: null,
    submittedBooking: null,
    emailDelivery: null,
    applicablePriceInr: BOOKING_PRICING_POLICY.amountInr
  };
}

export function normalizeDraftShape(draft) {
  const base = createInitialBookingDraft(draft?.style || 'english');
  if (!draft || typeof draft !== 'object') return base;
  return {
    ...base,
    ...draft,
    missingFields: Array.isArray(draft.missingFields) ? draft.missingFields : [...REQUIRED_BOOKING_FIELDS],
    offeredSlots: Array.isArray(draft.offeredSlots) ? draft.offeredSlots : [],
    suggestedAlternatives: Array.isArray(draft.suggestedAlternatives) ? draft.suggestedAlternatives : []
  };
}

export function computeMissingFields(draft = {}) {
  return REQUIRED_BOOKING_FIELDS.filter((key) => {
    const val = draft[key];
    return !val || typeof val !== 'string' || !val.trim();
  });
}

export function extractPhoneFromText(text, { allowBare = false } = {}) {
  if (!text || typeof text !== 'string') return null;

  // Support spoken digit words when user is answering phone prompt
  if (allowBare) {
    const tokens = text.toLowerCase().replace(/\bplus\s+/g, '+').split(/[\s,-]+/);
    const mapped = tokens.map((w) => SPOKEN_DIGIT_WORDS[w] ?? w).join('');
    if (/^\+?\d{7,15}$/.test(mapped)) {
      return mapped;
    }
  }

  const cleanedSpoken = text.replace(/\bplus\s+/gi, '+');
  const phoneRegex = /(?:\+?\d{1,3}[\s-]?)?(?:[6-9]\d{4}[\s-]?\d{5}|\d{3,5}[\s-]?\d{3,5}[\s-]?\d{0,4}|\d{7,12})/g;
  const matches = cleanedSpoken.match(phoneRegex) || [];
  for (const candidate of matches) {
    if (/^20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(candidate.trim())) continue;
    const digits = candidate.replace(/[^\d]/g, '');
    if (digits.length >= 7 && digits.length <= 13) {
      if (!allowBare && digits.length < 8 && !/phone|mobile|call|contact|number|எண்/i.test(text)) {
        continue;
      }
      return candidate.trim().startsWith('+') ? `+${digits}` : digits;
    }
  }
  return null;
}

export function extractEmailFromText(text) {
  if (!text || typeof text !== 'string') return null;
  const normalized = text
    .trim()
    .replace(/\s+(?:at|அட்)\s+(?=[a-z0-9.-]+\s+(?:dot|டாட்)\s+)/gi, '@')
    .replace(/\s+(?:dot|டாட்)\s+/gi, '.');
  const match = normalized.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (match) return match[0].toLowerCase();

  // Handle "name at domain dot com" without extra words around
  const compact = text
    .toLowerCase()
    .replace(/\s+(?:at|அட்)\s+/g, '@')
    .replace(/\s+(?:dot|டாட்)\s+/g, '.')
    .replace(/\s+/g, '');
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(compact) ? compact : null;
}

export function extractAudienceSizeFromText(text, { allowBareNumber = false } = {}) {
  if (!text || typeof text !== 'string') return null;
  const rangeMatch = text.match(/(\d{1,5})\s*(?:-|to|–)\s*(\d{1,5})\s*(?:people|persons|attendees|students|employees|staff|guests|members|participants|pax|audience|பேர்|மாணவர்கள்|நபர்கள்)?/i);
  if (rangeMatch && !/^20\d{2}$/.test(rangeMatch[1])) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    if (a >= 5 && b >= a) {
      return `${a} - ${b} Attendees`;
    }
  }

  const countMatch = text.match(/(?:about|around|approx\.?|nearly|for)?\s*(\d{1,5})\s*(?:(?:people|persons|attendees|students|employees|staff|guests|members|participants|pax|audience|kids|per)\b|(?:பேர்|மாணவர்கள்|நபர்கள்)(?=$|[\s,.!?]))/i);
  if (countMatch) {
    return `${countMatch[1]} Attendees`;
  }

  if (allowBareNumber) {
    const bare = text.match(/\b(\d{1,5})\b/);
    if (bare) {
      const n = parseInt(bare[1], 10);
      if (n >= 1 && n <= 50000) return `${n} Attendees`;
    }
  }
  return null;
}

export function extractCityFromText(text, { allowPlainPhrase = false } = {}) {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();

  for (const city of KNOWN_CITIES) {
    if (city.match(/[\u0B80-\u0BFF]/)) {
      if (text.includes(city)) return city;
    } else if (new RegExp(`\\b${city}\\b`, 'i').test(lower)) {
      return city.charAt(0).toUpperCase() + city.slice(1);
    }
  }

  const explicitCity = text.match(/\b(?:city|venue|location)\s*(?:to|as|is|:)?\s*([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF\s.-]{1,40}?)(?=[,.!?]|$|\s+(?:for|on|at|with|and|my|email|phone)\b)/i);
  if (explicitCity && explicitCity[1]) {
    const candidate = explicitCity[1].trim();
    if (!/^(what|which|where)$/i.test(candidate) && candidate.length >= 2) {
      return candidate;
    }
  }

  const inCity = text.match(/\b(?:in|at)\s+([A-Z][a-zA-Z\s.-]{2,35}?)(?=[,.!?]|$|\s+(?:for|on|at|with|and|my|email|phone)\b)/);
  if (inCity) {
    const candidate = inCity[1].trim();
    if (!/(morning|afternoon|evening|night|person|virtual|online|hybrid|workshop|corporate|youth|team|slot|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i.test(candidate)) {
      return candidate;
    }
  }

  if (allowPlainPhrase && text.trim().length >= 2 && text.trim().length <= 60) {
    const stripped = text.trim()
      .replace(/^yes[,\s]+but\s+/i, '')
      .replace(/^(?:change|edit|make|switch|set|update|correct)?\s*(?:the\s+)?(?:city|venue|location)\s*(?:to|as|is|:)?\s*/i, '')
      .trim();
    if (stripped.length >= 2 && !/^(yes|no|confirm|cancel|சரி|ஆம்)$/i.test(stripped)) return stripped;
  }
  return null;
}

export function extractOrganizerNameFromText(text, { allowPlainPhrase = false } = {}) {
  if (!text || typeof text !== 'string') return null;
  const patterns = [
    /(?:my\s+name\s+is|this\s+is|i\s+am|i'm|contact\s+name\s*[:=-]?|name\s*[:=-])\s*([A-Za-z.\s]{2,45}?)(?=[,.!?]|$|\s+(?:from|at|in|of|calling|booking|for|and|my|phone|email|mobile|@)\b)/i,
    /(?:என்\s*பெயர்|நான்)\s+([^\s,.!?]{2,35}(?:\s+[^\s,.!?]{1,25})?)/i,
    /(?:en\s*peyar|naan)\s+([A-Za-z.\s]{2,40}?)(?=[,.!?]|$|\s+(?:from|in|ku|la|book|pesuren)\b)/i
  ];
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const clean = m[1].trim();
      if (clean.length >= 2 && !/^(booking|speaking|corporate|youth|team|evening|morning)$/i.test(clean)) {
        return clean;
      }
    }
  }

  if (allowPlainPhrase) {
    const clean = text.trim()
      .replace(/^yes[,\s]+but\s+/i, '')
      .replace(/^(?:change|update)?\s*(?:my\s+|contact\s+)?name\s*(?:is|to|:)?\s*/i, '')
      .trim();
    if (clean.length >= 2 && clean.length <= 60 && !/@|\d{4,}/.test(clean) && !/^(yes|no|confirm|cancel|சரி|ஆம்)$/i.test(clean)) {
      return clean;
    }
  }
  return null;
}

export function extractOrganizationFromText(text, { allowPlainPhrase = false, detectedCity = null } = {}) {
  if (!text || typeof text !== 'string') return null;
  const tamilOrg = text.match(/(?:நிறுவனம்|கல்லூரி|பள்ளி)\s*[:=-]?\s*([A-Za-z0-9\u0B80-\u0BFF&.'\s-]{2,60}?)(?=[,.!?]|$)/i);
  if (tamilOrg && tamilOrg[1]) {
    return tamilOrg[1].trim();
  }

  const namedInstitution = text.match(/\b([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,3}\s+(?:College|University|School|Institute|Institution)(?:\s+of\s+[A-Za-z0-9&.\s-]{2,35})?)(?=[,.!?]|$|\s+(?:in|at|on|for|and|city)\b)/i);
  if (namedInstitution && namedInstitution[1]) {
    const inst = namedInstitution[1].trim();
    if (!/^(?:organization|organisation|company|college|university|school|institute|institution|org)$/i.test(inst)) {
      return inst;
    }
  }

  const explicitOrg = text.match(/\b(?:organization|organisation|company|college|university|school|institute|institution|org)\b\s*(?:name)?\s*(?:to|is|:)?\s*([A-Za-z0-9\u0B80-\u0BFF&.,\s-]{2,60}?)(?=[,.]|$|\s+(?:in|at|on|for|and|my|phone|email)\b)/i);
  if (explicitOrg && explicitOrg[1]) {
    return explicitOrg[1].trim();
  }

  const fromOrg = text.match(/\bfrom\s+([A-Za-z0-9\u0B80-\u0BFF&.\s-]{2,50}?)(?=[,.]|$|\s+(?:in|at|on|for|and|my|phone|email)\b)/i);
  if (fromOrg && fromOrg[1]) {
    const candidate = fromOrg[1].trim();
    const candidateCity = KNOWN_CITIES.some((c) => candidate.toLowerCase() === c.toLowerCase());
    if (!candidateCity && (!detectedCity || candidate.toLowerCase() !== detectedCity.toLowerCase())) {
      return candidate;
    }
  }

  if (allowPlainPhrase && text.trim().length >= 2 && text.trim().length <= 80 && !/@/.test(text)) {
    const stripped = text.trim()
      .replace(/^yes[,\s]+but\s+/i, '')
      .replace(/^(?:change|update)?\s*(?:organization|organisation|company|college|from)\s*(?:to|is|:)?\s*/i, '')
      .trim();
    if (stripped.length >= 2 && !/^(yes|no|confirm|cancel|சரி|ஆம்)$/i.test(stripped)) return stripped;
  }
  return null;
}

export function isExplicitModification(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  if (
    /\b(change|edit|modify|update|correct|replace|instead|actually|make\s+it|switch\s+to|shift\s+to|reschedule|move\s+to)\b/i.test(lower) ||
    /^yes[,\s]+but\b/i.test(lower) ||
    /\b(mathunga|maathunga|mathu|maathu|athu\s+venam|ila)\b/i.test(lower) ||
    /மாற்றவும்|மாத்துங்க|மாற்றுங்க|பதிலாக|திருத்த/.test(text)
  ) {
    return true;
  }
  return false;
}

export function isNegativeCancellation(text) {
  if (!text || typeof text !== 'string') return false;
  if (isBookingPolicyQuestion(text)) return false;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  if (/\?/.test(trimmed) && /\b(can|could|what|how|why|if|policy|rules?|fee|charge|refund)\b|முடியுமா|விதி|கட்டணம்|என்ன|எப்படி/iu.test(trimmed)) {
    return false;
  }

  return (
    /^(?:no|nope|nah|cancel|stop|abort|quit|exit|reset|never\s*mind|don'?t\s+confirm|do\s+not\s+confirm|don'?t\s+book|do\s+not\s+book)(?:[.!\s,]|$)/i.test(lower) ||
    /\b(?:cancel\s+(?:this|the\s+)?booking|do\s+not\s+confirm|don'?t\s+confirm|do\s+not\s+book|don'?t\s+proceed|forget\s+it)\b/i.test(lower) ||
    /^இல்லை[.!\s]*$/iu.test(trimmed) ||
    /வேண்டாம்|ரத்து|வெளியேறு|நிறுத்து|உறுதி\s*செய்யாதே/.test(trimmed) ||
    /\b(vendam|venam|vena|illa|illai|cancel\s+pannu(?:nga)?)\b/i.test(lower)
  );
}

export function isExplicitConfirmation(text) {
  if (!text || typeof text !== 'string') return false;
  if (isNegativeCancellation(text) || isExplicitModification(text)) return false;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  return (
    /^(?:yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|proceed|book|go\s+ahead|approve)(?:\s*[,.!]?\s*(?:please|confirm|book(?:\s+it)?|the\s+booking|proceed|go\s+ahead|now|it))*[.!]?$/i.test(lower) ||
    /\b(?:yes[,\s]+confirm|confirm\s+(?:this|the\s+)?booking|confirm\s+pannunga|confirm\s+pannu|seri\s+book\s+pannunga|seri\s+confirm|ok\s+book\s+pannunga|aamaa\s+confirm)\b/i.test(lower) ||
    /^(?:ஆமாம்|ஆம்|சரி(?:ங்க)?)(?:[\s,.!]*(?:முன்பதிவை\s*)?(?:உறுதி(?:\s*(?:செய்(?:யவும்|யலாம்|யுங்கள்)?|பண்ணு(?:ங்க)?))?|புக்\s*பண்ணு(?:ங்க)?|confirm\s*பண்ணு(?:ங்க)?))?[.!\s]*$/iu.test(trimmed) ||
    /^(?:முன்பதிவை\s*)?(?:உறுதி(?:\s*(?:செய்(?:யவும்|யலாம்|யுங்கள்)?|பண்ணு(?:ங்க)?))?|புக்\s*பண்ணு(?:ங்க)?|confirm\s*பண்ணு(?:ங்க)?)[.!\s]*$/iu.test(trimmed)
  );
}

function resolveSlotChoiceFromText(text, offeredSlots = []) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();

  if (Array.isArray(offeredSlots) && offeredSlots.length > 0) {
    if (/^\d+$/.test(trimmed)) {
      const idx = parseInt(trimmed, 10) - 1;
      if (offeredSlots[idx]) return offeredSlots[idx];
    }
    if (/^(first|1st|முதல்)$/i.test(trimmed) && offeredSlots[0]) return offeredSlots[0];
    if (/^(second|2nd|இரண்டாவது)$/i.test(trimmed) && offeredSlots[1]) return offeredSlots[1];

    const exactOffered = offeredSlots.find((s) => s.toLowerCase() === trimmed.toLowerCase());
    if (exactOffered) return exactOffered;
  }

  const timeRes = extractTimeAndSlot(trimmed);
  return timeRes.slot || null;
}

export function extractAllBookingFields(text, draft = {}, options = {}) {
  if (!text || typeof text !== 'string') return { fields: {}, dateResult: { found: false } };
  const expectedField = draft?.expectedField || null;
  const extracted = {};

  // 1. Service Type (avoid fuzzy 'college'/'company' aliasing when answering contact/venue/org prompts)
  const svc = (!['organization', 'organizerName', 'city', 'email', 'phone'].includes(expectedField) ||
    /\b(corporate workshops?|youth motivation|team building|கார்ப்பரேட் பயிலரங்கு|இளைஞர் ஊக்கமளிப்பு|குழு உருவாக்கம்)\b/i.test(text))
    ? normalizeServiceType(text)
    : null;
  if (svc) {
    extracted.serviceType = svc;
  }

  // 2. Event Date
  const dateResult = extractDateFromText(text, { referenceDate: options.referenceDate });
  if (dateResult.found && dateResult.isValid && !dateResult.requiresClarification && dateResult.normalizedDate) {
    extracted.eventDate = dateResult.normalizedDate;
    extracted.displayDate = dateResult.displayDate;
  }

  // 3. Time / Slot
  const slot = resolveSlotChoiceFromText(text, draft?.offeredSlots) || dateResult.preferredSlot || null;
  if (slot) {
    extracted.preferredSlot = slot;
  }

  // 4. Event Format
  const fmt = normalizeEventFormat(text);
  if (fmt) {
    extracted.eventFormat = fmt;
  }

  // 5. Email
  const email = extractEmailFromText(text);
  if (email) {
    extracted.email = email;
  }

  // 6. Phone
  const phone = extractPhoneFromText(text, { allowBare: expectedField === 'phone' });
  if (phone) {
    extracted.phone = phone;
  }

  // 7. Audience Size
  const audience = extractAudienceSizeFromText(text, { allowBareNumber: expectedField === 'audienceSize' });
  if (audience) {
    extracted.audienceSize = audience;
  }

  // 8. City
  const city = extractCityFromText(text, { allowPlainPhrase: expectedField === 'city' });
  if (city) {
    extracted.city = city;
  }

  // 9. Organizer Name
  const orgName = extractOrganizerNameFromText(text, { allowPlainPhrase: expectedField === 'organizerName' });
  if (orgName) {
    extracted.organizerName = orgName;
  }

  // 10. Organization
  const org = extractOrganizationFromText(text, {
    allowPlainPhrase: expectedField === 'organization',
    detectedCity: extracted.city || draft?.city
  });
  if (org) {
    extracted.organization = org;
  }

  // Only flag invalid service if user wasn't changing/providing another field or date
  if (expectedField === 'serviceType' && !extracted.serviceType && !dateResult.found && !isExplicitModification(text) && Object.keys(extracted).length === 0) {
    extracted.invalidServiceRequested = text.trim();
  }

  return { fields: extracted, dateResult };
}

function formatAlternativesList(alternatives, style = 'english') {
  const { sameDateAlternatives = [], upcomingAlternatives = [] } = alternatives || {};
  const lines = [];
  for (const row of sameDateAlternatives) {
    lines.push(`${String(row.slot_date || '').split('T')[0]} — ${row.slot_time}${row.label ? ` (${row.label})` : ''}`);
  }
  for (const row of upcomingAlternatives) {
    const entry = `${String(row.slot_date || '').split('T')[0]} — ${row.slot_time}${row.label ? ` (${row.label})` : ''}`;
    if (!lines.includes(entry)) lines.push(entry);
  }
  if (lines.length === 0) {
    if (style === 'tamil') return 'தற்போது காலியான தேதிகள் எதுவும் வெளியிடப்படவில்லை.';
    if (style === 'tanglish') return 'Currently entha available slots-um database-la publish aagala.';
    return 'No open speaking slots are currently published in the schedule database.';
  }
  return lines.slice(0, 5).join('; ');
}

function buildMissingFieldPrompt(missingFields, style = 'english', capturedSummary = '') {
  const nextField = missingFields[0];
  const remainingCount = missingFields.length;
  const ack = capturedSummary ? `${capturedSummary} ` : '';

  if (remainingCount <= 3 && remainingCount > 1) {
    const listText = missingFields
      .map((f) => FIELD_LABELS[f]?.[style] || FIELD_LABELS[f]?.english || f)
      .join(', ');
    if (style === 'tamil') {
      return `${ack}முன்பதிவைத் தொடர பின்வரும் விவரங்களைத் தெரிவிக்கவும்: ${listText}.`;
    }
    if (style === 'tanglish') {
      return `${ack}Booking-ah continue panna konjam details venum: ${listText} sollunga.`;
    }
    return `${ack}To complete your booking summary, please share: ${listText}.`;
  }

  const label = FIELD_LABELS[nextField]?.[style] || FIELD_LABELS[nextField]?.english || nextField;
  if (style === 'tamil') {
    return `${ack}தயவுசெய்து ${label} தெரிவிக்கவும்.`;
  }
  if (style === 'tanglish') {
    return `${ack}Please ${label} sollunga.`;
  }
  return `${ack}Please share the ${label}.`;
}

export function buildBookingSummaryObject(draft, style = 'english') {
  const resolvedSlot = draft.matchedDbSlotTime || draft.preferredSlot;
  const exactDate = formatExactDate(draft.eventDate, style);
  const priceDisplay = getApplicablePriceLabel(style);
  const svcMeta = getServiceByTitle(draft.serviceType);
  const duration = svcMeta?.duration || '90 - 120 Minutes Session + Q&A';
  const timezone = 'Asia/Kolkata (IST)';
  const cancellationTerms = {
    english: 'Free ₹0 confirmation request (no fee collected; online post-confirmation change/cancellation deadlines are not configured — contact eethalentertainers@gmail.com / +91 9751815145).',
    tamil: '₹0 இலவச முன்பதிவு கோரிக்கை (கட்டணம் இல்லை; உறுதிப்படுத்திய பின் மாற்றம்/ரத்து விதிகள் ஆன்லைனில் இல்லாததால் eethalentertainers@gmail.com / +91 9751815145 வழியாகத் தொடர்பு கொள்ளவும்).',
    tanglish: 'Free ₹0 confirmation request (fee illai; confirm aanathukku appuram change/cancel rules online-la configure pannala — eethalentertainers@gmail.com / +91 9751815145 contact pannunga).'
  };

  return {
    serviceType: draft.serviceType,
    duration,
    eventDate: draft.eventDate,
    exactEventDate: exactDate,
    preferredSlot: resolvedSlot,
    timezone,
    eventFormat: draft.eventFormat,
    audienceSize: draft.audienceSize,
    organizerName: draft.organizerName,
    email: draft.email,
    phone: draft.phone,
    organization: draft.organization,
    city: draft.city,
    themeNotes: draft.themeNotes || null,
    applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
    currency: BOOKING_PRICING_POLICY.currency,
    priceDisplay,
    cancellationTerms: cancellationTerms[style] || cancellationTerms.english
  };
}

export function buildSummaryMessage(summary, style = 'english', { revised = false } = {}) {
  const detailsEnglish = `${summary.serviceType} (${summary.duration}) on ${summary.exactEventDate}, ${summary.preferredSlot} [${summary.timezone}], ${summary.eventFormat} for ${summary.audienceSize} organized by ${summary.organizerName} (${summary.organization}, ${summary.city}; contact: ${summary.phone}, ${summary.email}). Applicable Price: ${summary.priceDisplay}. Terms: ${summary.cancellationTerms}`;

  if (style === 'tamil') {
    const prefix = revised ? 'மாற்றங்கள் புதுப்பிக்கப்பட்டன. ' : '';
    return `${prefix}உங்கள் முன்பதிவு விவரங்களை சரிபார்க்கவும்: ${summary.serviceType} (${summary.duration}), தேதி: ${summary.exactEventDate}, நேரம்: ${summary.preferredSlot} (${summary.timezone}), முறை: ${summary.eventFormat}, பார்வையாளர்கள்: ${summary.audienceSize}, ஏற்பாட்டாளர்: ${summary.organizerName} (${summary.organization}, ${summary.city}), தொலைபேசி: ${summary.phone}, மின்னஞ்சல்: ${summary.email}. கட்டணம்: ${summary.priceDisplay}. நிபந்தனை: ${summary.cancellationTerms} உறுதி செய்ய "சரி, உறுதி செய்யவும்" என்று கூறவும் (அல்லது மாற்ற விரும்புவதை சொல்லவும்).`;
  }
  if (style === 'tanglish') {
    const prefix = revised ? 'Updated details check pannunga: ' : 'Booking details verify pannunga: ';
    return `${prefix}${detailsEnglish} Confirm panna "Yes, confirm" nu sollunga, illa ethavathu change pannanum na sollunga.`;
  }
  const prefix = revised ? 'Updated summary — please review: ' : 'Please review your booking summary: ';
  return `${prefix}${detailsEnglish} Say "Confirm" to submit your booking, or tell me what you would like to change.`;
}

function buildLocalizedEmailStatusText(emailDelivery, style = 'english') {
  if (!emailDelivery) return '';
  if (emailDelivery.sent) {
    if (emailDelivery.acceptedForDelivery && !emailDelivery.deliveryVerified) {
      if (style === 'tamil') return `உறுதிப்படுத்தல் மின்னஞ்சல் ${emailDelivery.recipient} முகவரிக்கு அனுப்புவதற்கு ஏற்கப்பட்டது (SMTP ஏற்றுக்கொண்டது; இறுதி இன்பாக்ஸ் டெலிவரி தனியாகச் சரிபார்க்கப்படவில்லை).`;
      if (style === 'tanglish') return `Confirmation email ${emailDelivery.recipient}-ku send panna accept aagiyirukku (SMTP queued; final inbox delivery verify pannala).`;
      return `Confirmation email accepted for sending to ${emailDelivery.recipient} (queued via SMTP; final inbox delivery is not independently verified).`;
    }
    if (style === 'tamil') return `உறுதிப்படுத்தல் மின்னஞ்சல் ${emailDelivery.recipient} முகவரிக்கு அனுப்பப்பட்டது.`;
    if (style === 'tanglish') return `Confirmation email ${emailDelivery.recipient}-ku send panniyachu.`;
    return `Confirmation email sent to ${emailDelivery.recipient}.`;
  }
  if (emailDelivery.status === 'failed') {
    if (style === 'tamil') return `ஆனால் உறுதிப்படுத்தல் மின்னஞ்சல் அனுப்புவதில் சிக்கல் ஏற்பட்டது (${emailDelivery.error || 'SMTP பிழை'}).`;
    if (style === 'tanglish') return `Ana confirmation email send aagala (${emailDelivery.error || 'SMTP delivery failed'}).`;
    return `However, confirmation email delivery failed (${emailDelivery.error || 'SMTP error'}).`;
  }
  if (emailDelivery.status === 'not_configured') {
    if (style === 'tamil') return 'சர்வரில் SMTP மின்னஞ்சல் அமைப்பு முழுமையாக இல்லாததால் மின்னஞ்சல் அனுப்பப்படவில்லை.';
    if (style === 'tanglish') return 'Server-la SMTP config illathathaala email send aagala.';
    return 'Confirmation email was not sent because SMTP is not configured on the server.';
  }
  if (emailDelivery.status === 'skipped_duplicate') {
    return '';
  }
  if (style === 'tamil') return 'சோதனை முறையில் மின்னஞ்சல் அனுப்புதல் தவிர்க்கப்பட்டது.';
  if (style === 'tanglish') return 'Test mode-la email sending skip pannirukku.';
  return 'Confirmation email delivery was skipped in test mode.';
}

/**
 * Applies structured updates and/or parsed natural-language text to server-owned flat booking draft,
 * checks real PostgreSQL availability, resolves relative/ambiguous dates in Asia/Kolkata,
 * and transitions the draft safely.
 */
export async function updateServerBookingDraft({
  draft: rawDraft,
  updates = {},
  rawText = '',
  style = 'english',
  referenceDate = null
}) {
  const draft = normalizeDraftShape(rawDraft);
  draft.style = style || draft.style || 'english';

  if (updates.resetDraft || draft.submittedBooking) {
    Object.assign(draft, createInitialBookingDraft(draft.style));
  }

  // Handle modification cue without immediate new value e.g. "change city"
  const rawModification = rawText ? isExplicitModification(rawText) : false;

  const textExtraction = rawText ? extractAllBookingFields(rawText, draft, { referenceDate }) : { fields: {}, dateResult: { found: false } };
  const mergedIncoming = {
    ...textExtraction.fields,
    ...Object.fromEntries(
      Object.entries(updates).filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && k !== 'resetDraft')
    )
  };
  delete mergedIncoming.invalidServiceRequested;

  // Normalize serviceType against the 3 official website services
  if (mergedIncoming.serviceType) {
    const normSvc = normalizeServiceType(mergedIncoming.serviceType);
    if (normSvc) {
      mergedIncoming.serviceType = normSvc;
    } else {
      const msgEn = `Please choose one of our three speaking services: ${OFFICIAL_SERVICE_TITLES.join(', ')}.`;
      const msgTa = `எங்கள் மூன்று நிகழ்ச்சி வகைகளில் ஒன்றைத் தேர்ந்தெடுக்கவும்: ${OFFICIAL_SERVICES.map((s) => `${s.title} (${s.titleTamil})`).join(', ')}.`;
      const msgTg = `Enga 3 services-la onna select pannunga: ${OFFICIAL_SERVICE_TITLES.join(', ')}.`;
      return {
        success: false,
        invalidService: true,
        draft,
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }
  }

  if (textExtraction.fields?.invalidServiceRequested && !mergedIncoming.serviceType) {
    const msgEn = `Please select one of MVR's verified website services: ${OFFICIAL_SERVICE_TITLES.join(', ')}.`;
    const msgTa = `சரிபார்க்கப்பட்ட சேவைகளில் ஒன்றைத் தேர்ந்தெடுக்கவும்: ${OFFICIAL_SERVICE_TITLES.join(', ')}.`;
    const msgTg = `Verified services-la onna select pannunga: ${OFFICIAL_SERVICE_TITLES.join(', ')}.`;
    return {
      success: false,
      invalidService: true,
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  // Validate date expressions (tool eventDateText / non-ISO eventDate / text dateResult)
  let dateCheckResult = textExtraction.dateResult;
  if (mergedIncoming.eventDateText) {
    dateCheckResult = extractDateFromText(mergedIncoming.eventDateText, { referenceDate });
    delete mergedIncoming.eventDateText;
  } else if (mergedIncoming.eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(mergedIncoming.eventDate))) {
    dateCheckResult = extractDateFromText(String(mergedIncoming.eventDate), { referenceDate });
    delete mergedIncoming.eventDate;
  }

  if (dateCheckResult?.found) {
    if (dateCheckResult.requiresClarification || !dateCheckResult.isValid || dateCheckResult.isAmbiguous) {
      draft.pendingDateClarification = dateCheckResult.clarificationPrompt;
      draft.awaitingConfirmation = false;
      draft.summaryShown = false;
      draft.expectedField = 'eventDate';
      draft.stage = 'needs_clarification';
      const clarMsg = dateCheckResult.clarificationPrompt;
      return {
        success: true,
        requiresDateClarification: true,
        isAmbiguousDate: Boolean(dateCheckResult.isAmbiguous),
        isPastDate: Boolean(dateCheckResult.isPastDate),
        isInvalidDate: Boolean(dateCheckResult.isInvalidDate),
        clarificationPrompt: clarMsg,
        draft,
        replyText: clarMsg,
        replyEnglish: clarMsg,
        replyTamil: clarMsg,
        replyTanglish: clarMsg
      };
    }
    if (dateCheckResult.normalizedDate) {
      mergedIncoming.eventDate = dateCheckResult.normalizedDate;
      draft.displayDate = dateCheckResult.displayDate || formatExactDate(dateCheckResult.normalizedDate, style);
      draft.exactEventDate = formatExactDate(dateCheckResult.normalizedDate, style);
      draft.pendingDateClarification = null;
    }
  } else if (mergedIncoming.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(mergedIncoming.eventDate)) {
    const recheck = extractDateFromText(mergedIncoming.eventDate, { referenceDate });
    if (!recheck.isValid) {
      draft.awaitingConfirmation = false;
      draft.summaryShown = false;
      draft.expectedField = 'eventDate';
      return {
        success: false,
        requiresDateClarification: true,
        isPastDate: Boolean(recheck.isPastDate),
        isInvalidDate: Boolean(recheck.isInvalidDate),
        draft,
        replyText: recheck.clarificationPrompt,
        replyEnglish: recheck.clarificationPrompt,
        replyTamil: recheck.clarificationPrompt,
        replyTanglish: recheck.clarificationPrompt
      };
    }
    draft.displayDate = formatExactDate(mergedIncoming.eventDate, style);
    draft.exactEventDate = draft.displayDate;
  }

  // Normalize preferredSlot
  if (mergedIncoming.preferredSlot) {
    const resolved = resolveSlotChoiceFromText(mergedIncoming.preferredSlot, draft.offeredSlots);
    if (resolved) mergedIncoming.preferredSlot = resolved;
  }

  // Normalize eventFormat
  if (mergedIncoming.eventFormat) {
    mergedIncoming.eventFormat = normalizeEventFormat(mergedIncoming.eventFormat) || String(mergedIncoming.eventFormat).trim();
  }

  // Apply changes & track what changed
  const wasAwaitingConfirm = draft.awaitingConfirmation === true;
  const changedFields = [];
  for (const key of [...REQUIRED_BOOKING_FIELDS, 'themeNotes']) {
    if (mergedIncoming[key] !== undefined && mergedIncoming[key] !== null) {
      const newVal = String(mergedIncoming[key]).trim();
      if (newVal && draft[key] !== newVal) {
        draft[key] = newVal;
        changedFields.push(key);
        if (key === 'eventDate' || key === 'preferredSlot') {
          draft.matchedDbSlotTime = null;
          draft.slotAvailable = false;
          if (key === 'eventDate') {
            draft.offeredSlots = [];
            draft.availabilityChecked = false;
            if (!mergedIncoming.preferredSlot) {
              draft.preferredSlot = null;
            }
          }
        }
      }
    }
  }

  // If user asked to edit a field without naming the new value (e.g., "Yes, change the city")
  if (wasAwaitingConfirm && rawModification && changedFields.length === 0) {
    draft.awaitingConfirmation = false;
    draft.summaryShown = false;
    draft.summaryVersion += 1;
    draft.idempotencyKey = randomUUID();
    draft.stage = 'needs_clarification';

    const changeTargetMap = [
      ['eventDate', /date|தேதி|நாள்|thethi/i],
      ['preferredSlot', /time|slot|நேரம்/i],
      ['serviceType', /service|topic|workshop|நிகழ்ச்சி வகை/i],
      ['eventFormat', /format|online|virtual|in-person|hybrid|முறை/i],
      ['audienceSize', /audience|people|attendees|students|பார்வையாளர்கள்/i],
      ['city', /venue|city|location|address|இடம்|நகரம்/i],
      ['email', /email|மின்னஞ்சல்/i],
      ['phone', /phone|mobile|number|தொலைபேசி/i],
      ['organizerName', /my name|organizer|contact name|பெயர்/i],
      ['organization', /organization|company|college|நிறுவனம்/i]
    ];
    const matchTarget = changeTargetMap.find(([, rx]) => rx.test(rawText));
    if (matchTarget) {
      const targetField = matchTarget[0];
      draft[targetField] = null;
      if (targetField === 'eventDate') {
        draft.displayDate = null;
        draft.preferredSlot = null;
        draft.matchedDbSlotTime = null;
      }
      draft.expectedField = targetField;
      draft.missingFields = computeMissingFields(draft);
      const label = FIELD_LABELS[targetField]?.[style] || FIELD_LABELS[targetField]?.english || targetField;
      const msgEn = `Sure, what should the updated ${label} be?`;
      const msgTa = `சரி, புதிய ${label} என்னவாக இருக்க வேண்டும்?`;
      const msgTg = `Seri, updated ${label} enna-nu sollunga?`;
      return {
        success: true,
        draftRevised: true,
        draft,
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    const msgEn = 'What detail would you like to change? Nothing has been booked yet.';
    const msgTa = 'எந்த விவரத்தை மாற்ற வேண்டும்? முன்பதிவு இன்னும் செய்யப்படவில்லை.';
    const msgTg = 'Entha detail change pannanum-nu sollunga? Innum booking confirm aagala.';
    return {
      success: true,
      draftRevised: true,
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  // Revoke previous confirmation whenever any detail changed
  const draftRevised = wasAwaitingConfirm && changedFields.length > 0;
  if (draftRevised) {
    draft.awaitingConfirmation = false;
    draft.summaryShown = false;
    draft.summaryVersion += 1;
    draft.idempotencyKey = randomUUID();
  }

  // Verify real DB availability whenever eventDate is set
  let alternatives = null;
  if (draft.eventDate) {
    const availRes = await getVerifiedAvailability(draft.eventDate);
    if (!availRes.success) {
      draft.availabilityChecked = false;
      draft.slotAvailable = false;
      draft.stage = 'availability_error';
      const errMsg = availRes.error || 'Unable to verify availability right now.';
      return {
        success: false,
        dbError: true,
        draft,
        replyText: errMsg,
        replyEnglish: errMsg,
        replyTamil: errMsg,
        replyTanglish: errMsg
      };
    }

    if (!availRes.dbConnected || !availRes.availabilityVerified) {
      draft.availabilityChecked = false;
      draft.slotAvailable = false;
      draft.stage = 'availability_error';
      const msgEn = availRes.message || 'The live booking calendar is unavailable because PostgreSQL is not configured. No booking was created.';
      const msgTa = 'நேரடி booking அட்டவணை தரவுத்தளம் (PostgreSQL) இணைக்கப்படாததால் நேரத்தை சரிபார்க்கவோ முன்பதிவு செய்யவோ முடியவில்லை.';
      const msgTg = 'Live availability database (PostgreSQL) connect aagala; so ippo verify panni book panna mudiyathu.';
      return {
        success: false,
        dbConnected: Boolean(availRes.dbConnected),
        availabilityVerified: false,
        draft: null,
        action: { type: 'bookingCancelled', action: 'bookingCancelled' },
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    draft.availabilityChecked = true;
    draft.availabilityStale = false;
    draft.availabilityVersion = getAvailabilityVersion();
    const evalRes = evaluateDateSlots(availRes.slots, draft.preferredSlot);
    draft.offeredSlots = evalRes.availableSlots.map((s) => s.slot_time);

    if (!evalRes.hasAvailableSlots || (draft.preferredSlot && !evalRes.requestedSlotAvailable)) {
      const requestedSlotLabel = draft.preferredSlot;
      const requestedDateLabel = formatExactDate(draft.eventDate, style);
      alternatives = await findAlternativeAvailability({
        requestedDate: draft.eventDate,
        preferredSlot: draft.preferredSlot
      });

      draft.slotAvailable = false;
      draft.awaitingConfirmation = false;
      draft.summaryShown = false;
      draft.suggestedAlternatives = [
        ...(alternatives.sameDateAlternatives || []),
        ...(alternatives.upcomingAlternatives || [])
      ];

      if (!evalRes.hasAvailableSlots) {
        draft.eventDate = null;
        draft.displayDate = null;
        draft.exactEventDate = null;
        draft.preferredSlot = null;
        draft.matchedDbSlotTime = null;
        draft.expectedField = 'eventDate';
      } else {
        draft.preferredSlot = null;
        draft.matchedDbSlotTime = null;
        draft.expectedField = 'preferredSlot';
      }

      draft.stage = 'unavailable';
      draft.missingFields = computeMissingFields(draft);

      const altText = formatAlternativesList(alternatives, style);
      const hasAnyAlts =
        (alternatives.sameDateAlternatives?.length || 0) + (alternatives.upcomingAlternatives?.length || 0) > 0;

      const msgEn = !evalRes.hasAvailableSlots
        ? `Sorry, there are no available slots on ${requestedDateLabel}. ${hasAnyAlts ? `Available alternatives: ${altText}. Which date and slot would you prefer?` : 'No upcoming open dates are published yet.'}`
        : `Sorry, ${requestedSlotLabel} on ${requestedDateLabel} is unavailable${evalRes.matchedStatus && !['unknown', 'empty'].includes(evalRes.matchedStatus) ? ` (${evalRes.matchedStatus})` : ''}. ${hasAnyAlts ? `Available alternatives: ${altText}. Which option would you prefer?` : 'Please select another available slot or date.'}`;

      const msgTa = !evalRes.hasAvailableSlots
        ? `மன்னிக்கவும், ${requestedDateLabel} அன்று காலியான நேரங்கள் இல்லை. ${hasAnyAlts ? `மாற்று நேரங்கள்: ${altText}. எந்தத் தேதி மற்றும் நேரத்தை தேர்வு செய்கிறீர்கள்?` : 'தற்போது காலியான தேதிகள் வெளியிடப்படவில்லை.'}`
        : `மன்னிக்கவும், ${requestedDateLabel} அன்று ${requestedSlotLabel} நேரம் கிடைக்கவில்லை. ${hasAnyAlts ? `காலியான மாற்று நேரங்கள்: ${altText}. இதில் ஒன்றைத் தேர்வு செய்யவும்.` : 'வேறொரு நேரத்தைத் தேர்வு செய்யவும்.'}`;

      const msgTg = !evalRes.hasAvailableSlots
        ? `Sorry, ${requestedDateLabel} anru open slots illa. ${hasAnyAlts ? `Available alternatives: ${altText}. Ithula ethavathu choose pannunga.` : 'Ippo vera open dates publish aagala.'}`
        : `Sorry, ${requestedDateLabel} (${requestedSlotLabel}) slot unavailable-a irukku. ${hasAnyAlts ? `Available options itho: ${altText}. Ethu venum?` : 'Vera slot choose pannunga.'}`;

      return {
        success: true,
        slotUnavailable: true,
        dbConnected: true,
        availabilityVerified: true,
        alternatives,
        draft,
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    if (draft.preferredSlot && evalRes.requestedSlotAvailable && evalRes.matchedRow) {
      draft.slotAvailable = true;
      draft.matchedDbSlotTime = evalRes.matchedRow.slot_time;
      draft.suggestedAlternatives = [];
    } else if (!draft.preferredSlot && evalRes.availableSlots.length > 0) {
      draft.suggestedAlternatives = evalRes.availableSlots;
    }
  }

  // Recompute missing required fields
  draft.missingFields = computeMissingFields(draft);
  draft.expectedField = draft.missingFields[0] || null;

  // Ready for confirmation summary!
  if (draft.missingFields.length === 0 && draft.slotAvailable) {
    const validation = validateBookingPayload({
      ...draft,
      preferredSlot: draft.matchedDbSlotTime || draft.preferredSlot
    });

    if (validation.isValid) {
      draft.stage = 'summary_confirmation';
      draft.summaryShown = true;
      draft.awaitingConfirmation = true;
      draft.summaryVersion += 1;
      draft.summaryExpiresAt = Date.now() + 20 * 60 * 1000;
      if (!draft.idempotencyKey) draft.idempotencyKey = randomUUID();

      const summary = buildBookingSummaryObject(draft, style);
      const msgEn = buildSummaryMessage(summary, 'english', { revised: draftRevised });
      const msgTa = buildSummaryMessage(summary, 'tamil', { revised: draftRevised });
      const msgTg = buildSummaryMessage(summary, 'tanglish', { revised: draftRevised });

      return {
        success: true,
        readyForConfirmation: true,
        requiresExplicitConfirmation: true,
        draftRevised,
        summary,
        draft,
        action: { type: 'prepareBookingSummary', action: 'prepareBookingSummary', targetSection: '#booking', summary },
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }
  }

  draft.stage = `collecting_${draft.expectedField || 'details'}`;
  draft.summaryShown = false;
  draft.awaitingConfirmation = false;

  const ackParts = [];
  if (draft.serviceType && changedFields.includes('serviceType')) ackParts.push(draft.serviceType);
  if (draft.eventDate && changedFields.includes('eventDate')) ackParts.push(formatExactDate(draft.eventDate, style));
  if (draft.preferredSlot && changedFields.includes('preferredSlot')) ackParts.push(draft.matchedDbSlotTime || draft.preferredSlot);

  let capturedAck = '';
  if (ackParts.length > 0) {
    if (style === 'tamil') capturedAck = `சரி, ${ackParts.join(' • ')} குறிக்கப்பட்டது.`;
    else if (style === 'tanglish') capturedAck = `Seri, ${ackParts.join(' • ')} note pannikitten.`;
    else capturedAck = `Got it — ${ackParts.join(' • ')}.`;
  }

  if (draft.expectedField === 'preferredSlot' && draft.eventDate && draft.suggestedAlternatives.length > 0) {
    const openSlotNames = draft.suggestedAlternatives.map((s) => (s.label ? `${s.slot_time} (${s.label})` : s.slot_time)).join(' / ');
    const msgEn = `${capturedAck ? `${capturedAck} ` : ''}Open slots on ${formatExactDate(draft.eventDate, 'english')}: ${openSlotNames}. Which time slot works best?`;
    const msgTa = `${capturedAck ? `${capturedAck} ` : ''}${formatExactDate(draft.eventDate, 'tamil')} அன்று உள்ள நேரங்கள்: ${openSlotNames}. இதில் எந்த நேரம் வேண்டும்?`;
    const msgTg = `${capturedAck ? `${capturedAck} ` : ''}${formatExactDate(draft.eventDate, 'tanglish')} anru open slots: ${openSlotNames}. Ethavathu oru time slot select pannunga.`;
    return {
      success: true,
      readyForConfirmation: false,
      draft,
      missingFields: draft.missingFields,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  const msgEn = buildMissingFieldPrompt(draft.missingFields, 'english', capturedAck);
  const msgTa = buildMissingFieldPrompt(draft.missingFields, 'tamil', capturedAck);
  const msgTg = buildMissingFieldPrompt(draft.missingFields, 'tanglish', capturedAck);

  return {
    success: true,
    readyForConfirmation: false,
    draft,
    missingFields: draft.missingFields,
    replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
    replyEnglish: msgEn,
    replyTamil: msgTa,
    replyTanglish: msgTg
  };
}

export async function confirmServerBooking({
  draft: rawDraft,
  userMessage = '',
  style = 'english',
  sessionExists = true
}) {
  const draft = normalizeDraftShape(rawDraft);
  draft.style = style || draft.style || 'english';

  if (!sessionExists) {
    const msgEn = 'Your booking session was not found or expired. Please start a fresh booking inquiry.';
    const msgTa = 'உங்கள் முன்பதிவு அமர்வு கிடைக்கவில்லை அல்லது காலாவதியானது. தயவுசெய்து மீண்டும் தொடங்கவும்.';
    const msgTg = 'Ungaloda booking session expire aayiduchu. Please fresh-a booking details sollunga.';
    return {
      success: false,
      code: 'SESSION_REQUIRED',
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (draft.submittedBooking) {
    const dupBooking = draft.submittedBooking;
    const priceDisplay = getApplicablePriceLabel(style);
    const msgEn = `Your booking is already confirmed with reference ${dupBooking.reference_code} for ${dupBooking.event_date} (${dupBooking.preferred_slot}). Applicable Price: ${priceDisplay}.`;
    const msgTa = `உங்கள் முன்பதிவு ஏற்கனவே உறுதி செய்யப்பட்டுள்ளது. குறிப்பு எண்: ${dupBooking.reference_code} (${dupBooking.event_date}, ${dupBooking.preferred_slot}). கட்டணம்: ${priceDisplay}.`;
    const msgTg = `Ungaloda booking already confirm aayiduchu! Reference ID: ${dupBooking.reference_code} (${dupBooking.event_date}, ${dupBooking.preferred_slot}). Fee: ${priceDisplay}.`;
    return {
      success: true,
      confirmed: true,
      duplicate: true,
      booking: dupBooking,
      referenceCode: dupBooking.reference_code,
      emailDelivery: {
        ...(draft.emailDelivery || {}),
        status: 'skipped_duplicate',
        sent: false
      },
      applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
      draft,
      action: {
        type: 'bookingConfirmed',
        action: 'bookingConfirmed',
        duplicate: true,
        booking: dupBooking,
        referenceCode: dupBooking.reference_code,
        applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
        emailDelivery: { ...(draft.emailDelivery || {}), status: 'skipped_duplicate', sent: false },
        targetSection: '#booking'
      },
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (isNegativeCancellation(userMessage)) {
    return cancelServerBooking({ draft, style });
  }

  // If the previous submission attempt had an uncertain outcome, check booking status by idempotency key FIRST
  // before failing preconditions or re-checking availability (since the prior transaction may have already committed).
  if (draft.lastAttemptUncertain && draft.idempotencyKey && (!userMessage || isExplicitConfirmation(userMessage))) {
    const priorCheck = await lookupBookingByIdempotencyKey(draft.idempotencyKey);
    if (priorCheck.found && priorCheck.booking) {
      const booking = priorCheck.booking;
      const recoveryEmailDelivery = {
        attempted: false,
        sent: false,
        status: 'skipped_duplicate',
        recipient: booking.email || draft.email,
        message: 'Existing confirmed booking recovered via status check before retry.'
      };
      draft.submittedBooking = booking;
      draft.emailDelivery = recoveryEmailDelivery;
      draft.awaitingConfirmation = false;
      draft.lastAttemptUncertain = false;
      draft.stage = 'confirmed';
      draft.active = false;

      const priceEn = getApplicablePriceLabel('english');
      const priceTa = getApplicablePriceLabel('tamil');
      const priceTg = getApplicablePriceLabel('tanglish');
      const msgEn = `Booking confirmed! Existing record verified with Reference ID: ${booking.reference_code} for ${booking.service_type} on ${booking.event_date} (${booking.preferred_slot}). Applicable Price: ${priceEn}.`;
      const msgTa = `உங்கள் முன்பதிவு ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது! குறிப்பு எண்: ${booking.reference_code} (${booking.service_type}, ${booking.event_date}, ${booking.preferred_slot}). கட்டணம்: ${priceTa}.`;
      const msgTg = `Ungaloda booking already confirm aagi record irukku! Reference ID: ${booking.reference_code} (${booking.service_type}, ${booking.event_date}, ${booking.preferred_slot}). Fee: ${priceTg}.`;

      return {
        success: true,
        confirmed: true,
        duplicate: true,
        idempotentRetry: true,
        recoveredFromStatusCheck: true,
        booking,
        referenceCode: booking.reference_code,
        applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
        emailDelivery: recoveryEmailDelivery,
        draft,
        action: {
          type: 'bookingConfirmed',
          action: 'bookingConfirmed',
          success: true,
          duplicate: true,
          idempotentRetry: true,
          recoveredFromStatusCheck: true,
          booking,
          referenceCode: booking.reference_code,
          applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
          emailDelivery: recoveryEmailDelivery,
          targetSection: '#booking'
        },
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }
  }

  const canConfirmFromUncertainRetry = Boolean(
    draft.lastAttemptUncertain && draft.summaryShown && computeMissingFields(draft).length === 0
  );

  if ((!draft.awaitingConfirmation && !canConfirmFromUncertainRetry) || !draft.summaryShown || computeMissingFields(draft).length > 0) {
    const missing = computeMissingFields(draft);
    const msgEn = 'Cannot confirm yet — please provide all required booking details and review the summary first.';
    const msgTa = 'இன்னும் உறுதி செய்ய முடியாது — முதலில் அனைத்து விவரங்களையும் வழங்கி சுருக்கத்தை சரிபார்க்கவும்.';
    const msgTg = 'Ippo confirm panna mudiyathu — ella booking details-um kuduthu summary check pannunga.';
    return {
      success: false,
      code: 'CONFIRMATION_PRECONDITION_FAILED',
      missingFields: missing,
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (draft.summaryExpiresAt && Date.now() > draft.summaryExpiresAt) {
    draft.awaitingConfirmation = false;
    draft.summaryShown = false;
    const msgEn = 'The previous booking summary expired. Let me re-verify availability and share a fresh summary before confirming.';
    const msgTa = 'முந்தைய முன்பதிவு சுருக்கம் காலாவதியானது. மீண்டும் கிடைக்கும் தன்மையை சரிபார்த்து உறுதிப்படுத்துவோம்.';
    const msgTg = 'Previous booking summary expire aayiduchu. Availability thirumba check panni summary kaatturen.';
    return {
      success: false,
      code: 'SUMMARY_EXPIRED',
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (isExplicitModification(userMessage)) {
    return updateServerBookingDraft({
      draft,
      rawText: userMessage,
      style
    });
  }

  if (userMessage && !isExplicitConfirmation(userMessage)) {
    const msgEn = 'Please confirm clearly ("Yes, confirm") to create the booking, or tell me what to change.';
    const msgTa = 'முன்பதிவை உருவாக்க "ஆம், உறுதி" என்று தெளிவாகக் கூறவும், அல்லது மாற்றங்களைத் தெரிவிக்கவும்.';
    const msgTg = 'Booking confirm panna "Yes, confirm" nu sollunga, illa change pannanum na sollunga.';
    return {
      success: false,
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      draft,
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  const payload = {
    serviceType: draft.serviceType,
    eventDate: draft.eventDate,
    preferredSlot: draft.matchedDbSlotTime || draft.preferredSlot,
    eventFormat: draft.eventFormat,
    audienceSize: draft.audienceSize,
    organizerName: draft.organizerName,
    email: draft.email,
    phone: draft.phone,
    organization: draft.organization,
    city: draft.city,
    themeNotes: draft.themeNotes || `Venue: ${draft.city}\nTimezone: Asia/Kolkata\nApplicable Price: ₹0 (Free booking confirmation request)`
  };

  const validation = validateBookingPayload(payload);
  if (!validation.isValid) {
    return {
      success: false,
      code: 'VALIDATION_FAILED',
      errors: validation.errors,
      draft,
      replyText: validation.errors.join(' '),
      replyEnglish: validation.errors.join(' '),
      replyTamil: validation.errors.join(' '),
      replyTanglish: validation.errors.join(' ')
    };
  }

  // Re-check DB availability cleanly before transaction insert
  const liveAvail = await getVerifiedAvailability(draft.eventDate);
  const liveEval = evaluateDateSlots(liveAvail.slots || [], payload.preferredSlot);
  if (!liveAvail.success || !liveAvail.availabilityVerified || !liveEval.requestedSlotAvailable) {
    draft.awaitingConfirmation = false;
    draft.summaryShown = false;
    draft.slotAvailable = false;
    draft.preferredSlot = null;
    draft.matchedDbSlotTime = null;
    draft.idempotencyKey = null;

    const alternatives = liveAvail.dbConnected
      ? await findAlternativeAvailability({ requestedDate: draft.eventDate, preferredSlot: payload.preferredSlot })
      : null;
    draft.stage = 'collecting';
    draft.expectedField = 'preferredSlot';
    draft.suggestedAlternatives = alternatives
      ? [...(alternatives.sameDateAlternatives || []), ...(alternatives.upcomingAlternatives || [])]
      : [];
    const altText = alternatives ? formatAlternativesList(alternatives, style) : '';
    const hasAlts = alternatives && ((alternatives.sameDateAlternatives?.length || 0) + (alternatives.upcomingAlternatives?.length || 0) > 0);

    const msgEn = !liveAvail.availabilityVerified
      ? 'I cannot confirm that slot now because live availability could not be verified. No booking has been created.'
      : `Sorry, that slot on ${draft.eventDate} became unavailable before confirmation and no booking was created. ${hasAlts ? `Available alternatives: ${altText}.` : 'Please select another date or slot.'}`;
    const msgTa = !liveAvail.availabilityVerified
      ? 'நேரடி நேர இருப்பை இப்போது சரிபார்க்க முடியாததால் முன்பதிவு உருவாக்கப்படவில்லை.'
      : `மன்னிக்கவும், ${draft.eventDate} அன்று அந்த நேரம் இப்போது கிடைக்கவில்லை; முன்பதிவு உருவாக்கப்படவில்லை. ${hasAlts ? `மாற்று நேரங்கள்: ${altText}.` : 'வேறொரு நேரத்தைத் தேர்ந்தெடுக்கவும்.'}`;
    const msgTg = !liveAvail.availabilityVerified
      ? 'Live availability check panna mudiyathathaala booking confirm aagala.'
      : `Sorry, ${draft.eventDate} slot ippo unavailable aayiduchu; booking create aagala. ${hasAlts ? `Available alternatives: ${altText}.` : 'Vera slot choose pannunga.'}`;

    return {
      success: false,
      code: !liveAvail.availabilityVerified ? 'AVAILABILITY_UNVERIFIED' : 'SLOT_UNAVAILABLE',
      slotUnavailable: liveAvail.availabilityVerified,
      alternatives,
      draft,
      action: { type: 'slotConflict', action: 'slotConflict', alternatives },
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (!draft.idempotencyKey) {
    draft.idempotencyKey = randomUUID();
  }

  const txResult = await createBookingWithTransaction(payload, draft.idempotencyKey);

  if (txResult.success && (txResult.confirmed || txResult.duplicate)) {
    const booking = txResult.booking;
    if (!txResult.duplicate) {
      publishAvailabilityUpdate({
        type: 'booking_created',
        dates: [booking.event_date || draft.eventDate].filter(Boolean),
        changedBy: 'assistant_booking'
      });
    }
    draft.submittedBooking = booking;
    draft.emailDelivery = txResult.emailDelivery || null;
    draft.awaitingConfirmation = false;
    draft.lastAttemptUncertain = false;
    draft.stage = 'confirmed';
    draft.active = false;

    const priceEn = getApplicablePriceLabel('english');
    const priceTa = getApplicablePriceLabel('tamil');
    const priceTg = getApplicablePriceLabel('tanglish');
    const emailEn = buildLocalizedEmailStatusText(txResult.emailDelivery, 'english');
    const emailTa = buildLocalizedEmailStatusText(txResult.emailDelivery, 'tamil');
    const emailTg = buildLocalizedEmailStatusText(txResult.emailDelivery, 'tanglish');

    const msgEn = `Booking confirmed! Reference ID: ${booking.reference_code} for ${booking.service_type} on ${booking.event_date} (${booking.preferred_slot}). Applicable Price: ${priceEn}.${emailEn ? ` ${emailEn}` : ''}`;
    const msgTa = `உங்கள் முன்பதிவு உறுதி செய்யப்பட்டது! குறிப்பு எண்: ${booking.reference_code} (${booking.service_type}, ${booking.event_date}, ${booking.preferred_slot}). கட்டணம்: ${priceTa}.${emailTa ? ` ${emailTa}` : ''}`;
    const msgTg = `Booking confirm aayiduchu! Reference ID: ${booking.reference_code} (${booking.service_type}, ${booking.event_date}, ${booking.preferred_slot}). Fee: ${priceTg}.${emailTg ? ` ${emailTg}` : ''}`;

    return {
      success: true,
      confirmed: true,
      duplicate: Boolean(txResult.duplicate),
      booking,
      referenceCode: booking.reference_code,
      applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
      emailDelivery: txResult.emailDelivery || null,
      draft,
      action: {
        type: 'bookingConfirmed',
        action: 'bookingConfirmed',
        success: true,
        booking,
        referenceCode: booking.reference_code,
        applicablePriceInr: BOOKING_PRICING_POLICY.amountInr,
        emailDelivery: txResult.emailDelivery || null,
        targetSection: '#booking'
      },
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (txResult.code === 'SLOT_UNAVAILABLE' || txResult.code === 'SLOT_NOT_FOUND') {
    const failedDate = draft.eventDate;
    const failedSlot = draft.preferredSlot;
    draft.awaitingConfirmation = false;
    draft.summaryShown = false;
    draft.slotAvailable = false;
    draft.preferredSlot = null;
    draft.matchedDbSlotTime = null;
    draft.expectedField = 'preferredSlot';
    draft.idempotencyKey = null;

    const alternatives = await findAlternativeAvailability({
      requestedDate: failedDate,
      preferredSlot: failedSlot
    });
    draft.stage = 'collecting';
    draft.suggestedAlternatives = alternatives
      ? [...(alternatives.sameDateAlternatives || []), ...(alternatives.upcomingAlternatives || [])]
      : [];
    const altText = formatAlternativesList(alternatives, style);
    const hasAlts = (alternatives.sameDateAlternatives?.length || 0) + (alternatives.upcomingAlternatives?.length || 0) > 0;

    const msgEn = `Sorry, that slot on ${failedDate} is no longer available and the booking was not created. ${hasAlts ? `Available alternatives: ${altText}. Which slot would you like instead?` : 'Please select a different available date or slot.'}`;
    const msgTa = `மன்னிக்கவும், ${failedDate} அன்று அந்த நேரம் தற்போது கிடைக்கவில்லை; முன்பதிவு உருவாக்கப்படவில்லை. ${hasAlts ? `காலியான மாற்று நேரங்கள்: ${altText}. வேறொன்றைத் தேர்ந்தெடுக்கவும்.` : 'வேறொரு தேதியைத் தேர்ந்தெடுக்கவும்.'}`;
    const msgTg = `Sorry, ${failedDate} slot ippo available-a illa, athanala booking create aagala. ${hasAlts ? `Available alternatives: ${altText}. Ithula ethu venum?` : 'Vera date/slot sollunga.'}`;

    return {
      success: false,
      code: txResult.code,
      slotUnavailable: true,
      alternatives,
      draft,
      action: { type: 'slotConflict', action: 'slotConflict', alternatives },
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  draft.awaitingConfirmation = false;
  draft.lastAttemptUncertain = Boolean(
    txResult.code === 'TRANSACTION_ROLLBACK' || txResult.code === 'DB_CONNECTION_ERROR'
  );
  const errEn = txResult.error || 'Unable to complete the booking due to a server database issue. No booking was created.';
  const errTa = `தரவுத்தளப் பிழை காரணமாக முன்பதிவை முடிக்க முடியவில்லை: ${errEn}`;
  const errTg = `Database issue naala booking complete panna mudiyala: ${errEn}`;
  return {
    success: false,
    code: txResult.code || 'BOOKING_FAILED',
    draft,
    replyText: style === 'tamil' ? errTa : style === 'tanglish' ? errTg : errEn,
    replyEnglish: errEn,
    replyTamil: errTa,
    replyTanglish: errTg
  };
}

export function cancelServerBooking({ draft: rawDraft, style = 'english' }) {
  const prevSubmitted = rawDraft?.submittedBooking || null;
  const fresh = createInitialBookingDraft(style);
  fresh.active = false;
  fresh.stage = 'cancelled';
  if (prevSubmitted) fresh.submittedBooking = prevSubmitted;

  const msgEn = 'The booking draft was cancelled. No new booking was created. How else can I help you today?';
  const msgTa = 'முன்பதிவு கோரிக்கை ரத்து செய்யப்பட்டது. புதிய booking உருவாக்கப்படவில்லை.';
  const msgTg = 'Booking request cancel panniyachu. Entha booking-um create aagala. Vera ethavathu help venuma?';

  return {
    success: true,
    cancelled: true,
    draft: prevSubmitted ? fresh : null,
    action: { type: 'bookingCancelled', action: 'bookingCancelled' },
    replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
    replyEnglish: msgEn,
    replyTamil: msgTa,
    replyTanglish: msgTg
  };
}

function formatSlotBadge(s) {
  return `${s.slot_time}${s.label ? ` (${s.label})` : ''}`;
}

export function formatAvailabilityReply({
  dateResult = null,
  rangeQuery = null,
  availRes,
  requestedSlot = null,
  serviceType = null,
  alternatives = null,
  style = 'english',
  referenceDate = null
}) {
  if (!availRes?.success) {
    const detail = availRes?.error ? ` (${availRes.error})` : '';
    const msgEn = `Sorry, availability could not be verified right now because the live schedule lookup failed${detail}. I cannot treat dates as fully booked or open without verifying — please try again shortly or contact +91 9751815145.`;
    const msgTa = 'மன்னிக்கவும், நேரடி நிகழ்ச்சி அட்டவணையை தற்போது சரிபார்க்க முடியவில்லை. தேதிகள் நிரம்பிவிட்டதாகவோ காலியாக உள்ளதாகவோ தவறாகக் கூற விரும்பவில்லை — சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும் அல்லது +91 9751815145-இல் தொடர்பு கொள்ளவும்.';
    const msgTg = 'Sorry, ippo live calendar lookup fail aanathala availability verify panna mudiyala. Idhu fully booked nu artham illa — konjam neram kazhichu try pannunga allathu +91 9751815145 call pannunga.';
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  if (!availRes.dbConnected || !availRes.availabilityVerified) {
    const msgEn = availRes.message || 'Live availability could not be verified because the PostgreSQL booking calendar is not configured yet.';
    const msgTa = 'நேரடி அட்டவணை தரவுத்தளம் (PostgreSQL) இணைக்கப்படாததால் காலியான தேதிகளை சரிபார்க்க முடியவில்லை.';
    const msgTg = 'Live availability database innum configure aagathathaal exact dates verify panna mudiyala.';
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  // Next available date lookup
  if (rangeQuery?.queryType === 'next_available') {
    const searchedFrom = availRes.searchedRange?.startDate || rangeQuery.startDate || '';
    const searchedTo = availRes.searchedRange?.endDate || rangeQuery.endDate || '';
    const nextMatch = availRes.nextAvailableDate || null;
    if (nextMatch) {
      const exactDate = formatExactDate(nextMatch.date, style);
      const openList = (nextMatch.availableSlots || []).map(formatSlotBadge).join(', ');
      const partialNoteEn = nextMatch.isPartiallyAvailable ? ' (partially available — other slot(s) are booked/blocked)' : '';
      const partialNoteTa = nextMatch.isPartiallyAvailable ? ' (பகுதி நேரம் மட்டும் காலி — மற்ற நேரம் முன்பதிவு/தடை செய்யப்பட்டுள்ளது)' : '';
      const partialNoteTg = nextMatch.isPartiallyAvailable ? ' (partial-a thaan open — matha slot booked/blocked)' : '';
      const msgEn = `The next available date is ${exactDate}. Open slot(s): ${openList}${partialNoteEn}. Would you like to proceed with booking or check another date?`;
      const msgTa = `அடுத்த காலியான தேதி ${exactDate}. காலியாக உள்ள நேரங்கள்: ${openList}${partialNoteTa}. இதை முன்பதிவு செய்ய விரும்புகிறீர்களா?`;
      const msgTg = `Adutha available date ${exactDate}. Open slots: ${openList}${partialNoteTg}. Book pannalama illa vera date paarkalama?`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    if (requestedSlot && availRes.earliestAnySlotDate) {
      const fallbackDay = availRes.earliestAnySlotDate;
      const exactDate = formatExactDate(fallbackDay.date, style);
      const openList = (fallbackDay.availableSlots || []).map(formatSlotBadge).join(', ');
      const msgEn = `No ${requestedSlot} slots were found in ${searchedFrom} to ${searchedTo}. The earliest open date with another slot is ${exactDate}: ${openList}.`;
      const msgTa = `${searchedFrom} முதல் ${searchedTo} வரை ${requestedSlot} நேரம் கிடைக்கவில்லை. மிக விரைவில் உள்ள மற்றொரு காலியான தேதி ${exactDate}: ${openList}.`;
      const msgTg = `${searchedFrom} to ${searchedTo} varaikum ${requestedSlot} free-a illa. Earliest available slot ${exactDate} anru ${openList} irukku.`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    const msgEn = `No bookable dates were found in the checked range (${searchedFrom} to ${searchedTo}). Would you like me to check a different date range?`;
    const msgTa = `சரிபார்க்கப்பட்ட கால அளவில் (${searchedFrom} முதல் ${searchedTo} வரை) முன்பதிவுக்குத் திறந்த தேதிகள் எதுவும் இல்லை. வேறு தேதிகளைச் சரிபார்க்கட்டுமா?`;
    const msgTg = `Check panna range-la (${searchedFrom} to ${searchedTo}) bookable dates edhum illa. Vera date range check pannalama?`;
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  // Date range or open-dates listing
  if (rangeQuery?.queryType === 'range' || rangeQuery?.queryType === 'list_open') {
    const searchedFrom = availRes.searchedRange?.startDate || rangeQuery.startDate || '';
    const searchedTo = availRes.searchedRange?.endDate || rangeQuery.endDate || '';
    const rangeLabel = rangeQuery.rangeLabel || `${searchedFrom} to ${searchedTo}`;
    const matching = availRes.matchingDates || [];

    if (matching.length > 0) {
      const shown = matching.slice(0, 8);
      const linesEn = shown.map((d) => {
        const slotStr = d.availableSlots.map(formatSlotBadge).join(', ');
        const tag = d.isPartiallyAvailable ? ' [partially available — other slot booked/blocked]' : '';
        return `${d.date}: ${slotStr}${tag}`;
      });
      const linesTa = shown.map((d) => {
        const slotStr = d.availableSlots.map(formatSlotBadge).join(', ');
        const tag = d.isPartiallyAvailable ? ' [பகுதி நேரம் காலி]' : '';
        return `${d.date}: ${slotStr}${tag}`;
      });
      const linesTg = shown.map((d) => {
        const slotStr = d.availableSlots.map(formatSlotBadge).join(', ');
        const tag = d.isPartiallyAvailable ? ' [partial — matha slot booked/blocked]' : '';
        return `${d.date}: ${slotStr}${tag}`;
      });
      const moreEn = matching.length > shown.length ? ` (+${matching.length - shown.length} more open dates)` : '';
      const moreTa = matching.length > shown.length ? ` (மேலும் ${matching.length - shown.length} தேதிகள் உள்ளன)` : '';
      const moreTg = matching.length > shown.length ? ` (+${matching.length - shown.length} more dates)` : '';

      const msgEn = `Available dates for ${rangeLabel} (${searchedFrom} to ${searchedTo}): ${linesEn.join('; ')}${moreEn}.`;
      const msgTa = `${rangeLabel} (${searchedFrom} முதல் ${searchedTo}) காலியான தேதிகள்: ${linesTa.join('; ')}${moreTa}.`;
      const msgTg = `${rangeLabel} (${searchedFrom} to ${searchedTo}) available dates: ${linesTg.join('; ')}${moreTg}.`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    if (requestedSlot && (availRes.availableDates || []).length > 0) {
      const altPreview = availRes.availableDates.slice(0, 4).map((d) => `${d.date}: ${d.availableSlots.map(formatSlotBadge).join(', ')}`).join('; ');
      const msgEn = `No ${requestedSlot} slots are available in ${rangeLabel} (${searchedFrom} to ${searchedTo}). Other open slots in this range: ${altPreview}. Would you like to check another range?`;
      const msgTa = `${rangeLabel} (${searchedFrom} முதல் ${searchedTo}) காலத்தில் ${requestedSlot} நேரம் இல்லை. ஆனால் மற்ற நேரங்கள் உள்ள தேதிகள்: ${altPreview}. வேறு தேதிகளைச் சரிபார்க்கட்டுமா?`;
      const msgTg = `${rangeLabel} (${searchedFrom} to ${searchedTo}) la ${requestedSlot} slot free-a illa. Aana vera slots indha dates-la irukku: ${altPreview}. Vera range check pannalama?`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    const msgEn = `No bookable availability was found for ${rangeLabel} (${searchedFrom} to ${searchedTo}). Would you like me to check another month or date range?`;
    const msgTa = `${rangeLabel} (${searchedFrom} முதல் ${searchedTo} வரை) கால அளவில் முன்பதிவுக்குத் திறந்த தேதிகள் எதுவும் இல்லை. வேறு மாதம் அல்லது தேதிகளைச் சரிபார்க்கட்டுமா?`;
    const msgTg = `${rangeLabel} (${searchedFrom} to ${searchedTo}) la entha open dates-um illa. Vera month or date range check pannalama?`;
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  // Specific calendar date evaluation
  const slots = availRes.slots || [];
  const targetIso = dateResult?.normalizedDate || availRes.date || null;
  if (targetIso) {
    const exactDate = formatExactDate(targetIso, style);
    const daySummary = availRes.daySummary || summarizeDaySlots(targetIso, slots, {
      requestedSlot,
      serviceType,
      referenceDate
    });

    if (daySummary.isPast) {
      const msgEn = `${exactDate} is in the past and cannot be booked. Please check an upcoming date.`;
      const msgTa = `${exactDate} கடந்த கால தேதி என்பதால் முன்பதிவு செய்ய முடியாது. வரவிருக்கும் தேதியைக் கேளுங்கள்.`;
      const msgTg = `${exactDate} past date — adhu check/book panna mudiyathu. Upcoming date sollunga.`;
      return { replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn, replyEnglish: msgEn, replyTamil: msgTa, replyTanglish: msgTg };
    }

    if (daySummary.isBeyondHorizon) {
      const msgEn = `${exactDate} is beyond the supported advance-booking limit. Please check a date within the supported booking window.`;
      const msgTa = `${exactDate} அனுமதிக்கப்பட்ட முன்பதிவு கால அளவிற்கு அப்பால் உள்ளது.`;
      const msgTg = `${exactDate} advance booking limit-ku veliya irukku.`;
      return { replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn, replyEnglish: msgEn, replyTamil: msgTa, replyTanglish: msgTg };
    }

    if (requestedSlot && daySummary.requestedSlotAvailable) {
      const slotStr = daySummary.matchedRow ? formatSlotBadge(daySummary.matchedRow) : requestedSlot;
      const partialNoteEn = daySummary.isPartiallyAvailable ? ' (Note: other slot(s) on this date are booked or blocked.)' : '';
      const partialNoteTa = daySummary.isPartiallyAvailable ? ' (குறிப்பு: அன்றைய மற்ற நேரங்கள் முன்பதிவு/தடை செய்யப்பட்டுள்ளன.)' : '';
      const partialNoteTg = daySummary.isPartiallyAvailable ? ' (Note: antha date-la matha slot booked/blocked.)' : '';
      const msgEn = `Yes, ${slotStr} is available on ${exactDate}!${partialNoteEn} Would you like to book this slot?`;
      const msgTa = `ஆம், ${exactDate} அன்று ${slotStr} நேரம் காலியாக உள்ளது!${partialNoteTa} இதை முன்பதிவு செய்ய விரும்புகிறீர்களா?`;
      const msgTg = `Aama, ${exactDate} anru ${slotStr} available-a irukku!${partialNoteTg} Book pannalama?`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    if (daySummary.availableSlots.length > 0 && !requestedSlot) {
      const openList = daySummary.availableSlots.map(formatSlotBadge).join(', ');
      if (daySummary.isPartiallyAvailable) {
        const takenParts = [];
        if (daySummary.bookedCount > 0) takenParts.push(`${daySummary.bookedCount} booked`);
        if (daySummary.blockedCount > 0) takenParts.push(`${daySummary.blockedCount} blocked`);
        const takenSummary = takenParts.join(', ');
        const msgEn = `${exactDate} is partially available (not completely free). Open slot(s): ${openList} (${takenSummary}). Which available slot would you like to check or book?`;
        const msgTa = `${exactDate} பகுதி நேரத்திற்கு மட்டுமே காலியாக உள்ளது (முழு நாளும் காலி இல்லை). காலியாக உள்ள நேரங்கள்: ${openList}. எதைத் தேர்ந்தெடுக்க விரும்புகிறீர்கள்?`;
        const msgTg = `${exactDate} partial-a thaan available (full day free illa). Open slots: ${openList} (${takenSummary}). Ethu book pannanum?`;
        return {
          replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
          replyEnglish: msgEn,
          replyTamil: msgTa,
          replyTanglish: msgTg
        };
      }
      const msgEn = `Available slots on ${exactDate}: ${openList}. Which slot would you like to book?`;
      const msgTa = `${exactDate} அன்று காலியாக உள்ள நேரங்கள்: ${openList}. எதை முன்பதிவு செய்ய விரும்புகிறீர்கள்?`;
      const msgTg = `${exactDate} anru available slots: ${openList}. Ethu book pannanum?`;
      return {
        replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
        replyEnglish: msgEn,
        replyTamil: msgTa,
        replyTanglish: msgTg
      };
    }

    // Requested slot unavailable, or full day unavailable (booked / blocked / unpublished)
    const altText = formatAlternativesList(alternatives, style);
    const hasAlts = ((alternatives?.sameDateAlternatives?.length || 0) + (alternatives?.upcomingAlternatives?.length || 0)) > 0;
    const targetDesc = requestedSlot ? `${requestedSlot} on ${exactDate}` : exactDate;

    let reasonEn = 'is unavailable';
    let reasonTa = 'கிடைக்கவில்லை';
    let reasonTg = 'available-a illa';

    if (daySummary.dayState === 'blocked') {
      reasonEn = 'is blocked and unavailable for booking';
      reasonTa = 'தடை செய்யப்பட்டுள்ளது (blocked) — முன்பதிவுக்குக் கிடைக்காது';
      reasonTg = 'blocked-a irukku, book panna mudiyathu (unavailable)';
    } else if (daySummary.dayState === 'booked') {
      reasonEn = 'is fully booked and unavailable';
      reasonTa = 'முழுமையாக முன்பதிவு (booked) செய்யப்பட்டுவிட்டது — கிடைக்கவில்லை';
      reasonTg = 'fully booked aayiduchu (unavailable)';
    } else if (daySummary.dayState === 'unpublished') {
      reasonEn = 'has no published bookable slots open (unavailable)';
      reasonTa = 'முன்பதிவுக்குத் திறந்த நேரங்கள் எதுவும் அறிவிக்கப்படவில்லை (கிடைக்கவில்லை)';
      reasonTg = 'bookable slots publish aagala, athanala currently unavailable';
    } else if (daySummary.availableSlots.length > 0 && requestedSlot) {
      reasonEn = 'is unavailable';
      reasonTa = 'கிடைக்கவில்லை';
      reasonTg = 'available-a illa';
    }

    const msgEn = `Sorry, ${targetDesc} ${reasonEn}. ${hasAlts ? `Available alternatives: ${altText}.` : 'No upcoming open dates are currently published.'}`;
    const msgTa = `மன்னிக்கவும், ${targetDesc} ${reasonTa}. ${hasAlts ? `காலியான மாற்று நேரங்கள்: ${altText}.` : 'தற்போது காலியான தேதிகள் எதுவும் அறிவிக்கப்படவில்லை.'}`;
    const msgTg = `Sorry, ${targetDesc} ${reasonTg}. ${hasAlts ? `Available options: ${altText}.` : 'Currently vera open slots publish aagala.'}`;
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  const openOnly = slots.filter((s) => s.status === 'available').slice(0, 6);
  if (openOnly.length === 0) {
    const msgEn = 'No upcoming speaking slots are currently open in the database.';
    const msgTa = 'தற்போது வரவிருக்கும் நிகழ்ச்சி நேரங்கள் எதுவும் காலியாக இல்லை.';
    const msgTg = 'Currently upcoming open slots edhum database-la illa.';
    return {
      replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
      replyEnglish: msgEn,
      replyTamil: msgTa,
      replyTanglish: msgTg
    };
  }

  const formatted = openOnly.map((s) => `${String(s.slot_date || '').split('T')[0]} (${s.slot_time})`).join(', ');
  const msgEn = `Upcoming available speaking slots: ${formatted}.`;
  const msgTa = `வரவிருக்கும் காலியான நேரங்கள்: ${formatted}.`;
  const msgTg = `Upcoming available slots: ${formatted}.`;
  return {
    replyText: style === 'tamil' ? msgTa : style === 'tanglish' ? msgTg : msgEn,
    replyEnglish: msgEn,
    replyTamil: msgTa,
    replyTanglish: msgTg
  };
}
