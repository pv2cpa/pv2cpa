/**
 * dateParser.js
 * Extracts materially important academic events from syllabus text.
 * Returns events with dates, categories, titles, and context snippets.
 */

const CATEGORY_KEYWORDS = {
  exam: [
    'exam', 'midterm', 'final exam', 'final', 'test', 'quiz', 'quizzes',
    'assessment', 'examination', 'practical exam', 'in-class exam', 'make-up exam',
  ],
  assignment: [
    'assignment', 'homework', 'paper', 'project', 'essay', 'report',
    'due', 'submission', 'deadline', 'turn in', 'submit', 'lab report',
    'problem set', 'pset', 'portfolio', 'presentation', 'draft',
  ],
  fieldtrip: [
    'field trip', 'fieldtrip', 'field experience', 'site visit', 'excursion',
    'lab trip', 'off-campus', 'museum', 'visit', 'tour',
  ],
  lab: [
    'lab', 'laboratory', 'lab section', 'lab session', 'wet lab', 'lab practical',
  ],
  noclass: [
    'no class', 'no meeting', 'class cancelled', 'canceled', 'holiday',
    'spring break', 'fall break', 'winter break', 'thanksgiving', 'labor day',
    'memorial day', 'independence day', 'mlk', 'martin luther king',
  ],
};

const CATEGORY_ICONS = {
  exam: '📝',
  assignment: '📌',
  fieldtrip: '🚌',
  lab: '🔬',
  noclass: '🏖️',
  other: '📅',
};

// Common US date format regexes — each must have a named group `date`
const DATE_PATTERNS = [
  // "March 15, 2026" or "March 15 2026" or "March 15th, 2026"
  /\b(?<month>January|February|March|April|May|June|July|August|September|October|November|December)\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s*(?<year>20\d{2})\b/gi,
  // "Mar 15, 2026" or "Mar. 15 2026"
  /\b(?<month>Jan\.?|Feb\.?|Mar\.?|Apr\.?|May\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Oct\.?|Nov\.?|Dec\.?)\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s*(?<year>20\d{2})\b/gi,
  // "March 15" or "March 15th" (no year — will use current/next year)
  /\b(?<month>January|February|March|April|May|June|July|August|September|October|November|December)\s+(?<day>\d{1,2})(?:st|nd|rd|th)?\b/gi,
  // "Mar 15" or "Mar. 15th"
  /\b(?<month>Jan\.?|Feb\.?|Mar\.?|Apr\.?|May\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Oct\.?|Nov\.?|Dec\.?)\s+(?<day>\d{1,2})(?:st|nd|rd|th)?\b/gi,
  // "15 March 2026" or "15th March 2026"
  /\b(?<day>\d{1,2})(?:st|nd|rd|th)?\s+(?<month>January|February|March|April|May|June|July|August|September|October|November|December)\s+(?<year>20\d{2})\b/gi,
  // MM/DD/YYYY or MM/DD/YY or M/D/YYYY
  /\b(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>(?:20)?\d{2})\b/g,
  // MM-DD-YYYY
  /\b(?<month>\d{1,2})-(?<day>\d{1,2})-(?<year>20\d{2})\b/g,
];

const MONTH_MAP = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

function normalizeMonth(raw) {
  const key = raw.toLowerCase().replace(/\./g, '');
  return MONTH_MAP[key];
}

function parseDate(groups) {
  const today = new Date();
  let month, day, year;

  if (groups.year) {
    year = parseInt(groups.year, 10);
    if (year < 100) year += 2000;
  }

  if (isNaN(parseInt(groups.month, 10))) {
    // Named month
    month = normalizeMonth(groups.month);
    day = parseInt(groups.day, 10);
  } else {
    // Numeric month
    month = parseInt(groups.month, 10) - 1;
    day = parseInt(groups.day, 10);
  }

  if (month === undefined || isNaN(month) || isNaN(day)) return null;
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  if (!year) {
    // Guess year: use current year, bump to next year if date already passed by more than 7 days
    year = today.getFullYear();
    const candidate = new Date(year, month, day);
    if (candidate < new Date(today.getTime() - 7 * 86400000)) {
      year += 1;
    }
  }

  const d = new Date(year, month, day);
  // Sanity check (e.g. Feb 30 would roll over)
  if (d.getMonth() !== month) return null;
  return d;
}

function getContext(text, index, matchLength, windowSize = 200) {
  const start = Math.max(0, index - windowSize);
  const end = Math.min(text.length, index + matchLength + windowSize);
  let ctx = text.slice(start, end).trim();
  // Replace multiple whitespace/newlines with single space
  ctx = ctx.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ');
  return ctx;
}

function categorize(context) {
  const lower = context.toLowerCase();
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) return cat;
    }
  }
  return null; // No match — skip this date
}

function makeTitle(context, date) {
  // Find the most relevant sentence containing the date
  const sentences = context.split(/[.!?]/);
  let best = context;
  for (const s of sentences) {
    if (s.length > 10 && s.length < best.length) best = s;
  }
  const trimmed = best.trim().slice(0, 80);
  return trimmed || context.slice(0, 80);
}

function deduplicateEvents(events) {
  const seen = new Set();
  return events.filter(evt => {
    const key = `${evt.date.toDateString()}|${evt.category}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Main export: parse syllabus text and return notable academic events.
 * @param {string} text - Raw text extracted from syllabus
 * @returns {Array<{date: Date, rawDate: string, context: string, category: string, icon: string, title: string}>}
 */
function parseEvents(text) {
  const today = new Date();
  const cutoff = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000); // 7 days ago
  const events = [];

  for (const pattern of DATE_PATTERNS) {
    pattern.lastIndex = 0; // Reset regex state
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const groups = match.groups || {};
      const date = parseDate(groups);
      if (!date) continue;
      if (date < cutoff) continue; // Skip old dates

      const context = getContext(text, match.index, match[0].length);
      const category = categorize(context);
      if (!category) continue; // Skip dates with no academic keyword context

      events.push({
        date,
        rawDate: match[0],
        context,
        category,
        icon: CATEGORY_ICONS[category] || CATEGORY_ICONS.other,
        title: makeTitle(context, date),
      });
    }
  }

  // Sort by date, deduplicate
  events.sort((a, b) => a.date - b.date);
  return deduplicateEvents(events);
}

// Export for use in popup.js (loaded as a script, not a module)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseEvents, CATEGORY_ICONS };
}
