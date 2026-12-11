// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Guard against weakening the Wear OS quality gate: regressions are detected, additions are allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from './lib/project.mjs';
import { FILES, compareGate, isProtected } from './lib/guard.mjs';

const read = p => fs.readFileSync(path.join(REPO, p), 'utf8');
function snapshot() {
  return { files: new Map(Object.values(FILES).map(p => [p, read(p)])), changed: [] };
}
const editJson = (side, file, fn) => { const d = JSON.parse(side.files.get(file)); fn(d); side.files.set(file, JSON.stringify(d)); };
const kinds = findings => findings.map(f => f.kind);
function detect(mutate) {
  const base = snapshot(), head = snapshot();
  mutate(base, head);
  return compareGate(base, head);
}
const firstAuto = () => read(FILES.standards).split('\n').find(l => /^\| UI-01 \|/.test(l));

test('GUARD-01 no changes produce zero findings', () => {
  assert.deepEqual(compareGate(snapshot(), snapshot()), []);
});

const WEAKENING = [
  ['ratchet', 'a rule leaves the ratchet', (b, h) => { editJson(b, FILES.ratchet, d => { d.rules.push('UI-99'); }); }],
  ['lock', 'minRules decreases', (b, h) => editJson(h, FILES.lock, d => { d.minRules -= 1; })],
  ['lock', 'a rule leaves the lock', (b, h) => editJson(h, FILES.lock, d => { delete d.rules['SEC-07']; })],
  ['lock', 'a rule lowers level in lock', (b, h) => editJson(h, FILES.lock, d => { d.rules['SEC-07'].level = 'Recommended'; })],
  ['lock', 'a rule hash changes in lock', (b, h) => editJson(h, FILES.lock, d => { d.rules['SEC-07'].sha256 = '0'.repeat(64); })],
  ['standards', 'a standard row is removed', (b, h) => h.files.set(FILES.standards, h.files.get(FILES.standards).replace(firstAuto() + '\n', ''))],
  ['standards', 'a standard lowers level', (b, h) => h.files.set(FILES.standards, h.files.get(FILES.standards).replace(firstAuto(), firstAuto().replace('| Required |', '| Recommended |')))],
  ['standards', 'a standard stops being automated', (b, h) => h.files.set(FILES.standards, h.files.get(FILES.standards).replace(firstAuto(), firstAuto().replace(/\| auto \|$/, '| manual: emulator |')))],
  ['mutations', 'a mutation is removed', (b, h) => { const t = h.files.get(FILES.mutations), r = t.replace(/^.*'SEC-03', 'mutable PendingIntent'.*\n/m, ''); assert.notEqual(r, t); h.files.set(FILES.mutations, r); }],
  ['protected', 'a rule file is modified', (b, h) => { h.changed = [{ status: 'M', path: 'tests/wearos/rules/ui.mjs' }]; }],
  ['protected', 'a test file is deleted', (b, h) => { h.changed = [{ status: 'D', path: 'tests/wearos/meta.test.mjs' }]; }],
  ['protected', 'the workflow is modified', (b, h) => { h.changed = [{ status: 'M', path: '.github/workflows/wearos-quality.yml' }]; }],
  ['protected', 'modules.json is modified', (b, h) => { h.changed = [{ status: 'M', path: 'wearos/architecture/modules.json' }]; }]
];

for (const [kind, name, mutate] of WEAKENING) {
  test(`GUARD-02 detects: ${name}`, () => assert.ok(kinds(detect(mutate)).includes(kind), `did not detect "${name}"`));
}

test('GUARD-03 pure additions produce zero findings', () => {
  const findings = detect((b, h) => {
    editJson(h, FILES.ratchet, d => { d.rules.push('UI-01'); });
    editJson(h, FILES.lock, d => { d.minRules += 1; d.rules['UI-99'] = { level: 'Required', sha256: 'a'.repeat(64) }; });
    h.files.set(FILES.standards, h.files.get(FILES.standards).replace(firstAuto(), firstAuto() + '\n| UI-99 | Required | New | New | auto |'));
    h.files.set(FILES.mutations, h.files.get(FILES.mutations).replace('export const MUTATIONS = [', "export const MUTATIONS = [\n  m('UI-01', 'new mutation', f => f),"));
    h.changed = [{ status: 'A', path: 'tests/wearos/rules/new-area.mjs' }, { status: 'M', path: 'wearos/app/build.gradle.kts' }, { status: 'M', path: 'docs/architecture.md' }];
  });
  assert.deepEqual(findings, []);
});

test('GUARD-04 protected paths match gate files only', () => {
  for (const p of ['tests/wearos/lib/engine.mjs', 'tests/wearos/rules/ui.mjs', 'tests/wearos/meta.test.mjs', 'tools/check-wearos.mjs', 'tools/check-wearos-guard.mjs', '.github/workflows/wearos-quality.yml', 'wearos/architecture/modules.json', 'tests/wearos/fixtures/project/app/build.gradle.kts']) {
    assert.ok(isProtected(p), p);
  }
  for (const p of ['wearos/app/src/main/kotlin/X.kt', 'docs/architecture.md', 'tests/wearos/rules.lock.json', 'tests/wearos/fixtures/mutations.mjs']) {
    assert.ok(!isProtected(p), p);
  }
});

test('GUARD-05 CLI reports JSON and rejects invalid arguments', () => {
  const script = path.join(REPO, 'tools/check-wearos-guard.mjs');
  const ok = spawnSync(process.execPath, [script, '--base', 'HEAD', '--report', '--json'], { cwd: REPO, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(Array.isArray(JSON.parse(ok.stdout).findings));
  const bad = spawnSync(process.execPath, [script, '--base', 'f'.repeat(40)], { cwd: REPO, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  const none = spawnSync(process.execPath, [script], { cwd: REPO, encoding: 'utf8' });
  assert.equal(none.status, 2);
});
