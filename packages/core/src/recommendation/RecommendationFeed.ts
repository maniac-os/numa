// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ExternalReference } from './ExternalContext.ts';
import { validExternalReference } from './ExternalContext.ts';
import type { RecommendationDecision } from './RecommendationEvaluation.ts';
import { RECOMMENDATION_ICONS, recommendationIcon } from './RecommendationIcons.ts';
export interface LocalRecommendationProfile { currentNeed?: string; difficulties?: string[]; }
// Place cited by a model idea, derived by the server from the provider receipt (never model text).
export interface CandidatePlace { name: string; address: string; latitude: number; longitude: number; closesAt?: string; opensAt?: string; fit?: string; }
export function validPlace(value: CandidatePlace): boolean {
  return !!value && typeof value.name === 'string' && !!value.name.trim() && value.name.length <= 120 && typeof value.address === 'string' && value.address.length <= 240 &&
    Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90 && Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180 &&
    (value.closesAt === undefined || typeof value.closesAt === 'string' && /^\d{2}:\d{2}$/.test(value.closesAt)) &&
    (value.opensAt === undefined || typeof value.opensAt === 'string' && /^\d{2}:\d{2}$/.test(value.opensAt)) &&
    (value.fit === undefined || ['ok', 'tight', 'opens_later', 'unknown'].includes(value.fit));
}
// Responses. On a card: accepted (saved to Tus planes), dismissed (No me interesa), corrected,
// reminded (scheduled in Recordatorios) and map_opened (a signal; the card stays). From Tus planes:
// completed and removed. Stored history may also hold snoozed.
export const FEEDBACK_ACTIONS: string[] = ['accepted', 'snoozed', 'dismissed', 'corrected', 'completed', 'reminded', 'map_opened', 'removed'];
export interface FeedCandidate {
  id: string; question: string; actionTitle: string; reason: string; source: string;
  createdAt: number; expiresAt: number; status: string; snoozedUntil: number; correction: string;
  evaluationId?: string; stateKey?: string; memoryRevision?: number; rank?: number; evidenceIds?: string[]; externalReferences?: ExternalReference[];
  // First time the card was actually displayed on the Recomendaciones screen in foreground.
  seenAt?: number;
  // Icon key chosen by the model (RecommendationIcons); local ideas use their own default.
  icon?: string;
  place?: CandidatePlace;
}
// A model proposal the person saw and did not answer before it was replaced or expired.
export interface UnansweredProposal { title: string; action: string; shownAt: number; endedAt: number; ending: string; }
// headline belongs to the model decision that produced headlineEvaluation's cards.
// A model idea shown today (title and venue only): the next evaluations avoid repeating it.
export interface ShownIdea { title: string; place: string; shownAt: number; }
export interface FeedSnapshot { version: number; candidates: FeedCandidate[]; unanswered?: UnansweredProposal[]; headline?: string; headlineEvaluation?: string;
  shownToday?: ShownIdea[]; }
export const SHOWN_TODAY_LIMIT: number = 24;
function validShown(item: ShownIdea): boolean {
  return !!item && typeof item.title === 'string' && !!item.title.trim() && item.title.length <= 160 && typeof item.place === 'string' && item.place.length <= 120 &&
    Number.isSafeInteger(item.shownAt) && item.shownAt > 0;
}
// Today's ideas (local date), newest last, one per title and bounded.
export function shownToday(previous: ShownIdea[] | undefined, added: ShownIdea[], now: number): ShownIdea[] {
  const today = new Date(now).toDateString();
  const all = (previous || []).concat(added).filter(item => new Date(item.shownAt).toDateString() === today);
  const unique = all.filter((item, index) => all.findIndex(other => other.title.trim().toLowerCase() === item.title.trim().toLowerCase()) === index);
  return unique.slice(Math.max(0, unique.length - SHOWN_TODAY_LIMIT));
}
export const UNANSWERED_LIMIT: number = 8;
export const IGNORED_AFTER_MS: number = 600000;
export interface FeedbackProposal { title: string; action: string; reason: string; source: string; expiresAt: number; evidenceIds: string[]; webDerived: boolean; }
export interface RecommendationFeedback { id: string; recommendationId: string; action: string; occurredAt: number; text: string; until: number; timeZone?: string; utcOffset?: number; proposal?: FeedbackProposal; }
export function feedbackProposal(candidate: FeedCandidate): FeedbackProposal {
  return { title: candidate.question, action: candidate.actionTitle, reason: candidate.reason, source: candidate.source, expiresAt: candidate.expiresAt,
    evidenceIds: candidate.evidenceIds || [], webDerived: !!candidate.externalReferences?.some(ref => ref.kind === 'web') };
}
export function validFeedbackProposal(value: FeedbackProposal): boolean {
  return !!value && typeof value.title === 'string' && value.title.length <= 160 && typeof value.action === 'string' && Array.from(value.action).length <= 240 &&
    typeof value.reason === 'string' && value.reason.length <= 600 && ['local', 'personal_local', 'agent', 'received'].includes(value.source) &&
    Number.isSafeInteger(value.expiresAt) && typeof value.webDerived === 'boolean' && Array.isArray(value.evidenceIds) && value.evidenceIds.length <= 6 &&
    value.evidenceIds.every(id => typeof id === 'string' && id.length <= 200);
}
const TWO_HOURS = 7200000;
export const FEED_EXPLICIT_ACTIONS: string[] = FEEDBACK_ACTIONS;
export const FEED_CHANNEL_ACTIONS: string[] = [
  'approved_notification',
  'rejected_notification',
  'curious_notification',
  'opened_notification',
  'ignored_notification',
  'opened_widget',
  'ignored_widget'
];
export const ALL_FEEDBACK_ACTIONS: string[] = FEED_EXPLICIT_ACTIONS.concat(FEED_CHANNEL_ACTIONS);
export function emptyFeed(): FeedSnapshot { return { version: 1, candidates: [] }; }
export function validCandidate(c: FeedCandidate): boolean {
  return !!c && typeof c.id === 'string' && c.id.length > 0 && c.id.length <= 120 &&
    typeof c.question === 'string' && !!c.question.trim() && c.question.length <= 160 &&
    typeof c.actionTitle === 'string' && !!c.actionTitle.trim() && Array.from(c.actionTitle).length <= 240 &&
    typeof c.reason === 'string' && c.reason.length <= 600 && ['local', 'personal_local', 'agent', 'received'].includes(c.source) &&
    Number.isSafeInteger(c.createdAt) && Number.isSafeInteger(c.expiresAt) && c.expiresAt > c.createdAt &&
    ['active', 'accepted', 'dismissed', 'completed', 'snoozed', 'corrected', 'reminded'].includes(c.status) &&
    Number.isSafeInteger(c.snoozedUntil) && c.snoozedUntil >= 0 && typeof c.correction === 'string' && c.correction.length <= 120 &&
    (!c.evidenceIds || Array.isArray(c.evidenceIds) && c.evidenceIds.length <= 6 && c.evidenceIds.every(id => typeof id === 'string' && id.length <= 200)) &&
    (!c.externalReferences || Array.isArray(c.externalReferences) && c.externalReferences.length <= 6 && c.externalReferences.every(ref => validExternalReference(ref, ref.fetchedAt))) &&
    (c.seenAt === undefined || Number.isSafeInteger(c.seenAt) && c.seenAt > 0) && (c.icon === undefined || RECOMMENDATION_ICONS.includes(c.icon)) &&
    (c.place === undefined || validPlace(c.place));
}
function validUnanswered(item: UnansweredProposal): boolean {
  return !!item && typeof item.title === 'string' && item.title.length <= 160 && typeof item.action === 'string' && Array.from(item.action).length <= 240 &&
    Number.isSafeInteger(item.shownAt) && Number.isSafeInteger(item.endedAt) && item.endedAt >= item.shownAt && ['replaced', 'expired'].includes(item.ending);
}
export function parseFeed(raw: string): FeedSnapshot {
  const value = JSON.parse(raw) as FeedSnapshot;
  if (!value || value.version !== 1 || !Array.isArray(value.candidates) || value.candidates.length > 20 ||
    !value.candidates.every(validCandidate) || new Set(value.candidates.map(c => c.id)).size !== value.candidates.length ||
    (value.unanswered !== undefined && (!Array.isArray(value.unanswered) || value.unanswered.length > UNANSWERED_LIMIT || !value.unanswered.every(validUnanswered))) ||
    (value.headline !== undefined && (typeof value.headline !== 'string' || Array.from(value.headline).length > 40)) ||
    (value.headlineEvaluation !== undefined && typeof value.headlineEvaluation !== 'string')) throw new Error('No pude leer tus sugerencias guardadas.');
  // A damaged history of today's ideas only loses that history.
  if (value.shownToday !== undefined && !(Array.isArray(value.shownToday) && value.shownToday.length <= SHOWN_TODAY_LIMIT && value.shownToday.every(validShown))) value.shownToday = [];
  return value;
}
export function refreshLocalFeed(previous: FeedSnapshot, topics: string[], now: number, profile: LocalRecommendationProfile = {}): FeedSnapshot {
  const slot = Math.floor(now / TWO_HOURS) * TWO_HOURS;
  const make = (key: string, question: string, actionTitle: string, reason: string): FeedCandidate => ({
    id: 'local-' + key + '-' + slot, question, actionTitle, reason, source: 'local', createdAt: slot,
    expiresAt: slot + TWO_HOURS, status: 'active', snoozedUntil: 0, correction: ''
  });
  const generated: FeedCandidate[] = [];
  if (profile.currentNeed?.trim()) {
    let hash = 2166136261;
    for (const char of profile.currentNeed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const candidate = make('need-' + (hash >>> 0), '¿Un paso para lo que te importa?', 'Elige un primer paso pequeño para tu objetivo actual.',
      'Declaraste: ' + profile.currentNeed + ' Es una idea local basada en esa necesidad; no presupone tiempo libre.');
    candidate.source = 'personal_local'; generated.push(candidate);
  } else if (profile.difficulties?.includes('start')) generated.push(make('start', '¿Por dónde empezar?', 'Elige un pendiente y define sólo su siguiente paso.', 'Elegiste que te cuesta empezar lo pendiente. Es una idea local opcional.'));
  if (topics.includes('study')) generated.push(make('study', '¿Un paso para tu aprendizaje?', 'Dedicar un momento a aprender', 'Elegiste estudio y aprendizaje en tu perfil. Es una idea local; tú decides si encaja ahora.'));
  if (topics.includes('work')) generated.push(make('work', '¿Avanzamos un pendiente?', 'Elegir un paso de un pendiente', 'Elegiste trabajo en tu perfil. No he comprobado tu disponibilidad; puedes escoger un paso pequeño cuando te venga bien.'));
  generated.push(make('plan', '¿Qué te gustaría hacer hoy?', 'Elegir algo que me gustaría hacer hoy', 'Una idea general para elegir algo que disfrutes. No utiliza ubicación, salud ni clima.'));
  generated.push(make('pause', '¿Un momento para ti?', 'Tomar un momento para mí', 'Una propuesta general para hacer espacio en tu día, si te apetece. No presupone cansancio ni falta de actividad.'));
  generated.push(make('prepare', '¿Preparamos lo que sigue?', 'Preparar un paso para lo que sigue', 'Una idea general para pensar qué podrías dejar preparado. Tú eliges el momento y el contexto.'));
  const kept = previous.candidates.filter(c => (c.expiresAt > now || c.status === 'snoozed' && c.snoozedUntil > now) &&
    (!['local', 'personal_local'].includes(c.source) || generated.slice(0, 3).some(item => item.id === c.id)));
  for (const c of generated.slice(0, 3)) if (!kept.some(old => old.id === c.id)) kept.push(c);
  // Expired model cards seen without an answer move to the weak-feedback history before removal.
  const expired = previous.candidates.filter(item => item.source === 'agent' && item.status === 'active' && !!item.seenAt && item.expiresAt <= now)
    .map((item: FeedCandidate): UnansweredProposal => ({ title: item.question, action: item.actionTitle, shownAt: item.seenAt as number,
      endedAt: Math.max(item.seenAt as number, item.expiresAt), ending: 'expired' }));
  return { version: 1, candidates: kept.slice(-20), unanswered: (previous.unanswered || []).concat(expired).slice(-UNANSWERED_LIMIT),
    headline: previous.headline, headlineEvaluation: previous.headlineEvaluation, shownToday: shownToday(previous.shownToday, [], now) };
}
// includeLocal: the AI limit was reached; local ideas follow the current model cards.
// Carousel page identity: what changes a carousel page (not seenAt or other bookkeeping).
export function carouselKey(c: FeedCandidate): string { return c.id + ':' + c.status + ':' + (c.icon || ''); }
export function sameCarousel(a: FeedCandidate[], b: FeedCandidate[]): boolean {
  return a.length === b.length && a.every((c, i) => carouselKey(c) === carouselKey(b[i]) && c.question === b[i].question);
}
export function visibleCandidates(feed: FeedSnapshot, now: number, includeLocal: boolean = false): FeedCandidate[] {
  // Saved or scheduled ideas move to Tus planes and leave the carousel.
  const shown = feed.candidates.filter(c => !['dismissed', 'completed', 'corrected', 'accepted', 'reminded'].includes(c.status) &&
    (c.status === 'snoozed' ? c.snoozedUntil <= now && c.expiresAt > now : c.expiresAt > now));
  // Local ideas are a fallback: hidden while a current model recommendation exists.
  const agent = shown.some(c => c.source === 'agent');
  return shown.filter(c => includeLocal || !agent || (c.source !== 'local' && c.source !== 'personal_local'))
    .sort((a, b) => Number(b.source === 'agent') - Number(a.source === 'agent') || (a.rank || 0) - (b.rank || 0) ||
      Number(b.source === 'personal_local') - Number(a.source === 'personal_local') || Number(b.source === 'received') - Number(a.source === 'received') || b.createdAt - a.createdAt)
    .slice(0, includeLocal && agent ? 5 : 3);
}
export function decisionFeed(previous: FeedSnapshot, decision: RecommendationDecision, now: number): FeedSnapshot {
  const candidates: FeedCandidate[] = decision.candidates.map((item, rank) => ({ id: decision.evaluationId + ':' + item.id,
    question: item.title, actionTitle: item.action, reason: item.reason, source: 'agent', createdAt: now, expiresAt: item.validUntil,
    status: 'active', snoozedUntil: 0, correction: '', evaluationId: decision.evaluationId, stateKey: decision.stateKey, memoryRevision: decision.memoryRevision,
    rank, evidenceIds: item.evidenceIds, externalReferences: item.externalReferences || [], icon: recommendationIcon(item.icon),
    ...(item.place && validPlace(item.place) ? { place: item.place } : {}) }));
  // Seen model cards leaving without an answer are kept as a short, weak feedback history.
  const retired = previous.candidates.filter(item => item.source === 'agent' && item.status === 'active' && !!item.seenAt)
    .map((item: FeedCandidate): UnansweredProposal => ({ title: item.question, action: item.actionTitle, shownAt: item.seenAt as number,
      endedAt: Math.max(item.seenAt as number, Math.min(now, item.expiresAt)), ending: item.expiresAt <= now ? 'expired' : 'replaced' }));
  return { version: 1, candidates: previous.candidates.filter(item => item.source !== 'agent').concat(candidates).slice(-20),
    unanswered: (previous.unanswered || []).concat(retired).slice(-UNANSWERED_LIMIT),
    headline: decision.status === 'recommend' && decision.headline ? decision.headline : undefined, headlineEvaluation: decision.evaluationId,
    shownToday: shownToday(previous.shownToday, candidates.map((item: FeedCandidate): ShownIdea => ({ title: item.question, place: item.place?.name || '', shownAt: now })), now) };
}
// Marks model cards displayed now; returns the same snapshot when nothing changes (no extra writes).
export function markSeen(feed: FeedSnapshot, visibleIds: string[], now: number): FeedSnapshot {
  if (!feed.candidates.some(item => item.source === 'agent' && !item.seenAt && visibleIds.includes(item.id))) return feed;
  return { version: 1, shownToday: feed.shownToday, unanswered: feed.unanswered, headline: feed.headline, headlineEvaluation: feed.headlineEvaluation, candidates: feed.candidates.map((item: FeedCandidate): FeedCandidate =>
    item.source === 'agent' && !item.seenAt && visibleIds.includes(item.id) ? { ...item, seenAt: now } : item) };
}
// Context for the next evaluation: history plus current cards seen long ago or expired, never answered.
export function ignoredProposals(feed: FeedSnapshot, now: number): UnansweredProposal[] {
  const current = feed.candidates.filter(item => item.source === 'agent' && item.status === 'active' && !!item.seenAt &&
    (item.expiresAt <= now || now - (item.seenAt as number) >= IGNORED_AFTER_MS))
    .map((item: FeedCandidate): UnansweredProposal => ({ title: item.question, action: item.actionTitle, shownAt: item.seenAt as number,
      endedAt: Math.min(now, item.expiresAt), ending: item.expiresAt <= now ? 'expired' : 'still_shown' }));
  return (feed.unanswered || []).concat(current).sort((a, b) => b.shownAt - a.shownAt).slice(0, UNANSWERED_LIMIT);
}
export function receivedCandidate(
  question: string,
  actionTitle: string,
  generatedAt: number,
  now: number,
  reason: string = '',
  idOverride: string = '',
  source: string = 'received',
  icon: string = ''
): FeedCandidate {
  const at = Number.isSafeInteger(generatedAt) && generatedAt > 0 && generatedAt <= now ? generatedAt : now;
  let hash = 2166136261;
  for (const char of question + actionTitle) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const id = idOverride && idOverride.trim().length > 0 && idOverride.trim().length <= 120 ?
    idOverride.trim() : ('received-' + (hash >>> 0) + '-' + at);
  const normalizedSource = source === 'local' && id.startsWith('local-') ? 'local' : 'received';
  const cleanReason = reason && reason.trim().length > 0 ?
    reason.trim().slice(0, 600) :
    (source === 'local' ?
      'Sugerencia local preparada en el reloj.' :
      'Sugerencia recibida desde un widget o aviso.');
  const validBase = at + TWO_HOURS > now ? at : now;
  const result: FeedCandidate = { id, question: question.slice(0, 160), actionTitle: actionTitle.slice(0, 120),
    reason: cleanReason, source: normalizedSource,
    createdAt: at, expiresAt: validBase + TWO_HOURS, status: 'active', snoozedUntil: 0, correction: '' };
  if (icon && icon.trim()) {
    result.icon = RECOMMENDATION_ICONS.includes(icon.trim()) ? icon.trim() : recommendationIcon(icon.trim());
  }
  return result;
}
function normalizeFeedQuestion(value: string): string {
  return (value || '').replace(/[¿?¡!]/g, '').trim().toLowerCase();
}
export function upsertCandidateWithChannelReaction(
  feed: FeedSnapshot,
  candidate: FeedCandidate,
  channelAction: string,
  now: number
): FeedSnapshot {
  const isIgnored = channelAction === 'ignored_notification' || channelAction === 'ignored_widget';
  const isOpened = channelAction === '' || channelAction === 'opened_notification' ||
    channelAction === 'curious_notification' || channelAction === 'opened_widget';
  const normCandidateQ = normalizeFeedQuestion(candidate.question);
  const matches = (c: FeedCandidate): boolean => c.id === candidate.id ||
    (c.question === candidate.question && c.actionTitle === candidate.actionTitle) ||
    (normCandidateQ.length > 0 && normalizeFeedQuestion(c.question) === normCandidateQ);
  const exists = feed.candidates.some(matches);
  if (isIgnored && !exists) {
    return feed;
  }
  const base: FeedCandidate[] = exists ?
    feed.candidates.map(c => !matches(c) ? c : {
      ...c,
      expiresAt: isOpened ? Math.max(c.expiresAt, now + TWO_HOURS) : c.expiresAt,
      icon: c.icon || candidate.icon,
      reason: candidate.reason && !c.reason.includes('No incluye fuentes') ? c.reason : (candidate.reason || c.reason)
    }) :
    feed.candidates.concat([candidate]).slice(-20);
  const updated: FeedCandidate[] = base.map((c: FeedCandidate): FeedCandidate => {
    if (!matches(c) || c.expiresAt <= now) return c;
    if (channelAction === 'approved_notification' && c.status === 'active') {
      return { ...c, status: 'accepted' };
    }
    if (channelAction === 'rejected_notification' && c.status !== 'completed') {
      return { ...c, status: 'dismissed' };
    }
    if (isOpened && c.status === 'dismissed') {
      return { ...c, status: 'active' };
    }
    return c;
  });
  return { version: 1, shownToday: feed.shownToday, unanswered: feed.unanswered, headline: feed.headline, headlineEvaluation: feed.headlineEvaluation, candidates: updated };
}
export function applyFeedback(feed: FeedSnapshot, event: RecommendationFeedback): FeedSnapshot {
  if (!event.id || !Number.isSafeInteger(event.occurredAt) || !FEEDBACK_ACTIONS.includes(event.action) || event.action === 'removed') throw new Error('Respuesta no válida.');
  const target = feed.candidates.find(c => c.id === event.recommendationId);
  if (!target || target.expiresAt <= event.occurredAt) throw new Error('Esta sugerencia ya no está vigente. Actualiza las ideas.');
  if (event.action === 'corrected' && (!event.text.trim() || event.text.trim().length > 120)) throw new Error('Escribe tu corrección, hasta 120 caracteres.');
  if (event.action === 'snoozed' && (!Number.isSafeInteger(event.until) || event.until <= event.occurredAt || event.until > event.occurredAt + 366 * 86400000)) throw new Error('Elige una fecha futura.');
  return { version: 1, shownToday: feed.shownToday, unanswered: feed.unanswered, headline: feed.headline, headlineEvaluation: feed.headlineEvaluation, candidates: feed.candidates.map(c => c.id !== target.id ? c : {
    // Opening the map is a signal of interest: the card keeps its state.
    ...c, status: event.action === 'map_opened' ? c.status : event.action, snoozedUntil: event.action === 'snoozed' ? event.until : c.snoozedUntil,
    // Returning later requires a new evaluation; postponing never extends evidence.
    expiresAt: c.expiresAt,
    correction: event.action === 'corrected' ? event.text.trim() : c.correction,
    actionTitle: c.actionTitle,
    question: c.question
  }) };
}
// The model headline is shown only while a card from that same decision is visible.
export function feedHeadline(feed: FeedSnapshot, now: number): string {
  if (!feed.headline || !feed.headlineEvaluation) return '';
  return visibleCandidates(feed, now).some(item => item.source === 'agent' && item.evaluationId === feed.headlineEvaluation) ? feed.headline : '';
}
