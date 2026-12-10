// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Amazon Transcribe streaming in Mexican Spanish. The route validated a mono 16-bit PCM WAV (16 or 48 kHz,
// up to 20 s); audio is only processed in memory and is never written to disk.
import { StartStreamTranscriptionCommand } from '@aws-sdk/client-transcribe-streaming';

export function pcm16k(wav, sampleRate) {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const samples = Math.floor((wav.byteLength - 44) / 2);
  if (sampleRate === 16000) return Buffer.from(wav.buffer, wav.byteOffset + 44, samples * 2);
  if (sampleRate !== 48000) throw new Error('unsupported_rate');
  // 48 kHz -> 16 kHz: average each group of three samples (simple low-pass + decimation).
  const out = Buffer.alloc(Math.floor(samples / 3) * 2);
  for (let i = 0, o = 0; o < out.length; i += 3, o += 2) {
    const a = view.getInt16(44 + i * 2, true), b = view.getInt16(44 + (i + 1) * 2, true), c = view.getInt16(44 + (i + 2) * 2, true);
    out.writeInt16LE(Math.round((a + b + c) / 3), o);
  }
  return out;
}
export function clipSeconds(wav, sampleRate) { return Math.max(1, Math.ceil((wav.byteLength - 44) / (sampleRate * 2))); }

// Chunks of 100 ms (3200 bytes at 16 kHz).
export async function transcribeStreaming({ client, pcm, signal }) {
  async function* audio() { for (let at = 0; at < pcm.length; at += 3200) yield { AudioEvent: { AudioChunk: pcm.subarray(at, at + 3200) } }; }
  const response = await client.send(new StartStreamTranscriptionCommand({ LanguageCode: 'es-MX', MediaEncoding: 'pcm', MediaSampleRateHertz: 16000, AudioStream: audio() }), { abortSignal: signal });
  const parts = [];
  for await (const event of response.TranscriptResultStream) {
    for (const result of event.TranscriptEvent?.Transcript?.Results || []) {
      if (!result.IsPartial && result.Alternatives?.[0]?.Transcript) parts.push(result.Alternatives[0].Transcript);
    }
  }
  return parts.join(' ').trim();
}
// Speech-to-text provider: (wav, sampleRate, signal) => text.
export function amazonTranscribe({ client }) {
  return (wav, sampleRate, signal) => transcribeStreaming({ client, pcm: pcm16k(wav, sampleRate), signal });
}
