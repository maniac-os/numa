// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { LocationFix } from './SourceContext.ts';
export interface AreaObservation { id: string; origin: string; observedAt: number; south: number; north: number; west: number; east: number; accuracy: number; }
// Bounds expand outwards to include measurement uncertainty; no precise point is persisted.
export function coarseArea(fix: LocationFix): AreaObservation {
  const latStep = 0.02;
  const cosine = Math.cos(fix.latitude * Math.PI / 180);
  const lonStep = cosine < 0.01 ? 360 : Math.min(360, latStep / cosine);
  const uncertainty = fix.accuracy / 110000;
  const wraps = Math.abs(fix.longitude) + uncertainty / Math.max(cosine, 0.001) >= 180 || cosine < 0.01;
  return { id: fix.origin + ':area:' + fix.observedAt, origin: fix.origin, observedAt: fix.observedAt,
    south: Math.max(-90, Math.floor((fix.latitude - uncertainty) / latStep) * latStep),
    north: Math.min(90, (Math.floor((fix.latitude + uncertainty) / latStep) + 1) * latStep),
    west: wraps ? -180 : Math.max(-180, Math.floor((fix.longitude - uncertainty / Math.max(cosine, 0.001)) / lonStep) * lonStep),
    east: wraps ? 180 : Math.min(180, (Math.floor((fix.longitude + uncertainty / Math.max(cosine, 0.001)) / lonStep) + 1) * lonStep), accuracy: fix.accuracy };
}

