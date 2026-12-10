// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { localInstant, reminderResult, profile, clock, personaContext, formatSpanishQuestion, recommendationSignals } from '../src/domain.mjs';

test('Mexico City local time converts to the correct instant', () => {
  assert.equal(localInstant('2026-10-25T20:00', 'America/Mexico_City'), Date.parse('2026-10-26T02:00:00Z'));
});
test('DST gaps and duplicated wall-clock hours require clarification', () => {
  assert.equal(localInstant('2026-03-08T02:30', 'America/New_York'), null);
  assert.equal(localInstant('2026-11-01T01:30', 'America/New_York'), null);
});
test('impossible dates are rejected instead of normalized', () => {
  assert.equal(localInstant('2026-02-30T10:00', 'America/Mexico_City'), null);
  assert.equal(localInstant('2026-13-01T10:00', 'America/Mexico_City'), null);
});
test('relative minutes resolve deterministically and preserve a separate confirmation phrase', () => {
  const now = Date.now();
  assert.deepEqual(reminderResult({ title: 'Enviar tarea', durationMinutes: 20, confirmation: 'Revísalo antes de guardar.' }, { now, timeZone: 'America/Mexico_City' }), { status: 'ready', title: 'Enviar tarea', dueAt: now + 1_200_000, question: '', confirmation: 'Revísalo antes de guardar.' });
});
test('confirmation wording cannot introduce dates or claim a reminder was programmed', () => {
  const now = Date.now(); const reference = { now, timeZone: 'UTC' };
  for (const confirmation of ['Te aviso mañana.', 'Ya está programado.', 'Déjalo para el martes.']) {
    const result = reminderResult({ title: 'Tarea', durationMinutes: 20, confirmation }, reference);
    assert.equal(result.dueAt, now + 20 * 60_000);
    assert.equal(result.confirmation, '');
  }
});
test('past and empty-title reminders never return ready', () => {
  assert.equal(reminderResult({ title: 'Tarea', localDateTime: '2020-01-01T12:00' }, { now: Date.now(), timeZone: 'UTC' }).status, 'clarify');
  assert.equal(reminderResult({ title: '', durationMinutes: 20 }, { now: Date.now(), timeZone: 'UTC' }).status, 'clarify');
});
test('fractional, negative or excessive relative durations are rejected', () => {
  for (const durationMinutes of [-1, 0, 0.5, 525601]) assert.throws(() => reminderResult({ title: 'Tarea', durationMinutes }, { now: Date.now(), timeZone: 'UTC' }));
});
test('invalid profile and stale clock cannot reach a model', () => {
  assert.throws(() => profile({ tone: 'inventado' }));
  assert.throws(() => profile({ tone: 'custom' }));
  assert.throws(() => profile({ tone: 'custom', customTone: 'x'.repeat(241) }));
  assert.throws(() => clock({ now: Date.now() + 3_600_000, timeZone: 'UTC' }));
  assert.throws(() => clock({ now: Date.now(), timeZone: 'inventada' }));
});
test('single tone values map to styles and custom preferences are bounded', () => {
  assert.equal(profile({ tone: 'tranquilo' }).tone, 'calma');
  assert.equal(profile({ tone: 'directo' }).tone, 'directa');
  assert.equal(profile({ tone: 'animado' }).tone, 'motivadora');
  assert.equal(profile({ tone: 'custom', customTone: 'Responde con frases cortas.' }).customTone, 'Responde con frases cortas.');
  assert.deepEqual(profile({ tone: 'directo' }).tones, ['directa']);
  assert.deepEqual(profile({ tones: [], tone: 'directa' }).tones, []);
  assert.deepEqual(profile({ tones: ['cercana', 'directa'], customTone: 'Sin diminutivos.' }).tones, ['cercana', 'directa']);
  const four = ['cercana', 'directa', 'calma', 'practica'];
  assert.deepEqual(profile({ tones: four }).tones, four);
  assert.equal(personaContext({ tones: four }).styles.length, 4);
  for (const tones of [four.concat(['motivadora']), ['directa', 'directa'], ['inventado'], ['custom'], 'directa']) {
    assert.throws(() => profile({ tones }));
    assert.throws(() => personaContext({ tones }));
  }
});

test('widget question formatting enforces inverted and closing question marks and rejects execution claims', () => {
  assert.equal(formatSpanishQuestion('vamos por un café'), '¿Vamos por un café?');
  assert.equal(formatSpanishQuestion('  "¿Vamos por un café?"  '), '¿Vamos por un café?');
  for (const invalid of ['', 'ok', 'x'.repeat(47), 'Ya quedó programado tu café', 'Agendado para mañana']) {
    assert.throws(() => formatSpanishQuestion(invalid));
  }
});

test('widget recommendation signals are optional when upstream engine is absent and validated when present', () => {
  assert.deepEqual(recommendationSignals(undefined), { candidate: '', category: '', weather: null, reminders: [], feedback: null });
  assert.deepEqual(recommendationSignals({ candidate: 'Ir por un café', category: 'coffee', weather: { condition: 'frío', temperatureC: 7.6 } }), {
    candidate: 'Ir por un café', category: 'coffee', weather: { condition: 'frío', temperatureC: 8 }, reminders: [], feedback: null
  });
  const withFeedback = recommendationSignals({
    candidate: 'Dar unos pasos',
    category: 'walk',
    feedback: {
      summary: 'notif: 1+ / 1✕ / 0 ign | widget: 1 abr / 1 ign(leve)',
      recent: [
        { channel: 'notification', outcome: 'approved', weight: 'strong_positive', item: '¿Tomamos agua?', note: '✓ Aprobó aviso: la realizará' },
        { channel: 'widget', outcome: 'ignored', weight: 'mild_negative', item: '¿Vamos por café?', note: 'Vio widget sin abrir (leve)' }
      ]
    }
  });
  assert.equal(withFeedback.feedback.recent.length, 2);
  assert.equal(withFeedback.feedback.recent[1].weight, 'mild_negative');
  assert.throws(() => recommendationSignals({ weather: { temperatureC: 99 } }));
  assert.throws(() => recommendationSignals({ reminders: [{ title: '' }] }));
  assert.throws(() => recommendationSignals({ feedback: { summary: 'x', recent: [{ channel: 'unknown', outcome: 'approved', weight: 'strong_positive', item: 'a', note: 'b' }] } }));
});

