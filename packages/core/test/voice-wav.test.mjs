// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, WAV_HEADER_BYTES, WAV_MIN_RMS } from '../src/audio/VoiceWav.ts';

function pcm(samples, value) {
  const buffer = new ArrayBuffer(samples * 2), view = new DataView(buffer);
  for (let i = 0; i < samples; i++) view.setInt16(i * 2, typeof value === 'function' ? value(i) : value, true);
  return buffer;
}
const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));

test('the header describes mono 16-bit PCM and the chunks follow in order', () => {
  const first = pcm(4000, i => Math.round(3000 * Math.sin(i / 7))), second = pcm(3, -900);
  const bytes = new Uint8Array(encodeWav(16000, [first, second])), view = new DataView(bytes.buffer);
  const size = first.byteLength + second.byteLength;
  assert.equal(bytes.length, WAV_HEADER_BYTES + size);
  assert.equal(ascii(bytes, 0, 4), 'RIFF'); assert.equal(view.getUint32(4, true), size + 36);
  assert.equal(ascii(bytes, 8, 8), 'WAVEfmt '); assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1, 'PCM'); assert.equal(view.getUint16(22, true), 1, 'mono');
  assert.equal(view.getUint32(24, true), 16000); assert.equal(view.getUint32(28, true), 32000);
  assert.equal(view.getUint16(32, true), 2); assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(bytes, 36, 4), 'data'); assert.equal(view.getUint32(40, true), size);
  assert.deepEqual(bytes.subarray(WAV_HEADER_BYTES, WAV_HEADER_BYTES + first.byteLength), new Uint8Array(first));
  assert.deepEqual(bytes.subarray(WAV_HEADER_BYTES + first.byteLength), new Uint8Array(second));
});

test('short, silent and very quiet recordings are rejected with a message for the person', () => {
  assert.throws(() => encodeWav(16000, [pcm(1000, 2000)]), /No llegó audio suficiente/);
  assert.throws(() => encodeWav(16000, []), /No llegó audio suficiente/);
  assert.throws(() => encodeWav(16000, [pcm(8000, 0)]), /No recibí sonido del micrófono/);
  assert.throws(() => encodeWav(16000, [pcm(8000, WAV_MIN_RMS - 12)]), /El sonido llegó muy bajo/);
  assert.equal(encodeWav(16000, [pcm(8000, WAV_MIN_RMS)]).byteLength, WAV_HEADER_BYTES + 16000, 'the threshold itself is accepted');
});

test('the minimum length scales with the sample rate', () => {
  assert.throws(() => encodeWav(48000, [pcm(4000, 900)]), /No llegó audio suficiente/);
  assert.equal(encodeWav(48000, [pcm(4801, 900)]).byteLength, WAV_HEADER_BYTES + 9602);
});
