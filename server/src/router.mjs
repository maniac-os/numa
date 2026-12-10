// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Entry point of the HTTP API: health, legal pages and the v1/v2 routes the watch uses. Any other route,
// including ones that would persist personal data on the server, answers 404.
import v1 from './api/v1.mjs';
import v2 from './api/v2.mjs';
import { legalDocumentResponse } from './legal.mjs';
import { legalBundle } from './providers/capabilities.mjs';
import { response } from './http.mjs';

export const AI_PATHS = Object.freeze(['/v1/transcriptions', '/v1/onboarding/turn', '/v1/persona/initialize', '/v1/reminders/interpret',
  '/v1/recommendations/widget', '/v2/conversation/turn', '/v2/agent/step', '/v2/recommendations/step', '/v2/recommendations/tool']);
const ROUTES = Object.freeze({
  GET: Object.freeze(['/health', '/privacy', '/terms']),
  POST: Object.freeze(['/v1/session', ...AI_PATHS])
});
export function servedRoute(method, pathname) {
  return Object.hasOwn(ROUTES, method) && ROUTES[method].includes(pathname);
}

export const SECURITY_HEADERS = Object.freeze({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Strict-Transport-Security': 'max-age=31536000', 'Referrer-Policy': 'no-referrer' });

async function dispatch(request, env) {
  const { pathname } = new URL(request.url);
  if (!servedRoute(request.method, pathname)) return response({ error: { code: 'not_found', message: 'Operación no disponible.' } }, 404);
  if (pathname === '/health') return response({ service: 'numa', status: 'ok' });
  if (request.method === 'GET') return legalDocumentResponse(pathname === '/terms' ? 'terms' : 'privacy', legalBundle(env));
  return (pathname.startsWith('/v2/') ? v2 : v1).fetch(request, env);
}

// Every response carries the security headers, whichever handler produced it.
export async function handle(request, env) {
  const result = await dispatch(request, env);
  const headers = new Headers(result.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  return new Response(result.body, { status: result.status, headers });
}
