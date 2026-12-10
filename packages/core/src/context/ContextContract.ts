// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { SourceReading, SourceState } from './SourceContext.ts';
import { validReading } from './SourceContext.ts';

export interface RestReport { id: string; startTime: number; endTime: number; timeZone: string; updatedAt: number; evidenceType: string; }
export interface ContextEnvelope { version: number; origin: string; readings: SourceReading[]; rest: RestReport[]; states: SourceState[]; }
export interface ContextReceipt { accepted: boolean; count: number; reason: string; }
export function validRest(report: RestReport, now: number): boolean {
  return !!report && typeof report.id === 'string' && !!report.id && report.id.length <= 100 && report.evidenceType === 'user_report' && typeof report.timeZone === 'string' && !!report.timeZone && report.timeZone.length <= 100 &&
    Number.isSafeInteger(report.startTime) && Number.isSafeInteger(report.endTime) && report.startTime >= 0 && report.endTime > report.startTime && report.endTime <= now && Number.isSafeInteger(report.updatedAt) && report.updatedAt <= now;
}
export function validateContext(value: ContextEnvelope, now: number): ContextReceipt {
  if (!value || value.version !== 1 || !['emulator', 'fixture'].includes(value.origin)) return { accepted: false, count: 0, reason: 'invalid_profile_or_version' };
  if (!Array.isArray(value.readings) || !Array.isArray(value.rest) || !Array.isArray(value.states) || value.readings.length > 64 || value.rest.length > 30 || value.states.length > 16) return { accepted: false, count: 0, reason: 'invalid_size' };
  const units: Record<string, string> = { steps_total: 'steps_since_boot', heart_rate: 'bpm', wear: 'boolean', acceleration_window: 'm/s2', linear_acceleration_window: 'm/s2' };
  for (const item of value.readings) {
    if (!item || typeof item.id !== 'string' || item.id.length > 100 || typeof item.source !== 'string' || item.source.length > 100 || typeof item.quality !== 'string' || item.quality.length > 40 || item.origin !== value.origin || !units[item.kind] || item.unit !== units[item.kind] || !validReading(item, now)) return { accepted: false, count: 0, reason: 'invalid_observation' };
  }
  if (!value.rest.every(item => item && validRest(item, now))) return { accepted: false, count: 0, reason: 'invalid_rest_report' };
  const statuses = ['available', 'unsupported', 'permission_denied', 'unavailable', 'insufficient_data', 'stale'];
  if (!value.states.every(item => item && typeof item.kind === 'string' && item.kind.length <= 60 && statuses.includes(item.status) && Number.isSafeInteger(item.updatedAt) && item.updatedAt <= now)) return { accepted: false, count: 0, reason: 'invalid_state' };
  return { accepted: true, count: value.readings.length + value.rest.length, reason: 'validated_without_inference' };
}
