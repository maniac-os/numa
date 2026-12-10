// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// OpenAI-compatible chat completions and transcriptions: any server that implements
// POST {baseUrl}/chat/completions and POST {baseUrl}/audio/transcriptions. The server fixes the model and
// the key; payload fields never select them, and upstream messages never reach the client.
import { ApiError } from '../domain.mjs';
import { safeToolId, outputTokens } from './model.mjs';

const FORWARDED = ['messages', 'temperature', 'response_format', 'tools', 'tool_choice', 'parallel_tool_calls'];
const endpoint = (baseUrl, path) => String(baseUrl).replace(/\/+$/, '') + path;
const authorization = apiKey => (apiKey ? { Authorization: `Bearer ${apiKey}` } : {});

// `reasoningEffort` is sent only when configured: models without reasoning reject the field.
export function openAiChat({ baseUrl, apiKey = '', model, reasoningEffort = '', timeoutMs = 135000, fetcher = (...args) => fetch(...args) }) {
  if (!baseUrl || !model) throw new Error('openai_not_configured');
  return async payload => {
    const body = { model, max_completion_tokens: outputTokens(payload) };
    for (const key of FORWARDED) if (payload[key] !== undefined) body[key] = payload[key];
    if (reasoningEffort) body.reasoning_effort = reasoningEffort;
    let result;
    try {
      result = await fetcher(endpoint(baseUrl, '/chat/completions'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...authorization(apiKey) },
        body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    } catch { throw new ApiError(502, 'provider_failed', 'No pude consultar la IA. Tus respuestas siguen en el reloj.'); }
    if (!result.ok) {
      if (result.status === 429) throw new ApiError(429, 'provider_limit', 'Numa necesita una pausa. Puedes continuar manualmente o intentar después.');
      throw new ApiError(502, 'provider_failed', 'No pude consultar la IA. Tus respuestas siguen en el reloj.');
    }
    let value;
    try { value = await result.json(); } catch { throw new ApiError(502, 'provider_failed', 'La IA no pudo completar la consulta.'); }
    const message = value?.choices?.[0]?.message;
    if (!message || typeof message !== 'object') throw new ApiError(502, 'provider_failed', 'La IA no pudo completar la consulta.');
    const calls = Array.isArray(message.tool_calls) && message.tool_calls.length ? message.tool_calls.map(call => ({ id: safeToolId(call.id), type: 'function',
      function: { name: call.function?.name, arguments: call.function?.arguments } })) : null;
    return { choices: [{ message: { role: 'assistant', content: typeof message.content === 'string' && message.content ? message.content : null,
      ...(calls ? { tool_calls: calls } : {}) } }], usage: value.usage };
  };
}

// Speech-to-text provider: (wav, sampleRate, signal) => text. Only the clip is sent. Errors are thrown
// as plain errors so the caller can try its next provider.
export function openAiTranscription({ baseUrl, apiKey = '', model = 'whisper-large-v3-turbo', language = 'es', fetcher = (...args) => fetch(...args) }) {
  if (!baseUrl) throw new Error('openai_not_configured');
  return async (wav, sampleRate, signal) => {
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'recording.wav');
    form.append('model', model); form.append('language', language); form.append('response_format', 'json');
    const result = await fetcher(endpoint(baseUrl, '/audio/transcriptions'), { method: 'POST', signal, headers: authorization(apiKey), body: form });
    if (!result.ok) throw new Error('transcription_failed');
    const body = await result.json();
    if (typeof body?.text !== 'string') throw new Error('transcription_failed');
    return body.text.trim();
  };
}
