// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Runs the Wear OS quality rules against the real wearos/ tree. Pending rules are allowed until
// their corresponding modules land, while ratcheted rules must continue passing.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from './lib/project.mjs';
import { check } from '../../tools/check-wearos.mjs';

const fmt = r => `${r.id} ${r.status}: ${r.findings.map(f => `${f.file}:${f.line} ${f.message}`).join(' | ')}`;

test('TARGET-01 wearos/ passes all active and ratcheted rules with no lex errors', () => {
  const out = check({ root: path.join(REPO, 'wearos'), strict: false, ratchet: true, merged: null });
  assert.deepEqual(out.results.filter(r => r.status === 'fail' || r.status === 'warn').map(fmt), []);
  assert.deepEqual(out.gate.map(g => `[${g.check}] ${g.message}`), [], 'lock and ratchet');
  assert.ok(out.ok);
});

test('TARGET-02 CLI matches in-process check and exits 0', () => {
  const run = spawnSync(process.execPath, [path.join(REPO, 'tools/check-wearos.mjs'), '--ratchet', '--json'], { cwd: REPO, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || run.stdout.slice(-2000));
  const out = JSON.parse(run.stdout);
  assert.equal(out.summary.rules, out.results.length - out.results.filter(r => r.id === 'LEX').length);
  assert.equal(out.summary.fail, 0);
});

test('TARGET-03 --strict fails on pending rules and requires --merged manifest', () => {
  const out = check({ root: path.join(REPO, 'wearos'), strict: true, ratchet: true, merged: null });
  assert.equal(out.results.filter(r => r.status === 'pending').length, 0);
  assert.ok(out.gate.some(g => g.check === 'merged'));
  const bad = spawnSync(process.execPath, [path.join(REPO, 'tools/check-wearos.mjs'), '--nope'], { cwd: REPO, encoding: 'utf8' });
  assert.equal(bad.status, 2);
});
