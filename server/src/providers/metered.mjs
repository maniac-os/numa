// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Providers bound to the caller's daily quota for one request: the quota is reserved before the
// provider runs, and a call whose consumption is uncertain keeps its reservation.
import { ApiError } from '../domain.mjs';
import { clipSeconds } from './transcribe.mjs';

export function meteredModel({ quotas, installation, network = '', complete }) {
  return async payload => {
    try { quotas.reserveCall(installation, network); }
    catch (error) {
      if (error.message === 'installation_quota') throw new ApiError(429, 'daily_quota', 'Por hoy ya usaste tu asistencia con IA. Puedes seguir con tus ideas y recordatorios.');
      throw error;
    }
    return complete(payload);
  };
}

// Speech providers are tried in order; each is (wav, sampleRate, signal) => text. The installation's
// daily seconds always apply, whichever provider answers.
export function meteredSpeech({ quotas, installation, network = '', providers, timeoutMs = 10000 }) {
  return async (wav, sampleRate) => {
    try { quotas.reserveSpeech(Math.min(30, clipSeconds(wav, sampleRate)), installation, network); }
    catch (error) {
      if (error.message === 'installation_quota') throw new ApiError(429, 'daily_quota', 'Por hoy ya usaste el dictado. Puedes escribir.');
      throw error;
    }
    for (const run of providers) {
      try {
        const text = await run(wav, sampleRate, AbortSignal.timeout(timeoutMs));
        if (text) return text;
      } catch { /* next provider */ }
    }
    throw new ApiError(502, 'speech_unavailable', 'No pude transcribir. Vuelve a grabar o escribe.');
  };
}
