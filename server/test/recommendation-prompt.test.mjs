// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { NUMA_BASE } from '../src/identity.mjs';
import { MEMORY_IDENTITY, MEMORY_SETTINGS_IDENTITY } from '../src/memory/policy.mjs';
import { INITIAL_PROMPT } from '../src/persona/initializer.mjs';
import { RECOMMENDATION_SYSTEM, RECOMMENDATION_COMPOSITION, RECOMMENDATION_TASK } from '../src/recommendation/prompt.mjs';
test('Numa shares one identity while recommendation, initialization and memory retain separate tasks', () => {
  for (const prompt of [MEMORY_IDENTITY, INITIAL_PROMPT, RECOMMENDATION_SYSTEM]) assert(prompt.startsWith(NUMA_BASE));
  assert.equal(RECOMMENDATION_COMPOSITION.base, 'numa-base/1');
  assert(!RECOMMENDATION_SYSTEM.includes(MEMORY_SETTINGS_IDENTITY));
  assert(!RECOMMENDATION_SYSTEM.includes('240 caracteres. No vuelques documentos'));
  assert(RECOMMENDATION_SYSTEM.includes('no hay un catálogo temático cerrado'));
  assert(RECOMMENDATION_SYSTEM.includes('executionClock'));
});

test('recommendations account for travel and a useful stay before a place closes', () => {
  assert.equal(RECOMMENDATION_COMPOSITION.task, 'numa-recommendations/1');
  for (const text of ['TIEMPO Y TRASLADO', 'visit.fit', 'too_late y closed no se proponen', 'opens_later', 'no digas minutos, distancias ni rutas'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
  assert(!RECOMMENDATION_SYSTEM.includes('el tiempo de traslado son desconocidos'));
});
test('responses describe Tus planes, scheduled reminders and map openings without overclaiming', () => {
  for (const text of ['guardó en Tus planes', 'reminded significa', 'map_opened significa', 'interés fuerte, no visita', 'plan:* son ideas', 'no los vuelvas a proponer', 'commitment:* son todos los recordatorios'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
  assert(!RECOMMENDATION_SYSTEM.includes('Más tarde, Descartar'));
});
test('the reason is a «Ver más» detail that adds new information instead of repeating the card', () => {
  for (const text of ['aparece sólo al pedir «Ver más»', 'información nueva y útil', 'No repitas en reason horarios, dirección'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
});

test('every card names the concrete thing it proposes instead of delegating the search', () => {
  for (const text of ['CONCRECIÓN', 'no su categoría', 'Nunca le pases la búsqueda a la persona', 'revisa la agenda cultural de tu ciudad', 'no te abstengas por eso', 'siguiente avance específico', 'una tarjeta genérica nunca es la alternativa', 'sólo salen de la evidencia'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
});

test('a place card names one main place, cited first, so the map opens it', () => {
  for (const text of ['UN lugar principal', 'como primer lugar en evidenceIds', 'el botón de mapa abre ese lugar', 'sólo salen de su propio recibo'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
});
test('the guide locates the venue of a web event with places_search so the card can open the map', async () => {
  const { validExternalArguments } = await import('@maniac-os/numa-core/recommendation/ExternalContext.ts');
  for (const text of ['ubica su recinto con places_search por su nombre', 'Tienes cinco inferencias', 'UBICAR EL RECINTO DE UN EVENTO WEB', 'Máximo TRES búsquedas', 'no inventes su ubicación'])
    assert(RECOMMENDATION_SYSTEM.includes(text), text);
  const base = { locationEvidenceId: 'location:1', category: 'entertainment.museum', limit: 2, targetAt: 0 };
  assert(validExternalArguments('places_search', { ...base, name: 'Museo de Arte Popular', radiusM: 20000 }), 'a named venue may be up to 20 km away');
  assert(!validExternalArguments('places_search', { ...base, name: '', radiusM: 20000 }), 'discovery without a name stays within 5 km');
  assert(!validExternalArguments('places_search', { ...base, name: '  ', radiusM: 6000 }));
  assert(!validExternalArguments('places_search', { ...base, name: 'Museo de Arte Popular', radiusM: 20001 }));
});

test('the task asks for three distinct ideas and fills with concrete personal steps before offering fewer', () => {
  assert.match(RECOMMENDATION_TASK, /Ofrece tres candidatos ordenados/);
  assert.match(RECOMMENDATION_TASK, /completa con pasos personales concretos/);
  assert.doesNotMatch(RECOMMENDATION_TASK, /Ofrece hasta tres candidatos/);
});
