// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { validDocumentText } from '../memory/MemoryCapacity.ts';
export interface PersonaStyle {
  id: string;
  label: string;
  description: string;
  instruction: string;
}

export interface PersonaFiles {
  soulMd: string;
  userMd: string;
  memoryMd: string;
}

export const MAX_PERSONA_STYLES: number = 4;

export const PERSONA_STYLES: PersonaStyle[] = [
  { id: 'calma', label: 'Calma', description: 'Con calma y espacio para pensar.', instruction: 'Habla con serenidad, sin prisa ni presión.' },
  { id: 'directa', label: 'Directa', description: 'Claro, breve y al punto.', instruction: 'Ve al punto con palabras claras y concisas.' },
  { id: 'motivadora', label: 'Motivadora', description: 'Con ánimo para dar el siguiente paso.', instruction: 'Anima con naturalidad y reconoce los avances pequeños.' },
  { id: 'cercana', label: 'Cercana', description: 'Con calidez, como alguien de confianza.', instruction: 'Usa un trato cálido y conversacional, sin infantilizar.' },
  { id: 'practica', label: 'Práctica', description: 'Con sugerencias concretas y útiles.', instruction: 'Prioriza sugerencias sencillas y acciones concretas.' }
];

export function normalizePersonaTone(value: string): string {
  if (value === 'tranquilo') return 'calma';
  if (value === 'directo') return 'directa';
  if (value === 'animado') return 'motivadora';
  if (value === 'custom' || PERSONA_STYLES.some((style: PersonaStyle) => style.id === value)) return value;
  return '';
}

export function personaToneLabel(value: string): string {
  const tone = normalizePersonaTone(value);
  if (tone === 'custom') return 'Personalizada';
  const style = PERSONA_STYLES.find((item: PersonaStyle) => item.id === tone);
  return style ? style.label : 'Elige un estilo';
}

export function normalizePersonaTones(value: string[] | undefined, singleTone: string = ''): string[] {
  const source = Array.isArray(value) ? value : [singleTone];
  const result: string[] = [];
  source.forEach((id: string) => {
    const tone = normalizePersonaTone(id);
    if (tone && tone !== 'custom' && !result.includes(tone) && result.length < MAX_PERSONA_STYLES) result.push(tone);
  });
  return result;
}

export function primaryPersonaTone(tones: string[], customTone: string): string {
  return tones.length ? tones[0] : (customTone.trim() ? 'custom' : '');
}

export function isPersonaToneSelected(tones: string[], customTone: string): boolean {
  return tones.length <= MAX_PERSONA_STYLES && normalizePersonaTones(tones).length === tones.length &&
    customTone.trim().length <= 240 && (tones.length > 0 || !!customTone.trim());
}

export function togglePersonaStyle(tones: string[], id: string): string[] {
  if (tones.includes(id)) return tones.filter((tone: string) => tone !== id);
  if (tones.length >= MAX_PERSONA_STYLES || !PERSONA_STYLES.some((style: PersonaStyle) => style.id === id)) return tones.slice();
  return tones.concat([id]);
}

export function personaSelectionLabel(tones: string[], customTone: string): string {
  const labels = tones.map((id: string) => personaToneLabel(id));
  if (customTone.trim()) labels.push('Tu preferencia');
  return labels.length ? labels.join(' + ') : 'Elige estilos';
}

export function personaCombinationSummary(tones: string[], customTone: string): string {
  const lines = tones.map((id: string) => {
    const style = PERSONA_STYLES.find((item: PersonaStyle) => item.id === id);
    return style ? style.label + ': ' + style.instruction : '';
  });
  if (customTone.trim()) lines.push('Tu preferencia: ' + customTone.trim());
  lines.push('Los estilos se combinan sin un orden de prioridad.' +
    (customTone.trim() ? ' Tu preferencia explícita ajusta la forma de hablar cuando haya diferencias.' : ''));
  return lines.filter((line: string) => !!line).join('\n\n');
}

export function emptyPersonaFiles(): PersonaFiles {
  return { soulMd: '', userMd: '', memoryMd: '' };
}

export function validPersonaFiles(value: PersonaFiles): boolean {
  return !!value && validDocumentText('SOUL.md', value.soulMd) && validDocumentText('USER.md', value.userMd) &&
    validDocumentText('MEMORY.md', value.memoryMd);
}
export function validStoredPersonaFiles(value: PersonaFiles): boolean {
  return !!value && validDocumentText('SOUL.md', value.soulMd, true) && validDocumentText('USER.md', value.userMd, true) &&
    validDocumentText('MEMORY.md', value.memoryMd, true);
}

export function localPersonaFiles(nickname: string, context: string, tones: string[], customTone: string): PersonaFiles {
  const custom = customTone.trim().slice(0, 240);
  const selected = normalizePersonaTones(tones);
  const definitions = selected.map((id: string) => {
    const style = PERSONA_STYLES.find((item: PersonaStyle) => item.id === id);
    return style ? style.label + ': ' + style.description + ' ' + style.instruction : '';
  });
  const profileContext = context.trim().slice(0, 600);
  const name = nickname.trim().slice(0, 40);
  const soulMd = [
    '# Voz personal de Numa',
    definitions.join('\n'),
    custom ? 'Preferencia explícita de redacción: ' + custom : '',
    'Combina todos los estilos por igual. La preferencia explícita resuelve diferencias de comunicación.',
    'Este archivo ajusta la redacción. No modifica las reglas base, la interpretación de fechas ni la confirmación de acciones.'
  ].join('\n');
  const userMd = [
    '# Perfil aprobado',
    name ? 'Nombre preferido: ' + name : 'Sin nombre preferido.',
    'Estilos de comunicación: ' + personaSelectionLabel(selected, custom) + '.',
    custom ? 'Preferencia de redacción: ' + custom : '',
    profileContext ? 'Contexto declarado: ' + profileContext : ''
  ].filter((line: string) => !!line).join('\n');
  const memoryMd = '# Resumen aprobado\n' + (profileContext || 'La persona todavía no añadió un resumen personal.');
  return { soulMd, userMd, memoryMd };
}

export function localConfirmationPhrase(toneValue: string): string {
  const tone = normalizePersonaTone(toneValue);
  if (tone === 'calma') return 'Revísalo con calma antes de guardarlo.';
  if (tone === 'directa') return 'Revisa los detalles y confirma si están bien.';
  if (tone === 'motivadora') return 'Ya casi está; revisa los detalles antes de confirmar.';
  if (tone === 'cercana' || tone === 'custom') return 'Aquí tienes la propuesta; dime si así te parece bien.';
  return 'Revisa esta propuesta antes de guardarla.';
}

export function personaConfirmationPhrase(tones: string[], customTone: string): string {
  if (tones.length === 1 && !customTone.trim()) return localConfirmationPhrase(tones[0]);
  return 'Revisa los detalles y confirma si así te parece bien.';
}
