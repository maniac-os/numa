// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const doc = JSON.parse(fs.readFileSync(new URL('../../contracts/api/openapi.json', import.meta.url), 'utf8'));
const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const operations = Object.entries(doc.paths).flatMap(([path, item]) =>
  Object.entries(item).filter(([method]) => METHODS.includes(method)).map(([method, op]) => ({ path, method, op })));

function* walk(value, at = '#') {
  if (!value || typeof value !== 'object') return;
  yield [value, at];
  for (const [key, child] of Object.entries(value)) yield* walk(child, `${at}/${key}`);
}
const resolve = pointer => pointer.slice(2).split('/').map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'))
  .reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), doc);

test('the document is OpenAPI 3.1 with an Apache-2.0 license', () => {
  assert.equal(doc.openapi, '3.1.0');
  assert.ok(doc.info.title && doc.info.version && doc.info.description);
  assert.equal(doc.info.license.identifier, 'Apache-2.0');
  assert.ok(doc.servers.length > 0);
});

test('the API describes exactly the routes a Numa server exposes', () => {
  assert.deepEqual(operations.map(({ method, path }) => `${method.toUpperCase()} ${path}`).sort(), [
    'GET /health', 'GET /privacy', 'GET /terms',
    'POST /v1/onboarding/turn', 'POST /v1/persona/initialize', 'POST /v1/recommendations/widget', 'POST /v1/reminders/interpret',
    'POST /v1/session', 'POST /v1/transcriptions',
    'POST /v2/agent/step', 'POST /v2/conversation/turn', 'POST /v2/recommendations/step', 'POST /v2/recommendations/tool'
  ]);
});

test('every reference resolves and every component is used', () => {
  const used = new Set();
  for (const [node, at] of walk(doc)) {
    if (typeof node.$ref !== 'string') continue;
    assert.ok(node.$ref.startsWith('#/'), `${at}: only local references`);
    assert.notEqual(resolve(node.$ref), undefined, `${at}: ${node.$ref} does not resolve`);
    used.add(node.$ref);
  }
  for (const [kind, entries] of Object.entries(doc.components)) {
    if (kind === 'securitySchemes') continue;
    for (const name of Object.keys(entries)) assert.ok(used.has(`#/components/${kind}/${name}`), `components/${kind}/${name} is never used`);
  }
});

test('operations have unique ids, a summary, a success response and the shared error shape', () => {
  const ids = operations.map(({ op }) => op.operationId);
  assert.equal(new Set(ids).size, ids.length, 'duplicated operationId');
  for (const { method, path, op } of operations) {
    const name = `${method.toUpperCase()} ${path}`;
    assert.match(op.operationId ?? '', /^[a-z][A-Za-z]+$/, name);
    assert.ok(op.summary, `${name}: summary`);
    assert.ok(op.responses?.['200']?.content, `${name}: 200 response with content`);
    for (const [status, response] of Object.entries(op.responses)) {
      if (status === '200') continue;
      const resolved = response.$ref ? resolve(response.$ref) : response;
      assert.deepEqual(resolved.content?.['application/json']?.schema, { $ref: '#/components/schemas/Error' }, `${name} ${status}: error shape`);
    }
  }
});

test('only the session, health and legal routes are reachable without a session', () => {
  const open = operations.filter(({ op }) => Array.isArray(op.security) && op.security.length === 0).map(({ method, path }) => `${method.toUpperCase()} ${path}`).sort();
  assert.deepEqual(open, ['GET /health', 'GET /privacy', 'GET /terms', 'POST /v1/session']);
  for (const { op } of operations.filter(({ op }) => op.security?.length)) assert.deepEqual(op.security, [{ session: [] }]);
  assert.equal(doc.components.securitySchemes.session.scheme, 'bearer');
});

test('every JSON request body declares a schema, and v2 requests require AI consent', () => {
  for (const { path, op } of operations.filter(({ op }) => op.requestBody)) {
    const content = op.requestBody.content;
    assert.ok(Object.values(content).every(media => media.schema), `${path}: request schema`);
    if (!path.startsWith('/v2/')) continue;
    const schema = resolve(content['application/json'].schema.$ref);
    const required = schema.required ?? schema.allOf?.flatMap(part => (part.$ref ? resolve(part.$ref) : part).required ?? []);
    assert.ok(required.includes('aiConsent'), `${path}: aiConsent is required`);
  }
});
