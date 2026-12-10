// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Public legal pages rendered from the legal bundle the operator configures (see LEGAL_BUNDLE_PATH).
// The documents are data: this module never embeds legal text.
import { ApiError } from './domain.mjs';
import { response } from './http.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// email_off keeps CDN e-mail obfuscation from replacing the contact address: its
// decoding script cannot run under this page's CSP (default-src 'none'), so the address would stay hidden.
export function legalPage(kind, bundle) {
  const document = kind === 'terms' ? bundle.terms : bundle.privacy;
  const manifest = bundle.manifest;
  return `<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(document.title)}</title><style>body{background:#101715;color:#f5f3eb;font:18px/1.65 system-ui;max-width:720px;margin:32px auto;padding:24px}h1,h2,a{color:#72dfc0}p{white-space:pre-line;overflow-wrap:anywhere}</style><!--email_off--><main><h1>${escape(document.title)}</h1><p>Versión ${escape(document.version)} · Vigencia ${escape(manifest.effectiveDate)}</p>${manifest.draft ? '<p><strong>Borrador de desarrollo. Publicación bloqueada hasta completar responsable, contacto, conservación y revisión jurídica.</strong></p>' : ''}${document.sections.map(section => `<section><h2>${escape(section.heading)}</h2><p>${escape(section.text)}</p></section>`).join('')}<p>Huella del documento: ${kind === 'terms' ? manifest.termsHash : manifest.privacyHash}</p><p><a href="/privacy">Aviso de privacidad</a> · <a href="/terms">Términos y condiciones</a></p></main><!--/email_off--></html>`;
}
export function legalDocumentResponse(kind, bundle) {
  if (!bundle?.manifest || !bundle[kind]) {
    const error = new ApiError(503, 'not_configured', 'Los documentos legales de este servidor aún no están configurados.');
    return response({ error: { code: error.code, message: error.message } }, error.status);
  }
  return new Response(legalPage(kind, bundle), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff' } });
}
