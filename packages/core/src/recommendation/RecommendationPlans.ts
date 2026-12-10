// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { FeedCandidate, CandidatePlace, FeedbackProposal } from './RecommendationFeed.ts';
import { validPlace } from './RecommendationFeed.ts';
import { RECOMMENDATION_ICONS, recommendationIcon } from './RecommendationIcons.ts';

// «Tus planes»: ideas the person decided to keep (Me interesa) or scheduled in Recordatorios.
// Recordatorios answers when Numa reminds; Tus planes answers what the person wants to do.
export interface PlanItem {
  id: string; title: string; action: string; reason: string; icon: string; source: string;
  place?: CandidatePlace;
  status: string; reminderId: number; dueAt: number; createdAt: number; updatedAt: number;
  evidenceIds: string[]; webDerived: boolean;
}
export interface PlanList { version: number; items: PlanItem[]; }
export const PLAN_LIMIT: number = 30;
export const PLAN_DONE_KEEP_MS: number = 7 * 86400000;
export const PLAN_KEEP_MS: number = 90 * 86400000;
export const PLAN_STATUSES: string[] = ['saved', 'scheduled', 'done'];

export function emptyPlans(): PlanList { return { version: 1, items: [] }; }
export function validPlan(item: PlanItem): boolean {
  return !!item && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 120 &&
    typeof item.title === 'string' && !!item.title.trim() && item.title.length <= 160 &&
    typeof item.action === 'string' && !!item.action.trim() && Array.from(item.action).length <= 240 &&
    typeof item.reason === 'string' && item.reason.length <= 600 && RECOMMENDATION_ICONS.includes(item.icon) &&
    ['local', 'personal_local', 'agent', 'received'].includes(item.source) && PLAN_STATUSES.includes(item.status) &&
    (item.place === undefined || validPlace(item.place)) &&
    Number.isSafeInteger(item.reminderId) && item.reminderId >= -1 && Number.isSafeInteger(item.dueAt) && item.dueAt >= 0 &&
    (item.status !== 'scheduled' || item.dueAt > 0) &&
    Number.isSafeInteger(item.createdAt) && item.createdAt > 0 && Number.isSafeInteger(item.updatedAt) && item.updatedAt >= item.createdAt &&
    Array.isArray(item.evidenceIds) && item.evidenceIds.length <= 6 && item.evidenceIds.every(id => typeof id === 'string' && id.length <= 200) &&
    typeof item.webDerived === 'boolean';
}
export function parsePlans(raw: string): PlanList {
  const value = JSON.parse(raw) as PlanList;
  if (!value || value.version !== 1 || !Array.isArray(value.items) || value.items.length > PLAN_LIMIT || !value.items.every(validPlan) ||
    new Set(value.items.map(item => item.id)).size !== value.items.length) throw new Error('No pude leer tus planes.');
  return value;
}
function fromCandidate(c: FeedCandidate, now: number): PlanItem {
  return { id: c.id, title: c.question, action: c.actionTitle, reason: c.reason, icon: recommendationIcon(c.icon), source: c.source,
    ...(c.place ? { place: c.place } : {}), status: 'saved', reminderId: -1, dueAt: 0, createdAt: now, updatedAt: now,
    evidenceIds: c.evidenceIds || [], webDerived: !!c.externalReferences?.some(ref => ref.kind === 'web') };
}
// Done plans leave after a week; any plan after 90 days, as with responses. Newest first, bounded.
export function prunePlans(list: PlanList, now: number): PlanList {
  const items = list.items.filter(item => item.status === 'done' ? now - item.updatedAt < PLAN_DONE_KEEP_MS : now - item.createdAt < PLAN_KEEP_MS)
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, PLAN_LIMIT);
  return { version: 1, items };
}
// Saving twice keeps a single plan; a scheduled plan is not downgraded to saved.
export function savePlan(list: PlanList, c: FeedCandidate, now: number): PlanList {
  const existing = list.items.find(item => item.id === c.id);
  const next = existing ? list.items.map(item => item.id === c.id ? { ...item, updatedAt: now } : item) : [fromCandidate(c, now)].concat(list.items);
  return prunePlans({ version: 1, items: next }, now);
}
export function schedulePlan(list: PlanList, c: FeedCandidate | null, planId: string, reminderId: number, dueAt: number, now: number): PlanList {
  if (!Number.isSafeInteger(reminderId) || !Number.isSafeInteger(dueAt) || dueAt <= 0) throw new Error('Recordatorio no válido.');
  const base = c && !list.items.some(item => item.id === c.id) ? savePlan(list, c, now) : list;
  const id = c ? c.id : planId;
  if (!base.items.some(item => item.id === id)) throw new Error('Ese plan ya no está guardado.');
  return prunePlans({ version: 1, items: base.items.map(item => item.id === id ? { ...item, status: 'scheduled', reminderId, dueAt, updatedAt: now } : item) }, now);
}
export function markPlanDone(list: PlanList, id: string, now: number): PlanList {
  if (!list.items.some(item => item.id === id)) throw new Error('Ese plan ya no está guardado.');
  return prunePlans({ version: 1, items: list.items.map(item => item.id === id ? { ...item, status: 'done', updatedAt: now } : item) }, now);
}
export function removePlan(list: PlanList, id: string): PlanList {
  return { version: 1, items: list.items.filter(item => item.id !== id) };
}
// Same content as a card response, so feedback about a plan reaches Numa like any other answer.
export function planProposal(item: PlanItem): FeedbackProposal {
  return { title: item.title, action: item.action, reason: item.reason, source: item.source, expiresAt: item.createdAt + PLAN_KEEP_MS,
    evidenceIds: item.evidenceIds, webDerived: item.webDerived };
}
export function planStatusLabel(item: PlanItem, now: number): string {
  if (item.status === 'done') return 'Hecho';
  if (item.status === 'scheduled') return item.dueAt > now ? 'En recordatorios · ' + shortDue(item.dueAt, now) : 'Recordatorio pasado';
  // A plan without a label is one kept with Me interesa and no reminder.
  return '';
}
function shortDue(at: number, now: number): string {
  const date = new Date(at), today = new Date(now);
  const time = String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  if (date.toDateString() === today.toDateString()) return 'hoy ' + time;
  const tomorrow = new Date(now + 86400000);
  if (date.toDateString() === tomorrow.toDateString()) return 'mañana ' + time;
  const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  return days[date.getDay()] + ' ' + date.getDate() + ' ' + time;
}
// Plans as declarations for the agent: intentions, not proof of completion. Up to 8, newest first.
export interface PlanEvidence { id: string; title: string; action: string; status: string; savedAt: number; dueAt: number; place: string; }
export function planEvidence(list: PlanList): PlanEvidence[] {
  return list.items.slice(0, 8).map((item: PlanItem): PlanEvidence => ({ id: item.id, title: item.title, action: item.action, status: item.status,
    savedAt: item.createdAt, dueAt: item.dueAt, place: item.place ? item.place.name : '' }));
}
