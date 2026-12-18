/**
 * MVR Jarvis Dynamic Date Parsing and Normalization Service
 * Strictly supports Tamil (ta-IN) and English (en-IN).
 * NEVER hardcodes any specific date.
 */

// Tamil and English Month Mappings
const TAMIL_MONTHS = {
  'ஜனவரி': 1,
  'பிப்ரவரி': 2,
  'மார்ச்': 3,
  'ஏப்ரல்': 4,
  'மே': 5,
  'ஜூன்': 6,
  'ஜூலை': 7,
  'ஆகஸ்ட்': 8,
  'செப்டம்பர்': 9,
  'அக்டோபர்': 10,
  'நவம்பர்': 11,
  'டிசம்பர்': 12
};

const ENGLISH_MONTHS = {
  'january': 1, 'jan': 1,
  'february': 2, 'feb': 2,
  'march': 3, 'mar': 3,
  'april': 4, 'apr': 4,
  'may': 5,
  'june': 6, 'jun': 6,
  'july': 7, 'jul': 7,
  'august': 8, 'aug': 8,
  'september': 9, 'sept': 9, 'sep': 9,
  'october': 10, 'oct': 10,
  'november': 11, 'nov': 11,
  'december': 12, 'dec': 12
};

// Weekday Mappings (0 = Sunday, 1 = Monday, ..., 6 = Saturday)
const WEEKDAYS = {
  // English
  'sunday': 0, 'sun': 0,
  'monday': 1, 'mon': 1,
  'tuesday': 2, 'tue': 2,
  'wednesday': 3, 'wed': 3,
  'thursday': 4, 'thu': 4,
  'friday': 5, 'fri': 5,
  'saturday': 6, 'sat': 6,

  // Tamil
  'ஞாயிறு': 0, 'ஞாயிற்றுக்கிழமை': 0,
  'திங்கள்': 1, 'திங்கட்கிழமை': 1,
  'செவ்வாய்': 2, 'செவ்வாய்க்கிழமை': 2,
  'புதன்': 3, 'புதன்கிழமை': 3,
  'வியாழன்': 4, 'வியாழக்கிழமை': 4,
  'வெள்ளி': 5, 'வெள்ளிக்கிழமை': 5,
  'சனி': 6, 'சனிக்கிழமை': 6
};

// Maximum booking horizon: 3650 days (10 years) covering all upcoming months and years
export const MAX_BOOKING_HORIZON_DAYS = 3650;

/**
 * Returns current date at start of day in Indian Standard Time (IST, UTC+05:30)
 * @param {Date|string} [referenceDate]
 * @returns {Date}
 */
export function getNowIST(referenceDate = null) {
  if (referenceDate) {
    if (typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate.trim())) {
      const [y, m, d] = referenceDate.trim().split('-').map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    }
    const d = new Date(referenceDate);
    if (!isNaN(d.getTime())) return d;
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const pick = (type) => parseInt(parts.find((p) => p.type === type)?.value || '0', 10);
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour') % 24;
  const minute = pick('minute');
  return new Date(year, month - 1, day, hour, minute, 0);
}

/**
 * Formats a Date object as YYYY-MM-DD
 * @param {Date} date
 * @returns {string}
 */
export function formatDateIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Checks if year/month/day forms a valid calendar date (e.g. catches Feb 30, Apr 31)
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day 1-31
 * @returns {boolean}
 */
export function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  const d = new Date(year, month - 1, day);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

/**
 * Detects whether the input text is predominantly Tamil or English
 * @param {string} text
 * @returns {'ta-IN'|'en-IN'}
 */
export function detectLanguage(text) {
  if (!text) return 'en-IN';
  // Check for Tamil Unicode characters (\u0B80-\u0BFF)
  const tamilChars = (text.match(/[\u0B80-\u0BFF]/g) || []).length;
  return tamilChars > 0 ? 'ta-IN' : 'en-IN';
}

/**
 * Distinguishes 'tamil' | 'tanglish' | 'english' so replies match the user's natural script and language.
 */
export function detectResponseStyle(text, preferredLanguage = null, previousStyle = null) {
  if (!text || typeof text !== 'string') {
    if (previousStyle) return previousStyle;
    if (preferredLanguage === 'tanglish') return 'tanglish';
    return preferredLanguage === 'ta-IN' ? 'tamil' : 'english';
  }
  if (/[\u0B80-\u0BFF]/.test(text)) return 'tamil';

  const lower = text.toLowerCase();
  const tanglishPattern = /\b(pannanum|pannunga|panna|pannu|venum|venuma|vena|vendam|venda|naalaiku|naalaikku|nalikku|naalai|marunaal|innaiku|innaikku|innikki|innikku|indru|enga|eppo|eppa|sollunga|sollu|irukku|irukka|kedaikuma|kidaikuma|theriyuma|kitta|nalla|illa|illai|aam|aama|aamaa|seri|sari|kaalai|kalai|maalai|malai|madhiyam|mathiyam|ungal|enaku|enakku|namaku|namma|pathu|vaaram|indha|intha|adutha|thethi|anupunga|mudiyuma|kazhichu|pakkam|mathunga|maathunga|ku|kku|da|di)\b/i;
  if (tanglishPattern.test(lower)) {
    return 'tanglish';
  }

  if (preferredLanguage === 'tanglish') return 'tanglish';

  const words = text.trim().split(/\s+/).filter(Boolean);
  const alphaWords = words.filter((w) => /^[a-zA-Z.,!?'-]+$/.test(w));
  if (alphaWords.length >= 3 && !previousStyle) {
    return 'english';
  }

  if (previousStyle) {
    return previousStyle;
  }

  return preferredLanguage === 'ta-IN' ? 'tamil' : 'english';
}

/**
 * Extracts spoken time and infers preferred slot ('First Slot' | 'Second Slot')
 * @param {string} text
 * @returns {{ timeString: string|null, slot: 'First Slot'|'Second Slot'|null }}
 */
export function extractTimeAndSlot(text) {
  if (!text) return { timeString: null, slot: null };
  const lower = text.toLowerCase();

  // Explicit slot names
  if (lower.includes('first slot') || lower.includes('slot 1') || lower.includes('1st slot') || lower.includes('முதல் ஸ்லாட்') || lower.includes('காலை ஸ்லாட்')) {
    return { timeString: '10:00 AM', slot: 'First Slot' };
  }
  if (lower.includes('second slot') || lower.includes('slot 2') || lower.includes('2nd slot') || lower.includes('இரண்டாம் ஸ்லாட்') || lower.includes('மாலை ஸ்லாட்')) {
    return { timeString: '02:00 PM', slot: 'Second Slot' };
  }

  // Tamil clock time expressions
  // e.g. "மாலை 6 மணிக்கு", "சாயங்காலம் 6 மணிக்கு", "காலை 10 மணிக்கு"
  const tamilTimeMatch = text.match(/(காலை|மாலை|சாயங்காலம்|மதியம்|இரவு)?\s*(\d{1,2})(?::(\d{2}))?\s*(மணிக்கு|மணி)/i);
  if (tamilTimeMatch) {
    const period = tamilTimeMatch[1] || '';
    const hour = parseInt(tamilTimeMatch[2], 10);
    const minute = tamilTimeMatch[3] ? tamilTimeMatch[3] : '00';

    const isAfternoon = period.includes('மாலை') || period.includes('சாயங்காலம்') || period.includes('மதியம்') || period.includes('இரவு') || hour >= 12;
    const slot = isAfternoon ? 'Second Slot' : 'First Slot';
    const displayHour = hour > 12 ? hour - 12 : hour;
    const ampm = isAfternoon ? 'PM' : 'AM';
    return {
      timeString: `${displayHour}:${minute} ${ampm}`,
      slot
    };
  }

  // English clock time expressions: "6 PM", "6:30 pm", "10 AM"
  const enMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (enMatch) {
    const hour = parseInt(enMatch[1], 10);
    const minute = enMatch[2] ? enMatch[2] : '00';
    const ampm = enMatch[3].toUpperCase();
    const isPm = ampm === 'PM';
    const slot = (isPm || hour >= 13) ? 'Second Slot' : 'First Slot';
    return {
      timeString: `${hour}:${minute} ${ampm}`,
      slot
    };
  }

  // 24-hour clock e.g. "14:00", "18:30"
  const twentyFourMatch = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (twentyFourMatch) {
    const hour = parseInt(twentyFourMatch[1], 10);
    const minute = twentyFourMatch[2];
    const isPm = hour >= 12;
    const displayHour = hour === 0 ? 12 : (hour > 12 ? hour - 12 : hour);
    return {
      timeString: `${displayHour}:${minute} ${isPm ? 'PM' : 'AM'}`,
      slot: isPm ? 'Second Slot' : 'First Slot'
    };
  }

  // Standalone natural time-of-day cues (English, Tamil, Tanglish) without digits
  if (/\b(morning|forenoon|kaalai|kalai)\b/i.test(lower) || text.includes('காலை')) {
    return { timeString: '10:00 AM', slot: 'First Slot' };
  }
  if (
    /\b(evening|evng|afternoon|night|maalai|malai|madhiyam|mathiyam|sayangalam|iravu)\b/i.test(lower) ||
    text.includes('மாலை') ||
    text.includes('மதியம்') ||
    text.includes('சாயங்காலம்') ||
    text.includes('இரவு')
  ) {
    return { timeString: '06:00 PM', slot: 'Second Slot' };
  }

  return { timeString: null, slot: null };
}

/**
 * Extracts and normalizes any date mentioned in Tamil or English text.
 * Strictly dynamic: Never hardcodes November 11 or any other date.
 *
 * @param {string} text - User spoken text
 * @param {object} [options]
 * @param {Date|string} [options.referenceDate] - Base date for resolving relative dates (defaults to IST today)
 * @param {string} [options.language] - Optional language hint ('ta-IN' or 'en-IN')
 * @returns {object} Extracted date metadata
 */
export function extractDateFromText(text, options = {}) {
  if (!text || typeof text !== 'string') {
    return {
      found: false,
      normalizedDate: null,
      error: 'No text provided'
    };
  }

  const rawText = text.trim();
  const detectedLang = options.language || detectLanguage(rawText);
  const refDate = getNowIST(options.referenceDate);
  const todayIso = formatDateIso(refDate);

  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth() + 1; // 1-12
  const refDay = refDate.getDate();

  const lower = rawText.toLowerCase();

  // Helper result builder
  function buildResult(params) {
    const {
      year,
      month,
      day,
      originalExpression,
      requiresClarification = false,
      clarificationPrompt = null,
      notes = null
    } = params;

    // 1. Calendar validity
    if (!isValidCalendarDate(year, month, day)) {
      const errPrompt = detectedLang === 'ta-IN'
        ? `${originalExpression || 'குறிப்பிட்ட தேதி'} ஒரு சரியான நாள்காட்டி தேதி அல்ல. தயவுசெய்து சரியான தேதியைக் குறிப்பிடவும்.`
        : `${originalExpression || 'The date provided'} is not a valid calendar date. Please specify a valid date.`;

      return {
        found: true,
        isValid: false,
        isInvalidDate: true,
        originalExpression,
        normalizedDate: null,
        language: detectedLang,
        requiresClarification: true,
        clarificationPrompt: errPrompt,
        error: 'Invalid calendar date'
      };
    }

    const normalized = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const targetDateObj = new Date(year, month - 1, day);

    // 2. Ambiguity check
    if (requiresClarification) {
      return {
        found: true,
        isValid: true,
        isAmbiguous: true,
        requiresClarification: true,
        clarificationPrompt,
        originalExpression,
        normalizedDate: normalized,
        language: detectedLang,
        notes
      };
    }

    // 3. Past date check
    const isPast = normalized < todayIso;
    if (isPast) {
      const pastPrompt = detectedLang === 'ta-IN'
        ? `நீங்கள் குறிப்பிட்ட ${normalized} கடந்த தேதியாகும். MVR அவர்களின் நிகழ்ச்சிக்கு இன்று அல்லது வரவிருக்கும் தேதியை தேர்வு செய்யவும்.`
        : `The specified date ${normalized} is in the past. Please select today or an upcoming date for the speaking engagement.`;

      return {
        found: true,
        isValid: false,
        isPastDate: true,
        requiresClarification: true,
        clarificationPrompt: pastPrompt,
        originalExpression,
        normalizedDate: normalized,
        language: detectedLang
      };
    }

    // 4. Booking horizon check
    const diffMs = targetDateObj.getTime() - refDate.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays > MAX_BOOKING_HORIZON_DAYS) {
      const horizonPrompt = detectedLang === 'ta-IN'
        ? `முன்பதிவு அதிகபட்சம் 2 ஆண்டுகளுக்குள் மட்டுமே செய்ய முடியும். வரவிருக்கும் தேதியை தேர்வு செய்யவும்.`
        : `Speaking bookings can only be scheduled within a 2-year window. Please choose an earlier upcoming date.`;

      return {
        found: true,
        isValid: false,
        isOutOfHorizon: true,
        requiresClarification: true,
        clarificationPrompt: horizonPrompt,
        originalExpression,
        normalizedDate: normalized,
        language: detectedLang
      };
    }

    // Spoken verbal representations
    const dateForDisplay = targetDateObj.toLocaleDateString(detectedLang === 'ta-IN' ? 'ta-IN' : 'en-IN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    const timeInfo = extractTimeAndSlot(rawText);

    return {
      found: true,
      isValid: true,
      normalizedDate: normalized,
      year,
      month,
      day,
      displayDate: dateForDisplay,
      originalExpression,
      language: detectedLang,
      requiresClarification: false,
      clarificationPrompt: null,
      timeString: timeInfo.timeString,
      preferredSlot: timeInfo.slot
    };
  }

  // =========================================================================
  // 1. RELATIVE DAYS: "in 15 days", "15 days from today", "15 நாட்கள் கழித்து"
  // (Must be checked before standalone "today")
  // =========================================================================
  const relativeDaysEn = lower.match(/(?:in\s+|after\s+)?(\d+)\s+(?:days?(?:\s+(?:from\s+(?:today|now)|later|after))?|naal\s*(?:kazhichu|kalichu|piragu|la))/i);
  if (relativeDaysEn && !lower.includes('month') && !lower.includes('year') && (lower.includes('in ') || lower.includes('from ') || lower.includes('after') || lower.includes('later') || lower.includes('kazhichu') || lower.includes('kalichu') || lower.includes('piragu'))) {
    const daysToAdd = parseInt(relativeDaysEn[1], 10);
    const d = new Date(refDate);
    d.setDate(d.getDate() + daysToAdd);
    return buildResult({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      originalExpression: relativeDaysEn[0]
    });
  }

  const relativeDaysTa = rawText.match(/(\d+)\s*(?:நாட்கள்|நாளைக்கு|நாள்)\s*(?:கழித்து|பிறகு)/);
  if (relativeDaysTa) {
    const daysToAdd = parseInt(relativeDaysTa[1], 10);
    const d = new Date(refDate);
    d.setDate(d.getDate() + daysToAdd);
    return buildResult({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      originalExpression: relativeDaysTa[0]
    });
  }

  // =========================================================================
  // 2. RELATIVE DATES: "today" / "tomorrow" / "day after tomorrow" (EN / TA / Tanglish)
  // =========================================================================
  if (
    lower.includes('day after tomorrow') ||
    lower.includes('நாளை மறுநாள்') ||
    lower.includes('நாளைக்கு அடுத்த நாள்') ||
    /\b(naalai\s*marunaal|nalai\s*marunal|marunaal|marunal)\b/i.test(lower)
  ) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 2);
    return buildResult({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      originalExpression: lower.includes('day after tomorrow') ? 'day after tomorrow' : 'நாளை மறுநாள்'
    });
  }

  if (
    lower.includes('tomorrow') ||
    lower.includes('நாளை') ||
    lower.includes('நாளைக்கு') ||
    /\b(naalaiku|naalaikku|nalikku|naalai|naleikku)\b/i.test(lower)
  ) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 1);
    return buildResult({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      originalExpression: lower.includes('tomorrow') ? 'tomorrow' : 'நாளைக்கு'
    });
  }

  if (
    /\btoday\b/.test(lower) ||
    lower.includes('இன்று') ||
    lower.includes('இன்னைக்கு') ||
    lower.includes('இன்றைக்கு') ||
    /\b(innaiku|innaikku|innikki|innikku|indru)\b/i.test(lower)
  ) {
    return buildResult({
      year: refYear,
      month: refMonth,
      day: refDay,
      originalExpression: lower.includes('today') ? 'today' : 'இன்று'
    });
  }

  // =========================================================================
  // 3. WEEKDAYS: "next Friday", "this Friday", "அடுத்த வெள்ளிக்கிழமை"
  // =========================================================================
  for (const [name, targetDayOfWeek] of Object.entries(WEEKDAYS)) {
    const enRegex = new RegExp(`(?:next|this coming|coming)?\\s*\\b${name}\\b`, 'i');
    const taRegex = new RegExp(`(?:அடுத்த\\s+)?${name}`);

    if (enRegex.test(lower) || taRegex.test(rawText)) {
      const currentDayOfWeek = refDate.getDay();
      let daysAhead = (targetDayOfWeek - currentDayOfWeek + 7) % 7;
      // If today is the requested weekday or "next" is explicitly stated, jump to next week
      if (daysAhead === 0 || lower.includes('next ' + name) || rawText.includes('அடுத்த ' + name)) {
        daysAhead = daysAhead === 0 ? 7 : daysAhead + (daysAhead < 7 ? 0 : 7);
        if (daysAhead === 0) daysAhead = 7;
      }

      const d = new Date(refDate);
      d.setDate(d.getDate() + daysAhead);
      return buildResult({
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        day: d.getDate(),
        originalExpression: lower.includes(name) ? `next ${name}` : `அடுத்த ${name}`
      });
    }
  }

  // =========================================================================
  // 4. AMBIGUOUS NUMERIC / VAGUE DATES: "05/06", "05/06/2027", "this weekend", "next week"
  // =========================================================================
  const slashWithYear = rawText.match(/\b(0?[1-9]|1[0-2])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/);
  if (slashWithYear) {
    const partA = parseInt(slashWithYear[1], 10);
    const partB = parseInt(slashWithYear[2], 10);
    const explicitYear = parseInt(slashWithYear[3], 10);
    if (partA !== partB) {
      const prompt = detectedLang === 'ta-IN'
        ? `நீங்கள் குறிப்பிட்ட '${slashWithYear[0]}' தேதி தெளிவற்றதாக உள்ளது. அது ${partA} ${getMonthName(partB, 'ta-IN')} ${explicitYear}-ஆ அல்லது ${partB} ${getMonthName(partA, 'ta-IN')} ${explicitYear}-ஆ என்பதை உறுதிப்படுத்தவும்.`
        : `The numeric date '${slashWithYear[0]}' is ambiguous. Did you mean ${partA} ${getMonthName(partB, 'en-IN')} ${explicitYear} or ${partB} ${getMonthName(partA, 'en-IN')} ${explicitYear}? Please clarify.`;

      return buildResult({
        year: explicitYear,
        month: partB,
        day: partA,
        originalExpression: slashWithYear[0],
        requiresClarification: true,
        clarificationPrompt: prompt,
        notes: 'Ambiguous numeric date with year'
      });
    }
  }

  const slashNumMatch = rawText.match(/\b(0?[1-9]|1[0-2])[\/\-](0?[1-9]|1[0-2])\b/);
  if (slashNumMatch && !rawText.match(/\b\d{4}\b/)) {
    const partA = parseInt(slashNumMatch[1], 10);
    const partB = parseInt(slashNumMatch[2], 10);
    // If partA !== partB, it's genuinely ambiguous between DD/MM and MM/DD
    if (partA !== partB) {
      const prompt = detectedLang === 'ta-IN'
        ? `நீங்கள் குறிப்பிட்ட '${slashNumMatch[0]}' தேதி தெளிவற்றதாக உள்ளது. அது ${partA} ${getMonthName(partB, 'ta-IN')}-ஆ அல்லது ${partB} ${getMonthName(partA, 'ta-IN')}-ஆ என்பதை உறுதிப்படுத்தவும்.`
        : `The numeric date '${slashNumMatch[0]}' is ambiguous. Did you mean ${partA} ${getMonthName(partB, 'en-IN')} or ${partB} ${getMonthName(partA, 'en-IN')}? Please clarify.`;

      return buildResult({
        year: refYear,
        month: partB,
        day: partA,
        originalExpression: slashNumMatch[0],
        requiresClarification: true,
        clarificationPrompt: prompt,
        notes: 'Ambiguous numeric date'
      });
    }
  }

  if (/\b(this\s+weekend|weekend|next\s+week|indha\s+vaaram|adutha\s+vaaram)\b/i.test(lower) || rawText.includes('வார இறுதி') || rawText.includes('அடுத்த வாரம்')) {
    const satDiff = (6 - refDate.getDay() + 7) % 7 || 7;
    const sat = new Date(refDate);
    sat.setDate(sat.getDate() + satDiff);
    const sun = new Date(sat);
    sun.setDate(sun.getDate() + 1);
    const satIso = formatDateIso(sat);
    const sunIso = formatDateIso(sun);
    const prompt = detectedLang === 'ta-IN'
      ? `நீங்கள் குறிப்பிட்ட தேதி தெளிவற்றதாக உள்ளது (எ.கா., சனி ${satIso} அல்லது ஞாயிறு ${sunIso}). தயவுசெய்து சரியான தேதியை (மாதம் மற்றும் தேதி) குறிப்பிடவும்.`
      : `That date phrase is ambiguous. Could you specify the exact date (for example, Saturday ${satIso} or Sunday ${sunIso})?`;
    return {
      found: true,
      isValid: true,
      isAmbiguous: true,
      requiresClarification: true,
      clarificationPrompt: prompt,
      originalExpression: rawText,
      normalizedDate: satIso,
      language: detectedLang,
      notes: 'Ambiguous relative week/weekend expression'
    };
  }

  // =========================================================================
  // 5. STANDARD NUMERIC DATES: YYYY-MM-DD or DD-MM-YYYY or DD/MM/YYYY
  // =========================================================================
  const isoMatch = rawText.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return buildResult({
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10),
      originalExpression: isoMatch[0]
    });
  }

  const dmyMatch = rawText.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})\b/);
  if (dmyMatch) {
    return buildResult({
      year: parseInt(dmyMatch[3], 10),
      month: parseInt(dmyMatch[2], 10),
      day: parseInt(dmyMatch[1], 10),
      originalExpression: dmyMatch[0]
    });
  }

  // =========================================================================
  // 6. TAMIL MONTH NAMES: "நவம்பர் 11", "டிசம்பர் 5, 2026", "மார்ச் 3"
  // =========================================================================
  for (const [tMonthName, mNum] of Object.entries(TAMIL_MONTHS)) {
    if (rawText.includes(tMonthName)) {
      // Find day: "11-ஆம் தேதி", "11 ஆம் தேதி", "11", "5-ஆம் தேதி"
      const dayMatch = rawText.match(new RegExp(`${tMonthName}[^0-9]*(\\d{1,2})`)) ||
                       rawText.match(new RegExp(`(\\d{1,2})[^0-9]*${tMonthName}`));
      if (dayMatch) {
        const day = parseInt(dayMatch[1], 10);
        // Find optional year: "2026", "2027"
        const yearMatch = rawText.match(/\b(20\d{2})\b/);
        let year;
        if (yearMatch) {
          year = parseInt(yearMatch[1], 10);
        } else {
          // Omitted year: if date is upcoming in refYear, use refYear, else next year
          const isUpcomingThisYear = (mNum > refMonth) || (mNum === refMonth && day >= refDay);
          year = isUpcomingThisYear ? refYear : refYear + 1;
        }

        return buildResult({
          year,
          month: mNum,
          day,
          originalExpression: `${tMonthName} ${day}${yearMatch ? ', ' + year : ''}`
        });
      }
    }
  }

  // =========================================================================
  // 7. ENGLISH & MIXED MONTH NAMES: "November 11", "December 5, 2026", "3 March 2027"
  // =========================================================================
  for (const [eMonthName, mNum] of Object.entries(ENGLISH_MONTHS)) {
    const monthRegex = new RegExp(`\\b${eMonthName}\\b`, 'i');
    if (monthRegex.test(rawText)) {
      // Find day before or after: "November 11", "11th November", "Nov 15"
      const dayAfter = rawText.match(new RegExp(`\\b${eMonthName}\\b\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'));
      const dayBefore = rawText.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?\\b${eMonthName}\\b`, 'i'));
      const foundDay = dayAfter ? dayAfter[1] : (dayBefore ? dayBefore[1] : null);

      if (foundDay) {
        const day = parseInt(foundDay, 10);
        const yearMatch = rawText.match(/\b(20\d{2})\b/);
        let year;
        if (yearMatch) {
          year = parseInt(yearMatch[1], 10);
        } else {
          const isUpcomingThisYear = (mNum > refMonth) || (mNum === refMonth && day >= refDay);
          year = isUpcomingThisYear ? refYear : refYear + 1;
        }

        return buildResult({
          year,
          month: mNum,
          day,
          originalExpression: `${eMonthName} ${day}${yearMatch ? ', ' + year : ''}`
        });
      }
    }
  }

  // Standalone ordinal day without month name e.g. "on the 20th", "20th", "20-ஆம் தேதி"
  const standaloneDayMatch =
    rawText.match(/(?:\bon\s+(?:the\s+)?)?(\d{1,2})(?:st|nd|rd|th)\b/i) ||
    rawText.match(/(\d{1,2})\s*-?\s*(?:ஆம்\s*தேதி|ம்\s*தேதி|aam\s*thethi)/i);
  if (standaloneDayMatch) {
    const dayNum = parseInt(standaloneDayMatch[1], 10);
    if (dayNum >= 1 && dayNum <= 31) {
      const thisMonthOk = dayNum >= refDay && isValidCalendarDate(refYear, refMonth, dayNum);
      const nextMonth = refMonth === 12 ? 1 : refMonth + 1;
      const nextYear = refMonth === 12 ? refYear + 1 : refYear;
      const opt1 = thisMonthOk
        ? `${getMonthName(refMonth, 'en-IN')} ${dayNum}, ${refYear}`
        : `${getMonthName(nextMonth, 'en-IN')} ${dayNum}, ${nextYear}`;
      const opt2Month = thisMonthOk ? nextMonth : (nextMonth === 12 ? 1 : nextMonth + 1);
      const opt2Year = thisMonthOk ? nextYear : (nextMonth === 12 ? nextYear + 1 : nextYear);
      const opt2 = `${getMonthName(opt2Month, 'en-IN')} ${dayNum}, ${opt2Year}`;
      const prompt = detectedLang === 'ta-IN'
        ? `நீங்கள் குறிப்பிட்ட '${dayNum}' எந்த மாதம் என்று தெளிவாக இல்லை. அது ${opt1} அல்லது ${opt2} தேதியா?`
        : `The day '${standaloneDayMatch[0]}' is ambiguous without a month name. Did you mean ${opt1} or ${opt2}?`;
      return {
        found: true,
        isValid: true,
        isAmbiguous: true,
        requiresClarification: true,
        clarificationPrompt: prompt,
        originalExpression: standaloneDayMatch[0],
        normalizedDate: null,
        language: detectedLang,
        notes: 'Ambiguous standalone day without month'
      };
    }
  }

  // No recognized date pattern
  return {
    found: false,
    normalizedDate: null,
    originalExpression: null,
    language: detectedLang
  };
}

/**
 * Formats YYYY-MM-DD cleanly with weekday and ISO date for user confirmation summaries.
 */
export function formatExactDate(isoDate, style = 'english') {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return String(isoDate || '');
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  const locale = style === 'tamil' ? 'ta-IN' : 'en-IN';
  const readable = dt.toLocaleDateString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  return `${readable} (${isoDate})`;
}

/**
 * Returns human-readable month name for spoken feedback
 * @param {number} month 1-12
 * @param {'ta-IN'|'en-IN'} lang
 * @returns {string}
 */
export function getMonthName(month, lang = 'en-IN') {
  const enNames = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const taNames = ['', 'ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'];
  return lang === 'ta-IN' ? (taNames[month] || '') : (enNames[month] || '');
}

/**
 * Adds deltaDays to a YYYY-MM-DD calendar date safely without UTC/local drift.
 * @param {string} isoDate
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDaysToIso(isoDate, deltaDays) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays, 12, 0, 0);
  return formatDateIso(dt);
}

/**
 * Computes calendar days difference (targetIso - baseIso).
 * @param {string} baseIso
 * @param {string} targetIso
 * @returns {number}
 */
export function diffIsoDays(baseIso, targetIso) {
  const [y1, m1, d1] = baseIso.split('-').map(Number);
  const [y2, m2, d2] = targetIso.split('-').map(Number);
  const dt1 = Date.UTC(y1, m1 - 1, d1);
  const dt2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((dt2 - dt1) / (24 * 60 * 60 * 1000));
}

function getLastDayOfMonth(year, month) {
  return new Date(year, month, 0, 12, 0, 0).getDate();
}

function extractExplicitRangePair(rawText, referenceDate) {
  const patterns = [
    /(?:from|between)\s+(.+?)\s+(?:to|and|through|until|-)\s+(.+?)(?:[?.!]|$)/i,
    /(.+?)\s+(?:முதல்|லிருந்து)\s+(.+?)\s+(?:வரை|வரைக்கும்)/u,
    /(\d{4}-\d{2}-\d{2})\s*(?:to|-|–)\s*(\d{4}-\d{2}-\d{2})/i
  ];
  for (const pat of patterns) {
    const m = rawText.match(pat);
    if (!m) continue;
    const leftRes = extractDateFromText(m[1].trim(), { referenceDate });
    const rightRes = extractDateFromText(m[2].trim(), { referenceDate });
    if (leftRes.found && rightRes.found) {
      return { leftRes, rightRes };
    }
  }
  return null;
}

/**
 * Parses live availability questions in Tamil, English, and Tanglish into:
 * specific date lookup, date range lookup, next available lookup, open-dates listing,
 * or ambiguous/clarification prompt using Asia/Kolkata reference dates.
 */
export function extractAvailabilityRangeOrQuery(text, options = {}) {
  const rawText = String(text || '').trim();
  const detectedLang = detectLanguage(rawText);
  const style = detectResponseStyle(rawText, options.language || detectedLang);
  const nowIST = getNowIST(options.referenceDate || null);
  const todayIso = formatDateIso(nowIST);
  const maxHorizonIso = addDaysToIso(todayIso, MAX_BOOKING_HORIZON_DAYS);
  const refYear = nowIST.getFullYear();
  const refMonth = nowIST.getMonth() + 1;
  const refDay = nowIST.getDate();
  const slotInfo = extractTimeAndSlot(rawText);
  const lower = rawText.toLowerCase();

  const base = {
    language: detectedLang,
    style,
    todayIso,
    maxHorizonIso,
    preferredSlot: slotInfo.slot || slotInfo.preferredSlot || null,
    timeLabel: slotInfo.timeString || slotInfo.matchedTimeLabel || null,
    requiresClarification: false,
    clarificationPrompt: null,
    isAmbiguous: false,
    isInvalidDate: false,
    isPastDate: false,
    isBeyondHorizon: false
  };

  if (!rawText) {
    return { ...base, queryType: 'unclear', requiresClarification: true };
  }

  // 1. Explicit "next available" queries (Tamil / English / Tanglish)
  const nextAvailPattern =
    /\b(?:next|earliest|nearest|first)\s+(?:available|free|open)(?:\s+(?:date|day|slot|opening))?\b|\bwhen\s+is\s+(?:the\s+)?(?:next\s+available|he|mvr|speaker)\s+next\s+(?:available|free)\b|அடுத்த\s+(?:காலியான\s+|ஃப்ரீ\s+|free\s+|open\s+|available\s+)?(?:தேதி|நாள்|date|slot)|அடுத்ததா\s*எப்ப|அடுத்து\s*எப்ப\s*(?:free|available|காலி)|adutha\s+(?:available|free|open)\s*(?:date|slot|naal)?|eppo\s+next\s+(?:available|free)/iu;
  if (nextAvailPattern.test(rawText)) {
    return {
      ...base,
      queryType: 'next_available',
      startDate: todayIso,
      endDate: maxHorizonIso,
      rangeLabel: detectedLang === 'ta-IN' ? 'அடுத்த கிடைக்கக்கூடிய தேதி' : 'next available date'
    };
  }

  // 2. Explicit two-date ranges ("from Nov 15 to Nov 25", "நவம்பர் 15 முதல் 25 வரை")
  const explicitPair = extractExplicitRangePair(rawText, options.referenceDate || null);
  if (explicitPair) {
    const { leftRes, rightRes } = explicitPair;
    if (leftRes.requiresClarification || rightRes.requiresClarification) {
      return {
        ...base,
        queryType: 'ambiguous',
        requiresClarification: true,
        isAmbiguous: Boolean(leftRes.isAmbiguous || rightRes.isAmbiguous),
        isInvalidDate: Boolean(leftRes.isInvalidDate || rightRes.isInvalidDate),
        isPastDate: Boolean(leftRes.isPastDate && rightRes.isPastDate),
        clarificationPrompt: leftRes.clarificationPrompt || rightRes.clarificationPrompt
      };
    }
    if (leftRes.normalizedDate && rightRes.normalizedDate) {
      const start = leftRes.normalizedDate <= rightRes.normalizedDate ? leftRes.normalizedDate : rightRes.normalizedDate;
      const end = leftRes.normalizedDate <= rightRes.normalizedDate ? rightRes.normalizedDate : leftRes.normalizedDate;
      if (end < todayIso) {
        return {
          ...base,
          queryType: 'past_range',
          isPastDate: true,
          requiresClarification: true,
          clarificationPrompt: detectedLang === 'ta-IN'
            ? `நீங்கள் குறிப்பிட்ட கால அளவு (${start} முதல் ${end}) கடந்த நாட்களில் உள்ளது. தயவுசெய்து வரவிருக்கும் தேதிகளைக் குறிப்பிடவும்.`
            : `The date range (${start} to ${end}) is in the past. Please specify upcoming dates.`
        };
      }
      const clampedStart = start < todayIso ? todayIso : start;
      const horizonDiff = diffIsoDays(todayIso, clampedStart);
      if (horizonDiff > MAX_BOOKING_HORIZON_DAYS) {
        return {
          ...base,
          queryType: 'beyond_horizon',
          isBeyondHorizon: true,
          requiresClarification: true,
          clarificationPrompt: detectedLang === 'ta-IN'
            ? `அதிகபட்சம் ${MAX_BOOKING_HORIZON_DAYS} நாட்களுக்குள் உள்ள தேதிகளுக்கு மட்டுமே அட்டவணை பார்க்க முடியும்.`
            : `Availability checks are supported up to ${MAX_BOOKING_HORIZON_DAYS} days in advance.`
        };
      }
      return {
        ...base,
        queryType: 'range',
        startDate: clampedStart,
        endDate: end > maxHorizonIso ? maxHorizonIso : end,
        rangeLabel: `${clampedStart} to ${end > maxHorizonIso ? maxHorizonIso : end}`
      };
    }
  }

  // 3. Relative N days: "next 7 days", "next 14 days", "அடுத்த 10 நாட்களில்"
  const nextNDaysMatch = rawText.match(/(?:\b(?:next|upcoming|within)\s+(\d{1,3})\s+days?\b|அடுத்த\s+(\d{1,3})\s*(?:நாட்களில்|நாட்கள்|நாள்))/iu);
  if (nextNDaysMatch) {
    const days = Math.min(Math.max(parseInt(nextNDaysMatch[1] || nextNDaysMatch[2], 10), 1), MAX_BOOKING_HORIZON_DAYS);
    return {
      ...base,
      queryType: 'range',
      startDate: todayIso,
      endDate: addDaysToIso(todayIso, days),
      rangeLabel: detectedLang === 'ta-IN' ? `அடுத்த ${days} நாட்கள்` : `next ${days} days`
    };
  }

  // 4. Relative calendar windows: this month, next month, this week, next week
  if (/(?:\bthis\s+month\b|இந்த\s*(?:மாதம்|மாசம்|மாதத்தில்|மாசத்துல)|indha\s*(?:maasam|masam|matham))/iu.test(rawText)) {
    const endDay = getLastDayOfMonth(refYear, refMonth);
    const endDate = `${refYear}-${String(refMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
    return {
      ...base,
      queryType: 'range',
      startDate: todayIso,
      endDate,
      rangeLabel: detectedLang === 'ta-IN' ? `${getMonthName(refMonth, 'ta-IN')} ${refYear}` : `${getMonthName(refMonth, 'en-IN')} ${refYear}`
    };
  }

  if (/(?:\bnext\s+month\b|அடுத்த\s*(?:மாதம்|மாசம்|மாதத்தில்|மாசத்துல)|adutha\s*(?:maasam|masam|matham))/iu.test(rawText)) {
    const nextMonth = refMonth === 12 ? 1 : refMonth + 1;
    const nextYear = refMonth === 12 ? refYear + 1 : refYear;
    const endDay = getLastDayOfMonth(nextYear, nextMonth);
    return {
      ...base,
      queryType: 'range',
      startDate: `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`,
      endDate: `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`,
      rangeLabel: detectedLang === 'ta-IN' ? `${getMonthName(nextMonth, 'ta-IN')} ${nextYear}` : `${getMonthName(nextMonth, 'en-IN')} ${nextYear}`
    };
  }

  if (/(?:\bthis\s+week\b|இந்த\s*(?:வாரம்|வாரத்தில்)|indha\s*(?:vaaram|varam))/iu.test(rawText) && !/weekend|வார இறுதி/iu.test(rawText)) {
    const dow = nowIST.getDay();
    const daysToSunday = dow === 0 ? 0 : 7 - dow;
    return {
      ...base,
      queryType: 'range',
      startDate: todayIso,
      endDate: addDaysToIso(todayIso, daysToSunday),
      rangeLabel: detectedLang === 'ta-IN' ? 'இந்த வாரம்' : 'this week'
    };
  }

  if (/(?:\bnext\s+week\b|அடுத்த\s*(?:வாரம்|வாரத்தில்)|adutha\s*(?:vaaram|varam))/iu.test(rawText) && !/weekend|வார இறுதி/iu.test(rawText)) {
    const dow = nowIST.getDay();
    const daysToNextMonday = dow === 0 ? 1 : (8 - dow);
    const startDate = addDaysToIso(todayIso, daysToNextMonday);
    const endDate = addDaysToIso(startDate, 6);
    return {
      ...base,
      queryType: 'range',
      startDate,
      endDate,
      rangeLabel: detectedLang === 'ta-IN' ? 'அடுத்த வாரம்' : 'next week'
    };
  }

  // 5. Try single-date / ambiguous-date parsing first before assuming month-wide or list_open
  const singleDate = extractDateFromText(rawText, { referenceDate: options.referenceDate || null });
  if (singleDate.found) {
    if (singleDate.requiresClarification || !singleDate.isValid) {
      return {
        ...base,
        queryType: 'ambiguous',
        requiresClarification: true,
        isAmbiguous: Boolean(singleDate.isAmbiguous),
        isInvalidDate: Boolean(singleDate.isInvalidDate),
        isPastDate: Boolean(singleDate.isPastDate),
        isBeyondHorizon: Boolean(singleDate.isBeyondHorizon),
        clarificationPrompt: singleDate.clarificationPrompt,
        dateResult: singleDate
      };
    }

    const weekdayMentioned = Object.keys(WEEKDAYS).some((w) => {
      if (/^[a-z]+$/i.test(w)) return new RegExp(`\\b${w}\\b`, 'i').test(lower);
      return rawText.includes(w);
    });

    return {
      ...base,
      queryType: 'specific',
      targetDate: singleDate.normalizedDate,
      preferredSlot: slotInfo.slot || slotInfo.preferredSlot || singleDate.preferredSlot || null,
      timeLabel: slotInfo.timeString || slotInfo.matchedTimeLabel || singleDate.matchedTimeLabel || null,
      isRelativeWeekday: weekdayMentioned,
      dateResult: singleDate
    };
  }

  // 6. Named month range without a day number (e.g., "December free dates?", "டிசம்பர் மாதம்")
  let matchedMonth = null;
  for (const [taMonth, mNum] of Object.entries(TAMIL_MONTHS)) {
    if (rawText.includes(taMonth)) {
      matchedMonth = mNum;
      break;
    }
  }
  if (!matchedMonth) {
    for (const [enMonth, mNum] of Object.entries(ENGLISH_MONTHS)) {
      if (new RegExp(`\\b${enMonth}\\b`, 'i').test(rawText)) {
        matchedMonth = mNum;
        break;
      }
    }
  }
  if (matchedMonth) {
    const explicitYearMatch = rawText.match(/\b(20\d{2})\b/);
    let targetYear = explicitYearMatch ? parseInt(explicitYearMatch[1], 10) : (matchedMonth >= refMonth ? refYear : refYear + 1);
    const endDay = getLastDayOfMonth(targetYear, matchedMonth);
    const rawStart = `${targetYear}-${String(matchedMonth).padStart(2, '0')}-01`;
    const rawEnd = `${targetYear}-${String(matchedMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
    if (rawEnd < todayIso) {
      return {
        ...base,
        queryType: 'past_range',
        isPastDate: true,
        requiresClarification: true,
        clarificationPrompt: detectedLang === 'ta-IN'
          ? `${getMonthName(matchedMonth, 'ta-IN')} ${targetYear} கடந்த காலத்தில் உள்ளது. வரவிருக்கும் மாதத்தைக் குறிப்பிடவும்.`
          : `${getMonthName(matchedMonth, 'en-IN')} ${targetYear} is in the past. Please choose an upcoming month.`
      };
    }
    const startDate = rawStart < todayIso ? todayIso : rawStart;
    if (diffIsoDays(todayIso, startDate) > MAX_BOOKING_HORIZON_DAYS) {
      return {
        ...base,
        queryType: 'beyond_horizon',
        isBeyondHorizon: true,
        requiresClarification: true,
        clarificationPrompt: detectedLang === 'ta-IN'
          ? `அதிகபட்சம் ${MAX_BOOKING_HORIZON_DAYS} நாட்களுக்குள் உள்ள தேதிகளுக்கு மட்டுமே அட்டவணை பார்க்க முடியும்.`
          : `Availability can only be checked up to ${MAX_BOOKING_HORIZON_DAYS} days in advance.`
      };
    }
    return {
      ...base,
      queryType: 'range',
      startDate,
      endDate: rawEnd > maxHorizonIso ? maxHorizonIso : rawEnd,
      rangeLabel: detectedLang === 'ta-IN' ? `${getMonthName(matchedMonth, 'ta-IN')} ${targetYear}` : `${getMonthName(matchedMonth, 'en-IN')} ${targetYear}`
    };
  }

  // 7. Broad open-dates listing ("எந்தெந்த தேதிகள் available?", "which dates are free?")
  const listOpenPattern =
    /\b(?:which|what|any)\s+(?:dates?|days?|slots?)\s+(?:are\s+|is\s+)?(?:available|free|open)\b|\b(?:available|free|open)\s+(?:dates?|days?|slots?)\b|எந்தெந்த\s*(?:தேதி|தேதிகள்|நாட்கள்|slots?)|எந்த\s*(?:தேதி|தேதிகள்|dates?|days?)\s*(?:free|available|காலி)|எப்பொழுது\s*(?:free|available|காலி)|எப்போ\s*(?:free|available|காலி)|entha\s*(?:dates?|thethi)|ethellaam\s*(?:available|free)/iu;
  if (listOpenPattern.test(rawText) || (!base.preferredSlot && /\b(?:availability|available|free\s*dates|open\s*dates|available-ஆ)\b|காலி\s*இடம்/iu.test(rawText))) {
    return {
      ...base,
      queryType: 'list_open',
      startDate: todayIso,
      endDate: maxHorizonIso,
      rangeLabel: detectedLang === 'ta-IN' ? 'வரவிருக்கும் தேதிகள்' : 'upcoming open schedule'
    };
  }

  // 8. Underspecified slot inquiry without date (e.g., "Evening slot இருக்கா?" with no date or range)
  if (base.preferredSlot) {
    return {
      ...base,
      queryType: 'ambiguous',
      requiresClarification: true,
      isAmbiguous: true,
      clarificationPrompt: detectedLang === 'ta-IN'
        ? `நீங்கள் எந்த தேதி அல்லது மாதத்தின் ${base.preferredSlot === 'First Slot' ? 'காலை' : 'மாலை'} நேரத்தைப் பார்க்க விரும்புகிறீர்கள்? (அல்லது "அடுத்த available date" எனக் கேட்கலாம்)`
        : `Which date or month would you like me to check for the ${base.preferredSlot === 'First Slot' ? 'Morning' : 'Afternoon/Evening'} slot? (Or ask for the "next available date".)`
    };
  }

  return {
    ...base,
    queryType: 'list_open',
    startDate: todayIso,
    endDate: maxHorizonIso,
    rangeLabel: detectedLang === 'ta-IN' ? 'வரவிருக்கும் தேதிகள்' : 'upcoming open schedule'
  };
}
