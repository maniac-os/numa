// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaFiles } from '../persona/Persona.ts';
import type { AmbientState, MemoryRecord, MemoryProposal } from './Ambient.ts';
import { learningReviewReason } from './Ambient.ts';
import { documentCapacity, characterCount, USER_CHAR_LIMIT, MEMORY_CHAR_LIMIT } from './MemoryCapacity.ts';

export interface MemoryMutation {
  operation: string; document: string; entryId: string; expectedRevision: number;
  text: string; quote: string; sourceTurnId: string; category: string; reviewReason: string;
}
export interface ToolFunction { name: string; arguments: string; }
export interface AgentToolCall { id: string; type: string; function: ToolFunction; }
export interface AgentMessage { role: string; content: string | null; tool_calls?: AgentToolCall[]; tool_call_id?: string; }
export interface AgentStep { message: AgentMessage; }
interface WriteArguments { document?: string; changes?: WriteDocument[]; }
interface WriteDocument { document: string; }
interface WriteStatus { status: string; }
export function failedMemoryWrites(messages: AgentMessage[]): string[] {
  const pending: string[] = [];
  for (const message of messages) {
    if (message.role !== 'tool') continue;
    const call = messages.filter(value => value.role === 'assistant').flatMap(value => value.tool_calls || [])
      .find(value => value.id === message.tool_call_id && ['memory_update', 'memory_update_batch', 'memory_forget'].includes(value.function.name));
    if (!call) continue;
    try {
      const args = JSON.parse(call.function.arguments) as WriteArguments;
      const documents = args.document ? [args.document] : (args.changes || []).map(value => value.document);
      const receipt = JSON.parse(message.content || '{}') as WriteStatus;
      for (const document of documents) {
        const index = pending.indexOf(document);
        if (['committed', 'unchanged'].includes(receipt.status)) { if (index >= 0) pending.splice(index, 1); }
        else if (index < 0) pending.push(document);
      }
    } catch (_) { if (!pending.includes('unknown')) pending.push('unknown'); }
  }
  return pending;
}
export interface MemoryToolPort {
  state: () => AmbientState; files: () => PersonaFiles;
  commit: (state: AmbientState, purge: boolean, removedText: string) => void;
}
export interface MemoryToolResult { status: string; revision: number; entryId: string; detail: string; files: PersonaFiles; }
const BEGIN = '\n<!-- numa-entries -->\n', END = '\n<!-- /numa-entries -->';
function base(content: string): string {
  const at = content.indexOf(BEGIN), end = content.indexOf(END, at);
  return at >= 0 && end >= at ? content.slice(0, at) + content.slice(end + END.length) : content;
}
export function projectMemory(files: PersonaFiles, records: MemoryRecord[], managed: string[] = []): PersonaFiles {
  const user = managed.includes('USER.md') ? files.userMd : base(files.userMd);
  const memory = managed.includes('MEMORY.md') ? files.memoryMd : base(files.memoryMd);
  const render = (document: string): string => records.filter((record: MemoryRecord) =>
    !managed.includes(document) &&
    (record.document || (['fact', 'preference'].includes(record.category) ? 'USER.md' : 'MEMORY.md')) === document)
    .filter((record: MemoryRecord) => !((record.embedded || record.category === 'context') &&
      (document === 'USER.md' ? user : memory).includes(record.text)))
    .map((record: MemoryRecord) => '<!-- ' + record.id + ' -->\n- ' + record.text.replace(/</g, '&lt;')).join('\n');
  const u = render('USER.md'), m = render('MEMORY.md');
  const next: PersonaFiles = { soulMd: files.soulMd, userMd: user + (u ? BEGIN + u + END : ''), memoryMd: memory + (m ? BEGIN + m + END : '') };
  if ((characterCount(next.userMd) > USER_CHAR_LIMIT && next.userMd !== files.userMd) ||
    (characterCount(next.memoryMd) > MEMORY_CHAR_LIMIT && next.memoryMd !== files.memoryMd)) throw new Error('memory_full');
  return next;
}
export function memoryCapacity(files: PersonaFiles): string {
  return JSON.stringify({ soul: documentCapacity('SOUL.md', files.soulMd), user: documentCapacity('USER.md', files.userMd), memory: documentCapacity('MEMORY.md', files.memoryMd) });
}
export function updateMemory(port: MemoryToolPort, change: MemoryMutation, id: string, now: number, approved: boolean = false): MemoryToolResult {
  const state = port.state();
  const result = (status: string, detail: string): MemoryToolResult => ({ status, detail, revision: port.state().revision, entryId: change.entryId || id, files: port.files() });
  if (!approved && (!state.learning || state.learningConsentVersion !== 1)) return result('denied', 'learning_consent_required');
  if (change.expectedRevision !== state.revision) return result('conflict', 'Read the current revision before proposing a change.');
  if (!['add', 'replace', 'remove'].includes(change.operation) || !['USER.md', 'MEMORY.md'].includes(change.document) ||
    !['fact', 'preference', 'goal', 'event', 'context', 'sensitive'].includes(change.category) ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || typeof change.text !== 'string' || change.text.length > 300 ||
    typeof change.quote !== 'string' || !change.quote.trim() || change.quote.length > 1200 ||
    /password|contraseñ|api.?key|token|clave secreta|credencial/i.test(change.text + ' ' + change.quote)) return result('invalid', 'Invalid or excluded memory.');
  const source = state.turns.find(turn => turn.id === change.sourceTurnId && turn.role === 'user' && turn.text.includes(change.quote));
  if (!source) return result('invalid_source', 'A current user declaration is required.');
  const target = state.records.find(record => record.id === change.entryId);
  if (change.operation !== 'add' && (!target || (target.document || (['fact', 'preference'].includes(target.category) ? 'USER.md' : 'MEMORY.md')) !== change.document)) return result('missing_entry', 'Read a valid entry identifier.');
  if (change.operation !== 'remove' && !change.text.trim()) return result('invalid', 'Empty memory.');
  const proposal: MemoryProposal = { id, text: change.text, quote: change.quote, sourceTurnId: change.sourceTurnId,
    category: change.category, reviewReason: change.reviewReason };
  const reason = change.text !== change.quote ? 'uncertain' : learningReviewReason(state, proposal, now);
  if (!approved && (change.operation !== 'add' || reason !== 'none')) {
    const next = JSON.parse(JSON.stringify(state)) as AmbientState;
    if (!next.pending.some(item => item.id === id)) next.pending = next.pending.concat([{ id, category: change.category,
      text: change.text, quote: change.quote, sourceTurnId: change.sourceTurnId, reviewReason: reason, mutation: change }]).slice(-6);
    port.commit(next, false, '');
    return result('pending_review', 'No memory change has been executed.');
  }
  if (change.operation === 'add' && state.records.some(record => record.id === id || record.text === change.text)) return result('unchanged', 'Already present.');
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  next.revision++;
  if (target) next.records = next.records.filter(record => record.id !== target.id);
  if (change.operation !== 'remove') {
    if (next.records.length >= 30) return result('full', memoryCapacity(port.files()));
    next.records.push({ id: target ? target.id : id, document: change.document, text: change.text, quote: change.quote,
      sourceTurnId: change.sourceTurnId, category: change.category, createdAt: now, revision: next.revision,
      approval: approved ? 'approved' : 'initial_consent', consentVersion: state.learningConsentVersion, consentAt: state.learningConsentAt });
  }
  next.pending = next.pending.filter(item => item.id !== id);
  if (target) { next.turns = []; next.pending = []; next.opportunities = []; }
  try {
    const files = port.files();
    const capacityFiles: PersonaFiles = target ? { soulMd: files.soulMd,
      userMd: files.userMd.split(target.text).join(''), memoryMd: files.memoryMd.split(target.text).join('') } : files;
    projectMemory(capacityFiles, next.records);
    port.commit(next, !!target, target ? target.text : '');
  } catch (error) {
    return result((error as Error).message === 'memory_full' ? 'full' : 'write_failed', memoryCapacity(port.files()));
  }
  return result('committed', 'Persisted on the watch.');
}
