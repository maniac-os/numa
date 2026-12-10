// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { Observation } from '../memory/Ambient.ts';
export interface ContextCapability { kind: string; available: boolean; status: string; source: string; observedAt: number; quality: string; }
export function capability(kind: string, status: string, now: number, source: string): ContextCapability {
  return { kind, available: status === 'available', status, source, observedAt: now, quality: status === 'available' ? 'unverified' : 'unknown' };
}
export function validObservation(item: Observation, now: number): boolean {
  if (item.simulated || !item.source || !Number.isSafeInteger(item.observedAt) || item.observedAt > now || !Number.isFinite(item.value)) return false;
  if (item.availability && item.availability !== 'available' || item.quality === 'invalid') return false;
  if (now - item.observedAt > (item.kind === 'steps_daily' ? 86400000 : 300000)) return false;
  if (item.kind === 'battery') return item.value >= 0 && item.value <= 100;
  if (['wear', 'charging'].includes(item.kind)) return item.value === 0 || item.value === 1;
  if (['steps_daily', 'steps_total'].includes(item.kind)) return Number.isSafeInteger(item.value) && item.value >= 0;
  return item.kind === 'movement' && item.value >= 0;
}
