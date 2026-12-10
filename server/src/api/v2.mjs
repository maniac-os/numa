// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Numa API v2: conversation turns and the bounded memory agent. Conversation content is never stored;
// the database only keeps quota counters and turn identifiers that stop a turn from being charged twice.
import { modelProvider } from '../providers/capabilities.mjs';
import { structured } from '../providers/model.mjs';
import { agentStep, agentTranscript } from '../memory/agent-tools.mjs';
import { memoryAuthorization, memoryEvidence, declarationEvidence, memoryClock } from '../memory/policy.mjs';
import { boundedMemoryEvidence } from '@maniac-os/numa-core/memory/EvolvingMemory.ts';
import { response, authenticate, bodyJson } from '../http.mjs';
import { ApiError, text } from '../domain.mjs';
import { requireValue as check, identifier, snapshot, observations, validateReply, REPLY_PROPERTIES, AMBIENT_IDENTITY } from '../memory/conversation-policy.mjs';

export async function hash(value) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
// Reserves one model inference for a turn. The hosting server already meters model calls per
// installation and network; this personal limit is a backstop and GLOBAL_DAILY_CALLS caps the server.
export async function reserve(env, owner, turnId, dailyLimit = 1000) {
  const db = env.AMBIENT_DB;
  const day = new Date().toISOString().slice(0, 10);
  const personal = `${owner}:${day}`, global = `global:${day}`;
  const configured = Number(env.GLOBAL_DAILY_CALLS || 100);
  check(Number.isSafeInteger(configured) && configured > 0 && configured <= 1000, 'Cuota no configurada.', 503);
  await db.batch([stmt(db, 'INSERT OR IGNORE INTO quota(key) VALUES(?)', personal), stmt(db, 'INSERT OR IGNORE INTO quota(key) VALUES(?)', global)]);
  try {
    const result = await db.batch([
      stmt(db, `INSERT INTO inference_requests(owner,turn_id,created_at) SELECT ?,?,?
        WHERE (SELECT used FROM quota WHERE key=?)<? AND (SELECT used FROM quota WHERE key=?)<?`, owner, turnId, Date.now(), personal, dailyLimit, global, configured),
      stmt(db, `UPDATE quota SET used=used+1 WHERE key IN (?,?) AND changes()=1 AND EXISTS(SELECT 1 FROM inference_requests WHERE owner=? AND turn_id=?)`, personal, global, owner, turnId)
    ]);
    check(result[0].meta.changes === 1, 'Se agotó la capacidad de hoy. Puedes seguir manualmente.', 429, 'daily_quota');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(409, 'turn_already_reserved', 'Este turno ya se envió. No se repetirá el consumo automáticamente.');
  }
}
const ROUTES = ['/v2/conversation/turn', '/v2/agent/step'];

async function route(request, env) {
  const path = new URL(request.url).pathname;
  check(request.method === 'POST' && ROUTES.includes(path), 'Operación no disponible.', 404, 'not_found');
  check(env.AMBIENT_DB && env.IP_LIMITER && env.SESSION_LIMITER && env.SESSION_SECRET, 'El servicio aún no está configurado.', 503, 'not_configured');
  const ip = request.headers.get('X-Numa-Client-IP') || 'local';
  check((await env.IP_LIMITER.limit({ key: ip })).success, 'Espera un momento.', 429, 'rate_limit');
  const body = await bodyJson(request, path === '/v2/agent/step' ? 131072 : 12000);
  check(body && typeof body === 'object' && !Array.isArray(body));
  // Sessions are anonymous: the quota owner is derived from the network address and a server secret.
  await authenticate(request, env.SESSION_SECRET);
  const owner = 'ephemeral:' + await hash(ip + env.SESSION_SECRET);
  check((await env.SESSION_LIMITER.limit({ key: owner })).success, 'Espera un momento.', 429, 'rate_limit');
  check(body.aiConsent === true, 'Autoriza primero el procesamiento de IA.', 403);
  const turnId = identifier(body.turnId);
  const automaticMemory = path === '/v2/agent/step' || body.memoryAuthorization !== undefined ? memoryAuthorization(body, env) : false;
  const maintenance = body.mode === 'maintenance';
  check(body.mode === undefined || ['user', 'maintenance', 'memory_settings'].includes(body.mode));
  check(!['maintenance', 'memory_settings'].includes(body.mode) || (automaticMemory && path === '/v2/agent/step'));
  check(Array.isArray(body.turns) && body.turns.length >= (maintenance ? 0 : 1) && body.turns.length <= 8);
  const turns = body.turns.map(turn => {
    check(['user', 'assistant'].includes(turn.role));
    return { id: identifier(turn.id), role: turn.role, text: text(turn.text, 1200, true) };
  });
  check(new Set(turns.map(t => t.id)).size === turns.length && (maintenance ? turns.length === 0 : turns.at(-1).role === 'user' && turns.at(-1).id === turnId));
  check(automaticMemory || body.memoryEvidence === undefined, 'Fuentes de memoria no autorizadas.', 403);
  const input = { turnId, turns, mode: body.mode || 'user', learning: automaticMemory || body.learning === true, memory: snapshot(body.memory),
    ...(automaticMemory ? { automaticMemory: true, evidence: boundedMemoryEvidence(memoryEvidence([
      ...declarationEvidence(turns, Date.now()), ...memoryEvidence(body.memoryEvidence || [])]), Date.now()) } : {}),
    observations: body.sensorConsent === true ? observations(body.observations || []) : [],
    clock: memoryClock(text(body.timeZone || 'UTC', 80, true)) };
  check(modelProvider(env), 'Falta conectar la IA. Puedes continuar escribiendo.', 503, 'not_configured');
  if (path === '/v2/agent/step') {
    const transcript = agentTranscript(body.messages, body.step, automaticMemory);
    await reserve(env, owner, turnId + '-step-' + body.step);
    return response(await agentStep(env, input, transcript, body.step));
  }
  await reserve(env, owner, turnId);
  const result = await structured(env, 'numa_conversation', REPLY_PROPERTIES, AMBIENT_IDENTITY, input);
  // No conversation content is persisted.
  return response(validateReply(result, input));
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (error) {
      if (error instanceof ApiError) return response({ error: { code: error.code, message: error.message } }, error.status);
      return response({ error: { code: 'service_failed', message: 'No pude completar la consulta. Puedes seguir manualmente.' } }, 502);
    }
  }
};
