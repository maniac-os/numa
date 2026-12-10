// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { CandidatePlace, LocalRecommendationProfile } from '../recommendation/RecommendationFeed.ts';
import { emptyFeed, refreshLocalFeed, validPlace } from '../recommendation/RecommendationFeed.ts';
import { RECOMMENDATION_ICONS } from '../recommendation/RecommendationIcons.ts';
import type { PlanEvidence } from '../recommendation/RecommendationPlans.ts';

export interface DayActivity {
  id: string; title: string; action: string; reason: string; icon: string;
  startAt: number; endAt: number; source: string; evidenceIds: string[];
  place?: CandidatePlace; opening: string; checkedAt: number; attribution: string;
  travel?: DayTravel;
  minStayMin?: number;
  openingHours?: string;
  // A dated event with a published start (concert, show): never retimed.
  fixedTime?: boolean;
}
export interface DayTravel {
  from: string; mode: string; minutes: number; allowanceMin: number;
  approximateOrigin: boolean; checkedAt: number;
}
export interface DayScheduleAdjustment { activityId: string; startAt: number; endAt: number; }
export interface DayProposal {
  plan: DayPlan; baseRevision: number; activityId: string; operation: string;
  contextKey: string; memoryRevision: number;
}
export interface DayPlan {
  id: string; revision: number; date: string; timeZone: string; createdAt: number;
  activities: DayActivity[]; notify: boolean; confirmed: boolean; correction: string; correctionId: string;
}
export interface DayBinding { key: string; activityId: string; reminderId: number; title: string; dueAt: number; }
export interface DayOperation {
  id: string; plan: DayPlan; previous: DayPlan | null; bindings: DayBinding[];
  cancelIds: number[]; completed: boolean;
  replacedIds?: string[];
}
export interface DayPlanState {
  version: number; revision: number; draft: DayPlan | null; plans: DayPlan[];
  bindings: DayBinding[]; operation: DayOperation | null; attemptedDay: string; attemptedAt: number;
  proposal?: DayProposal | null;
  // Activities discarded with «regenerar» for today or later; kept across app restarts.
  discarded?: DayDiscarded[];
}
export interface DayPlanRequest {
  version: string; operation: string; plan: DayPlan; activityId: string; correction: string;
  requestedAt: number; maxActivities: number;
  datePolicy?: string; replacementMode?: string;
  // Regenerate only: what the person already discarded, so the model proposes something else.
  discarded?: DayDiscarded[];
}
export interface DayDiscarded { title: string; place: string; startAt: number; endAt: number; }
export const DAY_DISCARDED_LIMIT = 24;
const text = (value: string, max: number): boolean => typeof value === 'string' && value.length <= max;
const positive = (value: number): boolean => Number.isSafeInteger(value) && value > 0;
export function dayKey(at: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string): string => parts.find(part => part.type === type)?.value || '';
  return get('year') + '-' + get('month') + '-' + get('day');
}
export function dayHour(at: number, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(at));
}
export function dayDateOffset(date: string, days: number): string {
  return new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}
// Convert a wall-clock time in the plan's zone, independent of the device/host zone.
export function dayAt(date: string, zone: string, hour: number = 0, minute: number = 0): number {
  const desired = Date.parse(date + 'T00:00:00Z') + (hour * 60 + minute) * 60000;
  let at = desired;
  for (let index = 0; index < 4; index++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const get = (type: string): number => Number(parts.find(part => part.type === type)?.value);
    const correction = desired - Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    at += correction;
    if (!correction) break;
  }
  return at;
}
export function dayRequestV2(request?: DayPlanRequest): boolean { return request?.version === 'day-plan-request/2'; }
export function dayPlanningDates(request: DayPlanRequest): string[] {
  const today = dayKey(request.requestedAt, request.plan.timeZone);
  const automatic = dayRequestV2(request) && request.datePolicy === 'auto' &&
    (['generate', 'regenerate'].includes(request.operation) || request.operation === 'remaining' && !protectedDayActivities(request).length);
  return automatic && request.plan.date <= today ? [today, dayDateOffset(today, 1)] : [request.plan.date];
}
export function flexibleDayReplacement(request: DayPlanRequest): boolean {
  return dayRequestV2(request) && request.replacementMode === 'propose_times' && ['replace', 'correct'].includes(request.operation);
}
export function dayPlanHeading(plan: DayPlan | null, now: number): string {
  if (!plan) return '¿Qué te gustaría hacer hoy?';
  const today = dayKey(now, plan.timeZone);
  if (plan.date === dayDateOffset(today, 1)) return '¿Planeamos para mañana?';
  if (plan.date !== today) return '¿Planeamos para el ' + plan.date + '?';
  return plan.activities.some(item => item.startAt <= now) ? '¿Planeamos lo que queda del día?' : '¿Qué te gustaría hacer hoy?';
}
export function dayCount(at: number, timeZone: string): number { const hour = dayHour(at, timeZone); return hour < 14 ? 3 : hour < 19 ? 2 : 1; }
// Fewest activities a useful plan has for the hours left until 21:00 on that date
// (from 09:00 on a later date). The request's maxActivities remains the ceiling.
export function dayActivityFloor(now: number, date: string, timeZone: string, max: number = 4): number {
  const start = date === dayKey(now, timeZone) ? now + 15 * 60000 : dayAt(date, timeZone, 9);
  const hours = (dayAt(date, timeZone, 21) - start) / 3600000;
  return Math.max(1, Math.min(max, hours >= 8 ? 3 : hours >= 4 ? 2 : 1));
}
export function emptyDayState(): DayPlanState { return { version: 1, revision: 0, draft: null, plans: [], bindings: [], operation: null, attemptedDay: '', attemptedAt: 0 }; }
export function newDayPlan(id: string, now: number, timeZone: string): DayPlan {
  return { id, revision: 0, date: dayKey(now, timeZone), timeZone, createdAt: now, activities: [], notify: true, confirmed: false, correction: '', correctionId: '' };
}
// Which rule an activity breaks ( when valid). The text names the field so a corrective step can fix
// exactly that, instead of a generic rejection the model cannot act on.
export function dayActivityProblem(item: DayActivity, date: string, zone: string): string {
  if (!item) return 'falta la actividad';
  if (!text(item.id, 160) || !item.id) return 'id inválido';
  if (!text(item.title, 80) || !item.title.trim()) return 'título vacío o de más de 80 caracteres';
  if (!text(item.action, 240) || !item.action.trim()) return 'acción vacía o de más de 240 caracteres';
  if (!text(item.reason, 400)) return 'motivo de más de 400 caracteres';
  if (!RECOMMENDATION_ICONS.includes(item.icon)) return 'icono no permitido';
  if (!positive(item.startAt) || !positive(item.endAt) || item.endAt <= item.startAt) return 'startAt/endAt inválidos (endAt debe ser posterior)';
  if (!['agent', 'local', 'personal_local'].includes(item.source)) return 'origen inválido';
  if (!Array.isArray(item.evidenceIds) || item.evidenceIds.length > 6 || !item.evidenceIds.every(id => text(id, 200))) return 'más de 6 evidenceIds';
  if (!['open', 'closed', 'unknown'].includes(item.opening) || !Number.isSafeInteger(item.checkedAt) || item.checkedAt < 0) return 'estado de apertura inválido';
  if (!text(item.attribution, 240)) return 'atribución de más de 240 caracteres';
  if (item.place !== undefined && !validPlace(item.place)) return 'lugar inválido';
  if (item.minStayMin !== undefined && (!Number.isInteger(item.minStayMin) || item.minStayMin < 1 || item.minStayMin > 1440)) return 'estancia mínima inválida';
  if (item.fixedTime !== undefined && typeof item.fixedTime !== 'boolean') return 'fixedTime inválido';
  if (item.openingHours !== undefined && (!text(item.openingHours, 160) || !item.openingHours.trim() || /[\r\n<>]/.test(item.openingHours))) return 'openingHours inválido';
  const travel = item.travel;
  if (item.travel !== undefined && (!travel || !text(travel.from, 160) || !['walk', 'drive', 'bicycle', 'transit'].includes(travel.mode) ||
    !Number.isFinite(travel.minutes) || travel.minutes < 0 || !Number.isInteger(travel.allowanceMin) || travel.allowanceMin < 0 ||
    travel.allowanceMin > 1440 || typeof travel.approximateOrigin !== 'boolean' || !positive(travel.checkedAt))) return 'traslado inválido';
  if (dayKey(item.startAt, zone) !== date || dayKey(item.endAt - 1, zone) !== date) return 'empieza o termina fuera de ' + date;
  return '';
}
export function validDayActivity(item: DayActivity, date: string, zone: string): boolean { return !dayActivityProblem(item, date, zone); }
// Detail of a day_activities rejection: count, the first invalid activity, a repeated id or an overlap.
export function dayActivitiesDetail(items: DayActivity[], date: string, zone: string, max: number): string {
  if (!items.length) return 'no quedó ninguna actividad';
  if (items.length > Math.min(max, 4)) return 'hay ' + items.length + ' actividades y el máximo es ' + Math.min(max, 4);
  for (let index = 0; index < items.length; index++) {
    const problem = dayActivityProblem(items[index], date, zone);
    if (problem) return 'actividad ' + (index + 1) + ': ' + problem;
  }
  if (new Set(items.map(item => item.id)).size !== items.length) return 'hay ids repetidos';
  for (let index = 1; index < items.length; index++) {
    if (items[index].startAt < items[index - 1].endAt) return 'la actividad ' + (index + 1) + ' empieza antes de que termine la ' + index;
  }
  return '';
}
export function validDayPlan(plan: DayPlan): boolean {
  try {
    return !!plan && text(plan.id, 100) && !!plan.id && Number.isSafeInteger(plan.revision) && plan.revision >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(plan.date) &&
      text(plan.timeZone, 80) && !!plan.timeZone && positive(plan.createdAt) && typeof plan.notify === 'boolean' && typeof plan.confirmed === 'boolean' &&
      text(plan.correction, 1200) && text(plan.correctionId, 160) && Array.isArray(plan.activities) && plan.activities.length <= 4 &&
      plan.activities.every(item => validDayActivity(item, plan.date, plan.timeZone)) && new Set(plan.activities.map(item => item.id)).size === plan.activities.length &&
      plan.activities.every((item, index) => index === 0 || item.startAt >= plan.activities[index - 1].endAt);
  } catch (_) { return false; }
}
function validBinding(binding: DayBinding): boolean { return !!binding && text(binding.key, 220) && !!binding.key && text(binding.activityId, 160) &&
  Number.isSafeInteger(binding.reminderId) && binding.reminderId >= 0 && text(binding.title, 120) && !!binding.title && positive(binding.dueAt); }
export function parseDayState(raw: string): DayPlanState {
  const value = JSON.parse(raw) as DayPlanState;
  if (!value || value.version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0 || value.draft !== null && !validDayPlan(value.draft) ||
    !Array.isArray(value.plans) || value.plans.length > 367 || !value.plans.every(validDayPlan) || new Set(value.plans.map(plan => plan.date)).size !== value.plans.length ||
    !Array.isArray(value.bindings) || value.bindings.length > 1500 || !value.bindings.every(validBinding) || !text(value.attemptedDay, 10) ||
    !Number.isSafeInteger(value.attemptedAt) || value.attemptedAt < 0) throw new Error('No pude leer tus planes del día.');
  const op = value.operation;
  if (op !== null && (!op || !text(op.id, 100) || !op.id || !validDayPlan(op.plan) || op.previous !== null && !validDayPlan(op.previous) ||
    !Array.isArray(op.bindings) || op.bindings.length > 4 || !op.bindings.every(validBinding) || !Array.isArray(op.cancelIds) || op.cancelIds.length > 8 || !op.cancelIds.every(id => Number.isSafeInteger(id) && id >= 0) ||
    op.replacedIds !== undefined && (!Array.isArray(op.replacedIds) || op.replacedIds.length > 2 || !op.replacedIds.every(id => text(id, 100))) ||
    typeof op.completed !== 'boolean')) throw new Error('No pude recuperar la programación del plan.');
  // A damaged history of discarded ideas only loses that history, never the plans.
  if (value.discarded !== undefined && !validDiscardedList(value.discarded)) value.discarded = [];
  const proposal = value.proposal;
  if (proposal && (!validDayPlan(proposal.plan) || !value.draft || proposal.plan.id !== value.draft.id ||
    proposal.baseRevision !== value.draft.revision || !text(proposal.activityId, 160) || !['replace', 'correct'].includes(proposal.operation) ||
    !text(proposal.contextKey, 100) || !Number.isSafeInteger(proposal.memoryRevision) || proposal.memoryRevision < 0)) {
    // An interrupted/older writer must never make an obsolete proposal applicable.
    value.proposal = null;
  }
  return value;
}
export function currentDayState(value: DayPlanState, now: number, zone: string): DayPlanState {
  const date = dayKey(now, zone), plans = value.plans.filter(plan => plan.date >= date);
  // Keep bindings while a batch needs recovery, even when the date rolled over.
  const keep = plans.flatMap(plan => plan.activities.map(item => item.id));
  return { ...value, plans, operation: value.operation?.completed ? null : value.operation,
    bindings: value.operation && !value.operation.completed ? value.bindings : value.bindings.filter(item => keep.includes(item.activityId)),
    draft: value.draft && value.draft.date >= date ? value.draft : null,
    proposal: value.draft && value.draft.date >= date ? value.proposal || null : null,
    discarded: (value.discarded || []).filter(item => dayKey(item.startAt, zone) >= date) };
}
export function dayNeedsPreparation(state: DayPlanState, now: number, zone: string): boolean {
  const date = dayKey(now, zone);
  return !state.operation || state.operation.completed ? !state.plans.some(plan => plan.date === date) &&
    (!state.draft || state.draft.date < date) && state.attemptedDay !== date : false;
}
function validDiscardedList(list: DayDiscarded[]): boolean {
  return Array.isArray(list) && list.length <= DAY_DISCARDED_LIMIT &&
    list.every(item => !!item && Object.keys(item).length === 4 && text(item.title, 80) && !!item.title.trim() && text(item.place, 120) &&
      positive(item.startAt) && positive(item.endAt) && item.endAt > item.startAt);
}
function validDiscarded(request: DayPlanRequest): boolean {
  const list = request.discarded;
  if (list === undefined) return true;
  return dayRequestV2(request) && request.operation === 'regenerate' && validDiscardedList(list);
}
export function withDayDiscarded(state: DayPlanState, discarded: DayDiscarded[]): DayPlanState { return { ...state, discarded }; }
// The plan being replaced joins the ideas already discarded for today or later (newest last, bounded),
// so successive regenerations keep moving away from all of them.
export function dayDiscardedList(previous: DayDiscarded[], plan: DayPlan | null, now: number, timeZone: string): DayDiscarded[] {
  const today = dayKey(now, timeZone);
  // Only the model's ideas: the generic local fallback filled half the list and pushed real ones out.
  const current: DayDiscarded[] = (plan?.activities || []).filter(item => item.source === 'agent')
    .map(item => ({ title: item.title, place: item.place?.name || '', startAt: item.startAt, endAt: item.endAt }));
  const key = (item: DayDiscarded): string => item.title.trim().toLowerCase();
  const all = (previous || []).concat(current).filter(item => dayKey(item.startAt, timeZone) >= today);
  // One entry per idea, the most recent one kept.
  const unique = all.filter((item, index) => !all.slice(index + 1).some(other => key(other) === key(item)));
  return unique.slice(Math.max(0, unique.length - DAY_DISCARDED_LIMIT));
}
export function validDayRequest(request: DayPlanRequest, now: number): boolean {
  if (request && ['replace', 'correct'].includes(request.operation) && request.plan?.activities?.some(item => item.id === request.activityId && item.startAt <= now)) return false;
  return !!request && ['day-plan-request/1', 'day-plan-request/2'].includes(request.version) && ['generate', 'regenerate', 'remaining', 'replace', 'correct', 'verify'].includes(request.operation) &&
    validDayPlan(request.plan) && text(request.activityId, 160) && text(request.correction, 1200) && positive(request.requestedAt) &&
    Math.abs(now - request.requestedAt) <= 900000 && Number.isInteger(request.maxActivities) && request.maxActivities >= 1 && request.maxActivities <= 4 &&
    (!dayRequestV2(request) || ['auto', 'fixed'].includes(request.datePolicy || '') && ['fixed', 'propose_times'].includes(request.replacementMode || '')) &&
    (dayRequestV2(request) || !['generate', 'regenerate'].includes(request.operation) || request.maxActivities <= dayCount(request.requestedAt, request.plan.timeZone) || request.maxActivities === 4 && dayHour(request.requestedAt, request.plan.timeZone) < 12) &&
    (!['replace', 'correct'].includes(request.operation) || request.plan.activities.some(item => item.id === request.activityId)) && validDiscarded(request);
}
export function protectedDayActivities(request: DayPlanRequest): DayActivity[] {
  return request.operation === 'remaining' ? request.plan.activities.filter(item => item.startAt > request.requestedAt) :
    ['replace', 'correct'].includes(request.operation) ? request.plan.activities.filter(item => item.id !== request.activityId) : [];
}
export function dayResultProblem(request: DayPlanRequest, items: DayActivity[], now: number, targetDate: string = request.plan.date): string {
  if (!dayPlanningDates(request).includes(targetDate)) return 'day_date';
  const plan: DayPlan = { ...request.plan, date: targetDate, activities: items };
  if (!items.length || items.length > request.maxActivities || !validDayPlan(plan)) return 'day_activities';
  if (request.operation !== 'verify' && items.some(item => item.startAt <= now && !protectedDayActivities(request).some(old => old.id === item.id))) return 'day_past';
  const target = request.plan.activities.find(item => item.id === request.activityId);
  for (const old of protectedDayActivities(request)) {
    const next = items.find(item => item.id === old.id);
    if (!next) return 'day_protected';
    if (dayRequestV2(request)) {
      const canMove = flexibleDayReplacement(request) && target && old.startAt >= target.endAt;
      if ((canMove ? next.startAt < old.startAt || next.endAt - next.startAt !== old.endAt - old.startAt : next.startAt !== old.startAt || next.endAt !== old.endAt) ||
        JSON.stringify({ ...next, startAt: old.startAt, endAt: old.endAt, travel: old.travel, opening: old.opening, checkedAt: old.checkedAt, openingHours: undefined }) !==
        JSON.stringify({ ...old, travel: old.travel, opening: old.opening, checkedAt: old.checkedAt, openingHours: undefined })) return 'day_protected';
    } else if (JSON.stringify(next) !== JSON.stringify(old)) return 'day_protected';
  }
  if (['replace', 'correct'].includes(request.operation)) {
    const old = request.plan.activities.find(item => item.id === request.activityId)!;
    const next = items.find(item => item.id === old.id);
    if (!next || items.length !== request.plan.activities.length || (flexibleDayReplacement(request) ? next.startAt < old.startAt : next.startAt !== old.startAt || next.endAt !== old.endAt)) return 'day_slot';
    if (items.some((item, index) => item.id !== request.plan.activities[index].id)) return 'day_order';
    if (request.operation === 'replace' && next.action.trim().toLowerCase() === old.action.trim().toLowerCase()) return 'day_repeated';
  }
  if (request.operation === 'verify' && (items.length !== request.plan.activities.length || items.some((item, index) => {
    const old = request.plan.activities[index]; return item.id !== old.id || item.title !== old.title || item.action !== old.action || item.startAt !== old.startAt || item.endAt !== old.endAt;
  }))) return 'day_verification_mutation';
  return '';
}
export function updateDayPlan(plan: DayPlan, activities: DayActivity[]): DayPlan {
  const next: DayPlan = { ...plan, activities, revision: plan.revision + 1, confirmed: false };
  if (!validDayPlan(next)) throw new Error('El cambio no cabe en este plan.');
  return next;
}
export function shiftDayPlan(plan: DayPlan, date: Date): DayPlan {
  const targetDate = dayKey(date.getTime(), plan.timeZone);
  const shift = (at: number): number => {
    const clock = dayTime(at, plan.timeZone).split(':').map(Number);
    return dayAt(dayKey(at, plan.timeZone) > plan.date ? dayDateOffset(targetDate, 1) : targetDate, plan.timeZone, clock[0], clock[1]);
  };
  const shifted: DayPlan = { ...plan, date: targetDate, confirmed: false, revision: plan.revision + 1,
    activities: plan.activities.map(item => ({ ...item, startAt: shift(item.startAt), endAt: shift(item.endAt), opening: 'unknown', checkedAt: 0,
      openingHours: targetDate === plan.date ? item.openingHours : undefined,
      place: item.place && targetDate !== plan.date ? { ...item.place, opensAt: undefined, closesAt: undefined } : item.place, travel: undefined })) };
  if (!validDayPlan(shifted)) throw new Error('Esa fecha no admite las horas del plan.');
  return shifted;
}
export function localDayPlan(plan: DayPlan, now: number, topics: string[], profile: LocalRecommendationProfile = {}, variant: number = 0,
  activityId: string = '', remaining: boolean = false, planning: boolean = false): DayPlan {
  const pool = refreshLocalFeed(emptyFeed(), topics, now, profile).candidates;
  // Generic alternatives remain available even when three personal suggestions filled the feed.
  for (const item of refreshLocalFeed(emptyFeed(), [], now).candidates) if (!pool.some(old => old.question === item.question)) pool.push(item);
  const convert = (index: number, startAt: number, endAt: number, id: string): DayActivity => {
    const candidate = pool[(index + variant) % pool.length];
    return { id, title: candidate.question, action: candidate.actionTitle, reason: candidate.reason, icon: candidate.id.includes('pause') ? 'rest' : 'task',
      source: candidate.source, startAt, endAt, evidenceIds: [], opening: 'unknown', checkedAt: 0, attribution: '' };
  };
  if (activityId) {
    return updateDayPlan(plan, plan.activities.map((old, index) => {
      if (old.id !== activityId) return old;
      let candidate = convert(index, old.startAt, old.endAt, old.id);
      if (candidate.title === old.title) candidate = convert(index + 1, old.startAt, old.endAt, old.id);
      return candidate;
    }));
  }
  const keep = remaining ? plan.activities.filter(item => item.startAt > now) : [];
  const today = dayKey(now, plan.timeZone);
  if (planning && !keep.length && plan.date <= today && dayHour(now, plan.timeZone) >= 22) plan = { ...plan, date: dayDateOffset(today, 1) };
  const end = dayAt(dayDateOffset(plan.date, 1), plan.timeZone);
  const useMorning = planning && (plan.date > today || dayHour(now, plan.timeZone) < 6);
  const beginning = useMorning ? dayAt(plan.date, plan.timeZone, 9) : now + (planning ? 15 : 1) * 60000;
  const duration = planning ? 30 : 15;
  const items: DayActivity[] = keep.slice(), count = dayCount(beginning, plan.timeZone);
  if (keep.length >= count) return updateDayPlan(plan, keep);
  let at = Math.ceil(beginning / (planning ? 900000 : 60000)) * (planning ? 900000 : 60000);
  for (let index = 0; index < count && (planning ? at + 15 * 60000 <= end : at + 60000 < end); index++) {
    while (keep.some(item => at < item.endAt && at + duration * 60000 > item.startAt)) at = keep.find(item => at < item.endAt && at + duration * 60000 > item.startAt)!.endAt;
    const until = Math.min(at + duration * 60000, end);
    if (until <= at) break;
    items.push(convert(index, at, until, plan.id + '-local-' + variant + '-' + index));
    if (items.length >= count) break;
    at = until + 30 * 60000;
  }
  return updateDayPlan(plan, items.sort((a, b) => a.startAt - b.startAt));
}
export function dayTime(at: number, zone: string): string { return new Intl.DateTimeFormat('es-MX', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at); }
export function withDayDraft(state: DayPlanState, draft: DayPlan | null): DayPlanState { return { ...state, draft, proposal: null }; }
export function dayPlanForDate(plan: DayPlan, date: string): DayPlan { return { ...plan, date }; }
export function withDayProposal(state: DayPlanState, proposal: DayProposal | null): DayPlanState { return { ...state, proposal }; }
export function withDayAttempt(state: DayPlanState, draft: DayPlan, now: number): DayPlanState {
  return { ...currentDayState(state, now, draft.timeZone), draft, proposal: null, attemptedDay: dayKey(now, draft.timeZone), attemptedAt: now };
}
export function dayScheduleChanged(before: DayPlan, after: DayPlan): boolean {
  return before.activities.some(old => { const next = after.activities.find(item => item.id === old.id); return !!next && (next.startAt !== old.startAt || next.endAt !== old.endAt); });
}
export function withDayCorrection(plan: DayPlan | null, text: string, id: string = ''): DayPlan | null {
  return plan ? { ...plan, correction: text, correctionId: id || plan.correctionId } : null;
}
export function withDayNotify(plan: DayPlan | null, notify: boolean): DayPlan | null { return plan ? { ...plan, notify } : null; }
export function unverifiedDayPlan(plan: DayPlan): DayPlan {
  return { ...plan, activities: plan.activities.map(item => ({ ...item, opening: 'unknown', checkedAt: 0 })) };
}
export function dayPlanEvidence(state: DayPlanState): PlanEvidence[] {
  return state.plans.flatMap(plan => plan.activities.map(item => ({ id: 'day:' + item.id, title: item.title, action: item.action,
    status: plan.notify ? 'scheduled' : 'saved', savedAt: plan.createdAt, dueAt: item.startAt, place: item.place?.name || '' })));
}
export function visibleDayPlans(state: DayPlanState): DayPlan[] {
  const op = state.operation;
  return op && !op.completed ? state.plans.filter(plan => plan.date !== op.plan.date && plan.id !== op.plan.id).concat([op.plan]).sort((a,b) => a.date.localeCompare(b.date)) : state.plans;
}
