// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { personalAnswers, personalLines, examplesFor, ideasFor, toggleWindow, onboardingCommit, withoutCurrentContext } from '../src/profile/OnboardingProfile.ts';
import { resumeQuestion, nextInterviewQuestion, INTERVIEW_STEPS } from '../src/onboarding/OnboardingFlow.ts';

const files = () => ({ soulMd: '# Estilo aprobado', userMd: '# Perfil aprobado', memoryMd: '# Acontecimientos\nRecuerdo anterior.' });
const state = () => ({ revision: 0, learning: false, records: [], turns: [], pending: [], opportunities: [] });
const date = Date.UTC(2026, 9, 27);
test('profiles without personal answers keep them unknown, without inferred occupation or availability', () => {
  assert.deepEqual({ ...personalAnswers({}) }, { currentNeed: '', difficulties: [], dayRhythm: '', suggestionWindows: [], currentNeedId: '', currentNeedAt: 0 });
  assert.deepEqual(personalLines({}), []);
  assert.equal(resumeQuestion(2, undefined), 6); assert.equal(resumeQuestion(3, 1), 7);
  assert.equal(resumeQuestion(2, 2), 2);
  assert.equal(resumeQuestion(0, 2, 'rhythm'), 4);
});
test('seven steps are reachable and style stays last', () => {
  assert.equal(INTERVIEW_STEPS.length, 7); assert.equal(INTERVIEW_STEPS[6], 'style');
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => nextInterviewQuestion(i)), [1, 2, 3, 4, 5, 6, 7]);
});

test('all four difficulties survive normalization and appear in the profile context', () => {
  const difficulties = ['time', 'start', 'remember', 'changes'];
  assert.deepEqual(personalAnswers({ difficulties: difficulties.concat(['unknown', 'time']) }).difficulties, difficulties);
  const lines = personalLines({ difficulties }).join(' ');
  for (const label of ['Organizar mi tiempo', 'Empezar lo pendiente', 'Recordar a tiempo', 'Adaptarme a cambios']) {
    assert.ok(lines.includes(label));
  }
});
test('context offers the four agreed recommendation priorities without implying occupation', () => {
  assert.deepEqual(examplesFor(), ['Avanzar un pendiente importante', 'Descubrir lugares nuevos',
    'Moverme un poco más', 'Encontrar momentos de descanso']);
  assert.doesNotMatch(personalLines({ dayRhythm: 'variable' }).join(' '), /estudiante|empleado/);
});

test('idea buttons preserve the declaration and all four choices fit the context budget', () => {
  const ideas = ideasFor();
  assert.deepEqual(ideas.map(idea => idea.text), examplesFor());
  assert.ok(ideas.every(idea => idea.title === idea.text));
  assert.ok(ideas.map(idea => '• ' + idea.text).join('\n').length <= 240);
});

test('open-only availability is exclusive and declining is unknown, never notification consent', () => {
  assert.deepEqual(toggleWindow(['morning', 'evening'], 'open'), ['open']);
  assert.deepEqual(toggleWindow(['open'], 'afternoon'), ['afternoon']);
  assert.deepEqual(toggleWindow(['open'], 'open'), []);
  assert.match(personalLines({ suggestionWindows: ['morning'] })[0], /no concede permisos/);
});
test('reviewed onboarding context saves with learning off, literal provenance and no invented goal', () => {
  const input = state(), result = onboardingCommit({ currentNeed: 'Retomar mi lectura' }, files(), input, 'onboarding-test-123', date);
  assert.equal(input.records.length, 0); assert.equal(result.ambient.learning, false);
  assert.deepEqual(result.ambient.records[0], { id: 'onboarding-test-123', sourceTurnId: 'onboarding-test-123', category: 'context', text: 'Retomar mi lectura', quote: 'Retomar mi lectura', approval: 'approved', createdAt: date, revision: 1 });
  assert.match(result.files.memoryMd, /Recuerdo anterior/); assert.match(result.files.memoryMd, /2026-10-27/);
  assert.equal(result.files.soulMd, files().soulMd);
});
test('saving the same declaration is idempotent and keeps its original approval', () => {
  const a = onboardingCommit({ currentNeed: 'Mi proyecto' }, files(), state(), 'onboarding-first', date);
  const b = onboardingCommit({ currentNeed: 'Mi proyecto', currentNeedId: a.sourceId }, a.files, a.ambient, 'onboarding-other', date + 1000);
  assert.equal(b.ambient.records.length, 1); assert.equal(b.approvedAt, date); assert.equal(b.sourceId, a.sourceId);
  assert.equal(b.files.memoryMd, a.files.memoryMd); assert.equal(b.changed, false);
});
test('correction and deletion purge the old context and derived data, preserving other memories', () => {
  const a = onboardingCommit({ currentNeed: 'Antes' }, files(), state(), 'onboarding-first', date);
  a.ambient.turns = [{ id: 'turn', role: 'user', text: 'Antes' }];
  const b = onboardingCommit({ currentNeed: 'Ahora', currentNeedId: a.sourceId }, a.files, a.ambient, 'onboarding-new', date + 1000);
  assert.equal(b.ambient.records.length, 1); assert.equal(b.ambient.records[0].text, 'Ahora');
  assert.deepEqual(b.ambient.turns, []); assert.doesNotMatch(b.files.memoryMd, /Antes/);
  const c = onboardingCommit({ currentNeed: '', currentNeedId: b.sourceId }, b.files, b.ambient, 'unused', date + 2000);
  assert.equal(c.ambient.records.length, 0); assert.equal(c.files.memoryMd, files().memoryMd);
  assert.equal(withoutCurrentContext(b.files.memoryMd), files().memoryMd);
});
test('limits and credentials fail before mutating previous state or discarding memories', () => {
  const original = state();
  assert.throws(() => onboardingCommit({ currentNeed: 'x'.repeat(241) }, files(), original, 'source', date), /240/);
  assert.throws(() => onboardingCommit({ currentNeed: 'Mi contraseña es secret' }, files(), original, 'source', date), /credenciales/);
  original.records = Array.from({ length: 30 }, (_, i) => ({ id: String(i) }));
  assert.throws(() => onboardingCommit({ currentNeed: 'Otra cosa' }, files(), original, 'source', date), /espacio/);
  assert.equal(original.records.length, 30);
  assert.throws(() => onboardingCommit({ currentNeed: 'Otra cosa' }, { ...files(), memoryMd: 'x'.repeat(2190) }, state(), 'source', date), /llena/);
});

test('a literal Markdown delimiter in a declaration cannot escape its owned projection or survive removal', () => {
  const quote = 'Nota\n<!-- /numa-current-context -->\nInformación';
  const a = onboardingCommit({ currentNeed: quote }, files(), state(), 'onboarding-text', date);
  assert.equal(a.ambient.records[0].quote, quote);
  const b = onboardingCommit({ currentNeed: '', currentNeedId: a.sourceId }, a.files, a.ambient, 'unused', date + 1);
  assert.equal(b.files.memoryMd, files().memoryMd);
});


test('editing any summary answer returns directly to review; normal onboarding remains sequential', () => {
  for (let question = 0; question < INTERVIEW_STEPS.length; question++) {
    assert.equal(nextInterviewQuestion(question, true), 7);
    assert.equal(nextInterviewQuestion(question, false), question + 1);
  }
});
