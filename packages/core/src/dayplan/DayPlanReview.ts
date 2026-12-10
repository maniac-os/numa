// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { DayActivity, DayPlan } from './DayPlan.ts';

// A venue appears once, with the least certain check if several visits use it.
export function dayReviewPlaces(plan: DayPlan | null): DayActivity[] {
  const places: DayActivity[] = [];
  for (const item of plan?.activities || []) {
    if (!item.place) continue;
    const index = places.findIndex(old => old.place!.name === item.place!.name &&
      old.place!.latitude === item.place!.latitude && old.place!.longitude === item.place!.longitude);
    const rank = (value: DayActivity): number => value.opening === 'closed' ? 2 : value.opening === 'unknown' || !value.checkedAt ? 1 : 0;
    if (index < 0) places.push(item);
    else if (rank(item) > rank(places[index])) places[index] = item;
  }
  return places;
}

export function dayReviewHours(item: DayActivity): string {
  return item.openingHours || (item.place?.closesAt ? 'Hasta las ' + item.place.closesAt : 'Horario no disponible');
}

export function dayReviewDate(plan: DayPlan | null): string {
  if (!plan) return '';
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(Date.parse(plan.date + 'T12:00:00Z'));
}

export function dayReviewReplacement(plan: DayPlan | null, saved: DayPlan[]): string {
  const dates = saved.filter(old => !!plan && (old.id === plan.id || old.date === plan.date)).map(old => old.date);
  return dates.length ? 'Reemplazará ' + (dates.length === 1 ? 'el plan del ' : 'los planes del ') + dates.join(' y ') + ' y actualizará sus avisos.' : '';
}

