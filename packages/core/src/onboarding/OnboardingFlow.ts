// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export interface InterviewVisit {
  question: number;
  answer: string;
}

export function nextInterviewQuestion(current: number, editingSummary: boolean = false): number {
  return editingSummary ? 7 : Math.min(current + 1, 7);
}

export const INTERVIEW_STEPS: string[] = ['name', 'areas', 'current_context', 'difficulties', 'rhythm', 'availability', 'style'];
export function resumeQuestion(question: number, version: number | undefined, step: string = ''): number {
  if (version !== 2) return question === 2 ? 6 : (question >= 3 ? 7 : Math.max(0, question));
  const index = INTERVIEW_STEPS.indexOf(step);
  if (index >= 0) return index;
  return Math.max(0, Math.min(7, question));
}

export function interviewPrompt(question: number): string {
  if (question === 0) return '¿Cómo te llamo?';
  if (question === 1) return '¿En qué te gustaría que te acompañe?';
  if (question === 2) return '¿Qué debería tener presente estos días?';
  if (question === 3) return '¿Qué suele complicarte el día?';
  if (question === 4) return '¿Cómo suelen ser tus días?';
  if (question === 5) return '¿Cuándo te vienen bien las sugerencias?';
  return '¿Cómo quieres que sea Numa?';
}

export function sanitizedHistory(value: InterviewVisit[] | undefined): InterviewVisit[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry: InterviewVisit) => !!entry && Number.isInteger(entry.question) &&
    entry.question >= 0 && entry.question <= 6 && typeof entry.answer === 'string' && entry.answer.length <= 1200).slice(-7);
}

// The review follows these steps even when the state has no visit history.
export function previousReviewQuestion(question: number): number {
  return Math.max(-1, Math.min(6, question - 1));
}

export function reviewOrigin(value: string | undefined, completed: boolean): 'onboarding' | 'settings' {
  return value === 'onboarding' || value === 'settings' ? value : (completed ? 'settings' : 'onboarding');
}
