// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { updateApprovedFacts } from '../src/profile/InitialAnswers.ts';

// A USER.md written and enriched by Numa: approved answers, its own prose and learned entries.
const userMd = `# Sobre ti

Nombre preferido: Ana

Ámbitos de ayuda: Estudio y aprendizaje, Trabajo

Ritmo declarado: Bastante parecidos

Franjas preferidas: Mañana · 08–12, Tarde · 12–18, Noche · 18–22

Mascota: Tiene un perro; prefiere planes donde pueda llevarlo.
<!-- numa-entries -->
- Algo que Numa aprendió.
<!-- /numa-entries -->`;
const base = { nickname: 'Ana', context: '', tone: 'calma', tones: ['calma'], customTone: '', reminderTopics: ['study', 'work'],
  reminderDetails: '', currentNeed: '', difficulties: [], dayRhythm: 'regular', suggestionWindows: ['morning', 'afternoon', 'evening'] };
const files = { soulMd: '# Personalidad de Numa\n\nEstilo aprobado: Calma\n\nTe hablo con calma.', userMd, memoryMd: '# Continuidad\n\nRecuerdo anterior.' };

test('saving Mi perfil changes only the edited answer and keeps what Numa learned', () => {
  const out = updateApprovedFacts(files, base, { ...base, suggestionWindows: ['afternoon', 'evening'] });
  assert.equal(out.userMd, userMd.replace('Franjas preferidas: Mañana · 08–12, Tarde · 12–18, Noche · 18–22', 'Franjas preferidas: Tarde · 12–18, Noche · 18–22'));
  assert.equal(out.soulMd, files.soulMd); assert.equal(out.memoryMd, files.memoryMd);
});

test('an answer without a line is added with the others, a cleared one is removed, and nothing changes without edits', () => {
  const added = updateApprovedFacts(files, base, { ...base, difficulties: ['time'] }).userMd;
  assert.match(added, /Franjas preferidas: [^\n]+\n\nDificultad declarada: Organizar mi tiempo\n\nMascota:/);
  const cleared = updateApprovedFacts(files, base, { ...base, dayRhythm: '' }).userMd;
  assert(!cleared.includes('Ritmo declarado')); assert(!cleared.includes('\n\n\n'), 'no double blank line');
  assert.deepEqual(updateApprovedFacts(files, base, { ...base }), files);
  const tones = updateApprovedFacts(files, base, { ...base, tones: ['calma', 'practica'] }).soulMd;
  assert.match(tones, /^Estilos aprobados: Calma, Práctica$/m); assert(tones.includes('Te hablo con calma.'));
});

test('a line left stale by an earlier save is corrected on the next save, and repeated lines of one answer merge', () => {
  const now = { ...base, suggestionWindows: ['afternoon', 'evening'] };
  // The profile already says afternoon/evening but USER.md still lists the morning.
  const out = updateApprovedFacts(files, now, { ...now, nickname: 'Anita' }).userMd;
  assert.match(out, /^Franjas preferidas: Tarde · 12–18, Noche · 18–22$/m); assert.match(out, /^Nombre preferido: Anita$/m);
  assert(out.includes('Mascota: Tiene un perro') && out.includes('- Algo que Numa aprendió.'));
  const repeated = { ...files, userMd: '# Sobre ti\n\nFranja preferida: Mañana · 08–12\n\nFranja preferida: Tarde · 12–18\n\nOtra línea.' };
  assert.equal(updateApprovedFacts(repeated, base, now).userMd, '# Sobre ti\n\nFranjas preferidas: Tarde · 12–18, Noche · 18–22\n\nOtra línea.');
});
