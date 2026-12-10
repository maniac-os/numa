// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Self-hosted Numa server: Node's HTTP server in front of the API router, with SQLite for quotas and
// in-memory rate limits. Model, speech and external providers are built from the environment and
// injected per request; a caller never selects a provider, model or key. See server/README.md.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { handle, AI_PATHS, SECURITY_HEADERS, servedRoute } from '../router.mjs';
import { openDatabase } from './sqlite.mjs';
import { memoryLimiter } from '../rate-limiter.mjs';
import { UsageQuotas, dailyLimits, usageKeys, QUOTA_TIME_ZONE } from '../quotas.mjs';
import { meteredModel, meteredSpeech } from '../providers/metered.mjs';
import { openAiChat, openAiTranscription } from '../providers/openai.mjs';
import { bedrockChat, DEFAULT_BEDROCK_MODEL } from '../providers/bedrock.mjs';
import { amazonTranscribe } from '../providers/transcribe.mjs';
import { ExternalQuota } from '../external/quota.mjs';
import { ExternalRuntime } from '../external/runtime.mjs';
import { MAX_AUDIO } from '../http.mjs';

// The installation identifier the watch sends to count its daily quota (a random UUID, not an account).
export const INSTALLATION_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const DEFAULT_DATA = new URL('../../data/', import.meta.url);

// Chat completion function for the configured provider, or null when none is configured.
export async function modelFromConfig(config) {
  if (config.MODEL_PROVIDER === 'openai') return openAiChat({ baseUrl: config.OPENAI_BASE_URL, apiKey: config.OPENAI_API_KEY, model: config.OPENAI_MODEL,
    reasoningEffort: config.OPENAI_REASONING_EFFORT || '' });
  if (config.MODEL_PROVIDER === 'bedrock') {
    const { BedrockRuntimeClient } = await import('@aws-sdk/client-bedrock-runtime');
    return bedrockChat({ client: new BedrockRuntimeClient({ region: config.BEDROCK_REGION || config.AWS_REGION, maxAttempts: 1 }), modelId: config.BEDROCK_MODEL_ID || DEFAULT_BEDROCK_MODEL });
  }
  if (config.MODEL_PROVIDER) throw new Error('unknown MODEL_PROVIDER: ' + config.MODEL_PROVIDER);
  return null;
}
// Speech providers in the order of SPEECH_PROVIDERS (comma separated: transcribe, openai).
export async function speechFromConfig(config) {
  const providers = [];
  for (const name of (config.SPEECH_PROVIDERS || '').split(',').map(value => value.trim()).filter(Boolean)) {
    if (name === 'transcribe') {
      const { TranscribeStreamingClient } = await import('@aws-sdk/client-transcribe-streaming');
      providers.push(amazonTranscribe({ client: new TranscribeStreamingClient({ region: config.TRANSCRIBE_REGION || config.AWS_REGION, maxAttempts: 1 }) }));
    } else if (name === 'openai') {
      providers.push(openAiTranscription({ baseUrl: config.OPENAI_STT_BASE_URL || config.OPENAI_BASE_URL, apiKey: config.OPENAI_STT_API_KEY || config.OPENAI_API_KEY,
        ...(config.OPENAI_STT_MODEL ? { model: config.OPENAI_STT_MODEL } : {}) }));
    } else throw new Error('unknown speech provider: ' + name);
  }
  return providers;
}
// Client address: the configured proxy header when the server runs behind a reverse proxy, else the socket.
function clientAddress(req, config) {
  const header = (config.TRUSTED_PROXY_HEADER || '').toLowerCase();
  const value = header ? req.headers[header] : req.socket.remoteAddress;
  const address = typeof value === 'string' ? value.split(',')[0].trim() : '';
  return address && address.length <= 64 ? address : '';
}

export async function createNumaServer(config = process.env, overrides = {}) {
  if (!config.SESSION_SECRET || config.SESSION_SECRET.length < 32) throw new Error('missing_configuration:SESSION_SECRET (32 characters or more)');
  const data = config.NUMA_DATA_DIR ? path.resolve(config.NUMA_DATA_DIR) : DEFAULT_DATA.pathname;
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  const quotas = new UsageQuotas(path.join(data, 'usage.sqlite'), dailyLimits(config), config.QUOTA_TIME_ZONE || QUOTA_TIME_ZONE);
  const externalQuota = new ExternalQuota(path.join(data, 'external-providers.sqlite'));
  const database = openDatabase(path.join(data, 'numa.sqlite'));
  // The legal bundle file holds { manifest, privacy, terms } and, optionally, `archive`: earlier bundles
  // of the same documents whose acceptance stays valid after an editorial change.
  const legal = config.LEGAL_BUNDLE_PATH ? JSON.parse(fs.readFileSync(config.LEGAL_BUNDLE_PATH, 'utf8')) : null;
  const complete = 'complete' in overrides ? overrides.complete : await modelFromConfig(config);
  const speech = overrides.speech ?? await speechFromConfig(config);
  const base = {
    SESSION_SECRET: config.SESSION_SECRET, AMBIENT_DB: database, GLOBAL_DAILY_CALLS: config.GLOBAL_DAILY_CALLS || '1000',
    IP_LIMITER: memoryLimiter(30), SESSION_LIMITER: memoryLimiter(20), TOOL_LIMITER: memoryLimiter(80),
    ...(legal ? { LEGAL_BUNDLE: { manifest: legal.manifest, privacy: legal.privacy, terms: legal.terms }, LEGAL_ARCHIVE: Array.isArray(legal.archive) ? legal.archive : [] } : {}),
    // External tool keys are read by the runtime only; never returned to clients.
    WEATHERAPI_API_KEY: config.WEATHERAPI_API_KEY, GEOAPIFY_API_KEY: config.GEOAPIFY_API_KEY,
    BRAVE_SEARCH_API_KEY: config.BRAVE_SEARCH_API_KEY, TAVILY_API_KEY: config.TAVILY_API_KEY
  };
  base.EXTERNAL_RUNTIME = new ExternalRuntime({ env: base, quota: externalQuota, ...(overrides.fetcher ? { fetcher: overrides.fetcher } : {}) });

  // Retention: nothing but short-lived counters stays on this server. Runs at start and every six hours;
  // only row counts are logged.
  const log = overrides.log ?? (line => console.log(new Date().toISOString() + ' ' + line));
  function purge() {
    try {
      const removed = { usage: quotas.purge(), external: externalQuota.purge(), turns: database.purge() };
      log('retention purge ' + Object.entries(removed).map(([name, rows]) => name + '=' + rows).join(' '));
    } catch { log('retention purge failed'); }
  }
  purge();
  const timer = setInterval(purge, 6 * 3600000); timer.unref();

  function requestEnv(installation, network) {
    const env = { ...base };
    if (complete) env.AI_COMPLETION = meteredModel({ quotas, installation, network, complete });
    if (speech.length) env.AI_TRANSCRIBE = meteredSpeech({ quotas, installation, network, providers: speech });
    return env;
  }
  const json = (res, status, value, extra = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...extra }); res.end(JSON.stringify(value)); };

  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://local').pathname;
    try {
      if (req.method === 'GET' && pathname === '/health') { json(res, 200, { service: 'numa', status: 'ok' }); return; }
      // Browsers never call this API: any Origin header is refused. With PUBLIC_HOST, other hosts are too.
      const ip = clientAddress(req, config);
      if ((config.PUBLIC_HOST && (req.headers.host || '').split(':')[0] !== config.PUBLIC_HOST) || !ip || req.headers.origin) { json(res, 403, { error: { code: 'forbidden' } }); return; }
      // Only the routes of the watch client exist here; nothing else is read or forwarded.
      if (!servedRoute(req.method, pathname)) { json(res, 404, { error: { code: 'not_found', message: 'Operación no disponible.' } }); return; }
      const header = req.headers['x-numa-installation'];
      const installation = typeof header === 'string' && INSTALLATION_PATTERN.test(header) ? header : '';
      // Without a valid installation header the caller is counted by its network address alone.
      const usage = usageKeys(config.SESSION_SECRET, installation || 'network:' + ip, ip);
      const chunks = []; let length = 0;
      for await (const chunk of req) { length += chunk.length; if (length > MAX_AUDIO) { json(res, 413, { error: { code: 'too_large' } }); return; } chunks.push(chunk); }
      const body = Buffer.concat(chunks);
      const ai = AI_PATHS.includes(pathname), dictation = pathname === '/v1/transcriptions';
      if (ai && !quotas.available(usage.installation, usage.network, dictation ? 'speech' : 'calls')) {
        log(req.method + ' ' + pathname + ' 429 daily_quota');
        json(res, 429, { error: { code: 'daily_quota', message: dictation ? 'Por hoy ya usaste el dictado. Puedes escribir.' : 'Por hoy ya usaste tu asistencia con IA. Puedes seguir con tus ideas y recordatorios.' } }, { 'Retry-After': '3600' });
        return;
      }
      const env = ai ? requestEnv(usage.installation, usage.network) : base;
      // The client address reaches the API only through this server-set header.
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([name]) => !['cookie', 'x-numa-client-ip'].includes(name)).map(([name, value]) => [name, String(value)]));
      headers['x-numa-client-ip'] = ip;
      const request = new Request('http://' + (config.PUBLIC_HOST || 'localhost') + req.url, { method: req.method, headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body } : {}) });
      const result = await handle(request, env);
      const bytes = Buffer.from(await result.arrayBuffer());
      let detail = '';
      if (result.status >= 400) { try { const failure = JSON.parse(bytes.toString('utf8')).error || {}; detail = ' ' + String(failure.code || '') + (result.status >= 500 && typeof failure.message === 'string' ? ' (' + failure.message.slice(0, 120) + ')' : ''); } catch { /* not JSON */ } }
      // Route, status, the server's own error code and, for 5xx, its fixed rule message. Never request or model content;
      // only operational metadata: the agent step number and mode, and the external tool name.
      let trace = '';
      if (['/v2/recommendations/step', '/v2/recommendations/tool', '/v2/agent/step'].includes(pathname)) {
        try {
          const sent = JSON.parse(body.toString('utf8'));
          if (Number.isInteger(sent.step)) trace += ' step=' + (sent.step + 1);
          if (pathname === '/v2/agent/step') trace += ' mode=' + (typeof sent.mode === 'string' ? sent.mode.slice(0, 20) : 'user');
          const name = sent.call?.function?.name;
          if (typeof name === 'string' && /^[a-z_]{1,40}$/.test(name)) trace += ' tool=' + name;
        } catch { /* not JSON */ }
      }
      log(req.method + ' ' + pathname + ' ' + result.status + detail + trace);
      res.writeHead(result.status, Object.fromEntries(result.headers)); res.end(bytes);
    } catch {
      json(res, 502, { error: { code: 'server_failed', message: 'No pude completar la consulta.' } });
    }
  });
  server.on('close', () => { clearInterval(timer); base.EXTERNAL_RUNTIME.close(); quotas.close(); externalQuota.close(); database.close(); });
  return server;
}

if (import.meta.main) {
  const config = process.env;
  const server = await createNumaServer(config);
  const port = Number(config.PORT || 8788), host = config.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log('Numa server on ' + host + ':' + port + (config.MODEL_PROVIDER ? ' with ' + config.MODEL_PROVIDER : ' without a model provider')));
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
}
