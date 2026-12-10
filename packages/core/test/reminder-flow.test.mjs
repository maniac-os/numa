// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reminderOrigin, exitStop, scheduleBackStop, successStop, understoodTitle
} from '../src/reminder/ReminderFlow.ts';

test('unknown or stale origins fall back to home', () => {
  assert.equal(reminderOrigin('reminders'), 'reminders');
  assert.equal(reminderOrigin('suggestions'), 'suggestions');
  assert.equal(reminderOrigin('recommendation'), 'recommendation');
  assert.equal(reminderOrigin(''), 'home');
  assert.equal(reminderOrigin('settings'), 'home');
});

test('leaving dictation returns to the screen that opened it', () => {
  assert.equal(exitStop('reminders'), 'reminders');
  assert.equal(exitStop('home'), 'home');
});

test('date and time goes back to dictation only for dictated reminders', () => {
  assert.equal(scheduleBackStop('reminders', 'user', true), 'dictation');
  assert.equal(scheduleBackStop('home', 'user', true), 'dictation');
  // Accepted suggestions skip dictation, so back returns to where they were offered.
  assert.equal(scheduleBackStop('reminders', 'suggestion', false), 'reminders');
  assert.equal(scheduleBackStop('suggestions', 'suggestion', false), 'suggestions');
  assert.equal(scheduleBackStop('suggestions', 'suggestion', true), 'suggestions');
  // Recommendations keep their own screen even if an old dictation is still saved.
  assert.equal(scheduleBackStop('recommendation', 'user', true), 'recommendation');
  assert.equal(scheduleBackStop('home', 'user', false), 'home');
});

test('reminders created inside the feature land on its list', () => {
  assert.equal(successStop('reminders'), 'reminders');
  assert.equal(successStop('suggestions'), 'reminders');
  assert.equal(successStop('home'), 'home');
  assert.equal(successStop('recommendation'), 'recommendation', 'a scheduled idea returns to Recomendaciones and Tus planes');
});

test('an understood title is required and trimmed before choosing the date', () => {
  assert.equal(understoodTitle('  Enviar   la tarea \n'), 'Enviar la tarea');
  assert.equal(understoodTitle('   '), '');
  assert.equal(understoodTitle('a'.repeat(140)).length, 120);
});
