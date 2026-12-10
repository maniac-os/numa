// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { AmbientState, MemoryRecord } from './Ambient.ts';
import type { PersonaGeneration } from '../persona/PersonaGeneration.ts';
import type { PersonaProfileData } from '../persona/PersonaPreparation.ts';
import type { PersonaFiles } from '../persona/Persona.ts';
import { managedMemoryDocuments } from './MemoryAuthority.ts';

export const ANSWER_FIELDS: string[] = ['nickname', 'context', 'reminderTopics', 'reminderDetails', 'currentNeed', 'difficulties', 'dayRhythm', 'suggestionWindows', 'tones', 'customTone'];

export function answerValue(profile: PersonaProfileData, field: string): string {
  if (field === 'nickname') return profile.nickname;
  if (field === 'context') return profile.context;
  if (field === 'reminderTopics') return (profile.reminderTopics || []).join(', ');
  if (field === 'reminderDetails') return profile.reminderDetails;
  if (field === 'currentNeed') return profile.currentNeed || '';
  if (field === 'difficulties') return (profile.difficulties || []).join(', ');
  if (field === 'dayRhythm') return profile.dayRhythm || '';
  if (field === 'suggestionWindows') return (profile.suggestionWindows || []).join(', ');
  if (field === 'tones') return (profile.tones || []).join(', ');
  if (field === 'customTone') return profile.customTone;
  return '';
}
// The prose stays in Markdown. Records identify its exact excerpts and retain approved sources.
export function initializationEntries(state: AmbientState, generation: PersonaGeneration, now: number, files: PersonaFiles): AmbientState {
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  if (!generation.result) return next;
  generation.result.references.forEach((ref, index: number) => {
    if (managedMemoryDocuments(state).includes(ref.document)) return;
    if (ref.document === 'SOUL.md') return;
    if (!(ref.document === 'USER.md' ? files.userMd : files.memoryMd).includes(ref.excerpt)) return;
    const quote = ref.sourceIds.map((field: string) => field + ': ' + answerValue(generation.profile, field)).join('\n');
    // Only a single-source current-need excerpt represents that record; v6 connections cite two or more sources.
    const context = ref.sourceIds.length === 1 && ref.sourceIds[0] === 'currentNeed' ? next.records.find(record => record.category === 'context' && record.quote === generation.profile.currentNeed) : undefined;
    if (context) {
      context.text = ref.excerpt; context.document = ref.document; context.embedded = true; context.sourceFields = ref.sourceIds.slice();
      return;
    }
    const id = generation.id + '-' + index.toString();
    if (next.records.some(record => record.id === id)) return;
    if (next.records.length >= 30) throw new Error('memory_full');
    const record: MemoryRecord = { id, sourceTurnId: generation.id, text: ref.excerpt, quote,
      document: ref.document, category: ref.document === 'USER.md' ? 'fact' : 'context', createdAt: now,
      revision: next.revision, approval: 'approved', embedded: true, sourceFields: ref.sourceIds.slice() };
    next.records.push(record);
  });
  return next;
}
export function discardChangedAnswers(state: AmbientState, previous: PersonaProfileData, current: PersonaProfileData): AmbientState {
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  next.records = next.records.filter(record => !record.sourceFields || !record.sourceFields.some(field =>
    field !== 'currentNeed' && answerValue(previous, field) !== answerValue(current, field)));
  return next;
}
