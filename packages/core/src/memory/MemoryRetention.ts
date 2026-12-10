// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { AmbientState } from './Ambient.ts';
import type { MemoryEvidence, MemoryWrite } from './EvolvingMemory.ts';

const DOCUMENTS: string[] = ['SOUL.md', 'USER.md', 'MEMORY.md'];
export function memoryReference(write: MemoryWrite): string {
  return 'memory:' + write.document + ':' + write.revision;
}
// A reference to saved knowledge is not a refreshed sensor reading. Original dates
// and selected source text remain in the local write metadata, outside Markdown.
export function retainedMemoryEvidence(state: AmbientState, now: number): MemoryEvidence[] {
  return DOCUMENTS.map(document => (state.memoryWrites || []).filter(write => write.document === document)
    .slice(-1)[0]).filter(write => !!write && write.writtenAt > 0 && write.writtenAt <= now && write.evidence.length > 0)
    .map(write => ({ id: memoryReference(write), kind: 'memory', origin: 'memory', observedAt: write.writtenAt,
      validUntil: now + 600000, text: JSON.stringify({ document: write.document, revision: write.revision, historical: true,
        basis: write.basis, sourceCount: write.evidence.length,
        sourceKinds: Array.from(new Set(write.evidence.map(item => item.kind))),
        sourceOrigins: Array.from(new Set(write.evidence.map(item => item.origin))),
        sourceFrom: Math.min(...write.evidence.map(item => item.observedAt)),
        sourceTo: Math.max(...write.evidence.map(item => item.observedAt)),
        sourceValidityEndedAt: Math.max(...write.evidence.map(item => item.validUntil)) }) } as MemoryEvidence));
}
export function memoryFoundations(state: AmbientState, evidence: MemoryEvidence[]): MemoryEvidence[] {
  const selected: MemoryEvidence[] = [];
  for (const item of evidence) {
    const write = (state.memoryWrites || []).find(value => memoryReference(value) === item.id);
    const sources = item.kind === 'memory' && write ? write.evidence : [item];
    for (const source of sources) {
      if (!selected.some(value => value.id === source.id)) selected.push(source);
    }
  }
  return selected;
}
export function sourceAfterForgetting(state: AmbientState, item: MemoryEvidence, fingerprint: (text: string) => string, now: number): boolean {
  const floor = state.memoryForgotAt || 0;
  if (!floor) return true;
  if (item.kind === 'commitment') return !(state.memoryRetiredCommitments || []).includes(fingerprint(item.kind + ':' + item.origin + ':' + item.text));
  if (item.kind === 'pattern') return item.observedAt > floor && now - floor >= 14 * 86400000;
  if (item.kind === 'indicator') {
    try { return JSON.parse(item.text).from > floor; } catch (_) { return false; }
  }
  return item.observedAt > floor;
}
