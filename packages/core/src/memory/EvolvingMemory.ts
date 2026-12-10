// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaFiles } from '../persona/Persona.ts';
import type { AmbientState } from './Ambient.ts';
import { validDocumentText, documentCapacity } from './MemoryCapacity.ts';
import type { DocumentCapacity } from './MemoryCapacity.ts';
import { managedMemoryDocuments } from './MemoryAuthority.ts';
import { retainedMemoryEvidence, memoryFoundations, memoryReference } from './MemoryRetention.ts';
import { ANSWER_FIELDS } from './InitializationEntries.ts';

// Evidence comes from the local repositories, never from arguments invented by the model.
export interface MemoryEvidence {
  id: string; kind: string; origin: string; observedAt: number; validUntil: number;
  text: string;
}
export interface DocumentEdit {
  document: string; text: string;
  evidenceIds: string[]; basis: string;
}
export interface DocumentMutation extends DocumentEdit { operation: string; expectedRevision: number; }
export interface DocumentBatchMutation { operation: string; expectedRevision: number; changes: DocumentEdit[]; }
export interface MemoryForgetOptions { requestEvidenceId: string; profileFields: string[]; }
export interface DocumentForgetMutation extends DocumentBatchMutation { requestEvidenceId: string; profileFields: string[]; }
export interface MemoryOperation { id: string; fingerprint: string; revision: number; documents: string[]; }
export interface MemoryWrite {
  id: string; document: string; revision: number; writtenAt: number; basis: string; evidence: MemoryEvidence[];
}
export interface DocumentMemoryPort {
  authorized: () => boolean; state: () => AmbientState; files: () => PersonaFiles;
  evidence: () => MemoryEvidence[];
  fingerprint: (value: string) => string;
  commit: (files: PersonaFiles, state: AmbientState, forget?: MemoryForgetOptions) => void;
}
export interface DocumentReceipt {
  status: string; detail: string; revision: number; document: string;
  capacity?: DocumentCapacity;
  documents?: string[]; replayed?: boolean; currentRevision?: number;
}
export function validMemoryEvidence(item: MemoryEvidence, now: number): boolean {
  return !!item && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 200 &&
    ['declaration', 'commitment', 'feedback', 'observation', 'indicator', 'pattern', 'memory'].includes(item.kind) &&
    ['user', 'device', 'emulator', 'memory'].includes(item.origin) &&
    ((item.kind === 'memory') === (item.origin === 'memory')) &&
    (['declaration', 'commitment', 'feedback'].includes(item.kind) === (item.origin === 'user')) &&
    Number.isSafeInteger(item.observedAt) && item.observedAt >= 0 && item.observedAt <= now &&
    (item.kind === 'declaration' || item.observedAt > 0) &&
    Number.isSafeInteger(item.validUntil) && item.validUntil > now &&
    typeof item.text === 'string' && item.text.trim().length > 0 && item.text.length <= 1200;
}
export function validDocumentMutation(change: DocumentMutation): boolean {
  return !!change && change.operation === 'write_document' && ['SOUL.md', 'USER.md', 'MEMORY.md'].includes(change.document) &&
    Number.isSafeInteger(change.expectedRevision) && change.expectedRevision >= 0 &&
    typeof change.text === 'string' && !!change.text.trim() &&
    !/password|contraseñ|api.?key|clave secreta|credencial/i.test(change.text) &&
    !Object.keys(change).some(key => !['operation', 'document', 'expectedRevision', 'text', 'evidenceIds', 'basis'].includes(key)) &&
    ['explicit', 'observation', 'hypothesis', 'memory'].includes(change.basis) && Array.isArray(change.evidenceIds) &&
    change.evidenceIds.length >= 1 && change.evidenceIds.length <= 6 &&
    change.evidenceIds.every(value => typeof value === 'string' && value.length > 0 && value.length <= 200) &&
    new Set(change.evidenceIds).size === change.evidenceIds.length;
}
export function validDocumentBatch(change: DocumentBatchMutation): boolean {
  return !!change && change.operation === 'write_documents' && Number.isSafeInteger(change.expectedRevision) && change.expectedRevision >= 0 &&
    Object.keys(change).every(key => ['operation', 'expectedRevision', 'changes'].includes(key)) && Array.isArray(change.changes) &&
    change.changes.length > 0 && change.changes.length <= 3 && new Set(change.changes.map(item => item?.document)).size === change.changes.length &&
    change.changes.every(item => !!item && Object.keys(item).every(key => ['document', 'text', 'evidenceIds', 'basis'].includes(key)) &&
      validDocumentMutation({ operation: 'write_document', expectedRevision: change.expectedRevision, document: item.document,
        text: item.text, evidenceIds: item.evidenceIds, basis: item.basis }));
}
export function boundedMemoryEvidence(values: MemoryEvidence[], now: number, maxCharacters: number = 6000): MemoryEvidence[] {
  const result: MemoryEvidence[] = [];
  let size = 2;
  for (const item of values) {
    if (!validMemoryEvidence(item, now) || values.filter(value => value.id === item.id).length !== 1) continue;
    const length = JSON.stringify(item).length + 1;
    if (result.length >= 32 || size + length > maxCharacters) continue;
    result.push(item); size += length;
  }
  return result;
}
export function writeMemoryDocument(port: DocumentMemoryPort, change: DocumentMutation, id: string, now: number): DocumentReceipt {
  if (!validDocumentMutation(change)) return { status: port.authorized() ? 'failed' : 'denied', detail: 'invalid_mutation',
    revision: port.state().revision, document: change ? change.document : '' };
  return writeMemoryDocuments(port, { operation: 'write_documents', expectedRevision: change.expectedRevision,
    changes: [{ document: change.document, text: change.text, evidenceIds: change.evidenceIds, basis: change.basis }] }, id, now);
}
export function validDocumentForget(change: DocumentForgetMutation): boolean {
  return !!change && change.operation === 'forget_documents' &&
    Object.keys(change).every(key => ['operation', 'expectedRevision', 'changes', 'requestEvidenceId', 'profileFields'].includes(key)) &&
    typeof change.requestEvidenceId === 'string' && Array.isArray(change.profileFields) && change.profileFields.length <= ANSWER_FIELDS.length &&
    new Set(change.profileFields).size === change.profileFields.length && change.profileFields.every(field => ANSWER_FIELDS.includes(field)) &&
    Array.isArray(change.changes) && change.changes.length === 3 && change.changes.every(edit => edit.basis === 'explicit' &&
      Array.isArray(edit.evidenceIds) && edit.evidenceIds.includes(change.requestEvidenceId)) &&
    validDocumentBatch({ operation: 'write_documents', expectedRevision: change.expectedRevision, changes: change.changes });
}
export function forgetMemoryDocuments(port: DocumentMemoryPort, change: DocumentForgetMutation, id: string, now: number): DocumentReceipt {
  if (!validDocumentForget(change)) return { status: 'denied', detail: 'invalid_forget_request', document: '', revision: port.state().revision };
  return writeMemoryDocuments(port, { operation: 'write_documents', expectedRevision: change.expectedRevision, changes: change.changes }, id, now,
    { requestEvidenceId: change.requestEvidenceId, profileFields: change.profileFields });
}
export function writeMemoryDocuments(port: DocumentMemoryPort, change: DocumentBatchMutation, id: string, now: number, forget?: MemoryForgetOptions): DocumentReceipt {
  let documents = change && Array.isArray(change.changes) ? change.changes.filter(item => !!item).map(item => item.document) : [];
  const result = (status: string, detail: string): DocumentReceipt => ({ status, detail, revision: port.state().revision,
    document: documents.length === 1 ? documents[0] : '', documents });
  if (!port.authorized()) return result('denied', 'current_memory_terms_required');
  if (!Number.isSafeInteger(now) || now <= 0 || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !validDocumentBatch(change)) return result('failed', 'invalid_mutation');
  let fingerprint = '';
  try {
    const ordered = ['SOUL.md', 'USER.md', 'MEMORY.md'].map(document => change.changes.find(item => item.document === document))
      .filter(item => !!item).map(item => ({ document: item!.document, text: item!.text, basis: item!.basis, evidenceIds: item!.evidenceIds.slice().sort() }));
    fingerprint = port.fingerprint(JSON.stringify({ expectedRevision: change.expectedRevision, changes: ordered,
      ...(forget ? { forget } : {}) }));
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) return result('failed', 'invalid_fingerprint');
  } catch (_) { return result('failed', 'fingerprint_failed'); }
  const previous = (port.state().memoryOperations || []).find(item => item.id === id);
  if (previous) {
    if (previous.fingerprint !== fingerprint) return result('conflict', 'operation_id_reused');
    documents = previous.documents;
    const receipt = result('committed', 'already_persisted'); receipt.revision = previous.revision;
    receipt.currentRevision = port.state().revision; receipt.replayed = true; return receipt;
  }
  if (change.expectedRevision !== port.state().revision) return result('conflict', 'read_current_revision');
  const last = port.state().turns.slice(-1)[0];
  if (forget && (!last || last.role !== 'user' || 'turn:' + last.id !== forget.requestEvidenceId)) return result('denied', 'current_user_request_required');
  const catalog = port.evidence();
  const files: PersonaFiles = { soulMd: port.files().soulMd, userMd: port.files().userMd, memoryMd: port.files().memoryMd };
  const next = JSON.parse(JSON.stringify(port.state())) as AmbientState;
  next.revision++;
  const changedDocuments: string[] = [];
  for (const edit of change.changes) {
    if (!validDocumentText(edit.document, edit.text)) {
      const failure = result('failed', 'document_capacity'); failure.capacity = documentCapacity(edit.document, edit.text); return failure;
    }
    if (catalog.some(item => item.id === edit.text.trim())) return result('failed', 'document_is_source_identifier');
    const evidence: MemoryEvidence[] = [];
    for (const reference of edit.evidenceIds) {
      const matches = catalog.filter(item => item.id === reference);
      if (matches.length !== 1 || !validMemoryEvidence(matches[0], now)) return result('denied', 'invalid_or_unavailable_source');
      evidence.push(matches[0]);
    }
    if (edit.basis === 'explicit' && evidence.some(item => !['declaration', 'commitment', 'feedback'].includes(item.kind))) return result('denied', 'observation_is_not_a_declaration');
    if (edit.basis === 'observation' && evidence.some(item => item.kind === 'pattern')) return result('denied', 'pattern_requires_qualified_hypothesis');
    if (edit.basis === 'memory' && !evidence.every(item => item.kind === 'memory')) return result('denied', 'memory_basis_requires_memory_sources_use_explicit_for_commitment');
    if (edit.basis !== 'memory' && evidence.some(item => item.kind === 'memory')) return result('denied', 'historical_source_requires_memory_basis');
    const history = retainedMemoryEvidence(port.state(), now);
    if (evidence.some(item => item.kind === 'memory' && !history.some(value => value.id === item.id && value.text === item.text)))
      return result('denied', 'invalid_historical_reference');
    const foundation = memoryFoundations(port.state(), evidence);
    if (foundation.length > 18) return result('denied', 'foundation_capacity');
    const previousWrites = (port.state().memoryWrites || []).filter(write => evidence.some(item => item.id === memoryReference(write)));
    const basis = edit.basis !== 'memory' ? edit.basis : previousWrites.some(write => write.basis === 'hypothesis') ? 'hypothesis' :
      previousWrites.some(write => write.basis === 'observation') ? 'observation' : 'explicit';
    const priorText = edit.document === 'SOUL.md' ? files.soulMd : edit.document === 'USER.md' ? files.userMd : files.memoryMd;
    if (priorText === edit.text) continue;
    changedDocuments.push(edit.document);
    if (edit.document === 'SOUL.md') files.soulMd = edit.text;
    if (edit.document === 'USER.md') files.userMd = edit.text;
    if (edit.document === 'MEMORY.md') files.memoryMd = edit.text;
    next.memoryWrites = (next.memoryWrites || []).filter(item => item.document !== edit.document).concat([{ id, document: edit.document,
      revision: next.revision, writtenAt: now, basis, evidence: JSON.parse(JSON.stringify(foundation)) as MemoryEvidence[] }]);
  }
  if (!forget && files.soulMd === port.files().soulMd && files.userMd === port.files().userMd && files.memoryMd === port.files().memoryMd) return result('unchanged', 'no_document_changes');
  if (forget) {
    next.memoryForgotAt = now;
    next.memoryRetiredCommitments = Array.from(new Set((next.memoryRetiredCommitments || []).concat(catalog.filter(item => item.kind === 'commitment')
      .map(item => port.fingerprint(item.kind + ':' + item.origin + ':' + item.text)))));
    if (next.memoryRetiredCommitments.length > 200) return result('denied', 'retired_source_capacity');
    next.memoryWrites = []; next.records = []; next.turns = []; next.pending = []; next.opportunities = []; next.memoryDraft = '';
    next.memoryOperations = []; next.maintenanceFingerprint = ''; next.maintenanceAttemptedAt = now;
    changedDocuments.splice(0, changedDocuments.length, 'SOUL.md', 'USER.md', 'MEMORY.md');
  }
  documents = changedDocuments;
  next.memoryManagedDocuments = Array.from(new Set(managedMemoryDocuments(port.state()).concat(documents)));
  next.records = next.records.filter(record => !documents.includes(record.document ||
      (['fact', 'preference'].includes(record.category) ? 'USER.md' : 'MEMORY.md')));
  next.memoryOperations = (next.memoryOperations || []).concat([{ id, fingerprint, revision: next.revision, documents }]).slice(-20);
  try {
    if (!port.authorized()) return result('denied', 'authorization_changed');
    if (port.state().revision !== change.expectedRevision) return result('conflict', 'revision_changed');
    port.commit(files, next, forget);
    const stored = port.files();
    if (port.state().revision !== next.revision || stored.soulMd !== files.soulMd || stored.userMd !== files.userMd ||
      stored.memoryMd !== files.memoryMd || !port.state().memoryOperations?.some(operation => operation.id === id && operation.fingerprint === fingerprint))
      return result('failed', 'persistence_not_confirmed');
  } catch (error) { return result((error as Error).message === 'memory_revision_conflict' ? 'conflict' : 'failed', 'write_failed'); }
  return result('committed', 'persisted_on_watch');
}
