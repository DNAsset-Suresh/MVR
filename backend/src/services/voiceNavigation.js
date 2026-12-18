import {
  isBookingPolicyQuestion,
  isExistingBookingLookupRequest,
  isExistingBookingModificationRequest,
  isExistingBookingCancellationRequest
} from './bookingLifecycleService.js';

const targets = [
  ['#hero', 'Home', 'முகப்பு', /\bhome\b|முகப்பு|ஹோம்/i],
  ['#booking', 'Booking', 'முன்பதிவு', /\bbooking\b|முன்பதிவு|புக்கிங்/i],
  ['#availability', 'Availability', 'நேர அட்டவணை', /availability|calendar|அட்டவணை|காலண்டர்/i],
  ['#services', 'Services', 'சேவைகள்', /services?|சேவை|சர்வீஸ்/i],
  ['#bookstore', 'Books', 'புத்தகங்கள்', /bookstore|\bbooks\b|book purchase|புத்தக|நூல்கள்/i],
  ['#about', 'About MVR', 'MVR அறிமுகம்', /\babout\b|அறிமுக|அபௌட்|அபவுட்/i],
  ['#media', 'Media', 'ஊடகம்', /media|gallery|video|ஊடக|காணொளி|வீடியோ|மீடியா/i],
  ['#contact', 'Contact', 'தொடர்பு', /contact|தொடர்பு|கான்டாக்ட்/i],
  ['#events', 'Events', 'நிகழ்வுகள்', /events?|நிகழ்வுகள்/i],
  ['#achievements', 'Achievements', 'சாதனைகள்', /achievements?|சாதனை/i],
];
export function resolveVoiceNavigation(message, language) {
  const text = String(message || '').trim();
  // Catalog, live availability schedule, booking policy/lifecycle, and MVR profile questions need real answers, not just scrolling.
  if (
    /show.*(?:available\s+books|books.*(?:written|author))|எழுதிய.*(?:நூல்|புத்தக)/iu.test(text) ||
    /(?:show|tell).*(?:available\s+(?:dates?|days?|slots?)|free\s+(?:dates?|days?)|which\s+(?:dates?|days?|slots?)|next\s+available|availability\s+(?:for|on|in|this|next))/iu.test(text) ||
    isBookingPolicyQuestion(text) ||
    isExistingBookingLookupRequest(text) ||
    isExistingBookingModificationRequest(text) ||
    isExistingBookingCancellationRequest(text)
  ) return null;
  const command = /\b(open|show|navigate|go to|take me|bring up)\b|திற|காட்டு|ஓபன்|பக்கத்துக்கு|பக்கத்திற்கு/i.test(text);
  if (!command || /\b(do not|don't|dont)\b|வேண்டாம்|திறக்காதே/i.test(text)) return null;
  const matches = targets.filter(([, , , pattern]) => pattern.test(text));
  if (matches.length !== 1) {
    if (!matches.length && !/page|section|பக்கம்|பேஜ்|திற|ஓபன்/i.test(text)) return null;
    const english = 'Which page would you like: Home, Booking, Availability, Services, Books, About, Media, or Contact?';
    const tamil = 'எந்த பக்கத்தைத் திறக்க வேண்டும்? முகப்பு, முன்பதிவு, நேர அட்டவணை, சேவைகள், புத்தகங்கள், அறிமுகம், ஊடகம் அல்லது தொடர்பு பக்கமா?';
    return { success: true, intent: 'navigation_clarification', reply: { text: language === 'ta-IN' ? tamil : english, english, tamil }, action: null };
  }
  const [section, englishName, tamilName] = matches[0];
  const english = `Opening the ${englishName} page section.`;
  const tamil = `${tamilName} பக்கத்தைத் திறக்கிறேன்.`;
  return {
    success: true, intent: 'navigation', reply: { text: language === 'ta-IN' ? tamil : english, english, tamil },
    action: { type: 'navigate_to_page', action: 'navigateToSection', targetSection: section }, meta: { provider: 'server_navigation' }
  };
}
