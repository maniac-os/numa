// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Amazon Bedrock Converse adapter. Numa builds OpenAI-shaped chat payloads; this module translates them
// to Converse and back. The server fixes the model: payload fields never select it.
import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { ApiError } from '../domain.mjs';
import { safeToolId, outputTokens } from './model.mjs';

export const DEFAULT_BEDROCK_MODEL = 'zai.glm-5';
// Request options of models with known Converse restrictions. Kimi K3 rejects the temperature field
// (ValidationException) and always reasons; Kimi K2.5 reasons with a fixed effort. Both get the full
// 8192 output tokens so they can still answer after reasoning.
const MODEL_OPTIONS = Object.freeze({
  'us.moonshotai.kimi-k3': Object.freeze({ temperature: false, fullOutput: true }),
  'moonshotai.kimi-k2.5': Object.freeze({ temperature: false, fullOutput: true, reasoningEffort: 'high' })
});

// Numa validates all domain constraints again after decoding. Bedrock's grammar
// accepts a narrower schema subset than our domain validators.
export function bedrockSchema(value) {
  if (Array.isArray(value)) return value.map(bedrockSchema);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) =>
    !['minimum', 'maximum', 'minLength', 'maxLength', 'maxItems'].includes(key))
    .map(([key, item]) => [key, bedrockSchema(item)]));
}

// A day plan may send up to DAY_PLAN_INPUT_BYTES (220 000) and its correction adds the previous answer
// (up to 8 000) and the rule message: the provider must accept that whole request.
export const MAX_CONVERSE_INPUT_BYTES = 240000;
export function converseInput(payload, modelId = DEFAULT_BEDROCK_MODEL) {
  if (!payload || !Array.isArray(payload.messages) || Buffer.byteLength(JSON.stringify(payload)) > MAX_CONVERSE_INPUT_BYTES) throw new Error('invalid_input');
  const options = MODEL_OPTIONS[modelId] || {};
  const maxTokens = options.fullOutput ? 8192 : outputTokens(payload);
  const messages = [], system = [];
  for (const m of payload.messages) {
    if (m.role === 'system') { system.push({ text: m.content }); continue; }
    let role, content;
    if (m.role === 'tool') {
      role = 'user'; content = [{ toolResult: { toolUseId: m.tool_call_id, content: [{ text: m.content }] } }];
    } else {
      if (!['assistant', 'user'].includes(m.role)) throw new Error('invalid_input');
      role = m.role; content = typeof m.content === 'string' && m.content ? [{ text: m.content }] : [];
      if (m.tool_calls) content.push(...m.tool_calls.map(t => ({ toolUse: { toolUseId: t.id, name: t.function.name, input: JSON.parse(t.function.arguments) } })));
    }
    if (!content.length) throw new Error('invalid_input');
    if (messages.at(-1)?.role === role) messages.at(-1).content.push(...content);
    else messages.push({ role, content });
  }
  const inferenceConfig = options.temperature === false ? { maxTokens } : { maxTokens, temperature: payload.response_format ? 0 : 0.2 };
  const input = { modelId, system, messages, inferenceConfig };
  if (options.reasoningEffort) input.additionalModelRequestFields = { reasoning_effort: options.reasoningEffort };
  if (payload.response_format?.json_schema) {
    const f = payload.response_format.json_schema;
    input.outputConfig = { textFormat: { type: 'json_schema', structure: { jsonSchema: { name: f.name, schema: JSON.stringify(bedrockSchema(f.schema)) } } } };
  }
  if (payload.tools?.length) {
    input.toolConfig = { tools: payload.tools.map(t => ({ toolSpec: { name: t.function.name, description: t.function.description, inputSchema: { json: bedrockSchema(t.function.parameters) } } })),
      toolChoice: payload.tool_choice === 'none' ? undefined : { auto: {} } };
    // Bedrock has no portable "none" tool choice. Explicitly remove tools on the final step.
    if (payload.tool_choice === 'none') {
      delete input.toolConfig.toolChoice;
      input.system.push({ text: 'Este es el último paso. Responde en texto; no solicites ninguna herramienta adicional.' });
    }
  }
  return input;
}

export function completion(result) {
  if (!['end_turn', 'tool_use', 'stop_sequence'].includes(result.stopReason)) throw new Error('incomplete_response');
  const blocks = result.output?.message?.content || [];
  const calls = blocks.filter(b => b.toolUse).map(b => ({ id: safeToolId(b.toolUse.toolUseId), type: 'function', function: {
    name: b.toolUse.name, arguments: JSON.stringify(b.toolUse.input) } }));
  return { choices: [{ message: { role: 'assistant', content: blocks.filter(b => typeof b.text === 'string').map(b => b.text).join('') || null,
    ...(calls.length ? { tool_calls: calls } : {}) } }], usage: result.usage };
}

// Returns the chat completion function for one Bedrock model. Never surfaces upstream messages.
export function bedrockChat({ client, modelId = DEFAULT_BEDROCK_MODEL, timeoutMs = 135000, send = (command, options) => client.send(command, options) }) {
  return async input => {
    let result;
    try {
      result = await send(new ConverseCommand(converseInput(input, modelId)), { abortSignal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (error?.name === 'ThrottlingException') throw new ApiError(429, 'provider_limit', 'Numa necesita una pausa. Inténtalo en un momento.');
      throw new ApiError(502, 'provider_failed', 'No pude consultar la IA. Tus datos siguen en el reloj.');
    }
    try { return completion(result); }
    catch { throw new ApiError(502, 'provider_failed', 'La IA no pudo completar la consulta.'); }
  };
}
