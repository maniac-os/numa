// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { UserProfile, copyProfile } from '../src/profile/UserProfile.ts';

const base = { nickname: 'Ana', context: 'Estudio de noche', tone: 'calma', tones: ['calma'], customTone: '', reminderTopics: ['study', 'work'],
  reminderDetails: 'Pagar la luz', currentNeed: 'Ordenar la semana', difficulties: ['time'], dayRhythm: 'regular',
  suggestionWindows: ['morning', 'afternoon'], currentNeedId: 'need-1', currentNeedAt: 1765000000000 };

test('the copy keeps the field order of UserProfile, so equal answers serialize to equal text', () => {
  assert.deepEqual(Object.keys(copyProfile(base)), Object.keys(new UserProfile()));
  const shuffled = Object.fromEntries(Object.entries(base).reverse());
  assert.equal(JSON.stringify(copyProfile(shuffled)), JSON.stringify(copyProfile(base)));
  assert.equal(JSON.stringify(copyProfile(copyProfile(base))), JSON.stringify(copyProfile(base)), 'normalizing twice changes nothing');
});

test('unknown choices are dropped and repeated topics are kept once', () => {
  const copy = copyProfile({ ...base, reminderTopics: ['study', 'nope', 'study', 'leisure'], difficulties: ['time', 'bogus'],
    dayRhythm: 'bogus', suggestionWindows: ['evening', 'x'] });
  assert.deepEqual(copy.reminderTopics, ['study', 'leisure']);
  assert.deepEqual(copy.difficulties, ['time']);
  assert.equal(copy.dayRhythm, '');
  assert.deepEqual(copy.suggestionWindows, ['evening']);
});

test('a single tone becomes the list of styles, and a custom tone is trimmed and bounded', () => {
  const single = copyProfile({ ...base, tones: undefined, tone: 'directo' });
  assert.deepEqual(single.tones, ['directa']); assert.equal(single.tone, 'directa');
  const custom = copyProfile({ ...base, tones: [], customTone: '  ' + 'x'.repeat(300) + '  ' });
  assert.equal(custom.customTone, 'x'.repeat(240));
});

test('an empty profile copies to empty values', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(copyProfile(new UserProfile()))), JSON.parse(JSON.stringify(new UserProfile())));
});
