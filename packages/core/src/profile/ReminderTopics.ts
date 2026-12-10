// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export interface ReminderTopic { id: string; label: string; icon: string; }
export const REMINDER_TOPICS: ReminderTopic[] = [
  { id: 'study', label: 'Estudio y aprendizaje', icon: 'topic_study' },
  { id: 'work', label: 'Trabajo', icon: 'topic_work' },
  { id: 'appointments', label: 'Citas y compromisos', icon: 'topic_calendar' },
  { id: 'payments', label: 'Pagos y vencimientos', icon: 'topic_payment' },
  { id: 'routines', label: 'Rutinas personales', icon: 'topic_routine' },
  { id: 'projects', label: 'Proyectos personales', icon: 'topic_projects' },
  { id: 'leisure', label: 'Tiempo libre', icon: 'topic_leisure' }
];

export function normalizeTopics(value: string[] | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return REMINDER_TOPICS.filter((topic: ReminderTopic) => value.includes(topic.id)).map((topic: ReminderTopic) => topic.id);
}
export function toggleTopic(value: string[], id: string): string[] {
  const current = normalizeTopics(value);
  return normalizeTopics(current.includes(id) ? current.filter((item: string) => item !== id) : current.concat([id]));
}
export function topicCount(value: string[], extra: string): number {
  return normalizeTopics(value).length + (extra.trim() ? 1 : 0);
}
export function topicsContext(value: string[], extra: string): string {
  const labels = REMINDER_TOPICS.filter((topic: ReminderTopic) => value.includes(topic.id)).map((topic: ReminderTopic) => topic.label);
  const parts: string[] = [];
  if (labels.length) parts.push('Quiero ayuda con: ' + labels.join(', ') + '.');
  if (extra.trim()) parts.push('Otra necesidad: ' + extra.trim());
  return parts.join(' ');
}
export function validTopics(value: string[], extra: string): boolean {
  return topicCount(value, extra) > 0 && topicsContext(value, extra).length <= 600;
}
