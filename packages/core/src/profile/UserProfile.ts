// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { normalizeTopics } from './ReminderTopics.ts';
import { normalizePersonaTones, primaryPersonaTone } from '../persona/Persona.ts';
import { personalAnswers } from './OnboardingProfile.ts';

// The onboarding answers the person approved. The server hashes the JSON of copyProfile() to check
// that the summary it receives is the one that was approved (answersFingerprint).
export class UserProfile {
  nickname: string = '';
  context: string = '';
  tone: string = '';
  tones: string[] = [];
  customTone: string = '';
  reminderTopics: string[] = [];
  reminderDetails: string = '';
  currentNeed: string = '';
  difficulties: string[] = [];
  dayRhythm: string = '';
  suggestionWindows: string[] = [];
  currentNeedId: string = '';
  currentNeedAt: number = 0;
}

// Normalized copy with a fixed field order, so every client serializes the same answers to the same text.
export function copyProfile(value: UserProfile): UserProfile {
  const result = new UserProfile();
  result.nickname = value.nickname;
  result.context = value.context;
  result.tones = normalizePersonaTones(value.tones, value.tone);
  result.customTone = typeof value.customTone === 'string' ? value.customTone.trim().slice(0, 240) : '';
  result.tone = primaryPersonaTone(result.tones, result.customTone);
  result.reminderTopics = normalizeTopics(value.reminderTopics);
  result.reminderDetails = typeof value.reminderDetails === 'string' ? value.reminderDetails : '';
  const answers = personalAnswers(value);
  result.currentNeed = answers.currentNeed; result.difficulties = answers.difficulties;
  result.dayRhythm = answers.dayRhythm; result.suggestionWindows = answers.suggestionWindows;
  result.currentNeedId = answers.currentNeedId; result.currentNeedAt = answers.currentNeedAt;
  return result;
}
