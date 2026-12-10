// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GENERATOR = path.join(ROOT, 'tools/legal/generate.mjs');
const placeholder = JSON.parse(fs.readFileSync(path.join(ROOT, 'legal/placeholder/documents.json'), 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'numa-legal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'documents.json'), out = path.join(dir, 'out'), core = path.join(dir, 'LegalManifests.ts');
  const run = (documents, ...flags) => {
    fs.writeFileSync(source, JSON.stringify(documents));
    return spawnSync(process.execPath, [GENERATOR, '--source', source, '--out', out, '--core', core, ...flags], { encoding: 'utf8' });
  };
  const read = () => JSON.parse(fs.readFileSync(path.join(out, 'bundle.json'), 'utf8'));
  return { out, core, run, read };
}
// A fictitious operator: final documents ready for publication.
const final = (overrides = {}) => ({ ...structuredClone(placeholder), materialVersion: 2, draft: false, legalReviewApproved: true, receiptRetentionDays: 365,
  operator: { name: 'Operadora de Ejemplo', address: 'Calle Ficticia 1, Ciudad de Ejemplo', email: 'privacidad@example.org', phone: '' },
  privacy: { version: '1.0.0', title: 'Aviso de privacidad', sections: [{ heading: 'Responsable', text: '{{name}}, con domicilio en {{address}}. Contacto: {{email}}.' }] },
  terms: { version: '1.0.0', title: 'Términos', sections: [{ heading: 'Servicio', text: 'Condiciones de uso del servicio de ejemplo.' }] }, ...overrides });

test('the development placeholder outputs match their source and can never be published', () => {
  const checked = spawnSync(process.execPath, [GENERATOR, '--check'], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr); assert.match(checked.stdout, /draft; publication blocked/);
  const published = spawnSync(process.execPath, [GENERATOR, '--check', '--publication'], { encoding: 'utf8' });
  assert.equal(published.status, 1); assert.match(published.stderr, /^Publication blocked/);
  const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'legal/placeholder/bundle.json'), 'utf8'));
  assert.equal(bundle.manifest.draft, true); assert.equal(bundle.manifest.receiptRetentionDays, 7);
  assert.deepEqual(bundle.archive.map(item => item.manifest.bundleId), [bundle.manifest.bundleId]);
  assert.ok(Object.values(placeholder.operator).every(value => value === ''), 'the placeholder names no operator');
});

test('final documents fill the operator fields and produce verifiable hashes', t => {
  const { run, read, core } = workspace(t);
  const result = run(final(), '--publication');
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /ready for publication review/);
  const { manifest, privacy, terms, archive } = read();
  assert.equal(manifest.draft, false); assert.equal(manifest.receiptRetentionDays, 365);
  assert.equal(privacy.sections[0].text, 'Operadora de Ejemplo, con domicilio en Calle Ficticia 1, Ciudad de Ejemplo. Contacto: privacidad@example.org.');
  assert.equal(manifest.privacyHash, digest(privacy)); assert.equal(manifest.termsHash, digest(terms));
  const { bundleId, ...base } = manifest;
  assert.deepEqual(Object.keys(base), ['materialVersion', 'effectiveDate', 'locale', 'memoryPolicy', 'externalPolicy', 'appVersion', 'draft',
    'receiptRetentionDays', 'termsVersion', 'termsHash', 'privacyVersion', 'privacyHash'], 'field order is part of the bundleId');
  assert.equal(bundleId, digest(base)); assert.equal(archive.length, 1);
  assert.match(fs.readFileSync(core, 'utf8'), new RegExp(`"bundleId": "${bundleId}"`));
  assert.equal(run(final(), '--check', '--publication').status, 0);
});

test('an editorial revision keeps the earlier bundle in the archive and among the known manifests', t => {
  const { run, read, core } = workspace(t);
  assert.equal(run(final()).status, 0);
  const first = read().manifest.bundleId;
  const revised = final(); revised.privacy.version = '1.1.0'; revised.privacy.sections[0].text += ' Revisión editorial.';
  assert.equal(run(revised).status, 0);
  const { manifest, archive } = read();
  assert.notEqual(manifest.bundleId, first); assert.equal(manifest.materialVersion, 2);
  assert.deepEqual(new Set(archive.map(item => item.manifest.bundleId)), new Set([first, manifest.bundleId]));
  const known = fs.readFileSync(core, 'utf8');
  assert.ok(known.includes(first) && known.includes(manifest.bundleId));
});

test('a material version used by a draft cannot be published', t => {
  const { run } = workspace(t);
  assert.equal(run(final({ draft: true })).status, 0);
  const blocked = run(final(), '--publication');
  assert.equal(blocked.status, 1); assert.match(blocked.stderr, /new material version/);
  assert.equal(run(final({ materialVersion: 3 }), '--publication').status, 0);
});

test('pending operator fields and unreviewed documents block publication', t => {
  const { run } = workspace(t);
  const phone = final(); phone.terms.sections[0].text = 'Teléfono: {{phone}}.';
  const pending = run(phone, '--publication');
  assert.equal(pending.status, 1); assert.match(pending.stderr, /pending fields/);
  assert.equal(run(final({ legalReviewApproved: false }), '--publication').status, 1);
  assert.equal(run(final({ operator: { ...final().operator, email: 'sin-arroba' } }), '--publication').status, 1);
});

test('altered archives and out-of-date outputs are detected', t => {
  const { run, out } = workspace(t);
  assert.equal(run(final()).status, 0);
  const file = path.join(out, 'archive', fs.readdirSync(path.join(out, 'archive'))[0]);
  const bundle = JSON.parse(fs.readFileSync(file, 'utf8')); bundle.privacy.sections[0].text = 'Otro texto.';
  fs.writeFileSync(path.join(out, 'archive', 'zz-tampered.json'), JSON.stringify(bundle));
  const altered = run(final());
  assert.equal(altered.status, 1); assert.match(altered.stderr, /Altered legal archive/);
  fs.rmSync(path.join(out, 'archive', 'zz-tampered.json'));
  const changed = final(); changed.terms.title = 'Términos nuevos';
  const stale = run(changed, '--check');
  assert.equal(stale.status, 1); assert.match(stale.stderr, /out of date/);
});

test('sources that do not follow legal/schema.json are rejected before anything is written', t => {
  const { run, out } = workspace(t);
  for (const [documents, reason] of [
    [{ ...final(), extra: true }, /unexpected extra/],
    [{ ...final(), memoryPolicy: 'manual' }, /memoryPolicy: expected one of automatic/],
    [{ ...final(), privacy: { version: '1', sections: [] } }, /privacy: missing title/],
    [{ ...final(), materialVersion: 0 }, /materialVersion: below 1/]
  ]) {
    const result = run(documents);
    assert.equal(result.status, 1); assert.match(result.stderr, reason);
  }
  assert.equal(fs.existsSync(out), false);
});
