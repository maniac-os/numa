// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ContextOrigin, SourceReading } from './SourceContext.ts';
import { stepDelta, validReading } from './SourceContext.ts';
import type { HistoryStatus } from './ContextHistory.ts';

export const INDICATOR_VERSION = 'context-indicators/1';
export const RECENT_MS = 15 * 60000;
export const REFERENCE_MS = 14 * 86400000;
export const REFERENCE_MIN_WINDOWS = 12;
export const REFERENCE_MIN_DAYS = 3;
export type IndicatorName = 'recentActivity' | 'movementTrend' | 'wearStatus' | 'heartRateContext';
export type IndicatorStatus = 'available' | 'insufficient_data' | 'permission_denied' | 'unsupported' | 'unavailable' | 'stale';
export interface IndicatorSeries { kind: string; status: HistoryStatus; complete: boolean; items: SourceReading[]; }
export interface IndicatorCoverage { mode: string; observedMs: number; expectedMs: number; ratio: number; gaps: number; }
export interface PulseReference {
  status: string; reason: string; medianBpm: number | null; madBpm: number | null;
  currentMeanBpm: number | null; differenceBpm: number | null; windows: number; days: number; evidenceIds: string[];
  from: number; to: number; validUntil: number;
}
export interface ContextIndicator {
  name: IndicatorName; version: string; origin: ContextOrigin; status: IndicatorStatus; reason: string;
  value: number | null; previousValue: number | null; unit: string; interpretation: string;
  from: number; to: number; computedAt: number; observedAt: number; validUntil: number;
  coverage: IndicatorCoverage; previousCoverage: IndicatorCoverage | null;
  confidence: string; quality: string[]; evidenceIds: string[];
  reference: PulseReference | null;
}
export interface IndicatorInput { now: number; origin: ContextOrigin; series: IndicatorSeries[]; }
interface CleanSeries { status: IndicatorStatus; reason: string; items: SourceReading[]; }
interface MotionSummary { value: number | null; covered: number; gaps: number; ids: string[]; }

function empty(name: IndicatorName, input: IndicatorInput, duration: number): ContextIndicator {
  return { name, version: INDICATOR_VERSION, origin: input.origin, status: 'insufficient_data', reason: 'missing_samples',
    value: null, previousValue: null, unit: '', interpretation: 'unknown', from: input.now - duration, to: input.now,
    computedAt: input.now, observedAt: 0, validUntil: 0, coverage: coverage(0, duration, 'unknown', 0),
    previousCoverage: null, confidence: 'unknown', quality: [], evidenceIds: [], reference: null };
}
function coverage(observed: number, expected: number, mode: string, gaps: number): IndicatorCoverage {
  return { mode, observedMs: observed, expectedMs: expected, ratio: expected > 0 ? Math.min(1, observed / expected) : 0, gaps };
}
function clean(input: IndicatorInput, kind: string): CleanSeries {
  const source = input.series.find(item => item.kind === kind);
  if (!source) return { status: 'insufficient_data', reason: 'missing_samples', items: [] };
  if (source.status !== 'available') return { status: source.status === 'invalid_query' ? 'unavailable' : source.status,
    reason: source.status, items: [] };
  if (!source.complete) return { status: 'insufficient_data', reason: 'history_limit', items: [] };
  const unit = kind === 'steps_total' ? 'steps_since_boot' : kind === 'heart_rate' ? 'bpm' : kind === 'wear' ? 'boolean' : 'm/s2';
  const values: SourceReading[] = [];
  const seen = new Map<string, SourceReading>();
  for (const item of source.items) {
    if (item.origin !== input.origin) continue;
    if (item.observedAt < input.now - REFERENCE_MS) continue;
    if (item.kind !== kind || item.unit !== unit || !validReading(item, input.now) ||
      !Number.isSafeInteger(item.receivedAt) || item.receivedAt < item.observedAt || item.receivedAt > input.now ||
      !item.quality) return { status: 'insufficient_data', reason: 'invalid_evidence', items: [] };
    const duplicate = seen.get(item.id);
    if (duplicate) {
      if (JSON.stringify(duplicate) !== JSON.stringify(item)) return { status: 'insufficient_data', reason: 'conflicting_evidence', items: [] };
    } else { seen.set(item.id, item); values.push(item); }
  }
  values.sort((a, b) => a.observedAt - b.observedAt || a.id.localeCompare(b.id));
  if (values.some((item, index) => index > 0 && item.observedAt === values[index - 1].observedAt && item.value !== values[index - 1].value)) {
    return { status: 'insufficient_data', reason: 'conflicting_evidence', items: [] };
  }
  return { status: 'available', reason: '', items: values };
}
function fail(result: ContextIndicator, source: CleanSeries): ContextIndicator {
  result.status = source.status; result.reason = source.reason; return result;
}
function finish(result: ContextIndicator, items: SourceReading[], ttl: number): ContextIndicator {
  result.observedAt = Math.max(...items.map(item => item.observedAt));
  result.validUntil = result.observedAt + ttl;
  result.quality = items.map(item => item.quality).filter((value, index, all) => all.indexOf(value) === index);
  if (!result.quality.includes('receipt_time_only')) result.quality.push('receipt_time_only');
  result.evidenceIds = items.map(item => item.id);
  if (result.validUntil <= result.computedAt) {
    result.status = 'stale'; result.reason = 'expired'; result.value = null; result.interpretation = 'unknown'; result.confidence = 'unknown';
  } else { result.status = 'available'; result.reason = ''; result.confidence = 'limited'; }
  return result;
}

export function recentActivity(input: IndicatorInput): ContextIndicator {
  const result = empty('recentActivity', input, RECENT_MS), source = clean(input, 'steps_total'); result.unit = 'steps';
  if (source.status !== 'available') return fail(result, source);
  const values = source.items.filter(item => item.observedAt >= result.from);
  let total = 0, span = 0, gaps = 0;
  const evidence: SourceReading[] = [];
  const evidenceIds = new Set<string>();
  if (values.some((item, index) => index > 0 && item.observedAt === values[index - 1].observedAt && item.value !== values[index - 1].value)) {
    result.reason = 'conflicting_evidence'; return result;
  }
  for (let index = 1; index < values.length; index++) {
    const before = values[index - 1], after = values[index];
    if (after.observedAt === before.observedAt) continue;
    const delta = stepDelta(before, after);
    if (delta === null || before.utcOffset !== after.utcOffset) { gaps++; continue; }
    total += delta; span += after.observedAt - before.observedAt;
    if (!evidenceIds.has(before.id)) { evidence.push(before); evidenceIds.add(before.id); }
    if (!evidenceIds.has(after.id)) { evidence.push(after); evidenceIds.add(after.id); }
  }
  result.coverage = coverage(span, RECENT_MS, 'counter_interval', gaps);
  if (!evidence.length) { result.reason = values.length >= 2 ? 'incompatible_segments' : 'need_two_snapshots'; return result; }
  result.value = total; result.interpretation = 'observed_delta';
  return finish(result, evidence, 300000);
}

function validMotion(item: SourceReading): boolean {
  return item.kind === 'linear_acceleration_window' && item.quality === 'window_aggregate' &&
    Number.isSafeInteger(item.startTime) && Number.isSafeInteger(item.endTime) && item.startTime! >= 0 &&
    item.endTime! > item.startTime! && item.endTime! === item.observedAt && !!item.segmentId &&
    Number.isFinite(item.coverageMs) && item.coverageMs! > 0 && item.coverageMs! <= item.endTime! - item.startTime! &&
    Number.isSafeInteger(item.gapCount) && item.gapCount! >= 0 && Number.isSafeInteger(item.sampleCount) && item.sampleCount! >= 2;
}
function summarizeMotion(items: SourceReading[], from: number, to: number): MotionSummary {
  let sum = 0, covered = 0, end = from, gaps = 0;
  const ids: string[] = [];
  for (const item of items) {
    // Do not split an aggregate across a boundary: the location of gaps within it is unknown.
    if (!validMotion(item) || item.startTime! < from || item.endTime! > to || item.startTime! < end) continue;
    if (item.startTime! > end) gaps++;
    sum += item.value * item.coverageMs!; covered += item.coverageMs!; gaps += item.gapCount!;
    end = item.endTime!; ids.push(item.id);
  }
  if (end < to) gaps++;
  return { value: covered > 0 ? sum / covered : null, covered, gaps, ids };
}
export function movementTrend(input: IndicatorInput): ContextIndicator {
  const result = empty('movementTrend', input, 2 * RECENT_MS), source = clean(input, 'linear_acceleration_window'); result.unit = 'm/s2';
  if (source.status !== 'available') return fail(result, source);
  const values = source.items.filter(item => item.observedAt >= result.from);
  if (!values.length) { result.reason = 'linear_motion_required'; return result; }
  if (values.some(item => !validMotion(item))) { result.reason = 'missing_motion_coverage'; return result; }
  const first = values[0];
  if (values.some(item => item.segmentId !== first.segmentId || item.source !== first.source || item.utcOffset !== first.utcOffset)) {
    result.reason = 'incompatible_segments'; return result;
  }
  const before = summarizeMotion(values, result.from, input.now - RECENT_MS), after = summarizeMotion(values, input.now - RECENT_MS, input.now);
  result.coverage = coverage(after.covered, RECENT_MS, 'receipt_intervals', after.gaps);
  result.previousCoverage = coverage(before.covered, RECENT_MS, 'receipt_intervals', before.gaps);
  if (result.coverage.ratio < 0.8 || result.previousCoverage.ratio < 0.8 || before.value === null || after.value === null) {
    result.reason = 'need_motion_coverage'; return result;
  }
  result.value = after.value; result.previousValue = before.value;
  // Engineering dead band; descriptive change in linear RMS, not an activity/medical threshold.
  const tolerance = Math.max(0.02, before.value * 0.1);
  result.interpretation = Math.abs(after.value - before.value) <= tolerance ? 'stable' : after.value > before.value ? 'increase' : 'decrease';
  return finish(result, values.filter(item => before.ids.includes(item.id) || after.ids.includes(item.id)), 300000);
}

export function wearStatus(input: IndicatorInput): ContextIndicator {
  const result = empty('wearStatus', input, 120000), source = clean(input, 'wear'); result.unit = 'boolean';
  if (source.status !== 'available') return fail(result, source);
  const item = source.items[source.items.length - 1];
  if (!item) return result;
  result.value = item.value; result.interpretation = item.value === 1 ? 'worn' : 'not_worn';
  result.coverage = coverage(0, 120000, 'point_observation', 0);
  return finish(result, [item], 120000);
}
function windowPulse(item: SourceReading): boolean {
  return item.kind === 'heart_rate' && item.quality === 'receipt_time_only' && !!item.segmentId &&
    Number.isSafeInteger(item.startTime) && Number.isSafeInteger(item.endTime) && item.startTime! >= 0 &&
    item.endTime! === item.observedAt && item.endTime! - item.startTime! >= 10000 && item.endTime! - item.startTime! <= 30000 &&
    Number.isSafeInteger(item.sampleCount) && item.sampleCount! >= 3 && Number.isFinite(item.meanValue) && item.meanValue! > 0 &&
    Number.isFinite(item.utcOffset) && Math.abs(item.utcOffset!) <= 840;
}
function localDay(item: SourceReading): string { return new Date(item.observedAt - item.utcOffset! * 60000).toISOString().slice(0, 10); }
// Deterministic bounded reference sample: at most four nonoverlapping windows per local day.
export function referenceCandidates(items: SourceReading[], now: number): SourceReading[] {
  const result: SourceReading[] = [], days: string[] = [];
  for (const item of items.filter(value => windowPulse(value) && value.observedAt <= now - 300000 && value.observedAt >= now - REFERENCE_MS).slice().sort((a, b) => b.observedAt - a.observedAt || a.id.localeCompare(b.id))) {
    const day = localDay(item);
    if (days.filter(value => value === day).length >= 4 || result.some(value => Math.abs(value.observedAt - item.observedAt) < 300000)) continue;
    result.push(item); days.push(day);
    if (result.length === 56) break;
  }
  return result;
}
function motionForPulse(pulse: SourceReading, motion: SourceReading[], wear: SourceReading[]): SourceReading | null {
  const worn = wear.filter(item => item.observedAt <= pulse.endTime! && item.observedAt >= pulse.startTime! - 120000 &&
    item.segmentId === pulse.segmentId && item.utcOffset === pulse.utcOffset).slice().sort((a, b) => b.observedAt - a.observedAt)[0];
  if (!worn || worn.value !== 1) return null;
  return motion.find(item => validMotion(item) && item.segmentId === pulse.segmentId && item.utcOffset === pulse.utcOffset &&
    item.endTime! - item.startTime! <= 90000 && item.gapCount === 0 && item.coverageMs! / (item.endTime! - item.startTime!) >= 0.8 &&
    Math.max(0, Math.min(item.endTime!, pulse.endTime!) - Math.max(item.startTime!, pulse.startTime!)) >= 0.8 * (pulse.endTime! - pulse.startTime!)) || null;
}
function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export function heartRateContext(input: IndicatorInput): ContextIndicator {
  const result = empty('heartRateContext', input, 300000), pulse = clean(input, 'heart_rate'); result.unit = 'bpm';
  result.reference = { status: 'insufficient_data', reason: 'need_comparable_windows', medianBpm: null, madBpm: null, currentMeanBpm: null, differenceBpm: null, windows: 0, days: 0, evidenceIds: [], from: input.now - REFERENCE_MS, to: input.now, validUntil: 0 };
  if (pulse.status !== 'available') { result.reference.reason = pulse.reason; return fail(result, pulse); }
  const latest = pulse.items[pulse.items.length - 1];
  if (!latest) { result.reference.reason = 'need_recent_pulse'; return result; }
  result.value = latest.value; result.interpretation = 'recent_reading'; result.coverage = coverage(0, 300000, 'point_observation', 0);
  finish(result, [latest], 300000);
  if (result.status !== 'available') { result.reference.reason = 'expired'; return result; }
  const motion = clean(input, 'linear_acceleration_window'), wear = clean(input, 'wear');
  if (motion.status !== 'available' || wear.status !== 'available') { result.reference.reason = 'need_wear_and_linear_motion'; return result; }
  const current = windowPulse(latest) ? motionForPulse(latest, motion.items, wear.items) : null;
  if (!current) { result.reference.reason = 'need_wear_and_linear_motion'; return result; }
  const comparable: SourceReading[] = [], support: SourceReading[] = [];
  for (const candidate of referenceCandidates(pulse.items, latest.startTime!)) {
    if (candidate.id === latest.id || candidate.source !== latest.source || candidate.utcOffset !== latest.utcOffset) continue;
    const activity = motionForPulse(candidate, motion.items, wear.items);
    if (!activity || activity.source !== current.source || Math.abs(activity.value - current.value) > Math.max(0.05, current.value * 0.2)) continue;
    comparable.push(candidate); support.push(activity);
  }
  const days = comparable.map(localDay).filter((value, index, all) => all.indexOf(value) === index);
  result.reference.windows = comparable.length; result.reference.days = days.length;
  if (comparable.length < REFERENCE_MIN_WINDOWS || days.length < REFERENCE_MIN_DAYS) return result;
  const center = median(comparable.map(item => item.meanValue!));
  result.reference.status = 'available'; result.reference.reason = ''; result.reference.medianBpm = center;
  result.reference.currentMeanBpm = latest.meanValue!;
  result.reference.madBpm = median(comparable.map(item => Math.abs(item.meanValue! - center)));
  result.reference.differenceBpm = latest.meanValue! - center;
  result.reference.from = Math.min(...comparable.map(item => item.startTime!));
  result.reference.to = Math.max(...comparable.map(item => item.endTime!));
  result.reference.validUntil = result.validUntil;
  const associatedWear = wear.items.filter(item => [latest].concat(comparable).some(value => item.segmentId === value.segmentId && item.observedAt <= value.endTime! && item.observedAt >= value.startTime! - 120000));
  result.reference.evidenceIds = comparable.concat(support).concat([latest, current]).concat(associatedWear).map(item => item.id).filter((value, index, all) => all.indexOf(value) === index);
  // Reference expires with the current pulse; it is never a clinical classification.
  return result;
}
export function deriveIndicators(input: IndicatorInput): ContextIndicator[] {
  return [recentActivity(input), movementTrend(input), wearStatus(input), heartRateContext(input)];
}

export function indicatorReason(reason: string): string {
  if (reason === 'need_recent_pulse') return 'Primero falta una lectura válida reciente. Los tres días se requieren sólo para la referencia personal.';
  if (reason === 'permission_denied') return 'Fuente sin activar o permiso no concedido.';
  if (reason === 'unsupported') return 'El dispositivo no ofrece esta fuente.';
  if (reason === 'unavailable' || reason === 'invalid_query') return 'No se pudo consultar el historial.';
  if (reason === 'history_limit') return 'Consulta incompleta: se alcanzó el límite de registros.';
  if (reason === 'invalid_evidence' || reason === 'conflicting_evidence') return 'Registros inválidos o contradictorios; cálculo descartado.';
  if (reason === 'expired' || reason === 'stale') return 'La última evidencia ya caducó.';
  if (reason === 'need_two_snapshots') return 'Faltan dos lecturas comparables en los últimos 15 min.';
  if (reason === 'incompatible_segments') return 'Reinicio, cambio de fuente o zona: no se unen esos intervalos.';
  if (reason === 'linear_motion_required') return 'Se necesita aceleración lineal; la aceleración con gravedad no equivale a actividad.';
  if (reason === 'missing_motion_coverage') return 'Los agregados no incluyen cobertura temporal verificable.';
  if (reason === 'need_motion_coverage') return 'Cada ventana de 15 min necesita al menos 80% de cobertura.';
  if (reason === 'need_wear_and_linear_motion') return 'Referencia pendiente: faltan uso confirmado y movimiento lineal comparables.';
  if (reason === 'need_comparable_windows') return 'Referencia pendiente: mínimo 12 ventanas comparables en 3 días.';
  return 'Todavía no hay observaciones suficientes.';
}
