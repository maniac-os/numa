// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Responses, signed sessions and bounded request bodies shared by every route.
import { ApiError } from './domain.mjs';

const encoder = new TextEncoder();
export const MAX_AUDIO = 1_920_044; // 20 seconds, up to 48 kHz, 16-bit mono WAV + header.
export const MAX_JSON = 12_000;

export function response(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
}
function b64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
function unb64(value) { return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)); }
async function signingKey(secret) {
  if (!secret || secret.length < 32) throw new ApiError(503, 'not_configured', 'El servicio de Numa aún no está configurado. Puedes continuar sin IA.');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
export async function session(secret) {
  const key = await signingKey(secret);
  const payload = b64(encoder.encode(JSON.stringify({ id: crypto.randomUUID(), exp: Date.now() + 3_600_000 })));
  const signature = b64(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
  return { token: `${payload}.${signature}`, expiresAt: Date.now() + 3_600_000 };
}
export async function authenticate(request, secret) {
  try {
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    if (token.length > 500) throw new Error();
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra) throw new Error();
    const valid = await crypto.subtle.verify('HMAC', await signingKey(secret), unb64(signature), encoder.encode(payload));
    const data = JSON.parse(new TextDecoder().decode(unb64(payload)));
    if (!valid || typeof data.id !== 'string' || !Number.isFinite(data.exp) || data.exp <= Date.now()) throw new Error();
    return data.id;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, 'session_expired', 'Vuelve a intentar para renovar la sesión.');
  }
}

// Read a bounded stream; Content-Length alone is not trusted.
export async function bounded(request, maximum) {
  if (Number(request.headers.get('Content-Length')) > maximum) throw new ApiError(413, 'too_large', 'El mensaje es demasiado largo.');
  if (!request.body) throw new ApiError(400, 'empty', 'No recibí ningún mensaje.');
  const reader = request.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) { await reader.cancel(); throw new ApiError(413, 'too_large', 'El mensaje es demasiado largo.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
  return bytes;
}
export async function bodyJson(request, maximum = MAX_JSON) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new ApiError(415, 'content_type', 'Formato no admitido.');
  try { return JSON.parse(new TextDecoder().decode(await bounded(request, maximum))); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(400, 'invalid_json', 'Revisa el mensaje.'); }
}
