// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { dayRequestV2 } from '@maniac-os/numa-core/dayplan/DayPlan.ts';

// What a day-plan step can honestly offer. Server-only: the watch keeps its own rules.

// Planning never writes personal memory, and verify is read only and weather-free.
export function dayPlanToolPermitted(task, name) {
  return (!dayRequestV2(task) && task.operation !== 'verify' || !name.startsWith('memory_update')) && (task.operation !== 'verify' || name !== 'weather_current');
}
// A visit needs a place verified in this pass: offered place searches or a live place receipt.
export function dayPlanVenues(task, externalNames, places, externalEvidence, now) {
  if (!dayRequestV2(task) || task.operation === 'verify') return true;
  return externalNames.includes('places_search') ||
    [...places.keys()].some(id => (externalEvidence || []).some(ref => ref.id === id && ref.kind === 'place' && ref.validUntil > now));
}
// Without verifiable places a web search can only suggest in-person events Numa cannot check: not offered.
export function dayPlanExternalNames(task, externalNames, venues) {
  return venues ? externalNames : externalNames.filter(name => name !== 'web_search');
}
export const DAY_PLAN_WITHOUT_VENUES = 'En este pase no hay una ubicación vigente autorizada: Numa no puede buscar ni comprobar lugares, eventos, horarios ni traslados, ' +
  'y no hay herramientas de lugares ni web. Omite el orden de trabajo con herramientas. Propón sólo actividades personales completas donde esté la persona (setting=where_you_are), ' +
  'concretas y derivadas de SOUL.md, USER.md y MEMORY.md, repartidas en la fecha elegida hasta cumplir activityTarget. No nombres negocios, recintos ni eventos presenciales, ' +
  'ni pidas buscar o confirmar un lugar.';
