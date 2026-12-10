// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Local routine learning. Everything here stays on the watch: no network, no AI, no inferred categories.
// Habits are found with fixed rules; whether to suggest one is a small Bayesian estimate (Beta-Bernoulli)
// over the person's own history and answers, with older evidence decaying.
export type RoutineSource = 'user' | 'suggestion';
export type SuggestionOutcome = 'accepted' | 'dismissed';

export interface RoutineReminder { title: string; dueAt: number; }

export interface RoutineEvent {
  key: string;
  title: string;
  dueAt: number;
  createdAt: number;
  source: RoutineSource;
}

export interface SuggestionFeedback {
  key: string;
  weekday: number;
  minute: number;
  dueAt: number;
  outcome: SuggestionOutcome;
  at: number;
}

export interface RoutineSuggestion {
  key: string;
  title: string;
  dueAt: number;
  windowStart: number;
  windowEnd: number;
  weekday: number;
  minute: number;
  occurrences: number;
  score: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DAY_MINUTES = 24 * 60;
export interface RoutineRules {
  lookbackDays: number;
  retentionDays: number;
  maxEvents: number;
  maxFeedback: number;
  minOccurrences: number;
  clusterSpanMinutes: number;
  horizonHours: number;
  leadMinutes: number;
  scheduledToleranceHours: number;
  slotToleranceMinutes: number;
  muteDays: number;
  halfLifeDays: number;
  priorHits: number;
  priorMisses: number;
  acceptedEvidence: number;
  minScore: number;
  maxSuggestions: number;
}

export const ROUTINE_RULES: RoutineRules = {
  lookbackDays: 42,
  retentionDays: 90,
  maxEvents: 200,
  maxFeedback: 100,
  minOccurrences: 3,
  clusterSpanMinutes: 120,
  horizonHours: 36,
  leadMinutes: 15,
  scheduledToleranceHours: 2,
  slotToleranceMinutes: 60,
  muteDays: 14,
  halfLifeDays: 21,
  priorHits: 1,
  priorMisses: 1,
  acceptedEvidence: 0.5,
  minScore: 0.3,
  maxSuggestions: 3
};

const STOPWORDS: string[] = ['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'para', 'por',
  'en', 'con', 'mi', 'mis', 'tu', 'tus', 'que', 'se', 'lo', 'le', 'les', 'y'];
const WEEKDAYS: string[] = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function routineKey(title: string): string {
  return title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s]/g, ' ').split(/\s+/)
    .filter((word: string) => word.length > 1 && !STOPWORDS.includes(word)).join(' ');
}

function minuteOfDay(time: number): number {
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes();
}

function dayStart(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// Calendar arithmetic keeps local times stable across DST changes.
function atMinute(day: number, offsetDays: number, minute: number): number {
  const date = new Date(day);
  // Minutes beyond 24 h roll into the next day, which places after-midnight habits on the right date.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offsetDays, Math.floor(minute / 60), minute % 60).getTime();
}

function finite(value: number): boolean { return typeof value === 'number' && Number.isFinite(value); }
function lowest(values: number[]): number { return values.reduce((a: number, b: number) => Math.min(a, b), Infinity); }
function highest(values: number[]): number { return values.reduce((a: number, b: number) => Math.max(a, b), -Infinity); }

export function sanitizedRoutineLog(value: RoutineEvent[] | undefined, now: number): RoutineEvent[] {
  if (!Array.isArray(value)) return [];
  const oldest = now - ROUTINE_RULES.retentionDays * DAY;
  const result: RoutineEvent[] = [];
  value.forEach((entry: RoutineEvent) => {
    if (!entry || typeof entry.title !== 'string' || !finite(entry.dueAt) || !finite(entry.createdAt)) return;
    const title = entry.title.trim().slice(0, 120);
    const key = routineKey(title);
    if (!key || entry.dueAt < oldest) return;
    result.push({ key, title, dueAt: entry.dueAt, createdAt: entry.createdAt,
      source: entry.source === 'suggestion' ? 'suggestion' : 'user' });
  });
  return result.slice(-ROUTINE_RULES.maxEvents);
}

export function sanitizedSuggestionFeedback(value: SuggestionFeedback[] | undefined, now: number): SuggestionFeedback[] {
  if (!Array.isArray(value)) return [];
  const oldest = now - ROUTINE_RULES.retentionDays * DAY;
  return value.filter((entry: SuggestionFeedback) => !!entry && typeof entry.key === 'string' && !!entry.key &&
    entry.key.length <= 120 && Number.isInteger(entry.weekday) && entry.weekday >= 0 && entry.weekday <= 6 &&
    Number.isInteger(entry.minute) && entry.minute >= 0 && entry.minute < 1440 && finite(entry.dueAt) &&
    (entry.outcome === 'accepted' || entry.outcome === 'dismissed') && finite(entry.at) && entry.at >= oldest)
    .slice(-ROUTINE_RULES.maxFeedback);
}

// Idempotent: a retried program() must not count the same reminder twice.
export function appendRoutineEvent(log: RoutineEvent[], title: string, dueAt: number, source: RoutineSource,
  now: number): RoutineEvent[] {
  const key = routineKey(title);
  if (!key || log.some((entry: RoutineEvent) => entry.key === key && Math.abs(entry.dueAt - dueAt) < 1000)) {
    return sanitizedRoutineLog(log, now);
  }
  const event: RoutineEvent = { key, title: title.trim(), dueAt, createdAt: now, source };
  return sanitizedRoutineLog(log.concat([event]), now);
}

// Installations before this feature only know the reminders still scheduled.
export function seedRoutineLog(reminders: RoutineReminder[] | undefined, now: number): RoutineEvent[] {
  let log: RoutineEvent[] = [];
  if (!Array.isArray(reminders)) return log;
  reminders.forEach((item: RoutineReminder) => {
    if (item && typeof item.title === 'string' && finite(item.dueAt)) log = appendRoutineEvent(log, item.title, item.dueAt, 'user', now);
  });
  return log;
}

export function recordSuggestionFeedback(feedback: SuggestionFeedback[], suggestion: RoutineSuggestion,
  outcome: SuggestionOutcome, now: number): SuggestionFeedback[] {
  const entry: SuggestionFeedback = { key: suggestion.key, weekday: suggestion.weekday, minute: suggestion.minute,
    dueAt: suggestion.dueAt, outcome, at: now };
  return sanitizedSuggestionFeedback(feedback.concat([entry]), now);
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a: number, b: number) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  // Suggested times use five-minute steps, like a person would choose.
  return Math.round(value / 5) * 5;
}

// Distance between two times of day on a 24-hour circle: 11:50 pm and 12:10 am are 20 minutes apart.
function circularDistance(a: number, b: number): number {
  const difference = Math.abs(a - b) % DAY_MINUTES;
  return Math.min(difference, DAY_MINUTES - difference);
}

// One past occurrence placed on its routine day. A habit that crosses midnight keeps its after-midnight
// occurrences on the previous day, with minutes beyond 24 h, so «Monday night» stays a Monday habit.
interface Occurrence { event: RoutineEvent; day: number; minute: number; }

// Groups one task's past occurrences by time of day on a 24-hour circle; each group spans at most two hours.
function clusters(events: RoutineEvent[]): Occurrence[][] {
  const minutes = events.map((event: RoutineEvent) => minuteOfDay(event.dueAt)).sort((a: number, b: number) => a - b);
  // The circle is cut at its widest quiet gap, so no habit is split at midnight.
  let start = minutes[0];
  let widest = -1;
  minutes.forEach((minute: number, index: number) => {
    const gap = (minute - minutes[(index + minutes.length - 1) % minutes.length] + DAY_MINUTES) % DAY_MINUTES;
    if (gap > widest) { widest = gap; start = minute; }
  });
  const rotated: Occurrence[] = events.map((event: RoutineEvent): Occurrence => {
    const minute = minuteOfDay(event.dueAt);
    const shifted = minute < start;
    const occurrence: Occurrence = { event: event, day: shifted ? atMinute(event.dueAt, -1, 0) : dayStart(event.dueAt),
      minute: shifted ? minute + DAY_MINUTES : minute };
    return occurrence;
  }).sort((a: Occurrence, b: Occurrence) => a.minute - b.minute || a.event.dueAt - b.event.dueAt);
  const groups: Occurrence[][] = [];
  rotated.forEach((occurrence: Occurrence) => {
    const current = groups.length ? groups[groups.length - 1] : undefined;
    if (current && occurrence.minute - current[0].minute <= ROUTINE_RULES.clusterSpanMinutes) current.push(occurrence);
    else groups.push([occurrence]);
  });
  // Only a group that actually crosses midnight keeps the shifted days; the rest return to calendar days.
  return groups.map((group: Occurrence[]): Occurrence[] => group[0].minute < DAY_MINUTES ? group :
    group.map((occurrence: Occurrence): Occurrence => {
      const calendar: Occurrence = { event: occurrence.event, day: dayStart(occurrence.event.dueAt),
        minute: occurrence.minute - DAY_MINUTES };
      return calendar;
    }));
}

// One occurrence per routine day, so repeated edits of the same day do not inflate the habit.
function distinctDays(occurrences: Occurrence[]): Occurrence[] {
  const seen: number[] = [];
  return occurrences.filter((occurrence: Occurrence) => {
    if (seen.includes(occurrence.day)) return false;
    seen.push(occurrence.day); return true;
  });
}

function weekdayOf(day: number): number { return new Date(day).getDay(); }

function expectedWeekdays(occurrences: Occurrence[]): number[] {
  const counts: number[] = [0, 0, 0, 0, 0, 0, 0];
  occurrences.forEach((occurrence: Occurrence) => { counts[weekdayOf(occurrence.day)] += 1; });
  const present = counts.map((count: number, day: number) => count > 0 ? day : -1).filter((day: number) => day >= 0);
  // Three different weekdays at a similar hour read as a daily habit. Within a single week every day is
  // expected; with more history, only the weekdays actually used. Otherwise require a weekly repetition.
  if (present.length >= ROUTINE_RULES.minOccurrences) {
    const days = occurrences.map((occurrence: Occurrence) => occurrence.day);
    return highest(days) - lowest(days) < 7 * DAY ? [0, 1, 2, 3, 4, 5, 6] : present;
  }
  return present.filter((day: number) => counts[day] >= ROUTINE_RULES.minOccurrences);
}

// Evidence loses half its weight every `halfLifeDays`, so a routine that changed fades out gradually.
function decay(age: number): number {
  return Math.pow(0.5, Math.max(0, age) / (ROUTINE_RULES.halfLifeDays * DAY));
}

function sameSlot(entry: SuggestionFeedback, key: string, weekday: number, minute: number): boolean {
  return entry.key === key && entry.weekday === weekday &&
    circularDistance(entry.minute, minute) <= ROUTINE_RULES.slotToleranceMinutes;
}

// Beta-Bernoulli evidence for «the person wants this reminder on this day»: hits and misses, both decayed.
interface Evidence { hits: number; misses: number; }

interface FeedbackEffect { evidence: Evidence; blocked: boolean; }

function feedbackEffect(feedback: SuggestionFeedback[], log: RoutineEvent[], base: Evidence, key: string, weekday: number,
  minute: number, dueAt: number, now: number): FeedbackEffect {
  const slot = feedback.filter((entry: SuggestionFeedback) => sameSlot(entry, key, weekday, minute))
    .sort((a: SuggestionFeedback, b: SuggestionFeedback) => a.at - b.at);
  const dismissedOccurrence = slot.some((entry: SuggestionFeedback) => entry.outcome === 'dismissed' &&
    Math.abs(entry.dueAt - dueAt) < ROUTINE_RULES.scheduledToleranceHours * HOUR);
  const last = slot.length >= 2 ? slot.slice(-2) : [];
  let muted = last.length === 2 && last[0].outcome === 'dismissed' && last[1].outcome === 'dismissed' &&
    now - last[1].at < ROUTINE_RULES.muteDays * DAY;
  // Creating the task again by hand shows the need is back: the mute is lifted and those rejections weigh half.
  const revived = last.length === 2 && log.some((event: RoutineEvent) => event.key === key && event.source === 'user' &&
    event.createdAt > last[1].at);
  if (muted && revived) muted = false;
  const evidence: Evidence = { hits: base.hits, misses: base.misses };
  slot.forEach((entry: SuggestionFeedback) => {
    const weight = decay(now - entry.at);
    if (entry.outcome === 'accepted') evidence.hits += ROUTINE_RULES.acceptedEvidence * weight;
    else evidence.misses += weight * (revived && entry.at <= last[1].at ? 0.5 : 1);
  });
  return { evidence, blocked: dismissedOccurrence || muted };
}

// A cautious estimate: the posterior mean minus one standard deviation. Three of three days scores lower
// than six of six, and old or scarce evidence counts for less than recent, abundant evidence.
function confidence(evidence: Evidence): number {
  const total = evidence.hits + evidence.misses;
  const mean = evidence.hits / total;
  const deviation = Math.sqrt(evidence.hits * evidence.misses / (total * total * (total + 1)));
  return Math.round(Math.max(0, mean - deviation) * 1000) / 1000;
}

function alreadyPlanned(log: RoutineEvent[], scheduled: RoutineReminder[], key: string, dueAt: number): boolean {
  const tolerance = ROUTINE_RULES.scheduledToleranceHours * HOUR;
  return scheduled.some((item: RoutineReminder) => routineKey(item.title) === key && Math.abs(item.dueAt - dueAt) <= tolerance) ||
    log.some((event: RoutineEvent) => event.key === key && Math.abs(event.dueAt - dueAt) <= tolerance);
}

function bestCandidate(log: RoutineEvent[], feedback: SuggestionFeedback[], scheduled: RoutineReminder[],
  key: string, title: string, group: Occurrence[], now: number): RoutineSuggestion | undefined {
  const days = distinctDays(group);
  if (days.length < ROUTINE_RULES.minOccurrences) return undefined;
  const weekdays = expectedWeekdays(days);
  if (!weekdays.length) return undefined;
  const minutes = days.map((occurrence: Occurrence) => occurrence.minute);
  const minute = median(minutes);
  const windowStart = Math.floor(lowest(minutes) / 60) * 60;
  const windowEnd = Math.max(windowStart + 60, Math.ceil(highest(minutes) / 60) * 60);
  const matching = days.filter((occurrence: Occurrence) => weekdays.includes(weekdayOf(occurrence.day)));
  const matchingDays = matching.map((occurrence: Occurrence) => occurrence.day);
  const today = dayStart(now);
  const tolerance = ROUTINE_RULES.scheduledToleranceHours * HOUR;
  // Every expected day since the habit appeared is a trial: a hit if the task was there, a miss if not.
  // A day the person already answered a suggestion for counts only through that answer.
  const base: Evidence = { hits: ROUTINE_RULES.priorHits, misses: ROUTINE_RULES.priorMisses };
  for (let offset = 0; atMinute(lowest(matchingDays), offset, 0) <= today; offset++) {
    const day = atMinute(lowest(matchingDays), offset, 0);
    if (!weekdays.includes(weekdayOf(day))) continue;
    const weight = decay(today - day);
    if (matchingDays.includes(day)) base.hits += weight;
    else if (day < today && !feedback.some((entry: SuggestionFeedback) => entry.key === key &&
      Math.abs(entry.dueAt - atMinute(day, 0, minute)) < tolerance)) base.misses += weight;
  }

  // Only the next expected occurrence is considered; a planned or dismissed one is not replaced by a later day.
  for (let offset = -1; offset <= 2; offset++) {
    const day = atMinute(today, offset, 0);
    const dueAt = atMinute(day, 0, minute);
    const weekday = weekdayOf(day);
    if (!weekdays.includes(weekday) || dueAt < now + ROUTINE_RULES.leadMinutes * MINUTE) continue;
    if (dueAt > now + ROUTINE_RULES.horizonHours * HOUR || alreadyPlanned(log, scheduled, key, dueAt)) return undefined;
    const slotMinute = minute % DAY_MINUTES;
    const effect = feedbackEffect(feedback, log, base, key, weekday, slotMinute, dueAt, now);
    const score = confidence(effect.evidence);
    if (effect.blocked || score < ROUTINE_RULES.minScore) return undefined;
    return { key, title, dueAt, windowStart, windowEnd, weekday, minute: slotMinute, occurrences: matching.length, score };
  }
  return undefined;
}

export function suggestRoutineReminders(log: RoutineEvent[], feedback: SuggestionFeedback[], scheduled: RoutineReminder[],
  now: number): RoutineSuggestion[] {
  const since = now - ROUTINE_RULES.lookbackDays * DAY;
  const past = log.filter((event: RoutineEvent) => event.dueAt >= since && event.dueAt < now);
  const keys: string[] = [];
  past.forEach((event: RoutineEvent) => { if (!keys.includes(event.key)) keys.push(event.key); });
  const result: RoutineSuggestion[] = [];
  for (const key of keys) {
    const occurrences = past.filter((event: RoutineEvent) => event.key === key);
    const title = occurrences.slice().sort((a: RoutineEvent, b: RoutineEvent) => b.createdAt - a.createdAt)[0].title;
    // A task can have several habitual moments; suggest only its strongest one.
    let best: RoutineSuggestion | undefined = undefined;
    for (const group of clusters(occurrences)) {
      const candidate = bestCandidate(log, feedback, scheduled, key, title, group, now);
      if (candidate && (!best || candidate.score > best.score)) best = candidate;
    }
    if (best) result.push(best);
  }
  return result.sort((a: RoutineSuggestion, b: RoutineSuggestion) => b.score - a.score || a.dueAt - b.dueAt ||
    (a.key < b.key ? -1 : 1)).slice(0, ROUTINE_RULES.maxSuggestions);
}

function hourLabel(minute: number): string {
  const hour = Math.floor(minute / 60) % 24;
  return (hour % 12 || 12).toString();
}

function period(minute: number): string { return Math.floor(minute / 60) % 24 < 12 ? 'am' : 'pm'; }

// «12 – 1 pm», «11 am – 12 pm»: hour windows in the watch's 12-hour style.
export function formatWindow(start: number, end: number): string {
  if (period(start) === period(end)) return hourLabel(start) + ' – ' + hourLabel(end) + ' ' + period(end);
  return hourLabel(start) + ' ' + period(start) + ' – ' + hourLabel(end) + ' ' + period(end);
}

export function suggestionDay(dueAt: number, now: number): string {
  const offset = Math.round((dayStart(dueAt) - dayStart(now)) / DAY);
  if (offset === 0) return 'Hoy';
  if (offset === 1) return 'Mañana';
  return WEEKDAYS[new Date(dueAt).getDay()];
}

export function suggestionMoment(suggestion: RoutineSuggestion, now: number): string {
  return suggestionDay(suggestion.dueAt, now) + ' · ' + formatWindow(suggestion.windowStart, suggestion.windowEnd);
}

// Synthetic history for emulator demos and tests; never presented as the person's real routine.
export function sampleRoutine(now: number): RoutineEvent[] {
  const today = dayStart(now);
  let log: RoutineEvent[] = [];
  [12 * 60, 12 * 60 + 30, 12 * 60 + 45].forEach((minute: number, index: number) => {
    const dueAt = atMinute(today, 1 - 7 * (index + 1), minute);
    log = appendRoutineEvent(log, 'Tarea para mañana', dueAt, 'user', dueAt - 3 * HOUR);
  });
  for (let offset = 1; offset <= 6; offset++) {
    const dueAt = atMinute(today, -offset, 21 * 60);
    log = appendRoutineEvent(log, 'Tomar medicina', dueAt, 'user', dueAt - HOUR);
  }
  return sanitizedRoutineLog(log, now);
}
