// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaFiles } from '../persona/Persona.ts';
import type { AmbientState, MemoryRecord } from '../memory/Ambient.ts';
import { characterCount, MEMORY_CHAR_LIMIT } from '../memory/MemoryCapacity.ts';

export interface ProfileOption { id: string; label: string; }
export interface ContextIdea { title: string; text: string; }
export const DIFFICULTIES: ProfileOption[] = [
  { id: 'time', label: 'Organizar mi tiempo' }, { id: 'start', label: 'Empezar lo pendiente' },
  { id: 'remember', label: 'Recordar a tiempo' }, { id: 'changes', label: 'Adaptarme a cambios' }
];
export const RHYTHMS: ProfileOption[] = [
  { id: 'regular', label: 'Bastante parecidos' }, { id: 'variable', label: 'Cambian según el día' }
];
export interface SuggestionWindow extends ProfileOption { startHour: number; endHour: number; }
export const SUGGESTION_WINDOWS: SuggestionWindow[] = [
  { id: 'morning', label: 'Mañana · 08–12', startHour: 8, endHour: 12 },
  { id: 'afternoon', label: 'Tarde · 12–18', startHour: 12, endHour: 18 },
  { id: 'evening', label: 'Noche · 18–22', startHour: 18, endHour: 22 }
];
export const WINDOWS: ProfileOption[] = SUGGESTION_WINDOWS.map((option: SuggestionWindow): ProfileOption =>
  ({ id: option.id, label: option.label })).concat([{ id: 'open', label: 'Solo cuando abra Numa' }]);
export const NEED_EXAMPLES: ProfileOption[] = [
  { id: 'pending', label: 'Avanzar un pendiente importante' },
  { id: 'places', label: 'Descubrir lugares nuevos' },
  { id: 'movement', label: 'Moverme un poco más' },
  { id: 'rest', label: 'Encontrar momentos de descanso' }
];
export interface OnboardingAnswers {
  currentNeed?: string; difficulties?: string[]; dayRhythm?: string; suggestionWindows?: string[];
  currentNeedId?: string; currentNeedAt?: number;
}
export class PersonalAnswers {
  currentNeed: string = ''; difficulties: string[] = []; dayRhythm: string = ''; suggestionWindows: string[] = [];
  currentNeedId: string = ''; currentNeedAt: number = 0;
}
function choices(value: string[] | undefined, options: ProfileOption[]): string[] {
  return Array.isArray(value) ? options.filter((option: ProfileOption) => value.includes(option.id)).map((option: ProfileOption) => option.id) : [];
}
export function personalAnswers(value: OnboardingAnswers): PersonalAnswers {
  const result = new PersonalAnswers();
  result.currentNeed = typeof value.currentNeed === 'string' ? value.currentNeed : '';
  result.difficulties = choices(value.difficulties, DIFFICULTIES);
  result.dayRhythm = RHYTHMS.some((option: ProfileOption) => option.id === value.dayRhythm) ? (value.dayRhythm || '') : '';
  const windows = choices(value.suggestionWindows, WINDOWS);
  result.suggestionWindows = windows.includes('open') ? ['open'] : windows;
  result.currentNeedId = typeof value.currentNeedId === 'string' ? value.currentNeedId : '';
  result.currentNeedAt = Number.isSafeInteger(value.currentNeedAt) && (value.currentNeedAt || 0) > 0 ? (value.currentNeedAt || 0) : 0;
  return result;
}
export function examplesFor(): string[] {
  return NEED_EXAMPLES.map((option: ProfileOption) => option.label);
}
export function ideasFor(): ContextIdea[] {
  return examplesFor().map((text: string) => ({ title: text, text }));
}
export function toggleWindow(values: string[], id: string): string[] {
  if (id === 'open') return values.includes('open') ? [] : ['open'];
  const current = values.filter((value: string) => value !== 'open');
  return current.includes(id) ? current.filter((value: string) => value !== id) : current.concat([id]);
}
export function personalLines(value: OnboardingAnswers): string[] {
  const p = personalAnswers(value), lines: string[] = [];
  if (p.difficulties.length) lines.push('Dificultades declaradas: ' + DIFFICULTIES.filter((item: ProfileOption) => p.difficulties.includes(item.id)).map((item: ProfileOption) => item.label).join(', ') + '.');
  const rhythm = RHYTHMS.find((item: ProfileOption) => item.id === p.dayRhythm);
  if (rhythm) lines.push('Ritmo declarado: ' + rhythm.label + '.');
  if (p.suggestionWindows.length) lines.push('Disponibilidad declarada (hora local del reloj): ' + WINDOWS.filter((item: ProfileOption) => p.suggestionWindows.includes(item.id)).map((item: ProfileOption) => item.label).join(', ') + '. Preferencia; no concede permisos.');
  return lines;
}
export interface OnboardingCommit { files: PersonaFiles; ambient: AmbientState; sourceId: string; approvedAt: number; changed: boolean; }
const START = '\n<!-- numa-current-context -->\n';
const END = '\n<!-- /numa-current-context -->';
export function withoutCurrentContext(markdown: string): string {
  const start = markdown.indexOf(START), end = markdown.indexOf(END, start);
  return start >= 0 && end >= start ? markdown.slice(0, start) + markdown.slice(end + END.length) : markdown;
}
export function onboardingCommit(value: OnboardingAnswers, files: PersonaFiles, state: AmbientState, sourceId: string, now: number, renderContext: boolean = true): OnboardingCommit {
  const p = personalAnswers(value), quote = p.currentNeed.trim();
  if (quote.length > 240) throw new Error('Acorta tu respuesta a 240 caracteres.');
  if (/password|contraseñ|api.?key|token|clave secreta|credencial/i.test(quote)) throw new Error('No guardo credenciales. Quita esa información antes de continuar.');
  const next = JSON.parse(JSON.stringify(state)) as AmbientState;
  const old = next.records.find((record: MemoryRecord) => !!p.currentNeedId && record.sourceTurnId === p.currentNeedId);
  const changed = (old ? old.quote : '') !== quote;
  if (old && changed) next.records = next.records.filter((record: MemoryRecord) => record.id !== old.id);
  const id = old && !changed ? old.sourceTurnId : (quote ? sourceId : '');
  const at = old && !changed ? old.createdAt : (quote ? now : 0);
  if (quote && (!old || changed)) {
    if (next.records.length >= 30) throw new Error('No hay espacio para otro recuerdo. Libera uno o quita esta respuesta para continuar.');
    next.revision++;
    next.records.push({ id, sourceTurnId: id, category: 'context', text: quote, quote, approval: 'approved', createdAt: at, revision: next.revision });
  } else if (changed) next.revision++;
  if (changed) { next.turns = []; next.pending = []; next.opportunities = []; }
  let memory = withoutCurrentContext(files.memoryMd);
  if (quote && renderContext) memory += START + '## Contexto actual declarado\n' + quote.replace(/</g, '&lt;') + '\nOrigen: ' + id + '\nAprobado: ' + new Date(at).toISOString() + '\nSin plazo ni objetivo inferidos.' + END;
  if (characterCount(memory) > MEMORY_CHAR_LIMIT && memory !== files.memoryMd) throw new Error('La memoria está llena. Revisa tus recuerdos antes de añadir esta respuesta.');
  return { files: { soulMd: files.soulMd, userMd: files.userMd, memoryMd: memory }, ambient: next, sourceId: id, approvedAt: at, changed };
}
