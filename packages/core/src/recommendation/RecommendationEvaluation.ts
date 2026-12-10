// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaFiles } from '../persona/Persona.ts';
import type { MemoryEvidence } from '../memory/EvolvingMemory.ts';
import { validMemoryEvidence, validDocumentMutation, validDocumentBatch } from '../memory/EvolvingMemory.ts';
import { validDocumentText } from '../memory/MemoryCapacity.ts';
import { RECOMMENDATION_ICONS } from './RecommendationIcons.ts';
import { validPlace } from './RecommendationFeed.ts';
import type { CandidatePlace } from './RecommendationFeed.ts';
import type { AgentMessage, AgentToolCall } from '../memory/MemoryTools.ts';
import { EXTERNAL_CLOCK_TOLERANCE_MS, externalTool, validExternalArguments, validExternalReference, validExternalResult } from './ExternalContext.ts';
import type { ExternalReference, ExternalResult } from './ExternalContext.ts';
import type { DayPlanRequest, DayActivity, DayScheduleAdjustment } from '../dayplan/DayPlan.ts';
import { validDayRequest, dayResultProblem, dayRequestV2 } from '../dayplan/DayPlan.ts';

export const EVALUATION_VERSION: string = 'recommendation-evaluation/1';
export const DECISION_VERSION: string = 'recommendation-decision/1';
// Five steps leave room for web_search → places_search (locate the venue) → decision.
export const EVALUATION_INFERENCES: number = 5;
export const EVALUATION_TOOLS: number = 12;
export interface EvaluationLimits { inferences: number; tools: number; messages: number; }
export function evaluationLimits(input: RecommendationEvaluation): EvaluationLimits {
  return dayRequestV2(input.dayPlan) ? { inferences: 8, tools: 24, messages: 32 } : { inferences: EVALUATION_INFERENCES, tools: EVALUATION_TOOLS, messages: 20 };
}
export const EVALUATION_INPUT_BYTES: number = 140000;
// The day plan researches more (8 inferences, 24 tools): place searches, details and web results can
// fill most of the regular input before any correction turn, so it has its own model input budget.
export const DAY_PLAN_INPUT_BYTES: number = 220000;
export const EVALUATION_OUTPUT_TOKENS: number = 4096;
export const EVALUATION_DURATION_MS: number = 600000;
// A shown proposal may outlive its evaluation; cited sources still bound it.
// How long an idea may stay shown. A venue still ends at its closing time.
export const CANDIDATE_VALIDITY_MS: number = 10800000;
export const CANDIDATE_REASON_CHARS: number = 400;
// Momentary sensor evidence informs a decision but does not cap how long its card is shown;
// location, external results and declarations still do.
export function momentaryEvidence(item: MemoryEvidence): boolean {
  return ['observation', 'indicator', 'pattern'].includes(item.kind) && !item.id.startsWith('location:');
}
// Sources that bound how long an idea stays shown. Momentary readings, the approximate location, routes and
// transient web results inform the decision only: the idea keeps showing after them.
export function limitsIdea(source: MemoryEvidence): boolean { return !momentaryEvidence(source) && !source.id.startsWith('location:'); }
export interface IdeaLimitReference { kind: string; retention?: string; }
export function limitsIdeaReference(ref: IdeaLimitReference): boolean { return !['web', 'route'].includes(ref.kind) && ref.retention !== 'transient_evaluation'; }
export interface EvaluationSource { kind: string; status: string; updatedAt: number; }
export interface RecommendationEvaluation {
  version: string; id: string; startedAt: number; expiresAt: number; acceptanceId: string;
  stateKey: string; memoryRevision: number; files: PersonaFiles; timeZone: string;
  evidence: MemoryEvidence[]; sources: EvaluationSource[];
  externalEvidence?: ExternalReference[];
  contextOmissions?: string[];
  dayPlan?: DayPlanRequest;
}
export interface RecommendationCandidate {
  id: string; title: string; action: string; reason: string; evidenceIds: string[];
  validUntil: number; channel: string; icon?: string;
  externalReferences?: ExternalReference[];
  place?: CandidatePlace;
  startAt?: number; endAt?: number;
  setting?: string;
}
export interface RecommendationDecision {
  version: string; evaluationId: string; memoryRevision: number; stateKey: string;
  status: string; reason: string; candidates: RecommendationCandidate[];
  headline?: string;
  dayActivities?: DayActivity[];
  reviewStatus?: string;
  targetDate?: string;
  scheduleAdjustments?: DayScheduleAdjustment[];
}
export interface StepReceipt { providerCalls?: number; }
export interface RecommendationStep { message: AgentMessage; decision?: RecommendationDecision; receipt?: StepReceipt; retry?: boolean; }
interface DayRepair { version: string; reason: string; }
export function dayRepairReason(message: AgentMessage): string {
  if (message?.role !== 'assistant' || message.tool_calls?.length || typeof message.content !== 'string' || message.content.length > 1600) return '';
  try {
    const value = JSON.parse(message.content) as DayRepair;
    return value && Object.keys(value).length === 2 && value.version === 'day-plan-repair/1' &&
      typeof value.reason === 'string' && value.reason.length > 0 && value.reason.length <= 1200 ? value.reason : '';
  } catch (_) { return ''; }
}
interface ResponseContent { action: string; until: number; proposal?: ResponseProposal; }
interface ResponseProposal { title: string; action: string; }
interface ShownTodaySignal { items?: ShownTodayItem[]; }
interface ShownTodayItem { title?: string; place?: string; }
function shownTodayItems(input: RecommendationEvaluation, now: number): ShownTodayItem[] {
  const item = input.evidence.find(value => value.id === 'context:shown-today' && value.validUntil > now);
  if (!item) return [];
  try { const signal = JSON.parse(item.text) as ShownTodaySignal; return Array.isArray(signal.items) ? signal.items : []; } catch (_) { return []; }
}
function shownTodayTitles(input: RecommendationEvaluation, now: number): string[] {
  return shownTodayItems(input, now).filter(item => typeof item.title === 'string').map(item => (item.title as string).trim().normalize('NFC').toLowerCase());
}
export function shownTodayPlaces(input: RecommendationEvaluation, now: number): string[] {
  return shownTodayItems(input, now).filter(item => typeof item.place === 'string' && !!item.place).map(item => (item.place as string).trim().normalize('NFC').toLowerCase());
}
export function recommendationSuppressed(candidate: RecommendationCandidate, input: RecommendationEvaluation, now: number): boolean {
  if (input.dayPlan) return false;
  if (!candidate || typeof candidate.action !== 'string' || typeof candidate.title !== 'string') return false;
  const normalize = (value: string): string => value.trim().normalize('NFC').toLowerCase();
  const same = (proposal: ResponseProposal): boolean => typeof proposal.action === 'string' && normalize(proposal.action) === normalize(candidate.action) ||
    typeof proposal.title === 'string' && normalize(proposal.title) === normalize(candidate.title);
  // An idea already in Tus planes is not proposed again.
  const planned = (text: string): boolean => { try { return same(JSON.parse(text) as ResponseProposal); } catch (_) { return false; } };
  if (input.evidence.some(item => item.kind === 'declaration' && item.id.startsWith('plan:') && item.validUntil > now && planned(item.text))) return true;
  // An idea already shown today, by title. Venues are checked once the place is known.
  if (shownTodayTitles(input, now).includes(normalize(candidate.title))) return true;
  return input.evidence.filter(item => item.kind === 'feedback' && item.validUntil > now).some(item => {
    try {
      const response = JSON.parse(item.text) as ResponseContent;
      return !!response.proposal && (['dismissed', 'completed', 'removed', 'accepted', 'reminded'].includes(response.action) || response.action === 'snoozed' && response.until > now) &&
        same(response.proposal);
    } catch (_) { return false; }
  });
}
export function evaluationId(value: string): boolean { return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value); }
export function evaluationText(value: string, max: number): boolean { return typeof value === 'string' && !!value.trim() && Array.from(value).length <= max; }
// Counts UTF-8 bytes from code points, so every runtime gets the same result without TextEncoder.
export function evaluationBytes(value: string): number {
  let count = 0;
  for (const point of Array.from(value)) {
    const code = point.codePointAt(0) || 0;
    count += code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4;
  }
  return count;
}
const SOURCE_STATUSES: string[] = ['available', 'unsupported', 'permission_denied', 'configuration_required', 'account_required', 'unavailable', 'insufficient_data', 'stale'];
// Name of the first rule an evaluation breaks ('' when valid). Rule names only, never content,
// so a rejection can be diagnosed without logging personal data.
// The server judges the watch's own start time with the same 5-minute clock tolerance used by
// its other routes (domain clock()); the watch validates its own evaluation with no tolerance.
export const CLOCK_TOLERANCE_MS: number = EXTERNAL_CLOCK_TOLERANCE_MS;
export function evaluationProblem(value: RecommendationEvaluation, now: number, clockToleranceMs: number = 0): string {
  if (!value || value.version !== EVALUATION_VERSION || !evaluationId(value.id)) return 'identity';
  if (!evaluationText(value.acceptanceId, 100) || !evaluationText(value.stateKey, 100) || !Number.isSafeInteger(value.memoryRevision) || value.memoryRevision < 0) return 'scope';
  if (!Number.isSafeInteger(value.startedAt) || value.startedAt <= 0 || value.startedAt > now + clockToleranceMs) return 'started_at';
  if (!Number.isSafeInteger(value.expiresAt) || value.expiresAt <= now || value.expiresAt > value.startedAt + EVALUATION_DURATION_MS) return 'expires_at';
  if (!value.files || !validDocumentText('SOUL.md', value.files.soulMd, true)) return 'soul_document';
  if (!validDocumentText('USER.md', value.files.userMd, true)) return 'user_document';
  if (!validDocumentText('MEMORY.md', value.files.memoryMd, true)) return 'memory_document';
  if (!evaluationText(value.timeZone, 80)) return 'time_zone';
  if (!Array.isArray(value.evidence) || value.evidence.length > 32) return 'evidence_count';
  const invalid = value.evidence.find(item => !validMemoryEvidence(item, value.startedAt));
  if (invalid) return 'evidence_item:' + (invalid && typeof invalid.kind === 'string' ? invalid.kind : 'unknown') + ':' +
    (invalid && typeof invalid.id === 'string' ? invalid.id.split(':')[0] : 'unknown');
  if (new Set(value.evidence.map(item => item.id)).size !== value.evidence.length) return 'evidence_duplicate';
  if (!Array.isArray(value.sources) || value.sources.length > 16) return 'source_count';
  if (!value.sources.every(item => item && evaluationText(item.kind, 60) && SOURCE_STATUSES.includes(item.status) &&
    Number.isSafeInteger(item.updatedAt) && item.updatedAt >= 0 && item.updatedAt <= now)) return 'source_item';
  try { new Intl.DateTimeFormat('en', { timeZone: value.timeZone }); } catch (_) { return 'time_zone'; }
  if (value.contextOmissions && !(Array.isArray(value.contextOmissions) && value.contextOmissions.length <= 128 &&
    value.contextOmissions.every(id => evaluationText(id, 200)))) return 'context_omissions';
  if (value.externalEvidence && !(Array.isArray(value.externalEvidence) && value.externalEvidence.length <= (dayRequestV2(value.dayPlan) ? 96 : 32) &&
    value.externalEvidence.every(ref => validExternalReference(ref, now)))) return 'external_evidence';
  if (value.dayPlan !== undefined && !validDayRequest(value.dayPlan, now)) return 'day_request';
  if (evaluationBytes(JSON.stringify(value)) > EVALUATION_INPUT_BYTES) return 'size';
  return '';
}
export function validEvaluation(value: RecommendationEvaluation, now: number, clockToleranceMs: number = 0): boolean {
  return evaluationProblem(value, now, clockToleranceMs) === '';
}
export function evaluationReferenceIds(value: RecommendationEvaluation, now: number): string[] {
  return ['document:SOUL.md', 'document:USER.md', 'document:MEMORY.md'].concat(
    value.evidence.filter(item => item.validUntil > now && !item.id.startsWith('context:')).map(item => item.id), (value.externalEvidence || []).filter(ref => ref.validUntil > now).map(ref => ref.id));
}
// First rule a candidate breaks ('' when valid). Rule names only, never content.
export function candidateProblem(item: RecommendationCandidate, input: RecommendationEvaluation, now: number, known: string[]): string {
  if (!item || !(input.dayPlan ? typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(item.id) : evaluationId(item.id))) return 'candidate_id';
  if (recommendationSuppressed(item, input, now)) return 'candidate_suppressed';
  if (!evaluationText(item.title, 80)) return 'candidate_title';
  if (!evaluationText(item.action, 240)) return 'candidate_action';
  // The reason is the «Ver más» detail under the action: room for one or two useful sentences.
  if (!evaluationText(item.reason, CANDIDATE_REASON_CHARS)) return 'candidate_reason';
  if (!['app', 'widget', 'notification'].includes(item.channel)) return 'candidate_channel';
  if (item.icon !== undefined && !RECOMMENDATION_ICONS.includes(item.icon)) return 'candidate_icon';
  if (item.place !== undefined && !validPlace(item.place)) return 'candidate_place';
  if (!Number.isSafeInteger(item.validUntil) || item.validUntil <= now ||
    item.validUntil > Math.min(input.startedAt + CANDIDATE_VALIDITY_MS, now + CANDIDATE_VALIDITY_MS)) return 'candidate_valid_until';
  if (!Array.isArray(item.evidenceIds) || !item.evidenceIds.length || item.evidenceIds.length > 6 ||
    new Set(item.evidenceIds).size !== item.evidenceIds.length) return 'candidate_evidence_count';
  if (!item.evidenceIds.every(id => known.includes(id))) return 'candidate_evidence_unknown';
  const outlives = item.evidenceIds.some(id => {
    const source = input.evidence.find(source => source.id === id);
    const external = (input.externalEvidence || []).find(source => source.id === id);
    return !!source && limitsIdea(source) && item.validUntil > source.validUntil || !!external && limitsIdeaReference(external) && item.validUntil > external.validUntil;
  });
  return outlives ? 'candidate_outlives_source' : '';
}
export function decisionProblem(value: RecommendationDecision, input: RecommendationEvaluation, revision: number, now: number): string {
  if (!value || value.version !== DECISION_VERSION || value.evaluationId !== input.id || value.stateKey !== input.stateKey) return 'identity';
  if (value.memoryRevision !== revision) return 'revision';
  if (input.expiresAt <= now) return 'expired';
  if (!['recommend', 'no_opportunity'].includes(value.status)) return 'status';
  if (!evaluationText(value.reason, 600)) return 'reason';
  if (!Array.isArray(value.candidates) || value.candidates.length > (input.dayPlan ? 4 : 3)) return 'candidate_count';
  if (value.headline !== undefined && (typeof value.headline !== 'string' || Array.from(value.headline).length > 40 || /[\r\n]/.test(value.headline))) return 'headline';
  if (value.status === 'recommend' ? value.candidates.length === 0 && !(input.dayPlan && value.dayActivities?.length) : value.candidates.length !== 0) return 'status_candidates';
  if (new Set(value.candidates.map(item => item?.id)).size !== value.candidates.length) return 'candidate_duplicate';
  const known = evaluationReferenceIds(input, now);
  for (const item of value.candidates) { const problem = candidateProblem(item, input, now, known); if (problem) return problem; }
  if (input.dayPlan && value.status === 'recommend') {
    if (!['compatible', 'conflict', 'unknown'].includes(value.reviewStatus || '')) return 'day_review';
    if (!Array.isArray(value.dayActivities)) return 'day_result';
    if (dayRequestV2(input.dayPlan) && typeof value.targetDate !== 'string') return 'day_date';
    const problem = dayResultProblem(input.dayPlan, value.dayActivities, now, value.targetDate); if (problem) return problem;
  }
  return '';
}
export function validDecision(value: RecommendationDecision, input: RecommendationEvaluation, revision: number, now: number): boolean {
  return decisionProblem(value, input, revision, now) === '';
}
export function validEvaluationCall(call: AgentToolCall): boolean {
  if (!call || !evaluationId(call.id) || call.type !== 'function' || typeof call.function?.arguments !== 'string' ||
    evaluationBytes(call.function.arguments) > 100000) return false;
  try {
    const args = JSON.parse(call.function.arguments) as EvaluationReadArguments;
    if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
    if (externalTool(call.function.name)) return validExternalArguments(call.function.name, JSON.parse(call.function.arguments));
    if (call.function.name === 'memory_update') return validDocumentMutation(JSON.parse(call.function.arguments));
    if (call.function.name === 'memory_update_batch') return validDocumentBatch(JSON.parse(call.function.arguments));
    if (['memory_read', 'reminders_list'].includes(call.function.name)) return Object.keys(args).length === 0;
    return call.function.name === 'context_read' && Object.keys(args).every(key => key === 'evidenceIds') &&
      Array.isArray(args.evidenceIds) && args.evidenceIds.length > 0 && args.evidenceIds.length <= 6 &&
      new Set(args.evidenceIds).size === args.evidenceIds.length && args.evidenceIds.every(id => evaluationText(id, 200));
  } catch (_) { return false; }
}
export interface EvaluationReadArguments { evidenceIds: string[]; }
export interface EvaluationToolReceipt { status: string; revision?: number; }
export interface EvaluationPort {
  now(): number; authorized(): boolean; stateKey(): string; memoryRevision(): number;
  step(input: RecommendationEvaluation, messages: AgentMessage[], step: number, remainingInferences?: number): Promise<RecommendationStep>;
  execute(call: AgentToolCall): Promise<string>; cancel(): void;
}
// reason: the exact check that ended the loop (a short code, never model text), for diagnosis.
export interface EvaluationOutcome { status: string; decision: RecommendationDecision | null; inferences: number; tools: number; error?: string; reason?: string; }
// One bounded loop. No autonomous scheduling, feed mutation or second memory writer.
export class RecommendationEvaluator {
  private epoch: number = 0;
  // Which condition made the evaluation stale (navigation, consent, expiry, context or memory change).
  private staleReason(epoch: number, input: RecommendationEvaluation, port: EvaluationPort, revision: number): string {
    if (epoch !== this.epoch) return 'stale:cancelled';
    if (!port.authorized()) return 'stale:not_authorized';
    if (input.expiresAt <= port.now()) return 'stale:expired';
    if (input.stateKey !== port.stateKey()) return 'stale:context_changed';
    if (revision !== port.memoryRevision()) return 'stale:memory_changed';
    return 'stale';
  }
  private active: boolean = false;
  cancel(port: EvaluationPort): void { this.epoch++; port.cancel(); }
  async evaluate(input: RecommendationEvaluation, port: EvaluationPort): Promise<EvaluationOutcome> {
    const result: EvaluationOutcome = { status: 'invalid_input', decision: null, inferences: 0, tools: 0 };
    if (this.active) { result.status = 'busy'; return result; }
    if (!validEvaluation(input, port.now())) { result.reason = 'evaluation_input'; return result; }
    this.active = true;
    const epoch = this.epoch, messages: AgentMessage[] = [], ids: string[] = [];
    let revision = input.memoryRevision;
    const current = (): boolean => epoch === this.epoch && port.authorized() && input.expiresAt > port.now() &&
      input.stateKey === port.stateKey() && revision === port.memoryRevision();
    try {
      const limits = evaluationLimits(input);
      for (let step = 0; step < limits.inferences; step++) {
        if (!current()) { result.status = 'invalidated'; result.reason = this.staleReason(epoch, input, port, revision); return result; }
        if (input.dayPlan && result.inferences >= limits.inferences) { result.status = 'limit_reached'; return result; }
        const remaining = limits.inferences - result.inferences;
        result.inferences++;
        const response = await port.step(input, messages, step, input.dayPlan ? remaining : undefined);
        if (input.dayPlan && response.receipt?.providerCalls === 2) result.inferences++;
        result.status = 'invalid_response';
        if (!current()) { result.status = 'invalidated'; return result; }
        if (response.retry) {
          if (!dayRequestV2(input.dayPlan) || response.receipt?.providerCalls !== 2 || !dayRepairReason(response.message) || result.inferences >= limits.inferences) { result.reason = 'retry_not_allowed'; return result; }
          messages.push(response.message); continue;
        }
        const calls = response.message?.tool_calls;
        if (!calls?.length) {
          if (!response.decision) { result.reason = 'no_decision'; return result; }
          const problem = decisionProblem(response.decision, input, revision, port.now());
          if (problem) { result.reason = 'decision:' + problem; return result; }
          result.status = 'validated'; result.decision = response.decision; return result;
        }
        if (step === limits.inferences - 1 || result.tools + calls.length > limits.tools ||
          !calls.every(call => validEvaluationCall(call) && !ids.includes(call.id)) || new Set(calls.map(call => call.id)).size !== calls.length) {
          result.reason = step === limits.inferences - 1 ? 'tools_on_last_step' : result.tools + calls.length > limits.tools ? 'tool_budget' : 'tool_call_invalid'; return result;
        }
        for (const call of calls) {
          if (call.function.name === 'route_estimate' && !dayRequestV2(input.dayPlan)) { result.reason = 'tool_not_offered:route_estimate'; return result; }
          if (dayRequestV2(input.dayPlan) && call.function.name.startsWith('memory_update')) { result.reason = 'tool_not_offered:memory_update'; return result; }
          if (input.dayPlan?.operation === 'verify' && (call.function.name.startsWith('memory_update') || call.function.name === 'weather_current')) return result;
          const args = JSON.parse(call.function.arguments) as EvaluationReadArguments;
          if (call.function.name === 'context_read' && !args.evidenceIds.every(id => input.evidence.some(source => source.id === id))) { result.reason = 'context_read_unknown_id'; return result; }
        }
        messages.push(response.message);
        for (const call of calls) {
          if (!current()) { result.status = 'invalidated'; return result; }
          ids.push(call.id); result.tools++;
          const content = await port.execute(call);
          if (externalTool(call.function.name)) {
            const external = JSON.parse(content) as ExternalResult;
            if (!validExternalResult(external, call.id, port.now())) { result.reason = 'external_result:' + call.function.name + ':' + String(external?.status); return result; }
            input.externalEvidence = (input.externalEvidence || []).concat(external.references);
          }
          const receipt = JSON.parse(content) as EvaluationToolReceipt;
          if (['memory_update', 'memory_update_batch'].includes(call.function.name) && receipt.status === 'committed' &&
            receipt.revision === revision + 1 && port.memoryRevision() === receipt.revision) revision = receipt.revision;
          messages.push({ role: 'tool', tool_call_id: call.id, content });
          if (!current()) { result.status = 'invalidated'; return result; }
        }
      }
      result.status = 'limit_reached'; return result;
    } catch (error) {
      result.status = current() ? 'failed' : 'invalidated';
      result.reason = current() ? 'exception' : this.staleReason(epoch, input, port, revision);
      if (error instanceof Error) result.error = error.message.slice(0, 160);
      return result;
    }
    finally { this.active = false; }
  }
}
