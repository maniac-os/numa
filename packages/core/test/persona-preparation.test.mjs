// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
const { personaProfileKey, preparePersona } = await import('../src/persona/PersonaPreparation.ts');
const { localPersonaFiles, emptyPersonaFiles } = await import('../src/persona/Persona.ts');
const { initialFacts, provisionalInitialFiles } = await import('../src/profile/InitialAnswers.ts');

test('provisional documents preserve every approved answer and all choices at maximum input sizes', () => {
  const p = profile({ nickname: 'N'.repeat(40), context: 'Derived context', reminderTopics: ['study', 'work', 'appointments', 'payments', 'routines', 'projects', 'leisure'],
    reminderDetails: 'No omitir: ' + 'a'.repeat(570), currentNeed: 'No quiero abandonar este proyecto. ' + 'b'.repeat(200),
    difficulties: ['time', 'start', 'remember', 'changes'], dayRhythm: 'variable', suggestionWindows: ['morning', 'afternoon', 'evening'],
    tones: ['calma', 'directa', 'motivadora', 'cercana'], customTone: 'Sin diminutivos. ' + 'c'.repeat(220) });
  const files = provisionalInitialFiles(p), fields = { 'SOUL.md': 'soulMd', 'USER.md': 'userMd', 'MEMORY.md': 'memoryMd' };
  for (const fact of initialFacts(p)) assert(files[fields[fact.document]].includes(fact.value), fact.field);
  assert(files.userMd.length <= 1375); assert(!files.memoryMd.includes('Derived context'));
});
test('provisional documents group the choices of one field on one line to save USER space', () => {
  const p = profile({ nickname: 'Ana', reminderTopics: ['study', 'work', 'projects'], difficulties: ['time', 'remember'], dayRhythm: 'regular',
    suggestionWindows: ['morning', 'afternoon'], tones: ['calma', 'cercana'] });
  const files = provisionalInitialFiles(p);
  assert.match(files.userMd, /^Ámbitos de ayuda: Estudio y aprendizaje, Trabajo, Proyectos personales$/m);
  assert.match(files.userMd, /^Dificultades declaradas: Organizar mi tiempo, Recordar a tiempo$/m);
  assert.match(files.userMd, /^Franjas preferidas: Mañana · 08–12, Tarde · 12–18$/m);
  assert.match(files.userMd, /^Ritmo declarado: Bastante parecidos$/m);
  assert.match(files.soulMd, /^Estilos aprobados: Calma, Cercana$/m);
  const single = provisionalInitialFiles(profile({ reminderTopics: ['work'] }));
  assert.match(single.userMd, /^Ámbito de ayuda: Trabajo$/m);
});

function profile(overrides = {}) {
  return { nickname: 'Alex', context: 'Contexto declarado', tone: 'calma', tones: ['calma'], customTone: '',
    reminderTopics: [], reminderDetails: '', ...overrides };
}
function harness(previous = profile(), current = profile(), options = {}) {
  const input = {
    profile: current, previousProfile: previous, wasCompleted: true, aiEnabled: true,
    files: localPersonaFiles(previous.nickname, previous.context, previous.tones, previous.customTone),
    filesProfileKey: personaProfileKey(previous), attemptedProfileKey: '', ...options
  };
  const counts = { requests: 0, writes: 0, records: 0 };
  const port = {
    async recordAttempt(key) { counts.records++; input.attemptedProfileKey = key; },
    async generate() {
      counts.requests++;
      assert.equal(input.attemptedProfileKey, personaProfileKey(input.profile), 'attempt must be durable before generation');
      return { soulMd: 'Generated SOUL', userMd: 'Generated USER', memoryMd: 'Generated MEMORY' };
    },
    writeFiles(files, key) { counts.writes++; input.files = files; input.filesProfileKey = key; }
  };
  return { input, port, counts, save: () => preparePersona(input, port),
    approve() { input.previousProfile = structuredClone(input.profile); input.wasCompleted = true; } };
}

test('unchanged save neither calls the model nor rewrites existing personal files', async () => {
  const h = harness(); const original = h.input.files;
  assert.equal(await h.save(), ''); await h.save();
  assert.deepEqual(h.counts, { requests: 0, writes: 0, records: 0 });
  assert.equal(h.input.files, original);
});

test('first approval generates once; subsequent saves reuse files', async () => {
  const h = harness(profile(), profile(), { wasCompleted: false, files: emptyPersonaFiles(), filesProfileKey: '' });
  await h.save(); h.approve(); await h.save();
  assert.deepEqual(h.input.files, { soulMd: 'Generated SOUL', userMd: 'Generated USER', memoryMd: 'Generated MEMORY' });
  assert.deepEqual(h.counts, { requests: 1, writes: 1, records: 1 });
});

test('approved profile edits update fields locally and preserve learned events', async () => {
  for (const change of [
    { nickname: 'Sara' }, { context: 'Otro contexto' }, { reminderTopics: ['work'] },
    { reminderDetails: 'Comprar materiales' }, { tones: ['directa'] },
    { tones: ['calma', 'directa'] }, { customTone: 'x'.repeat(240) }
  ]) {
    const h = harness(profile(), profile(change));
    h.input.files.memoryMd += '\nMeta aprendida: terminar un proyecto.';
    const memory = h.input.files.memoryMd;
    await h.save(); h.approve(); await h.save();
    assert.equal(h.counts.requests, 0, JSON.stringify(change));
    assert.equal(h.counts.records, 0);
    assert.equal(h.input.files.memoryMd, memory);
    assert.equal(h.input.profile.customTone, change.customTone ?? '');
  }
});

test('set ordering, trim, Unicode equivalents and derived context do not consume tokens', async () => {
  const before = profile({ nickname: 'José', tones: ['calma', 'directa'],
    reminderTopics: ['work', 'study'], reminderDetails: 'Llamar a casa', customTone: 'Sin diminutivos.' });
  const after = profile({ nickname: ' Jose\u0301 ', tone: 'directa', tones: ['directa', 'calma'],
    reminderTopics: ['study', 'work'], reminderDetails: ' Llamar a casa ', customTone: ' Sin diminutivos. ',
    context: 'Un resumen derivado con distinta presentación' });
  const h = harness(before, after);
  await h.save(); assert.equal(h.counts.requests, 0); assert.equal(h.counts.writes, 0);
});

test('single tone mappings and selecting then deselecting keep the same comparison key', async () => {
  const before = profile({ tones: undefined, tone: 'tranquilo' });
  const h = harness(before, profile()); await h.save();
  assert.equal(h.counts.requests, 0);
  const reverted = harness(profile(), profile());
  reverted.input.profile.tones.push('directa'); reverted.input.profile.tones.pop();
  await reverted.save(); assert.equal(reverted.counts.requests, 0);
});

test('removing a preference, a style or the name is a meaningful change', async () => {
  const before = profile({ tones: ['calma', 'directa'], customTone: 'Frases cortas' });
  for (const change of [{ nickname: '' }, { customTone: '' }, { tones: ['calma'] }]) {
    const h = harness(before, { ...before, ...change });
    await h.save(); assert.equal(h.counts.requests, 0);
  }
});

test('internal text differences and case are preserved as real edits', () => {
  assert.notEqual(personaProfileKey(profile()), personaProfileKey(profile({ nickname: 'alex' })));
  assert.notEqual(personaProfileKey(profile({ customTone: 'Más calma' })),
    personaProfileKey(profile({ customTone: 'Más  calma' })));
});

test('AI disabled or unavailable uses local files; enabling it alone never sends old data', async () => {
  const h = harness(profile(), profile({ nickname: 'Sara' }), { aiEnabled: false });
  await h.save(); h.approve(); h.input.aiEnabled = true; await h.save();
  assert.deepEqual(h.counts, { requests: 0, writes: 1, records: 0 });
});

test('missing, invalid or stale files on an unchanged approved profile are repaired locally', async () => {
  for (const options of [
    { files: emptyPersonaFiles() }, { files: { soulMd: 'x'.repeat(20001), userMd: 'u', memoryMd: 'm' } },
    { filesProfileKey: 'previous-profile' }
  ]) {
    const h = harness(profile(), profile(), options); await h.save();
    assert.equal(h.counts.requests, 0); assert.equal(h.counts.writes, 1);
    assert.match(h.input.files.userMd, /Alex/);
  }
});

test('timeout, provider errors and invalid output fall back once without automatic token retries', async () => {
  for (const failure of ['timeout', '429', 'invalid']) {
    const h = harness(profile(), profile({ nickname: 'Sara' }), { wasCompleted: false, files: emptyPersonaFiles() });
    h.port.generate = async () => {
      h.counts.requests++;
      if (failure === 'invalid') return emptyPersonaFiles();
      throw new Error(failure);
    };
    assert.match(await h.save(), /plantilla local/);
    // Even if approval persistence was interrupted, this attempted data cannot spend again.
    await h.save();
    assert.equal(h.counts.requests, 1);
    assert.match(h.input.files.userMd, /Sara/);
  }
});

test('failure to persist the attempt prevents the network call', async () => {
  const h = harness(profile(), profile({ nickname: 'Sara' }), { wasCompleted: false, files: emptyPersonaFiles() });
  h.port.recordAttempt = async () => { throw new Error('storage unavailable'); };
  await h.save();
  assert.equal(h.counts.requests, 0); assert.equal(h.counts.writes, 1);
});

test('file write failure after a paid response cannot cause a second request', async () => {
  const h = harness(profile(), profile({ nickname: 'Sara' }), { wasCompleted: false, files: emptyPersonaFiles() });
  const writeFiles = h.port.writeFiles;
  h.port.writeFiles = () => { throw new Error('disk full'); };
  await assert.rejects(h.save(), /disk full/);
  h.port.writeFiles = writeFiles;
  await h.save();
  assert.equal(h.counts.requests, 1);
  assert.match(h.input.files.userMd, /Sara/);
});

test('new approved answers update the factual profile locally without erasing learned memory', async () => {
  const h = harness(profile(), profile({ currentNeed: 'Retomar lectura', difficulties: ['start'], dayRhythm: 'variable', suggestionWindows: ['open'] }));
  h.input.files.memoryMd += '\nHecho aprendido anteriormente.';
  await h.save();
  assert.equal(h.counts.requests, 0);
  assert.match(h.input.files.userMd, /Empezar lo pendiente/);
  assert.match(h.input.files.userMd, /Cambian según el día/);
  assert.match(h.input.files.userMd, /Solo cuando abra Numa/);
  assert.match(h.input.files.memoryMd, /Hecho aprendido anteriormente/);
  assert.doesNotMatch(h.input.files.userMd, /estudiante|empleado/);
});

test('the richest supported stable profile fits USER without dropping approved answers', async () => {
  const h = harness(profile(), profile({ nickname: 'ñ'.repeat(40), context: 'á'.repeat(600),
    tones: ['calma', 'directa', 'motivadora'], customTone: 'é'.repeat(240),
    difficulties: ['time', 'changes'], dayRhythm: 'variable', suggestionWindows: ['morning', 'afternoon', 'evening'] }));
  await h.save();
  assert.ok(h.input.files.userMd.length <= 1800);
  assert.match(h.input.files.userMd, /á{600}/); assert.match(h.input.files.soulMd, /é{240}/);
  assert.match(h.input.files.userMd, /Noche/);
});

test('restart after sending a request suppresses reissue and replaces stale files locally', async () => {
  const changed = profile({ nickname: 'Sara' });
  const persisted = { attemptedProfileKey: personaProfileKey(changed), filesProfileKey: personaProfileKey(profile()) };
  const h = harness(profile(), changed, JSON.parse(JSON.stringify(persisted)));
  await h.save();
  assert.equal(h.counts.requests, 0); assert.match(h.input.files.userMd, /Sara/);
});

test('a new profile edit after a failed initialization preserves memory without another call', async () => {
  const h = harness(profile(), profile({ nickname: 'Sara' }), { attemptedProfileKey: personaProfileKey(profile({ nickname: 'Sara' })) });
  await h.save(); h.approve();
  h.input.profile = profile({ nickname: 'Luz' }); await h.save();
  assert.equal(h.counts.requests, 0);
});
