// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { AmbientState, MemoryRecord } from './Ambient.ts';
import type { PersonaFiles } from '../persona/Persona.ts';

const DOCUMENTS: string[] = ['SOUL.md', 'USER.md', 'MEMORY.md'];
// A state may record writes without an explicit authority list; both count.
export function managedMemoryDocuments(state: AmbientState): string[] {
  const names = (state.memoryManagedDocuments || []).concat((state.memoryWrites || []).map(write => write.document));
  return DOCUMENTS.filter(document => names.includes(document));
}
export function preserveManagedMemory(current: PersonaFiles, proposed: PersonaFiles, state: AmbientState): PersonaFiles {
  const managed = managedMemoryDocuments(state);
  return { soulMd: managed.includes('SOUL.md') ? current.soulMd : proposed.soulMd,
    userMd: managed.includes('USER.md') ? current.userMd : proposed.userMd,
    memoryMd: managed.includes('MEMORY.md') ? current.memoryMd : proposed.memoryMd };
}
export function recordDocument(record: MemoryRecord): string {
  return record.document || (['fact', 'preference'].includes(record.category) ? 'USER.md' : 'MEMORY.md');
}
