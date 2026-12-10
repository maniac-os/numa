// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUTINE_RULES, routineKey, appendRoutineEvent, seedRoutineLog, sanitizedRoutineLog, sanitizedSuggestionFeedback,
  recordSuggestionFeedback, suggestRoutineReminders, formatWindow, suggestionMoment, sampleRoutine
} from '../src/routine/RoutineSuggestions.ts';

// Mexico City has no DST since 2022, so local calendar math is stable in these fixtures.
process.env.TZ = 'America/Mexico_City';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min).getTime();
// Sunday 1 Nov 2026, 10:00. Tomorrow is Monday.
const NOW = at(2026, 11, 1, 10);

const log = (entries, now = NOW) => sanitizedRoutineLog(entries.map(([title, dueAt, source = 'user', createdAt = dueAt - HOUR]) =>
  ({ title, dueAt, createdAt, source })), now);
const mondayTask = () => log([
  ['Tarea para mañana', at(2026, 10, 12, 12)],
  ['tarea para manana!', at(2026, 10, 19, 12, 30)],
  ['Tarea para mañana', at(2026, 10, 26, 12, 45)]
]);

test('titles with different accents, case and punctuation share a routine key', () => {
  assert.equal(routineKey('Tarea para mañana'), 'tarea manana');
  assert.equal(routineKey('  tarea para MANANA! '), 'tarea manana');
  assert.equal(routineKey('Pagar la renta 5000'), 'pagar renta');
  assert.equal(routineKey('123 ?'), '');
});

test('two occurrences are not a routine yet', () => {
  const twice = log([['Tarea para mañana', at(2026, 10, 19, 12)], ['Tarea para mañana', at(2026, 10, 26, 12, 30)]]);
  assert.deepEqual(suggestRoutineReminders(twice, [], [], NOW), []);
});

test('three Mondays around noon suggest tomorrow within the usual window', () => {
  const [suggestion, ...rest] = suggestRoutineReminders(mondayTask(), [], [], NOW);
  assert.equal(rest.length, 0);
  assert.equal(suggestion.title, 'Tarea para mañana');
  assert.equal(suggestion.dueAt, at(2026, 11, 2, 12, 30));
  assert.equal(suggestion.weekday, 1);
  assert.equal(formatWindow(suggestion.windowStart, suggestion.windowEnd), '12 – 1 pm');
  assert.equal(suggestionMoment(suggestion, NOW), 'Mañana · 12 – 1 pm');
  assert.equal(suggestion.occurrences, 3);
});

test('the same task on several weekdays at a similar hour is a daily habit', () => {
  const daily = log([1, 2, 3].map(offset => ['Tomar medicina', NOW - offset * DAY + 11 * HOUR]));
  const [suggestion] = suggestRoutineReminders(daily, [], [], NOW);
  assert.equal(suggestion.dueAt, at(2026, 11, 1, 21));
  assert.equal(suggestionMoment(suggestion, NOW), 'Hoy · 9 – 10 pm');
});

test('a reminder already scheduled near the expected time is not suggested', () => {
  const scheduled = [{ title: 'TAREA para mañana', dueAt: at(2026, 11, 2, 13, 30) }];
  assert.deepEqual(suggestRoutineReminders(mondayTask(), [], scheduled, NOW), []);
  const unrelated = [{ title: 'Pagar internet', dueAt: at(2026, 11, 2, 12, 30) }];
  assert.equal(suggestRoutineReminders(mondayTask(), [], unrelated, NOW).length, 1);
});

test('an occurrence too close or already past is not suggested', () => {
  const mondayNoon = at(2026, 11, 2, 12, 20);
  assert.deepEqual(suggestRoutineReminders(mondayTask(), [], [], mondayNoon), []);
});

test('dismissing suppresses that occurrence and lowers the weight of the slot', () => {
  const [suggestion] = suggestRoutineReminders(mondayTask(), [], [], NOW);
  const feedback = recordSuggestionFeedback([], suggestion, 'dismissed', NOW);
  assert.deepEqual(suggestRoutineReminders(mondayTask(), feedback, [], NOW + HOUR), []);
  // The following Monday returns, at half weight.
  const nextSunday = NOW + 7 * DAY;
  const [later] = suggestRoutineReminders(mondayTask(), feedback, [], nextSunday);
  assert.equal(later.dueAt, at(2026, 11, 9, 12, 30));
  assert.ok(later.score < suggestion.score);
});

test('two consecutive dismissals mute the slot until a manual reminder brings it back', () => {
  const first = suggestRoutineReminders(mondayTask(), [], [], NOW)[0];
  let feedback = recordSuggestionFeedback([], first, 'dismissed', NOW);
  const second = suggestRoutineReminders(mondayTask(), feedback, [], NOW + 7 * DAY)[0];
  assert.equal(second.dueAt, at(2026, 11, 9, 12, 30));
  feedback = recordSuggestionFeedback(feedback, second, 'dismissed', NOW + 7 * DAY);
  assert.deepEqual(suggestRoutineReminders(mondayTask(), feedback, [], NOW + 14 * DAY), []);
  // The person still created it on Monday by hand: the need is back.
  const manual = appendRoutineEvent(mondayTask(), 'Tarea para mañana', at(2026, 11, 9, 12, 15), 'user', at(2026, 11, 9, 9));
  const [revived] = suggestRoutineReminders(manual, feedback, [], NOW + 14 * DAY);
  assert.equal(revived.dueAt, at(2026, 11, 16, 12, 25));
});

test('the mute expires and old dismissals weigh less', () => {
  const first = suggestRoutineReminders(mondayTask(), [], [], NOW)[0];
  const feedback = recordSuggestionFeedback(recordSuggestionFeedback([], first, 'dismissed', NOW - DAY), first, 'dismissed', NOW);
  const later = NOW + (ROUTINE_RULES.muteDays + 7) * DAY;
  const recent = log([2, 9, 16].map(day => ['Tarea para mañana', at(2026, 11, day, 12)]), later);
  const [suggestion] = suggestRoutineReminders(recent, feedback, [], later);
  assert.equal(suggestion.dueAt, at(2026, 11, 23, 12));
  assert.ok(suggestion.score < 1 && suggestion.score > ROUTINE_RULES.minScore);
});

test('accepted suggestions rank a routine above another with equal support', () => {
  const both = log([
    ...[12, 19, 26].map(day => ['Tarea para mañana', at(2026, 10, day, 12, 30)]),
    ...[12, 19, 26].map(day => ['Pagar internet', at(2026, 10, day, 18)])
  ]);
  const initial = suggestRoutineReminders(both, [], [], NOW);
  assert.equal(initial.length, 2);
  const internet = initial.find(item => item.title === 'Pagar internet');
  const feedback = recordSuggestionFeedback([], { ...internet, dueAt: internet.dueAt - 7 * DAY }, 'accepted', NOW - 7 * DAY);
  assert.equal(suggestRoutineReminders(both, feedback, [], NOW)[0].title, 'Pagar internet');
});

test('suggestions are capped, ordered by score and deterministic', () => {
  const many = log(['Uno', 'Dos', 'Tres', 'Cuatro'].flatMap((title, index) =>
    [12, 19, 26].map(day => [title + ' tarea', at(2026, 10, day, 8 + index * 3)])));
  const first = suggestRoutineReminders(many, [], [], NOW);
  assert.equal(first.length, ROUTINE_RULES.maxSuggestions);
  assert.deepEqual(suggestRoutineReminders(many, [], [], NOW), first);
  assert.ok(first.every((item, index) => index === 0 || first[index - 1].score >= item.score));
});

test('more consistent history means more confidence', () => {
  const three = suggestRoutineReminders(mondayTask(), [], [], NOW)[0];
  const six = suggestRoutineReminders(log([21, 28].map(day => ['Tarea para mañana', at(2026, 9, day, 12, 30)])
    .concat([5, 12, 19, 26].map(day => ['Tarea para mañana', at(2026, 10, day, 12, 30)]))), [], [], NOW)[0];
  assert.equal(six.occurrences, 6);
  assert.ok(six.score > three.score);
});

test('a habit skipped on recent weeks loses confidence and is not suggested', () => {
  // Three of the last six Mondays, with the latest one missed.
  const skipped = log([['Tarea para mañana', at(2026, 9, 21, 12)], ['Tarea para mañana', at(2026, 10, 5, 12)],
    ['Tarea para mañana', at(2026, 10, 19, 12)]]);
  assert.deepEqual(suggestRoutineReminders(skipped, [], [], NOW), []);
});

test('recent evidence weighs more than old evidence', () => {
  const recent = suggestRoutineReminders(mondayTask(), [], [], NOW)[0];
  const older = suggestRoutineReminders(log([['Tarea para mañana', at(2026, 9, 28, 12)], ['Tarea para mañana', at(2026, 10, 5, 12)],
    ['Tarea para mañana', at(2026, 10, 12, 12)], ['Tarea para mañana', at(2026, 10, 26, 12)]]), [], [], NOW)[0];
  assert.ok(older.score < recent.score);
});

test('a habit around midnight stays one routine on its evening day', () => {
  // Sunday, Monday and Tuesday nights; Monday's was dictated for 12:05 am on Tuesday.
  const nights = log([['Tomar pastilla', at(2026, 10, 25, 23, 50)], ['Tomar pastilla', at(2026, 10, 27, 0, 5)],
    ['Tomar pastilla', at(2026, 10, 27, 23, 55)]], at(2026, 10, 28, 10));
  const [suggestion, ...rest] = suggestRoutineReminders(nights, [], [], at(2026, 10, 28, 10));
  assert.equal(rest.length, 0);
  assert.equal(suggestion.occurrences, 3);
  assert.equal(suggestion.dueAt, at(2026, 10, 28, 23, 55));
  assert.equal(formatWindow(suggestion.windowStart, suggestion.windowEnd), '11 pm – 1 am');
});

test('feedback on an after-midnight slot is matched across midnight', () => {
  const now = at(2026, 10, 28, 10);
  const nights = log([['Tomar pastilla', at(2026, 10, 25, 23, 50)], ['Tomar pastilla', at(2026, 10, 27, 0, 10)],
    ['Tomar pastilla', at(2026, 10, 28, 0, 15)]], now);
  const [suggestion] = suggestRoutineReminders(nights, [], [], now);
  assert.equal(suggestion.dueAt, at(2026, 10, 29, 0, 10));
  assert.equal(suggestion.minute, 10);
  // Two rejections of last week's 11:50 pm slot are 20 minutes away on the clock, so they mute this one.
  const lastWeek = { ...suggestion, minute: 23 * 60 + 50, dueAt: suggestion.dueAt - 7 * DAY };
  const feedback = recordSuggestionFeedback(recordSuggestionFeedback([], lastWeek, 'dismissed', now - DAY), lastWeek, 'dismissed', now);
  assert.deepEqual(suggestRoutineReminders(nights, feedback, [], now), []);
});

test('appending is idempotent and the log is bounded and pruned', () => {
  const once = appendRoutineEvent([], 'Tarea', at(2026, 10, 30, 9), 'user', NOW);
  assert.equal(appendRoutineEvent(once, 'tarea', at(2026, 10, 30, 9), 'user', NOW).length, 1);
  const old = appendRoutineEvent([], 'Tarea', NOW - (ROUTINE_RULES.retentionDays + 1) * DAY, 'user', NOW);
  assert.deepEqual(old, []);
  let large = [];
  for (let i = 0; i < ROUTINE_RULES.maxEvents + 20; i++) large = appendRoutineEvent(large, 'Tarea ' + 'x'.repeat(i % 5 + 1), NOW - i * HOUR, 'user', NOW);
  assert.equal(large.length, ROUTINE_RULES.maxEvents);
});

test('corrupt stored entries are dropped and keys are recomputed', () => {
  const clean = sanitizedRoutineLog([null, { title: 7 }, { title: 'Pagar renta', dueAt: NOW, createdAt: NOW, source: 'bot', key: 'x' }], NOW);
  assert.deepEqual(clean, [{ key: 'pagar renta', title: 'Pagar renta', dueAt: NOW, createdAt: NOW, source: 'user' }]);
  assert.deepEqual(sanitizedRoutineLog(undefined, NOW), []);
  assert.deepEqual(sanitizedSuggestionFeedback([{ key: 'a', weekday: 9, minute: 0, dueAt: NOW, outcome: 'accepted', at: NOW },
    { key: 'a', weekday: 1, minute: 0, dueAt: NOW, outcome: 'maybe', at: NOW }], NOW), []);
});

test('reminders that are already scheduled seed the log once', () => {
  const seeded = seedRoutineLog([{ id: 3, title: 'Pagar renta', dueAt: NOW + DAY }, { title: '' }], NOW);
  assert.equal(seeded.length, 1);
  assert.equal(seeded[0].createdAt, NOW);
  assert.deepEqual(seedRoutineLog(undefined, NOW), []);
});

test('hour windows follow the 12-hour watch style', () => {
  assert.equal(formatWindow(12 * 60, 13 * 60), '12 – 1 pm');
  assert.equal(formatWindow(11 * 60, 12 * 60), '11 am – 12 pm');
  assert.equal(formatWindow(0, 60), '12 – 1 am');
});

test('the sample routine is enough to demonstrate two suggestions', () => {
  const suggestions = suggestRoutineReminders(sampleRoutine(NOW), [], [], NOW);
  assert.deepEqual(suggestions.map(item => item.title).sort(), ['Tarea para mañana', 'Tomar medicina']);
});
