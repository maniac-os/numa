// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { normalizePersonaTones, validPersonaFiles, validStoredPersonaFiles } from './Persona.ts';
import type { PersonaFiles } from './Persona.ts';
import { normalizeTopics, topicCount, topicsContext } from '../profile/ReminderTopics.ts';
import { personalAnswers } from '../profile/OnboardingProfile.ts';
import type { OnboardingAnswers } from '../profile/OnboardingProfile.ts';
import { provisionalInitialFiles } from '../profile/InitialAnswers.ts';

export interface PersonaProfileData extends OnboardingAnswers {
  nickname: string;
  context: string;
  tone: string;
  tones?: string[];
  customTone: string;
  reminderTopics?: string[];
  reminderDetails: string;
}

// Compare the effective LLM input, not navigation, UI copy or array ordering.
// This is a private local comparison key, not an authentication hash.
export function personaProfileKey(profile: PersonaProfileData): string {
  const topics = normalizeTopics(profile.reminderTopics);
  const details = profile.reminderDetails.trim();
  const context = topicCount(topics, details) ? topicsContext(topics, details) : profile.context;
  return JSON.stringify([
    profile.nickname.trim().normalize('NFC'),
    context.trim().normalize('NFC'),
    normalizePersonaTones(profile.tones, profile.tone).sort(),
    profile.customTone.trim().normalize('NFC'),
    personalAnswers(profile).currentNeed.trim().normalize('NFC'),
    personalAnswers(profile).difficulties, personalAnswers(profile).dayRhythm, personalAnswers(profile).suggestionWindows
  ]);
}

export interface PersonaPreparationInput {
  profile: PersonaProfileData;
  previousProfile: PersonaProfileData;
  wasCompleted: boolean;
  aiEnabled: boolean;
  files: PersonaFiles;
  filesProfileKey: string;
  attemptedProfileKey: string;
}

export interface PersonaPreparationPort {
  // Must complete durable storage before any request can consume tokens.
  recordAttempt: (key: string) => Promise<void>;
  generate: () => Promise<PersonaFiles>;
  writeFiles: (files: PersonaFiles, key: string) => void;
}

export async function preparePersona(input: PersonaPreparationInput, port: PersonaPreparationPort): Promise<string> {
  const key = personaProfileKey(input.profile);
  if (input.filesProfileKey === key && validStoredPersonaFiles(input.files)) return '';

  const changed = !input.wasCompleted || personaProfileKey(input.previousProfile) !== key;
  let files = provisionalInitialFiles(input.profile);
  let notice = '';
  // Approved profile edits update their own fields. Learned events are never regenerated.
  if (input.wasCompleted && validStoredPersonaFiles(input.files)) {
    files.memoryMd = input.files.memoryMd;
    if (JSON.stringify([input.profile.tones, input.profile.tone, input.profile.customTone]) ===
      JSON.stringify([input.previousProfile.tones, input.previousProfile.tone, input.previousProfile.customTone])) {
      files.soulMd = input.files.soulMd;
    }
    try { port.writeFiles(files, key); }
    catch (error) { throw new Error((error as Error).message || 'No pude guardar el perfil completo. Tus respuestas siguen aquí.'); }
    return '';
  }
  if (changed && input.aiEnabled && input.attemptedProfileKey !== key) {
    try {
      await port.recordAttempt(key);
      const generated = await port.generate();
      if (!validPersonaFiles(generated)) throw new Error('Invalid personal files');
      // Keep all three documents from the approved summary.
      files = { soulMd: generated.soulMd, userMd: generated.userMd, memoryMd: generated.memoryMd };
    } catch (_) {
      // An uncertain response may already have consumed tokens. Never retry here.
      notice = 'Guardé tu perfil en el reloj con una plantilla local; la IA no estuvo disponible. Numa retomará la personalización automáticamente cuando el servicio vuelva a estar disponible.';
    }
  }
  try { port.writeFiles(files, key); }
  catch (error) { throw new Error((error as Error).message || 'No pude guardar el perfil completo. Tus respuestas siguen aquí.'); }
  return notice;
}
