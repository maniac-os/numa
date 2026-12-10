// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { validObservation } from '../context/ContextCapabilities.ts';
import type { MemoryMutation } from './MemoryTools.ts';
import type { MemoryWrite, MemoryOperation } from './EvolvingMemory.ts';
// Pure policy shared by the wearable controllers and synthetic scenarios.
export interface MemoryRecord {
  id: string;
  category: string;
  text: string;
  sourceTurnId: string;
  quote: string;
  createdAt: number;
  approval: string;
  revision: number;
  document?: string;
  embedded?: boolean;
  sourceFields?: string[];
  consentVersion?: number;
  consentAt?: number;
}
export interface MemoryProposal {
  id: string;
  category: string;
  text: string;
  sourceTurnId: string;
  quote: string;
  reviewReason?: string;
  mutation?: MemoryMutation;
}
export interface ConversationTurn { id: string; role: string; text: string; }
export interface ActionProposal { kind: string; text: string; reminderId?: number; }
export interface ConversationReply {
  turnId: string;
  text: string;
  memories: MemoryProposal[];
  action: ActionProposal | null;
}
export interface Observation {
  kind: string;
  value: number;
  source: string;
  observedAt: number;
  simulated: boolean;
  availability?: string; quality?: string; unit?: string;
}
export interface Opportunity {
  id: string;
  text: string;
  reason: string;
  evidenceIds: string[];
  createdAt: number;
  expiresAt: number;
  snoozedUntil: number;
  state: string;
  action: ActionProposal | null;
}
export class AmbientState {
  version: number = 1;
  revision: number = 0;
  learning: boolean = false;
  learningConsentVersion: number = 0;
  learningConsentAt: number = 0;
  sensors: boolean = false;
  proactive: boolean = false;
  records: MemoryRecord[] = [];
  memoryWrites: MemoryWrite[] = [];
  memoryOperations: MemoryOperation[] = [];
  maintenanceFingerprint: string = '';
  maintenanceAttemptedAt: number = 0;
  memoryForgotAt: number = 0;
  memoryRetiredCommitments: string[] = [];
  memoryDraft: string = '';
  memoryManagedDocuments: string[] = [];
  pending: MemoryProposal[] = [];
  turns: ConversationTurn[] = [];
  opportunities: Opportunity[] = [];
}
export function sourceFor(proposal: MemoryProposal, turns: ConversationTurn[]): ConversationTurn | undefined {
  return turns.find((turn: ConversationTurn) => turn.id === proposal.sourceTurnId && turn.role === 'user' &&
    typeof proposal.quote === 'string' && proposal.quote.trim().length > 0 && turn.text.includes(proposal.quote) && proposal.text === proposal.quote);
}
export function chooseLearning(state: AmbientState, allow: boolean, now: number): AmbientState {
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  next.learning = allow; next.learningConsentVersion = 1; next.learningConsentAt = now;
  next.pending = [];
  return next;
}
export function learningReviewReason(state: AmbientState, proposal: MemoryProposal, now: number = Date.now()): string {
  const source = sourceFor(proposal, state.turns);
  if (!source || !state.learning || state.learningConsentVersion !== 1 || !(state.learningConsentAt > 0) || state.learningConsentAt > now) return 'uncertain';
  if (proposal.category === 'sensitive') return 'sensitive';
  if (proposal.reviewReason !== 'none') return ['sensitive', 'contradiction', 'personality'].includes(proposal.reviewReason || '') ? (proposal.reviewReason || 'uncertain') : 'uncertain';
  // The model classifies meaning. These checks additionally catch obvious risky declarations.
  if (/salud|médic|diagnóst|enfermed|medicamento|embaraz|religió|polític|sexual|bancari|tarjeta|domicilio|dirección de mi casa/i.test(source.text)) return 'sensitive';
  if (/ya no|antes .+ ahora|en lugar de|corrig|cambié|he cambiado|deja de|olvida/i.test(source.text)) return 'contradiction';
  if (/tu personalidad|tu estilo|háblame|habla conmigo|responde con|tu forma de hablar/i.test(source.text)) return 'personality';
  if (/[?¿]|quizá|tal vez|supongo|creo que|no sé si/i.test(source.text)) return 'uncertain';
  if (source.text !== proposal.quote && /(?:^|\s)(no|nunca|jamás|ni)(?:\s|$)/i.test(source.text)) return 'uncertain';
  return 'none';
}
export function approveMemory(state: AmbientState, proposal: MemoryProposal, now: number): AmbientState {
  if (!state.learning || !sourceFor(proposal, state.turns) ||
    !['fact', 'goal', 'preference', 'event', 'sensitive', 'context'].includes(proposal.category) ||
    !proposal.id || proposal.text.length > 300 || state.records.length >= 30) throw new Error('Revisa la declaración original antes de recordar.');
  // Credentials are excluded even with approval. Classification uncertainty always reaches review.
  if (/password|contraseñ|api.?key|token|clave secreta|credencial/i.test(proposal.text)) throw new Error('No guardo credenciales.');
  if (state.records.some((record: MemoryRecord) => record.id === proposal.id)) return state;
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  next.revision++;
  next.records.push({ id: proposal.id, category: proposal.category, text: proposal.text,
    sourceTurnId: proposal.sourceTurnId, quote: proposal.quote, createdAt: now, approval: 'approved', revision: next.revision });
  next.pending = next.pending.filter((item: MemoryProposal) => item.id !== proposal.id);
  return next;
}
export function learnFromReply(state: AmbientState, proposals: MemoryProposal[], now: number): AmbientState {
  let next = JSON.parse(JSON.stringify(state)) as AmbientState;
  if (!next.learning) { next.pending = []; return next; }
  for (const proposal of proposals) {
    if (!sourceFor(proposal, next.turns) || !['fact', 'goal', 'preference', 'event', 'sensitive', 'context'].includes(proposal.category) ||
      !proposal.id || proposal.text.length > 300 || /password|contraseñ|api.?key|token|clave secreta|credencial/i.test(proposal.text)) continue;
    if (next.records.some((record: MemoryRecord) => record.id === proposal.id || record.text === proposal.text) ||
      next.pending.some((item: MemoryProposal) => item.id === proposal.id || item.text === proposal.text)) continue;
    const reviewReason = learningReviewReason(next, proposal, now);
    if (reviewReason === 'none' && next.records.length < 30) {
      next = approveMemory(next, proposal, now);
      const record = next.records[next.records.length - 1];
      record.approval = 'initial_consent'; record.consentVersion = next.learningConsentVersion; record.consentAt = next.learningConsentAt;
    } else {
      next.pending = next.pending.concat([{ id: proposal.id, category: proposal.category, text: proposal.text,
        quote: proposal.quote, sourceTurnId: proposal.sourceTurnId, reviewReason }]).slice(-6);
    }
  }
  return next;
}
export function forgetMemory(state: AmbientState, id: string): AmbientState {
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  next.records = next.records.filter((record: MemoryRecord) => record.id !== id);
  // Purge all conversation and derived proposals to prevent reintroduction after deletion.
  next.turns = []; next.pending = []; next.opportunities = []; next.revision++;
  return next;
}
export function contextForModel(observations: Observation[], allowed: boolean, now: number): Observation[] {
  if (!allowed) return [];
  return observations.filter((item: Observation) => validObservation(item, now));
}
export function visibleOpportunity(item: Opportunity, now: number): boolean {
  return item.state === 'open' && item.expiresAt > now && item.snoozedUntil <= now;
}
export function respondOpportunity(item: Opportunity, response: string, now: number): Opportunity {
  if (!visibleOpportunity(item, now) || !['accepted', 'dismissed', 'snoozed'].includes(response)) throw new Error('Esta sugerencia ya no está disponible.');
  return { id: item.id, text: item.text, reason: item.reason, evidenceIds: item.evidenceIds.slice(),
    createdAt: item.createdAt, expiresAt: item.expiresAt, action: item.action,
    state: response === 'snoozed' ? 'open' : response, snoozedUntil: response === 'snoozed' ? now + 3600000 : 0 };
}
