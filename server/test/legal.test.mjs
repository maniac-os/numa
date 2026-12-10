// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { legalPage, legalDocumentResponse } from '../src/legal.mjs';
import { bundle, CURRENT } from './helpers/legal.mjs';

test('legal pages render the configured bundle with version, effective date and document hash', async () => {
  const value = bundle({ ...CURRENT, draft: false });
  for (const kind of ['privacy', 'terms']) {
    const result = legalDocumentResponse(kind, value), page = await result.text();
    assert.equal(result.status, 200); assert.match(result.headers.get('Content-Type'), /text\/html/);
    assert.ok(page.includes(value[kind].title) && page.includes(value[kind].sections[0].text));
    assert.ok(page.includes('Vigencia ' + value.manifest.effectiveDate));
    assert.ok(page.includes(kind === 'terms' ? value.manifest.termsHash : value.manifest.privacyHash));
    assert.ok(!page.includes('Borrador de desarrollo'), 'a final bundle carries no draft notice');
    assert.ok(result.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
  }
});

test('a draft bundle is labelled as such on every page', () => {
  for (const kind of ['privacy', 'terms']) assert.match(legalPage(kind, bundle()), /Borrador de desarrollo/);
});

test('document text is escaped and never becomes markup', () => {
  const value = bundle(); value.privacy.sections = [{ heading: '<script>x</script>', text: '"><img src=x onerror=alert(1)>' }];
  const page = legalPage('privacy', value);
  assert.ok(!page.includes('<script>') && !page.includes('<img'));
  assert.ok(page.includes('&lt;script&gt;') && page.includes('&quot;&gt;&lt;img'));
});

test('public legal pages keep the contact e-mail readable behind CDN e-mail obfuscation', () => {
  const value = bundle(); value.privacy.sections = [{ heading: 'Contacto', text: 'privacy@example.org' }];
  for (const kind of ['privacy', 'terms']) {
    const page = legalPage(kind, value);
    // A CDN would replace the address with a script-decoded placeholder that cannot run under default-src 'none'.
    assert(page.indexOf('<!--email_off-->') < page.indexOf('<main>') && page.indexOf('</main>') < page.indexOf('<!--/email_off-->'), kind);
  }
  assert.match(legalPage('privacy', value), /privacy@example\.org/, 'the address itself is in the page');
});

test('without a legal bundle the pages answer not configured', async () => {
  for (const missing of [undefined, null, {}, { manifest: CURRENT }]) {
    const result = legalDocumentResponse('privacy', missing);
    assert.equal(result.status, 503); assert.equal((await result.json()).error.code, 'not_configured');
  }
});
