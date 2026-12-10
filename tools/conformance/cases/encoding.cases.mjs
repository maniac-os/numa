// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Byte-exact encodings the server depends on:
//   encodeWav(): the WAV the server transcribes (header, 16/48 kHz, silence checks).
//   copyProfile() + SHA-256: the answersFingerprint the server recomputes on /v1/persona/initialize.
import { createHash } from 'node:crypto';
import { loadModel } from '../lib.mjs';

function pcm(samples, value) {
  const buf = new ArrayBuffer(samples * 2), view = new DataView(buf);
  for (let i = 0; i < samples; i++) view.setInt16(i * 2, typeof value === 'function' ? value(i) : value, true);
  return buf;
}
const base = { nickname: 'Ana', context: 'Estudio de noche', tone: 'calma', tones: ['calma'], customTone: '', reminderTopics: ['study', 'work'], reminderDetails: 'Pagar la luz',
  currentNeed: 'Ordenar la semana', difficulties: ['olvidos'], dayRhythm: 'regular', suggestionWindows: ['morning', 'afternoon'], currentNeedId: 'need-1', currentNeedAt: 1765000000000 };

export default [{
  model: 'VoiceWav', zones: ['UTC'],
  load: () => loadModel('VoiceWav'),
  cases: m => {
    const wav = (rate, chunks) => {
      try {
        const bytes = Buffer.from(m.encodeWav(rate, chunks));
        return { bytes: bytes.length, header: bytes.subarray(0, m.WAV_HEADER_BYTES).toString('hex'), sha256: createHash('sha256').update(bytes).digest('hex') };
      } catch (error) { return { error: error.message }; }
    };
    return [
      { id: 'constants', covers: ['WAV_HEADER_BYTES', 'WAV_MIN_RMS'], run: () => ({ header: m.WAV_HEADER_BYTES, minRms: m.WAV_MIN_RMS }) },
      { id: 'wav.16k.tone', covers: ['encodeWav'], run: () => wav(16000, [pcm(8000, i => Math.round(3000 * Math.sin(i / 7))), pcm(4000, 500)]) },
      { id: 'wav.48k.tone', run: () => wav(48000, [pcm(24000, i => (i % 64) * 100 - 3200)]) },
      { id: 'wav.16k.too-short', run: () => wav(16000, [pcm(1000, 2000)]) },
      { id: 'wav.16k.silence', run: () => wav(16000, [pcm(8000, 0)]) },
      { id: 'wav.16k.too-quiet', run: () => wav(16000, [pcm(8000, 20)]) },
      { id: 'wav.16k.threshold', run: () => wav(16000, [pcm(8000, 32)]) },
      { id: 'wav.48k.odd-chunks', run: () => wav(48000, [pcm(4801, 900), pcm(3, -900), pcm(9600, i => (i & 1 ? 1 : -1) * 31)]) }
    ];
  }
}, {
  model: 'UserProfile', zones: ['UTC'],
  load: () => loadModel('UserProfile'),
  cases: m => {
    const variants = [['base', base], ['spaces', { ...base, nickname: '  Ana  ', customTone: '  directo  ', tones: [] }], ['single-tone', { ...base, tones: undefined, tone: 'directo' }],
      ['unknown-topics', { ...base, reminderTopics: ['study', 'nope', 'study', 'leisure'] }], ['empty', new m.UserProfile()], ['emoji', { ...base, nickname: 'Ána 🙂', reminderDetails: '“luz” — 300 $' }]];
    return variants.map(([id, value]) => ({ id: `fingerprint.${id}`, covers: ['UserProfile', 'copyProfile'], run: () => {
      const copy = m.copyProfile(value), text = JSON.stringify(copy);
      return { copy: JSON.parse(text), text, sha256: createHash('sha256').update(text, 'utf8').digest('hex') };
    } }));
  }
}];
