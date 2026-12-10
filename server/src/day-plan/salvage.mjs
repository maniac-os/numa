// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { dayPlanningDates, dayKey, dayActivityProblem, protectedDayActivities, flexibleDayReplacement } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
import { decisionProblem } from '@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts';
import { DAY_PLAN_PROMPT_VERSION } from './prompt.mjs';
import { requireValue as check } from '../memory/conversation-policy.mjs';

// Last chance of a day plan: when no correction is left, keep what is valid instead of losing the
// whole plan. Nothing here relaxes a rule: it only repairs the decision's envelope (identity, enums, count)
// and names the new activity to drop. Server-only; the watch validates the result unchanged.

const SALVAGED_REASON = 'Preparé el plan con las actividades que pude comprobar.';
export const SALVAGE_OPERATIONS = Object.freeze(['generate', 'regenerate', 'remaining']);

// Metadata-only log line: rule names and counts, never content or place names.
export function dayPlanEvent(kind, fields = {}) {
  const safe = value => String(value).replace(/[^a-z0-9_,:-]/gi, '').slice(0, 80);
  console.log('[day-plan] ' + kind + Object.entries(fields).map(([key, value]) => ' ' + key + '=' + safe(value)).join(''));
}
// The rule a rejected candidate broke, as a short code for the log.
export function dayRuleOf(message) {
  const text = String(message || '');
  return /Una visita necesita/.test(text) ? 'setting' : /Evidencia de actividad/.test(text) ? 'evidence' : /afirmar una acción/.test(text) ? 'receipt' :
    /Intervalo/.test(text) ? 'interval' : /Campos de actividad/.test(text) ? 'fields' : /cerrado/.test(text) ? 'closed' : /descartó/.test(text) ? 'discarded' : 'other';
}

// Repairs the envelope of a last-chance decision in place. Identity and enums come from this evaluation; an
// unusable candidate (not an object, repeated id, no setting and no verified place) is removed, and the list
// is cut to the room the request leaves. Returns the number of candidates removed.
export function normalizeSalvagedDecision(decision, input, transcript, placeOf) {
  const task = input.dayPlan, dates = dayPlanningDates(task);
  Object.assign(decision, { version: 'recommendation-decision/1', evaluationId: input.id, stateKey: input.stateKey, memoryRevision: transcript.revision });
  if (!['recommend', 'no_opportunity'].includes(decision.status)) decision.status = 'recommend';
  if (typeof decision.reason !== 'string' || !decision.reason.trim() || Array.from(decision.reason).length > 600) decision.reason = SALVAGED_REASON;
  if (typeof decision.headline !== 'string' || Array.from(decision.headline).length > 40) decision.headline = '';
  if (!['compatible', 'conflict', 'unknown'].includes(decision.reviewStatus)) decision.reviewStatus = 'unknown';
  if (!flexibleDayReplacement(task) || !Array.isArray(decision.scheduleAdjustments)) decision.scheduleAdjustments = [];
  // The model's own no_opportunity is respected: it carries no activities.
  const proposed = Array.isArray(decision.candidates) && decision.status === 'recommend' ? decision.candidates : [];
  const seen = new Set();
  let candidates = proposed.filter(candidate => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || typeof candidate.id !== 'string' || seen.has(candidate.id)) return false;
    seen.add(candidate.id);
    // A missing setting is inferred only towards a verified place; never towards an unverifiable personal label.
    if (!['where_you_are', 'venue'].includes(candidate.setting)) {
      if (!placeOf(candidate)) return false;
      candidate.setting = 'venue';
    }
    for (const key of Object.keys(candidate)) if (!['id', 'title', 'action', 'reason', 'icon', 'evidenceIds', 'validUntil', 'channel', 'startAt', 'endAt', 'setting', 'openingHours', 'fixedTime'].includes(key)) delete candidate[key];
    return true;
  });
  const room = Math.max(0, task.maxActivities - protectedDayActivities(task).length);
  if (candidates.length > room) candidates = candidates.slice().sort((a, b) => (a.startAt || 0) - (b.startAt || 0)).slice(0, room);
  decision.candidates = candidates;
  if (!dates.includes(decision.targetDate)) {
    const used = [...new Set(candidates.filter(item => Number.isSafeInteger(item.startAt)).map(item => dayKey(item.startAt, task.plan.timeZone)))];
    decision.targetDate = used.length === 1 && dates.includes(used[0]) ? used[0] : dates[0];
  }
  return proposed.length - candidates.length;
}

// Nothing valid survived the last chance: an honest no_opportunity the watch accepts (it then shows its
// local plan, as after an error, but the server has not failed). A date review instead returns the saved
// plan rebuilt from its originals and this pass's receipts (review = reviewedActivity).
export function dayPlanFallback(input, transcript, receipt, places = new Map(), review = null) {
  const task = input.dayPlan, identity = { version: 'recommendation-decision/1', evaluationId: input.id, memoryRevision: transcript.revision, stateKey: input.stateKey };
  let decision = { ...identity, status: 'no_opportunity', reason: 'No pude preparar un plan que pasara todas las comprobaciones; te muestro una alternativa local.', headline: '',
    reviewStatus: 'unknown', targetDate: dayPlanningDates(task)[0], scheduleAdjustments: [], candidates: [] };
  if (task.operation === 'verify' && review && task.plan.activities.length) {
    const dayActivities = task.plan.activities.map(original => review(original, undefined, input, places));
    const closed = dayActivities.some(item => item.opening === 'closed'), unknown = dayActivities.some(item => item.place && item.opening === 'unknown');
    decision = { ...identity, status: 'recommend', headline: '', targetDate: task.plan.date, scheduleAdjustments: [], candidates: [], dayActivities,
      reviewStatus: closed ? 'conflict' : unknown ? 'unknown' : 'compatible',
      reason: closed ? 'Al menos un lugar está cerrado en esta fecha. Cambia esa actividad o la fecha antes de guardar.' :
        unknown ? 'No pude comprobar la apertura de al menos un lugar para esta fecha. Puedes guardar el plan con esta advertencia; compruébala antes de ir.' :
          'Revisé los horarios de los lugares para esta fecha.' };
  }
  check(!decisionProblem(decision, input, transcript.revision, Date.now()), 'Decisión de plan no válida.', 502);
  receipt.composition = { ...receipt.composition, task: DAY_PLAN_PROMPT_VERSION };
  return { message: { role: 'assistant', content: JSON.stringify(decision) }, decision, receipt };
}

// The first new activity that makes the assembled plan invalid for the watch: over the count, an invalid
// activity, a repeated id, an overlap (the later one) or a start already past. null when none can be named.
export function dayResultOffender(task, items, now, targetDate, isNew) {
  const zone = task.plan.timeZone;
  if (items.length > task.maxActivities) return [...items].reverse().find(isNew)?.id || null;
  for (const item of items) if (isNew(item) && (dayActivityProblem(item, targetDate, zone) || item.startAt <= now)) return item.id;
  const ids = new Set();
  for (const item of items) { if (ids.has(item.id) && isNew(item)) return item.id; ids.add(item.id); }
  for (let index = 1; index < items.length; index++) {
    if (items[index].startAt >= items[index - 1].endAt) continue;
    if (isNew(items[index])) return items[index].id;
    if (isNew(items[index - 1])) return items[index - 1].id;
  }
  return null;
}
