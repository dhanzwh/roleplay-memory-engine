/**
 * v4.2 Relative Story-Time Resolver.
 *
 * Resolves relative calendar language against the active fictional scene.
 * It never reads the machine clock to decide what "yesterday" means.
 * Returned ranges are intended for time-aware memory retrieval, not for
 * changing source timestamps or asserting that a planned event happened.
 */

export interface StoryTimeAnchorInput {
  /** Exact active-scene calendar date in YYYY-MM-DD form, or an ISO timestamp. */
  date?: string;
  /** Fictional-world timestamp in Unix milliseconds when the host stores an instant. */
  storyTime?: number;
  /** IANA timezone used to interpret storyTime and create local-day boundaries. */
  timeZone?: string;
  /** Stable host scene identifier for diagnostics. */
  sceneId?: string;
  /** Optional display label; a complete date in this label may be used as a fallback. */
  timeLabel?: string;
}

export interface StoryTimeRange {
  /** Canonical local calendar date represented by this range. */
  date: string;
  /** Inclusive Unix-millisecond boundary for the start of the day in the selected timezone. */
  startInclusive: number;
  /** Exclusive Unix-millisecond boundary for the start of the next local calendar day. */
  endExclusive: number;
}

export interface ResolvedStoryTimeReference {
  /** Exact user-authored phrase that supplied the temporal reference. */
  phrase: string;
  /** Normalized relation to the active scene date. */
  relation: 'past' | 'present' | 'future';
  /** Signed calendar-day offset from the active scene date; omitted for explicit calendar dates. */
  offsetDays?: number;
  /** The exact calendar date selected by the resolver. */
  targetDate: string;
  /** The day interval used by episode retrieval. */
  range: StoryTimeRange;
  /** Distinguishes relative language from an explicitly named calendar date. */
  source: 'relative' | 'calendar';
}

export interface UnresolvedStoryTimeReference {
  /** Exact temporal phrase that could not be grounded. */
  phrase: string;
  /** Stable machine-readable reason for diagnostics and host UI. */
  reason: 'missing-active-scene-date' | 'invalid-active-scene-date' | 'invalid-time-zone' | 'weekday-mismatch';
}

export interface StoryTimeResolution {
  /** Active scene date used as the reference point, when it could be established. */
  anchorDate?: string;
  /** IANA timezone used for day-boundary calculations. */
  timeZone: string;
  /** Relative and explicit calendar references found in the query. */
  references: ResolvedStoryTimeReference[];
  /** References that were deliberately left unresolved rather than guessed. */
  unresolved: UnresolvedStoryTimeReference[];
  /** Human-readable integration and ambiguity warnings. */
  warnings: string[];
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

interface RelativePattern {
  pattern: RegExp;
  offsetDays: number;
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, januari: 1,
  february: 2, feb: 2, februari: 2,
  march: 3, mar: 3, maret: 3,
  april: 4, apr: 4,
  may: 5, mei: 5,
  june: 6, jun: 6, juni: 6,
  july: 7, jul: 7, juli: 7,
  august: 8, aug: 8, agustus: 8, augustus: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, oktober: 10,
  november: 11, nov: 11, nopember: 11,
  december: 12, dec: 12, desember: 12, disember: 12,
};

const WEEKDAYS: Record<string, number> = {
  monday: 1, mon: 1, senin: 1,
  tuesday: 2, tue: 2, tues: 2, selasa: 2,
  wednesday: 3, wed: 3, rabu: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, kamis: 4,
  friday: 5, fri: 5, jumat: 5, "jum'at": 5,
  saturday: 6, sat: 6, sabtu: 6,
  sunday: 0, sun: 0, minggu: 0,
};

const RELATIVE_PATTERNS: RelativePattern[] = [
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?next\s+day\s+after\s+tomorrow(?![\p{L}\p{N}])/giu, offsetDays: 3 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?day\s+before\s+yesterday(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])kemarin\s+lusa(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?day\s+after\s+tomorrow(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])besok\s+lusa(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])(?:two|2)\s+days?\s+ago(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])(?:two|2)\s+days?\s+before(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])(?:two|2)\s+days?\s+earlier(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])(?:two|2)\s+days?\s+later(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])(?:in\s+)?(?:two|2)\s+days?(?:\s+from\s+now)?(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])(?:three|3)\s+days?\s+(?:ago|earlier)(?![\p{L}\p{N}])/giu, offsetDays: -3 },
  { pattern: /(?<![\p{L}\p{N}])(?:three|3)\s+days?\s+(?:later|from\s+now)(?![\p{L}\p{N}])/giu, offsetDays: 3 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?following\s+day(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?next\s+day(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?previous\s+day(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])(?:the\s+)?day\s+before(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])keesokan\s+harinya(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])hari\s+berikutnya(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])hari\s+setelahnya(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])hari\s+sebelumnya(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])dua\s+hari\s+(?:yang\s+)?(?:lalu|sebelumnya)(?![\p{L}\p{N}])/giu, offsetDays: -2 },
  { pattern: /(?<![\p{L}\p{N}])(?:dalam\s+)?dua\s+hari(?:\s+lagi|\s+ke\s+depan)?(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])(?:satu|1)\s+hari\s+(?:yang\s+)?(?:lalu|sebelumnya)(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])(?:dalam\s+)?(?:satu|1)\s+hari(?:\s+lagi|\s+ke\s+depan)?(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])kemarin(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])yesterday(?![\p{L}\p{N}])/giu, offsetDays: -1 },
  { pattern: /(?<![\p{L}\p{N}])tomorrow(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])besok(?![\p{L}\p{N}])/giu, offsetDays: 1 },
  { pattern: /(?<![\p{L}\p{N}])lusa(?![\p{L}\p{N}])/giu, offsetDays: 2 },
  { pattern: /(?<![\p{L}\p{N}])hari\s+ini(?![\p{L}\p{N}])/giu, offsetDays: 0 },
  { pattern: /(?<![\p{L}\p{N}])today(?![\p{L}\p{N}])/giu, offsetDays: 0 },
];

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  const monthLengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return monthLengths[month - 1] ?? 0;
}

function parseDateOnly(value: string): DateParts | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > daysInMonth(parts.year, parts.month)) return undefined;
  return parts;
}

function formatDate(parts: DateParts): string {
  return String(parts.year).padStart(4, '0') + '-' + String(parts.month).padStart(2, '0') + '-' + String(parts.day).padStart(2, '0');
}

function addCalendarDays(date: string, offsetDays: number): string {
  const parts = parseDateOnly(date);
  if (!parts) throw new Error('Cannot add days to an invalid story date: ' + date);
  const value = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offsetDays));
  return formatDate({ year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() });
}

function weekdayForDate(date: string): number {
  const parts = parseDateOnly(date);
  if (!parts) throw new Error('Cannot determine weekday for an invalid story date: ' + date);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

function dateInTimeZone(timestamp: number, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = formatter.formatToParts(new Date(timestamp));
  const values: Record<string, string> = {};
  for (const part of parts) if (part.type !== 'literal') values[part.type] = part.value;
  return values.year + '-' + values.month + '-' + values.day;
}

function localMidnightAsUtc(date: string, timeZone: string): number {
  const parts = parseDateOnly(date);
  if (!parts) throw new Error('Invalid story date: ' + date);
  const targetUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  let guess = targetUtc;
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  for (let attempt = 0; attempt < 6; attempt++) {
    const formatted = formatter.formatToParts(new Date(guess));
    const values: Record<string, number> = {};
    for (const part of formatted) if (part.type !== 'literal') values[part.type] = Number(part.value);
    const representedAsUtc = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second);
    const difference = representedAsUtc - targetUtc;
    if (difference === 0) break;
    guess -= difference;
  }
  return guess;
}

export function createStoryTimeRange(date: string, timeZone = 'UTC'): StoryTimeRange {
  const parts = parseDateOnly(date);
  if (!parts) throw new Error('Story date must be a valid YYYY-MM-DD date: ' + date);
  const nextDate = addCalendarDays(date, 1);
  return { date, startInclusive: localMidnightAsUtc(date, timeZone), endExclusive: localMidnightAsUtc(nextDate, timeZone) };
}

function extractMonthDateReferences(text: string, anchorDate?: string): Array<{ phrase: string; date: string; weekday?: number }> {
  const monthNames = Object.keys(MONTHS).sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('|');
  const weekdayNames = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('|');
  const results: Array<{ phrase: string; date: string; weekday?: number }> = [];
  const monthAfterDay = new RegExp('(?:(?:' + weekdayNames + ')\\s*,?\\s*)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthNames + ')(?:\\s+(\\d{4}))?', 'giu');
  const monthBeforeDay = new RegExp('(?:(?:' + weekdayNames + ')\\s*,?\\s*)?(' + monthNames + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', 'giu');
  const weekdayAndDay = new RegExp('(' + weekdayNames + ')\\s*,?\\s*(\\d{1,2})(?:st|nd|rd|th)?(?![\\p{L}\\p{N}])', 'giu');
  const anchor = anchorDate ? parseDateOnly(anchorDate) : undefined;
  const candidates: Array<{ phrase: string; date: string; weekday?: number; index: number; end: number }> = [];
  const isoDate = /(?<![\\p{L}\\p{N}])(\\d{4}-\\d{2}-\\d{2})(?![\\p{L}\\p{N}])/gu;
  for (const match of text.matchAll(isoDate)) candidates.push({ phrase: match[0], date: match[1], index: match.index ?? 0, end: (match.index ?? 0) + match[0].length });
  for (const match of text.matchAll(monthAfterDay)) {
    const weekdayName = match[0].match(new RegExp('^(' + weekdayNames + ')', 'iu'))?.[1]?.toLocaleLowerCase('en');
    const monthName = match[2].toLocaleLowerCase('en');
    const year = match[3] ? Number(match[3]) : anchor?.year;
    if (!year) continue;
    const candidate = formatDate({ year, month: MONTHS[monthName], day: Number(match[1]) });
    candidates.push({ phrase: match[0], date: candidate, weekday: weekdayName ? WEEKDAYS[weekdayName] : undefined, index: match.index ?? 0, end: (match.index ?? 0) + match[0].length });
  }
  for (const match of text.matchAll(monthBeforeDay)) {
    const weekdayName = match[0].match(new RegExp('^(' + weekdayNames + ')', 'iu'))?.[1]?.toLocaleLowerCase('en');
    const monthName = match[1].toLocaleLowerCase('en');
    const year = match[3] ? Number(match[3]) : anchor?.year;
    if (!year) continue;
    const candidate = formatDate({ year, month: MONTHS[monthName], day: Number(match[2]) });
    candidates.push({ phrase: match[0], date: candidate, weekday: weekdayName ? WEEKDAYS[weekdayName] : undefined, index: match.index ?? 0, end: (match.index ?? 0) + match[0].length });
  }
  for (const match of text.matchAll(weekdayAndDay)) {
    if (!anchor) continue;
    const index = match.index ?? 0;
    const end = index + match[0].length;
    if (candidates.some(item => index < item.end && end > item.index)) continue;
    const weekdayName = match[1].toLocaleLowerCase('en');
    const candidate = formatDate({ year: anchor.year, month: anchor.month, day: Number(match[2]) });
    candidates.push({ phrase: match[0], date: candidate, weekday: WEEKDAYS[weekdayName], index, end });
  }
  return candidates.filter(item => parseDateOnly(item.date)).sort((a, b) => a.index - b.index).map(({ phrase, date, weekday }) => ({ phrase, date, weekday }));
}

function relationForOffset(offsetDays: number): 'past' | 'present' | 'future' {
  return offsetDays < 0 ? 'past' : offsetDays > 0 ? 'future' : 'present';
}

function getAnchor(input?: StoryTimeAnchorInput): { date?: string; timeZone: string; source?: 'date' | 'storyTime' | 'timeLabel'; warning?: string } {
  let timeZone = input?.timeZone ?? 'UTC';
  let warning: string | undefined;
  try { new Intl.DateTimeFormat('en', { timeZone }).format(new Date(0)); } catch { warning = 'The active scene IANA timezone is invalid: ' + timeZone + '; UTC was used only as a safe boundary fallback.'; timeZone = 'UTC'; }
  if (!input) return { timeZone, warning };
  if (input.date) {
    const datePrefix = /^(\d{4}-\d{2}-\d{2})/.exec(input.date.trim());
    if (datePrefix && parseDateOnly(datePrefix[1])) return { date: datePrefix[1], timeZone, source: 'date', warning };
    return { timeZone, warning: 'The active scene date is not a valid ISO calendar date. Supply YYYY-MM-DD or a valid storyTime timestamp.' };
  }
  if (input.storyTime !== undefined) {
    if (!Number.isFinite(input.storyTime)) return { timeZone, warning: 'The active scene storyTime timestamp is not finite.' };
    return { date: dateInTimeZone(input.storyTime, timeZone), timeZone, source: 'storyTime', warning };
  }
  if (input.timeLabel) {
    const fullDateMatch = /(\d{4}-\d{2}-\d{2})/.exec(input.timeLabel);
    if (fullDateMatch && parseDateOnly(fullDateMatch[1])) return { date: fullDateMatch[1], timeZone, source: 'timeLabel', warning };
    return { timeZone, warning: 'The active scene timeLabel does not contain a complete year-month-day date; do not infer a month or year from the machine clock.' };
  }
  return { timeZone, warning: 'The active scene has no story date; relative expressions cannot be safely resolved.' };
}
function collectRelativeMatches(text: string): Array<{ phrase: string; offsetDays: number; index: number; end: number }> {
  const matches: Array<{ phrase: string; offsetDays: number; index: number; end: number }> = [];
  for (const item of RELATIVE_PATTERNS) {
    for (const match of text.matchAll(item.pattern)) {
      const index = match.index ?? 0;
      matches.push({ phrase: match[0], offsetDays: item.offsetDays, index, end: index + match[0].length });
    }
  }
  matches.sort((a, b) => a.index - b.index || (b.end - b.index) - (a.end - a.index));
  const selected: typeof matches = [];
  for (const candidate of matches) {
    if (selected.some(existing => candidate.index < existing.end && candidate.end > existing.index)) continue;
    selected.push(candidate);
  }
  return selected.sort((a, b) => a.index - b.index);
}

/**
 * Resolves relative and explicit calendar references against the active scene.
 * The current operating-system date is intentionally never consulted.
 */
export function resolveStoryTimeText(text: string, anchorInput?: StoryTimeAnchorInput): StoryTimeResolution {
  const anchor = getAnchor(anchorInput);
  const relativeMatches = collectRelativeMatches(text);
  const explicitMatches = extractMonthDateReferences(text, anchor.date);
  const references: ResolvedStoryTimeReference[] = [];
  const unresolved: UnresolvedStoryTimeReference[] = [];
  const warnings: string[] = [];
  if (anchor.warning && (relativeMatches.length > 0 || explicitMatches.length > 0)) warnings.push(anchor.warning);
  for (const match of relativeMatches) {
    if (!anchor.date) {
      unresolved.push({ phrase: match.phrase, reason: 'missing-active-scene-date' });
      continue;
    }
    const targetDate = addCalendarDays(anchor.date, match.offsetDays);
    references.push({ phrase: match.phrase, relation: relationForOffset(match.offsetDays), offsetDays: match.offsetDays, targetDate, range: createStoryTimeRange(targetDate, anchor.timeZone), source: 'relative' });
  }
  for (const match of explicitMatches) {
    if (match.weekday !== undefined && weekdayForDate(match.date) !== match.weekday) warnings.push('Weekday label in "' + match.phrase + '" conflicts with the inferred calendar date; the explicit day/month/year was retained as the stronger date anchor.'); // Treats the day number and month as the date anchor because fictional calendars and incomplete roleplay dates may not match the real Gregorian weekday.
    references.push({ phrase: match.phrase, relation: match.date < (anchor.date ?? match.date) ? 'past' : match.date > (anchor.date ?? match.date) ? 'future' : 'present', targetDate: match.date, range: createStoryTimeRange(match.date, anchor.timeZone), source: 'calendar' });
  }
  references.sort((a, b) => a.range.startInclusive - b.range.startInclusive || a.phrase.localeCompare(b.phrase));
  for (const item of unresolved) warnings.push('Could not resolve story-time phrase "' + item.phrase + '" (' + item.reason + ').');
  return { anchorDate: anchor.date, timeZone: anchor.timeZone, references, unresolved, warnings };
}


/** Creates exact calendar-day windows for deterministic recency retrieval. */
export function resolveStoryTimeOffsets(offsets: number[], anchorInput: StoryTimeAnchorInput): StoryTimeResolution {
  const anchor = getAnchor(anchorInput);
  const references: ResolvedStoryTimeReference[] = [];
  const unresolved: UnresolvedStoryTimeReference[] = [];
  const warnings: string[] = [];
  if (!anchor.date) {
    warnings.push(anchor.warning ?? 'The active scene has no usable story date.');
    for (const offsetDays of offsets) unresolved.push({ phrase: String(offsetDays) + ' day offset', reason: 'missing-active-scene-date' });
  } else {
    for (const offsetDays of [...new Set(offsets)].sort((a, b) => a - b)) {
      if (!Number.isInteger(offsetDays)) throw new Error('Story-time offsets must be whole calendar days.');
      const targetDate = addCalendarDays(anchor.date, offsetDays);
      const label = offsetDays === -2 ? 'day before yesterday / kemarin lusa' : offsetDays === -1 ? 'yesterday / kemarin' : offsetDays === 0 ? 'today / hari ini' : offsetDays === 1 ? 'tomorrow / besok' : offsetDays === 2 ? 'day after tomorrow / lusa' : offsetDays === 3 ? 'next day after tomorrow' : offsetDays < 0 ? Math.abs(offsetDays) + ' days before' : offsetDays + ' days after'; // Gives the model familiar bilingual labels for the most common relative-day offsets.
      references.push({ phrase: label, relation: relationForOffset(offsetDays), offsetDays, targetDate, range: createStoryTimeRange(targetDate, anchor.timeZone), source: 'relative' });
    }
  }
  return { anchorDate: anchor.date, timeZone: anchor.timeZone, references, unresolved, warnings };
}

/** Renders a compact instruction that anchors relative expressions to the current fictional scene. */
export function renderStoryTimeDirective(resolution: StoryTimeResolution, sceneId?: string): string {
  if (!resolution.anchorDate && resolution.references.length === 0) return '';
  const lines = ['STORY TIMELINE (fictional calendar, anchored to the active scene; never use the real-world system date):'];
  if (resolution.anchorDate) lines.push('- Active scene date: ' + resolution.anchorDate + ' (' + resolution.timeZone + ')' + (sceneId ? '; scene=' + sceneId : '') + '.');
  for (const reference of resolution.references) {
    const offset = reference.offsetDays === undefined ? '' : ' (' + (reference.offsetDays > 0 ? '+' : '') + reference.offsetDays + ' calendar days)';
    lines.push('- "' + reference.phrase + '" = ' + reference.targetDate + offset + '; retrieve only events whose story-time overlaps this date.');
  }
  if (resolution.unresolved.length) lines.push('- Unresolved date phrases remain ambiguous. Do not invent a date or attach an unrelated event.');
  lines.push('- Fictional story time is separate from message recordedAt, database createdAt, and the computer clock.');
  return lines.join('\n');
}
