// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { Project, readTree } from './lib/project.mjs';
import { runRule, runRules } from './lib/engine.mjs';
import { RULES } from './rules/index.mjs';
import { MUTATIONS } from './fixtures/mutations.mjs';

const fixture = readTree(new URL('./fixtures/project/', import.meta.url).pathname);
const project = files => new Project(files);

test('RULES-01 compliant fixture satisfies every rule (none pending)', () => {
  const results = runRules(RULES, project(new Map(fixture)));
  const bad = results
    .filter(r => r.status !== 'pass')
    .map(r => `${r.id} ${r.status}: ${r.pendingReason || r.findings.map(f => `${f.file}:${f.line} ${f.message}`).join(' | ')}`);
  assert.deepEqual(bad, []);
});

test('RULES-02 empty project leaves every rule pending and none failing without --strict', () => {
  const results = runRules(RULES, project(new Map()));
  assert.deepEqual(results.filter(r => r.status !== 'pending').map(r => `${r.id} ${r.status}`), []);
  assert.ok(runRules(RULES, project(new Map()), { strict: true }).every(r => r.status === 'fail'), 'with --strict, pending fails');
});

test('RULES-03 every rule has at least one mutation', () => {
  const covered = new Set(MUTATIONS.map(m => m.rule));
  assert.deepEqual(RULES.map(r => r.id).filter(id => !covered.has(id)), []);
  assert.deepEqual(MUTATIONS.map(m => m.rule).filter(id => !RULES.some(r => r.id === id)), []);
});

for (const mutation of MUTATIONS) {
  test(`MUT ${mutation.rule} · ${mutation.name}`, () => {
    const files = new Map(fixture);
    mutation.apply(files);
    const rule = RULES.find(r => r.id === mutation.rule);
    const result = runRule(rule, project(files), { strict: true });
    assert.equal(result.status, 'fail', `${mutation.rule} did not catch "${mutation.name}" (${result.status})`);
  });
}

test('RULES-04 unparseable Kotlin file fails as LEX', () => {
  const files = new Map(fixture);
  files.set('feature/home/src/main/kotlin/net/maniacos/numa/feature/home/Broken.kt', 'package x\nval s = "unterminated');
  const results = runRules(RULES, project(files));
  assert.equal(results.find(r => r.id === 'LEX')?.status, 'fail');
});

test('RULES-05 Recommended rules warn by default and fail under --strict', () => {
  const files = new Map(fixture);
  MUTATIONS.find(m => m.rule === 'AI-03').apply(files);
  const rule = RULES.find(r => r.id === 'AI-03');
  assert.equal(runRule(rule, project(files)).status, 'warn');
  assert.equal(runRule(rule, project(files), { strict: true }).status, 'fail');
});
