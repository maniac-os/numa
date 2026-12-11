// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Verify the Wear OS CI workflow stays strict: SHA-pinned actions, read-only permissions,
// no script injection, and every job required in the aggregate check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './lib/project.mjs';

const workflowDir = path.join(REPO, '.github/workflows');
const text = fs.readFileSync(path.join(workflowDir, 'wearos-quality.yml'), 'utf8');
const lines = text.split('\n');

test('WF-01 triggers on PR to main, push to main, merge_group and manual dispatch without path filters', () => {
  assert.match(text, /pull_request:\n {4}branches: \[main\]/);
  assert.match(text, /push:\n {4}branches: \[main\]/);
  assert.match(text, /merge_group:/);
  assert.match(text, /workflow_dispatch:/);
  assert.doesNotMatch(text, /pull_request_target|paths:|paths-ignore:/);
});

test('WF-02 read-only permissions, no secrets, no tolerated failures, no persisted credentials', () => {
  assert.match(text, /^permissions:\n {2}contents: read\n/m);
  assert.equal((text.match(/permissions:/g) || []).length, 1);
  assert.doesNotMatch(text, /secrets\.|continue-on-error|\|\| true|GITHUB_TOKEN/);
  const checkouts = (text.match(/uses: actions\/checkout@/g) || []).length;
  assert.ok(checkouts >= 3);
  assert.equal((text.match(/persist-credentials: false/g) || []).length, checkouts);
});

test('WF-03 every GitHub Action across all workflows is pinned by 40-char commit SHA', () => {
  for (const name of fs.readdirSync(workflowDir).filter(f => f.endsWith('.yml'))) {
    const content = fs.readFileSync(path.join(workflowDir, name), 'utf8');
    for (const l of content.split('\n').filter(x => /uses:/.test(x))) {
      assert.match(l, /uses: [\w./-]+@[0-9a-f]{40} # v\d/, `${name}: ${l.trim()}`);
    }
  }
});

test('WF-04 Node version is pinned via .nvmrc matching Node 24', () => {
  const nvmrc = fs.readFileSync(path.join(REPO, '.nvmrc'), 'utf8').trim();
  assert.match(nvmrc, /^24(\.|$)/);
  const refs = [...text.matchAll(/node-version-file: '([^']+)'/g)].map(m => m[1]);
  assert.ok(refs.length >= 3);
  for (const r of refs) assert.equal(r, '.nvmrc');
});

test('WF-05 executes guard, engine tests, ratchet, conformance, strict Gradle build and merged manifest check', () => {
  for (const cmd of [
    "node --test 'tests/wearos/**/*.test.mjs'",
    'node tools/check-wearos.mjs --ratchet',
    'node tools/conformance/run.mjs --check',
    'node tools/check-wearos-guard.mjs --base "$base" $mode',
    'node tools/check-wearos.mjs --ratchet --merged "$manifest"',
    '-Dorg.gradle.dependency.verification=strict',
    'assembleProdRelease -Pnuma.apiUrl=https://api.example.invalid'
  ]) {
    assert.ok(text.includes(cmd), `missing command: ${cmd}`);
  }
  assert.ok((text.match(/fetch-depth: 0/g) || []).length >= 1, 'guard job needs full git history');
});

test('WF-06 aggregate quality job requires all three jobs to succeed', () => {
  assert.match(
    text,
    /name: Wear OS quality\n {4}runs-on: ubuntu-latest\n {4}timeout-minutes: 3\n {4}needs: \[guard, standards, build\]\n {4}if: \$\{\{ always\(\) \}\}/
  );
  assert.ok(text.includes('Object.keys(jobs).length !== 3'));
});

test('WF-07 no ${{ }} interpolation inside any run script block', () => {
  let indent = -1;
  for (const l of lines) {
    const run = l.match(/^(\s*)(?:- )?run: (.*)$/);
    if (run) {
      indent = run[2].startsWith('|') ? run[1].length : -1;
      assert.ok(!run[2].includes('${{'), l);
      continue;
    }
    if (indent >= 0 && l.trim() && l.search(/\S/) <= indent) indent = -1;
    if (indent >= 0) assert.ok(!l.includes('${{'), l.trim());
  }
});
