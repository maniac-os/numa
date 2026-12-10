// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// WAV container for voice capture: mono 16-bit little-endian PCM behind a 44-byte header. Before sending
// a recording, every eighth sample is checked so that short, silent or very quiet audio is rejected.
export const WAV_HEADER_BYTES: number = 44;
// Below this RMS the recording is treated as too quiet.
export const WAV_MIN_RMS: number = 32;

export function encodeWav(sampleRate: number, chunks: ArrayBuffer[]): ArrayBuffer {
  const size = chunks.reduce((total: number, chunk: ArrayBuffer): number => total + chunk.byteLength, 0);
  const bytes = new Uint8Array(WAV_HEADER_BYTES + size);
  const view = new DataView(bytes.buffer);
  const put = (at: number, value: string): void => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
  put(0, 'RIFF'); view.setUint32(4, size + 36, true); put(8, 'WAVE'); put(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  put(36, 'data'); view.setUint32(40, size, true);
  let at = WAV_HEADER_BYTES;
  for (const chunk of chunks) { bytes.set(new Uint8Array(chunk), at); at += chunk.byteLength; }
  let energy: number = 0;
  let samples: number = 0;
  for (let offset = WAV_HEADER_BYTES; offset + 1 < bytes.length; offset += 16) {
    const value = view.getInt16(offset, true); energy += value * value; samples++;
  }
  // Less than 100 ms of audio (sampleRate / 5 bytes at two bytes per sample).
  if (bytes.length < WAV_HEADER_BYTES + sampleRate / 5 || samples === 0) throw new Error('No llegó audio suficiente. Habla un momento antes de terminar.');
  const rms = Math.sqrt(energy / samples);
  if (rms === 0) throw new Error('No recibí sonido del micrófono. Revisa que el micrófono del reloj esté activo.');
  if (rms < WAV_MIN_RMS) throw new Error('El sonido llegó muy bajo. Revisa el micrófono seleccionado y vuelve a grabar, o escribe.');
  return bytes.buffer;
}
