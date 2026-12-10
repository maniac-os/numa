// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Where each step of the reminder flow returns. Pure so it can be tested from Node.
// Order of the flow: dictation -> date and time -> confirmation -> success.

export type ReminderOrigin = 'home' | 'recommendation' | 'reminders' | 'suggestions';
export type ReminderStop = ReminderOrigin | 'dictation';

export function reminderOrigin(value: string): ReminderOrigin {
  return value === 'recommendation' || value === 'reminders' || value === 'suggestions' ? value : 'home';
}

// Leaving the flow returns to the screen that started it.
export function exitStop(origin: string): ReminderStop {
  return reminderOrigin(origin);
}

// Date and time comes after dictation for the person's own reminders. Suggestions and
// recommendations arrive already understood, so going back returns to where they were offered.
export function scheduleBackStop(origin: string, source: string, dictated: boolean): ReminderStop {
  const from = reminderOrigin(origin);
  if (from === 'recommendation' || source === 'suggestion' || !dictated) return from;
  return 'dictation';
}

// After scheduling, reminders created inside the feature land on its list; an idea scheduled from
// Recomendaciones returns there, where it now appears in Tus planes.
export function successStop(origin: string): ReminderStop {
  const from = reminderOrigin(origin);
  return from === 'reminders' || from === 'suggestions' ? 'reminders' : from === 'recommendation' ? 'recommendation' : 'home';
}

// Dictation must name what to remember before Numa asks for the date and time.
export function understoodTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, 120);
}
