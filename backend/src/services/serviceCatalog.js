/**
 * Single authoritative catalog for MVR Speaking Services, official ₹0 booking request pricing,
 * and normalized English/Tamil/Tanglish field mappings.
 */

export const OFFICIAL_SERVICES = [
  {
    id: 'corporate',
    title: 'Corporate Workshops',
    titleTamil: 'கார்ப்பரேட் பயிலரங்குகள்',
    category: 'Executive & Enterprises',
    duration: 'Half-Day (3.5 hrs) or Full-Day Intensive',
    description:
      'High-impact corporate workshops to accelerate ownership, executive communication, and high-trust leadership culture.',
    applicablePriceInr: 0
  },
  {
    id: 'youth',
    title: 'Youth Motivation',
    titleTamil: 'இளைஞர் ஊக்கமளிப்பு',
    category: 'Universities & Youth Summits',
    duration: '90 - 120 Minutes Session + Q&A',
    description:
      'Electrifying sessions tailored to ignite self-belief, future-ready focus, academic resilience, and career courage in students.',
    applicablePriceInr: 0
  },
  {
    id: 'teambuilding',
    title: 'Team Building',
    titleTamil: 'குழு உருவாக்கம்',
    category: 'Teams & Departments',
    duration: '2 to 4 Hours Experiential Workshop',
    description:
      'Dynamic team synergy experiences crafted to dismantle departmental silos and unleash collaborative peak performance.',
    applicablePriceInr: 0
  }
];

export const OFFICIAL_SERVICE_TITLES = OFFICIAL_SERVICES.map((s) => s.title);

export const BOOKING_PRICING_POLICY = {
  amountInr: 0,
  currency: 'INR',
  isFreeBookingRequest: true,
  displayEnglish: '₹0 (Free booking confirmation request — no fee collected)',
  displayTamil: '₹0 (இலவச முன்பதிவு உறுதிப்படுத்தல் — கட்டணம் வசூலிக்கப்படாது)',
  displayTanglish: '₹0 (Free booking confirmation request — entha fee-yum collect pannuvathillai)'
};

export const REQUIRED_BOOKING_FIELDS = [
  'eventDate',
  'serviceType',
  'preferredSlot',
  'eventFormat',
  'audienceSize',
  'organizerName',
  'email',
  'phone',
  'organization',
  'city'
];

export function getServiceByTitle(title) {
  if (!title) return null;
  const lower = String(title).trim().toLowerCase();
  return OFFICIAL_SERVICES.find(
    (svc) => svc.title.toLowerCase() === lower || svc.id === lower || svc.titleTamil === title
  ) || null;
}

/**
 * Normalizes a spoken or typed service string (English, Tamil)
 * to one of the 3 official MVR website services, or returns null if unrecognized.
 */
export function normalizeServiceType(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const exact = getServiceByTitle(trimmed);
  if (exact) return exact.title;

  const lower = trimmed.toLowerCase();

  // Corporate Workshops aliases
  if (
    lower.includes('corporate') ||
    lower.includes('workshop') && !lower.includes('team') ||
    lower.includes('executive') ||
    lower.includes('enterprise') ||
    lower.includes('leadership') ||
    lower.includes('company') ||
    lower.includes('business') ||
    lower.includes('office') ||
    lower.includes('கார்ப்பரேட்') ||
    lower.includes('நிறுவன') ||
    lower.includes('பயிலரங்க') ||
    lower.includes('அலுவலக')
  ) {
    return 'Corporate Workshops';
  }

  // Youth Motivation aliases
  if (
    lower.includes('youth') ||
    lower.includes('student') ||
    lower.includes('college') ||
    lower.includes('university') ||
    lower.includes('school') ||
    lower.includes('campus') ||
    lower.includes('graduation') ||
    lower.includes('இளைஞர்') ||
    lower.includes('மாணவர்') ||
    lower.includes('கல்லூரி') ||
    lower.includes('பள்ளி') ||
    lower.includes('பல்கலை')
  ) {
    return 'Youth Motivation';
  }

  // Team Building aliases
  if (
    lower.includes('team') ||
    lower.includes('synergy') ||
    lower.includes('department') ||
    lower.includes('staff') ||
    lower.includes('குழு') ||
    lower.includes('டீம்')
  ) {
    return 'Team Building';
  }

  return null;
}

/**
 * Normalizes event format into website options when expressed casually in English, Tamil */
export function normalizeEventFormat(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  if (
    lower.includes('hybrid') ||
    lower.includes('ஹைப்ரிட்') ||
    lower.includes('கலப்பு')
  ) {
    return 'Hybrid Event';
  }
  if (
    lower.includes('virtual') ||
    lower.includes('online') ||
    lower.includes('zoom') ||
    lower.includes('webinar') ||
    lower.includes('ஆன்லைன்') ||
    lower.includes('வீடியோ')
  ) {
    return 'Virtual Keynote';
  }
  if (
    lower.includes('in-person') ||
    lower.includes('in person') ||
    lower.includes('offline') ||
    lower.includes('live') ||
    lower.includes('stage') ||
    lower.includes('auditorium') ||
    lower.includes('நேரடி') ||
    lower.includes('நேரில்') ||
    lower.includes('நிகழ்வு') ||
    lower.includes('keynote')
  ) {
    return 'In-Person Keynote';
  }
  const withoutServiceName = lower.replace(/corporate\s+workshops?/gi, '').trim();
  if (
    withoutServiceName.includes('workshop') ||
    withoutServiceName.includes('full-day') ||
    withoutServiceName.includes('half-day') ||
    withoutServiceName.includes('intensive') ||
    withoutServiceName.includes('seminar') ||
    withoutServiceName.includes('பயிலரங்கு')
  ) {
    return 'Workshop / Seminar';
  }

  return null;
}

export function getApplicablePriceLabel(style = 'english') {
  if (style === 'tamil') return BOOKING_PRICING_POLICY.displayTamil;
  if (style === 'tanglish') return BOOKING_PRICING_POLICY.displayTanglish;
  return BOOKING_PRICING_POLICY.displayEnglish;
}
