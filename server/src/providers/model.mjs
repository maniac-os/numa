// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Model calls of the routes and agents: one OpenAI-shaped payload in, one OpenAI-shaped completion out,
// through the provider the server injected for this request.
import { modelProvider } from './capabilities.mjs';
import { ApiError, PERSONA_COMMUNICATION_RULES } from '../domain.mjs';

export async function structured(env, name, properties, system, input, maxTokens = 1800) {
  const schema = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  const result = await chatCompletion(env, {
    body: JSON.stringify({ temperature: 0.2, reasoning_effort: 'medium', max_completion_tokens: maxTokens,
      messages: [{ role: 'system', content: system + ' ' + PERSONA_COMMUNICATION_RULES }, { role: 'user', content: JSON.stringify(input) }],
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } } })
  });
  try { return parseModelJson(result.choices[0].message.content); }
  catch { throw new ApiError(502, 'invalid_response', 'No entendí la respuesta del servicio. Puedes intentarlo otra vez.'); }
}
// Structured output can copy an approved multi-line answer with RAW line breaks inside a JSON string.
// Control characters are never valid inside JSON strings, so escaping only those is lossless; anything
// else still fails.
export function parseModelJson(text) {
  try { return JSON.parse(text); } catch (error) {
    if (typeof text !== 'string') throw error;
    let inside = false, escaped = false, repaired = '';
    for (const char of text) {
      if (inside && !escaped && char < ' ') { repaired += char === '\n' ? '\\n' : char === '\r' ? '\\r' : char === '\t' ? '\\t' : '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'); continue; }
      if (inside && !escaped && char === '\\') { escaped = true; repaired += char; continue; }
      if (!escaped && char === '"') inside = !inside;
      escaped = false; repaired += char;
    }
    return JSON.parse(repaired);
  }
}
// `honorRequestedTokens` lets a short closing step keep its small output cap instead of the reasoning
// allowance providers apply by default.
export async function chatCompletion(env, options, { honorRequestedTokens = false } = {}) {
  const provider = modelProvider(env);
  if (!provider) throw new ApiError(503, 'not_configured', 'Falta conectar la IA. Puedes continuar escribiendo.');
  const payload = JSON.parse(options.body);
  if (honorRequestedTokens) payload._numaHonorTokenLimit = true;
  return provider(payload);
}
// Tool-call IDs vary by model (some return «functions.weather_current:0»). Numa and Bedrock's own replay
// accept only letters, digits, «_» and «-»: normalise once, consistently for call and result.
export function safeToolId(value) { return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'call'; }
// Output allowance: reasoning is billed and counted as output, so a model gets at least 4096 tokens unless
// the step asked to keep its own smaller cap; never more than 8192.
export function outputTokens(payload) {
  return Math.max(payload._numaHonorTokenLimit === true ? 128 : 4096, Math.min(8192, payload.max_completion_tokens || 4096));
}
