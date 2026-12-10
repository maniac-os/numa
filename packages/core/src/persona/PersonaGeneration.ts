// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaFiles } from './Persona.ts';
import type { PersonaProfileData } from './PersonaPreparation.ts';

export const PERSONA_PROMPT_VERSION: string = 'numa-initial-memory-v8';
export interface PersonaReference { document: string; excerpt: string; sourceIds: string[]; }
export interface PersonaGenerationResult {
  generationId: string; promptVersion: string; answersFingerprint: string; files: PersonaFiles; references: PersonaReference[];
}
export interface PersonaGeneration {
  createdAt?: number; fingerprint?: string; retryAfter?: number;
  id: string; key: string; promptVersion: string; profile: PersonaProfileData;
  status: string; result: PersonaGenerationResult | null; base: PersonaFiles | null;
}
export function removeInitializationSource(files: PersonaFiles, generation: PersonaGeneration | null, sourceId: string): PersonaFiles {
  const next: PersonaFiles = { soulMd: files.soulMd, userMd: files.userMd, memoryMd: files.memoryMd };
  if (!generation || !generation.result) return next;
  for (const ref of generation.result.references) {
    if (!ref.sourceIds.includes(sourceId)) continue;
    if (ref.document === 'SOUL.md') next.soulMd = next.soulMd.split(ref.excerpt).join('');
    if (ref.document === 'USER.md') next.userMd = next.userMd.split(ref.excerpt).join('');
    if (ref.document === 'MEMORY.md') next.memoryMd = next.memoryMd.split(ref.excerpt).join('');
  }
  return next;
}
// A retry may improve the initial text, but cannot replace later edits or learning.
export function mergeInitialization(current: PersonaFiles, base: PersonaFiles, generated: PersonaFiles): PersonaFiles {
  return {
    soulMd: current.soulMd === base.soulMd ? generated.soulMd : current.soulMd,
    userMd: current.userMd === base.userMd ? generated.userMd : current.userMd,
    memoryMd: current.memoryMd === base.memoryMd ? generated.memoryMd : current.memoryMd
  };
}
