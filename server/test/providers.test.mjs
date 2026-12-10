// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { converseInput, completion, bedrockChat, DEFAULT_BEDROCK_MODEL } from '../src/providers/bedrock.mjs';
import { chatCompletion, parseModelJson, safeToolId } from '../src/providers/model.mjs';
import { openAiChat, openAiTranscription } from '../src/providers/openai.mjs';
import { pcm16k, clipSeconds } from '../src/providers/transcribe.mjs';
import { meteredModel, meteredSpeech } from '../src/providers/metered.mjs';
import { UsageQuotas, DAILY_LIMITS, dailyLimits } from '../src/quotas.mjs';

const INSTALL = '0f8fad5b-d9cb-469f-a165-70867728950e';
const usage = { inputTokens: 10000, outputTokens: 500 };
const quotasFor = (t, limits) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'numa-providers-'));
  const quotas = new UsageQuotas(path.join(dir, 'usage.sqlite'), limits);
  t.after(() => { quotas.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return quotas;
};
function wav(rate, seconds, value = 1000) {
  const samples = rate * seconds, bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(value, 44 + i * 2);
  return new Uint8Array(bytes);
}

test('tools and receipts survive the Converse translation and the server fixes the model', () => {
  const input = converseInput({ model: 'attacker-model', _numaModel: 'attacker-model', messages: [{ role: 'system', content: 'Numa' }, { role: 'user', content: 'hola' },
    { role: 'assistant', tool_calls: [{ id: 'a', function: { name: 'memory_read', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'a', content: '{"status":"committed"}' }],
    tools: [{ function: { name: 'memory_read', description: 'read', parameters: { type: 'object', additionalProperties: false, properties: {} } } }] });
  assert.equal(input.modelId, DEFAULT_BEDROCK_MODEL, 'payload fields never select the model');
  assert.equal(converseInput({ messages: [{ role: 'user', content: 'hola' }] }, 'other.model').modelId, 'other.model');
  assert.equal(input.messages[1].content[0].toolUse.name, 'memory_read');
  assert.equal(input.messages[2].content[0].toolResult.toolUseId, 'a');
  const result = completion({ stopReason: 'tool_use', output: { message: { content: [{ reasoningContent: { reasoningText: { text: 'private' } } }, { toolUse: { toolUseId: 'b', name: 'memory_read', input: {} } }] } }, usage: { inputTokens: 8, outputTokens: 6 } });
  assert.equal(result.choices[0].message.tool_calls[0].function.arguments, '{}');
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.throws(() => completion({ stopReason: 'max_tokens' }), /incomplete/);
});

test('an explicit output cap bypasses the default reasoning allowance only when requested', async () => {
  const payload = { messages: [{ role: 'user', content: 'Cierre breve' }], max_completion_tokens: 512 };
  const env = { AI_COMPLETION: async value => converseInput(value) };
  assert.equal((await chatCompletion(env, { body: JSON.stringify(payload) })).inferenceConfig.maxTokens, 4096);
  const capped = await chatCompletion(env, { body: JSON.stringify(payload) }, { honorRequestedTokens: true });
  assert.deepEqual(capped.inferenceConfig, { maxTokens: 512, temperature: 0.2 });
  assert.equal(converseInput({ ...payload, _numaHonorTokenLimit: true, max_completion_tokens: 99999 }).inferenceConfig.maxTokens, 8192);
});

test('structured schema removes unsupported constraints but preserves source enums', () => {
  const input = converseInput({ messages: [{ role: 'user', content: 'perfil' }], response_format: { json_schema: { name: 'profile', schema: {
    type: 'object', additionalProperties: false, properties: { names: { type: 'array', maxItems: 4, items: { type: 'string', enum: ['declared'] } } }, required: ['names'] } } } });
  const schema = JSON.parse(input.outputConfig.textFormat.structure.jsonSchema.schema);
  assert.equal(schema.properties.names.maxItems, undefined);
  assert.deepEqual(schema.properties.names.items.enum, ['declared']);
});

test('provider adapter preserves product input and never adds a literal personality policy', () => {
  const data = { persona: { styles: [{ description: 'Brief.', instruction: 'Use steps.' }] }, profile: { customTone: 'Be clear.' } };
  const input = converseInput({ messages: [{ role: 'user', content: JSON.stringify(data) }], response_format: { json_schema: {
    name: 'numa_persona', schema: { type: 'object', properties: {}, additionalProperties: false } } } });
  assert.equal(input.inferenceConfig.temperature, 0);
  assert.deepEqual(JSON.parse(input.messages[0].content[0].text), data);
  assert.deepEqual(input.system, []);
});

test('models with Converse restrictions get their own request options', () => {
  const messages = [{ role: 'user', content: 'hola' }];
  assert.deepEqual(converseInput({ messages }, 'us.moonshotai.kimi-k3').inferenceConfig, { maxTokens: 8192 }, 'Kimi K3 rejects temperature and always reasons: full output');
  assert.deepEqual(converseInput({ messages }, 'moonshotai.kimi-k2.5').additionalModelRequestFields, { reasoning_effort: 'high' });
  assert.equal(converseInput({ messages }).inferenceConfig.temperature, 0.2);
  assert.throws(() => converseInput({ messages: [{ role: 'user', content: 'x'.repeat(240001) }] }), /invalid_input/);
});

test('model tool-call IDs are normalised to the format Numa and Bedrock accept', () => {
  assert.equal(safeToolId('functions.weather_current:0'), 'functions_weather_current_0');
  assert.equal(safeToolId('tooluse_AbC-123'), 'tooluse_AbC-123', 'valid IDs are kept');
  const value = completion({ stopReason: 'tool_use', usage, output: { message: { content: [{ reasoningContent: { reasoningText: { text: 'pienso' } } },
    { toolUse: { toolUseId: 'functions.web_search:1', name: 'web_search', input: { query: 'museos' } } }] } } });
  assert.equal(value.choices[0].message.tool_calls[0].id, 'functions_web_search_1');
  assert.equal(value.choices[0].message.content, null, 'reasoning is never returned as visible text');
});

test('Bedrock failures map to stable errors without leaking details', async () => {
  let sent;
  const chat = bedrockChat({ modelId: 'zai.glm-5', send: async command => { sent = command.input; return { stopReason: 'end_turn', output: { message: { content: [{ text: '{"ok":true}' }] } }, usage }; } });
  const result = await chat({ model: 'attacker', messages: [{ role: 'user', content: 'hola' }] });
  assert.equal(sent.modelId, 'zai.glm-5');
  assert.equal(result.choices[0].message.content, '{"ok":true}');
  const failing = name => bedrockChat({ send: async () => { const e = new Error('secret upstream detail'); e.name = name; throw e; } });
  await assert.rejects(failing('ValidationException')({ messages: [{ role: 'user', content: 'hola' }] }), error => error.code === 'provider_failed' && !/secret/.test(error.message));
  await assert.rejects(failing('ThrottlingException')({ messages: [{ role: 'user', content: 'hola' }] }), error => error.status === 429 && error.code === 'provider_limit');
  const truncated = bedrockChat({ send: async () => ({ stopReason: 'max_tokens', output: { message: { content: [] } } }) });
  await assert.rejects(truncated({ messages: [{ role: 'user', content: 'hola' }] }), error => error.code === 'provider_failed');
});

test('raw line breaks inside model JSON strings are escaped losslessly; other invalid JSON still fails', () => {
  const raw = '{"memory":{"entries":[{"text":"• Uno\n• Dos","sourceIds":["currentNeed"]}]},"q":"a \\" b"}';
  assert.equal(parseModelJson(raw).memory.entries[0].text, '• Uno\n• Dos');
  assert.equal(parseModelJson(raw).q, 'a " b');
  assert.deepEqual(parseModelJson('{"a":1}\n'), { a: 1 }, 'whitespace between tokens stays valid');
  assert.throws(() => parseModelJson('{"a":1} texto'));
  assert.throws(() => parseModelJson('{"a":"sin cierre}'));
});

test('without an injected model provider every model call fails closed', async () => {
  await assert.rejects(chatCompletion({}, { body: '{"messages":[]}' }), error => error.status === 503 && error.code === 'not_configured');
  await assert.rejects(chatCompletion({ AI_COMPLETION: 'not a function' }, { body: '{"messages":[]}' }), error => error.code === 'not_configured');
});

test('OpenAI-compatible chat sends the fixed model and key with the product fields only', async () => {
  let request;
  const chat = openAiChat({ baseUrl: 'https://llm.example.invalid/v1/', apiKey: 'server-key', model: 'fixed-model', fetcher: async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return Response.json({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'functions.web_search:0', type: 'function', function: { name: 'web_search', arguments: '{}' } }] } }], usage: { prompt_tokens: 3 } });
  } });
  const result = await chat({ model: 'attacker', _numaModel: 'attacker', reasoning_effort: 'high', temperature: 0.2, max_completion_tokens: 900,
    messages: [{ role: 'user', content: 'hola' }], response_format: { type: 'json_object' }, parallel_tool_calls: false });
  assert.equal(request.url, 'https://llm.example.invalid/v1/chat/completions');
  assert.equal(request.options.headers.Authorization, 'Bearer server-key');
  assert.deepEqual(Object.keys(request.body).sort(), ['max_completion_tokens', 'messages', 'model', 'parallel_tool_calls', 'response_format', 'temperature']);
  assert.equal(request.body.model, 'fixed-model');
  assert.equal(request.body.max_completion_tokens, 4096, 'the same output allowance as every provider');
  assert.equal(result.choices[0].message.tool_calls[0].id, 'functions_web_search_0');
  assert.equal(result.choices[0].message.content, null);
  const reasoning = openAiChat({ baseUrl: 'https://llm.example.invalid/v1', model: 'm', reasoningEffort: 'low', fetcher: async (url, options) => { request = JSON.parse(options.body); return Response.json({ choices: [{ message: { content: 'ok' } }] }); } });
  assert.equal((await reasoning({ messages: [] })).choices[0].message.content, 'ok');
  assert.equal(request.reasoning_effort, 'low', 'reasoning effort only when the operator configures it');
  assert.throws(() => openAiChat({ baseUrl: '', model: 'm' }), /openai_not_configured/);
});

test('OpenAI-compatible failures keep rate limits and never return upstream content', async () => {
  const failing = (status, body = { secret: 'DO NOT RETURN UPSTREAM CONTENT' }) => openAiChat({ baseUrl: 'https://llm.example.invalid/v1', model: 'm', fetcher: async () => Response.json(body, { status }) });
  await assert.rejects(failing(429)({ messages: [] }), error => error.status === 429 && error.code === 'provider_limit');
  await assert.rejects(failing(401)({ messages: [] }), error => error.code === 'provider_failed' && !/UPSTREAM/.test(error.message));
  await assert.rejects(failing(200, { nothing: true })({ messages: [] }), error => error.code === 'provider_failed');
  const offline = openAiChat({ baseUrl: 'https://llm.example.invalid/v1', model: 'm', fetcher: async () => { throw new Error('ECONNREFUSED secret'); } });
  await assert.rejects(offline({ messages: [] }), error => error.code === 'provider_failed' && !/secret/.test(error.message));
});

test('the metered model counts the caller network and answers with the daily quota error', async t => {
  const quotas = quotasFor(t, dailyLimits({ DAILY_CALLS: '1', NETWORK_FACTOR: '1' }));
  let calls = 0;
  const call = installation => meteredModel({ quotas, installation, network: 'address-a', complete: async () => { calls++; return { choices: [{ message: { content: 'hola' } }] }; } })({ messages: [] });
  await call('one');
  await assert.rejects(() => call('two'), error => error.status === 429 && error.code === 'daily_quota');
  assert.equal(calls, 1, 'a refused call never reaches the provider');
});

test('48 kHz audio is decimated to 16 kHz PCM; 16 kHz passes through; clip length rounds up', () => {
  const pcm = pcm16k(wav(48000, 1), 48000);
  assert.equal(pcm.length, 16000 * 2); assert.equal(pcm.readInt16LE(0), 1000);
  assert.equal(pcm16k(wav(16000, 1), 16000).length, 32000);
  assert.equal(clipSeconds(wav(16000, 3), 16000), 3);
});

test('speech providers run in order and timeouts move on to the next one', async t => {
  const quotas = quotasFor(t);
  const speech = providers => meteredSpeech({ quotas, installation: INSTALL, timeoutMs: 20, providers });
  assert.equal(await speech([async () => 'hola desde el primero', async () => 'no'])(wav(16000, 2), 16000), 'hola desde el primero');
  assert.equal(await speech([async () => { throw new Error('SubscriptionRequiredException'); }, async () => 'hola desde el segundo'])(wav(16000, 2), 16000), 'hola desde el segundo');
  assert.equal(await speech([(audio, rate, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')))), async () => 'rescate'])(wav(16000, 1), 16000), 'rescate');
  assert.equal(await speech([async () => '', async () => 'texto'])(wav(16000, 1), 16000), 'texto', 'an empty answer moves on');
  await assert.rejects(speech([async () => { throw new Error('x'); }, async () => { throw new Error('y'); }])(wav(16000, 1), 16000), error => error.code === 'speech_unavailable');
});

test('the daily seconds of an installation stop dictation whichever provider answers', async t => {
  const speech = meteredSpeech({ quotas: quotasFor(t), installation: INSTALL, providers: [async () => 'ok'] });
  for (let i = 0; i < DAILY_LIMITS.speechSeconds / 20; i++) await speech(wav(16000, 20), 16000);
  await assert.rejects(speech(wav(16000, 20), 16000), error => error.code === 'daily_quota');
});

test('OpenAI-compatible transcription sends the WAV clip as multipart with the server key and reads text', async () => {
  let request;
  const transcribe = openAiTranscription({ baseUrl: 'https://stt.example.invalid/openai/v1', apiKey: 'server-key', fetcher: async (url, options) => {
    request = { url, options }; return Response.json({ text: ' hola ' }); } });
  assert.equal(await transcribe(wav(16000, 1), 16000), 'hola');
  assert.equal(request.url, 'https://stt.example.invalid/openai/v1/audio/transcriptions');
  assert.equal(request.options.headers.Authorization, 'Bearer server-key');
  assert.equal(request.options.body.get('language'), 'es');
  assert.equal(request.options.body.get('model'), 'whisper-large-v3-turbo');
  assert.throws(() => openAiTranscription({ baseUrl: '' }), /openai_not_configured/);
  const limited = openAiTranscription({ baseUrl: 'https://stt.example.invalid/v1', fetcher: async () => new Response('', { status: 429 }) });
  await assert.rejects(limited(wav(16000, 1), 16000), /transcription_failed/);
});
