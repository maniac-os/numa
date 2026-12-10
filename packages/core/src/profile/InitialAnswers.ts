// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { PersonaProfileData } from '../persona/PersonaPreparation.ts';
import type { PersonaFiles } from '../persona/Persona.ts';
import { PERSONA_STYLES, normalizePersonaTones, validPersonaFiles } from '../persona/Persona.ts';
import { REMINDER_TOPICS } from './ReminderTopics.ts';
import { DIFFICULTIES, RHYTHMS, WINDOWS } from './OnboardingProfile.ts';

export interface InitialFact { field: string; value: string; document: string; }
// One approved source, reused by provisional documents and LLM coverage checks.
// No drafts, truncation, fourth document or second persisted profile.
export function initialFacts(profile: PersonaProfileData): InitialFact[] {
  const facts: InitialFact[] = [];
  const add = (field: string, value: string, document: string): void => {
    if (value.trim()) facts.push({ field, value: value.trim(), document });
  };
  add('nickname', profile.nickname, 'USER.md');
  const topics = profile.reminderTopics || [];
  for (const item of REMINDER_TOPICS) if (topics.includes(item.id)) add('reminderTopics', item.label, 'USER.md');
  add('reminderDetails', profile.reminderDetails || '', 'USER.md');
  if (!topics.length && !profile.reminderDetails?.trim()) add('context', profile.context || '', 'USER.md');
  add('currentNeed', profile.currentNeed || '', 'MEMORY.md');
  for (const item of DIFFICULTIES) if ((profile.difficulties || []).includes(item.id)) add('difficulties', item.label, 'USER.md');
  for (const item of RHYTHMS) if (profile.dayRhythm === item.id) add('dayRhythm', item.label, 'USER.md');
  for (const item of WINDOWS) if ((profile.suggestionWindows || []).includes(item.id)) add('suggestionWindows', item.label, 'USER.md');
  const tones = normalizePersonaTones(profile.tones, profile.tone);
  for (const item of PERSONA_STYLES) if (tones.includes(item.id)) add('tones', item.label, 'SOUL.md');
  add('customTone', profile.customTone || '', 'SOUL.md');
  return facts;
}
// One label per approved field, shared by the provisional template and the LLM result,
// so USER/MEMORY keep the meaning of each exact answer (e.g. a rhythm vs a difficulty).
export const INITIAL_FIELD_LABELS: Record<string, string> = { nickname: 'Nombre preferido', reminderTopics: 'Ámbito de ayuda', reminderDetails: 'Detalle aprobado', context: 'Contexto declarado',
  currentNeed: 'Necesidad actual', difficulties: 'Dificultad declarada', dayRhythm: 'Ritmo declarado', suggestionWindows: 'Franja preferida', tones: 'Estilo aprobado', customTone: 'Preferencia de comunicación' };
export function labeledFact(field: string, value: string): string {
  const label = INITIAL_FIELD_LABELS[field] || 'Respuesta aprobada';
  return label + (value.includes('\n') ? ':\n' : ': ') + value;
}
// Multiple choices of one field share a single line («Ámbitos de ayuda: Trabajo, Tiempo libre»)
// instead of repeating the label per option, which saves USER.md space (1375 characters).
const INITIAL_GROUP_LABELS: Record<string, string> = { reminderTopics: 'Ámbitos de ayuda', difficulties: 'Dificultades declaradas',
  suggestionWindows: 'Franjas preferidas', tones: 'Estilos aprobados' };
export interface InitialLine { field: string; text: string; }
export function groupedFactLine(field: string, values: string[]): string {
  const group = INITIAL_GROUP_LABELS[field];
  return values.length > 1 && group ? group + ': ' + values.join(', ') : values.map((value: string) => labeledFact(field, value)).join('\n');
}
export function groupedFactLines(facts: InitialFact[]): InitialLine[] {
  const fields: string[] = [];
  const values: Record<string, string[]> = {};
  for (const fact of facts) {
    if (!values[fact.field]) { values[fact.field] = []; fields.push(fact.field); }
    if (!values[fact.field].includes(fact.value)) values[fact.field].push(fact.value);
  }
  return fields.map((field: string): InitialLine => ({ field, text: groupedFactLine(field, values[field]) }));
}
export function provisionalInitialFiles(profile: PersonaProfileData): PersonaFiles {
  const facts = initialFacts(profile);
  const render = (document: string): string => groupedFactLines(facts.filter(item => item.document === document)).map((line: InitialLine) => line.text).join('\n');
  const files: PersonaFiles = {
    soulMd: '# Personalidad de Numa\n\n' + render('SOUL.md') + '\nCombina los estilos aprobados sin prioridad; respeta la preferencia explícita. No modifica reglas ni permisos.',
    userMd: '# Sobre ti\n\n' + render('USER.md') + '\nLos ámbitos son ayudas elegidas; las franjas son preferencias, no tiempo libre.',
    memoryMd: '# Continuidad\n\n' + render('MEMORY.md')
  };
  if (!validPersonaFiles(files)) throw new Error('Las respuestas completas exceden la capacidad de los documentos. Conserva el perfil y revisa el espacio.');
  return files;
}

// The text one approved field occupies in its document ('' when the answer is empty).
function fieldBlock(profile: PersonaProfileData, field: string): { document: string; text: string } {
  const facts = initialFacts(profile).filter((fact: InitialFact) => fact.field === field);
  const line = groupedFactLines(facts).map((item: InitialLine) => item.text).join('\n');
  return { document: facts.length ? facts[0].document : '', text: line };
}
// Start of the block that holds a field, whatever its wording: «Franja preferida:» or «Franjas preferidas:».
function fieldBlockRange(text: string, field: string): number[] | null {
  const labels = [INITIAL_FIELD_LABELS[field], INITIAL_GROUP_LABELS[field]].filter((label: string | undefined) => !!label) as string[];
  const lines = text.split('\n');
  const start = lines.findIndex((line: string) => labels.some((label: string) => line.startsWith(label + ':')));
  if (start < 0) return null;
  // A multi-line answer («Necesidad actual:» and its bullets) ends at the first blank or unlabeled prose line.
  let end = start + 1;
  if (lines[start].trim().endsWith(':')) while (end < lines.length && lines[end].trim().startsWith('•')) end++;
  return [start, end];
}
const DOCUMENT_KEYS: Record<string, string> = { 'SOUL.md': 'soulMd', 'USER.md': 'userMd', 'MEMORY.md': 'memoryMd' };
const PROFILE_FIELDS: string[] = ['nickname', 'reminderTopics', 'reminderDetails', 'context', 'currentNeed', 'difficulties', 'dayRhythm',
  'suggestionWindows', 'tones', 'customTone'];
// Applies only the answers that changed to the current documents. Everything else (what Numa learned,
// its own wording and the other answers) stays as it is; an answer whose line is missing is added with
// the other approved facts, and a cleared answer removes its line. A line that already disagrees with
// the approved answer (left stale by an earlier save) is corrected too.
export function updateApprovedFacts(files: PersonaFiles, previous: PersonaProfileData, next: PersonaProfileData): PersonaFiles {
  const result: PersonaFiles = { soulMd: files.soulMd, userMd: files.userMd, memoryMd: files.memoryMd };
  for (const field of PROFILE_FIELDS) {
    const before = fieldBlock(previous, field), after = fieldBlock(next, field);
    const document = after.document || before.document;
    const key = DOCUMENT_KEYS[document];
    if (!key) continue;
    const text = key === 'soulMd' ? result.soulMd : key === 'userMd' ? result.userMd : result.memoryMd;
    const lines = text.split('\n');
    const range = fieldBlockRange(text, field);
    const stale = range !== null && lines.slice(range[0], range[1]).join('\n') !== after.text;
    if (before.text === after.text && !stale) continue;
    // One answer, one block: further lines of the same field (one per option) go away.
    if (range) {
      let again = fieldBlockRange(lines.slice(range[1]).join('\n'), field);
      while (again) {
        lines.splice(range[1] + again[0], again[1] - again[0]);
        if (lines[range[1] + again[0] - 1] === '' && lines[range[1] + again[0]] === '') lines.splice(range[1] + again[0], 1);
        again = fieldBlockRange(lines.slice(range[1]).join('\n'), field);
      }
    }
    if (range && after.text) lines.splice(range[0], range[1] - range[0], ...after.text.split('\n'));
    else if (range) {
      lines.splice(range[0], range[1] - range[0]);
      // Do not leave two blank lines where the removed answer was.
      if (range[0] > 0 && lines[range[0] - 1] === '' && lines[range[0]] === '') lines.splice(range[0], 1);
    } else if (after.text) {
      // After the last approved fact of the document, or after its title, keeping the document's spacing.
      let at = -1;
      lines.forEach((line: string, index: number) => { if (PROFILE_FIELDS.some((other: string) => fieldBlockRange(line, other) !== null)) at = index; });
      if (at < 0 && lines.length && lines[0].startsWith('#')) at = 0;
      const spaced = at >= 0 && lines[at + 1] === '';
      lines.splice(at + 1, 0, ...(spaced ? [''] : []), ...after.text.split('\n'));
    }
    const updated = lines.join('\n');
    if (key === 'soulMd') result.soulMd = updated; else if (key === 'userMd') result.userMd = updated; else result.memoryMd = updated;
  }
  return result;
}
