// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Keeps docs/wear-os-quality-standards.md, the automated rule registry, rules.lock.json, and ratchet.json in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from './rules/index.mjs';
import { REPO } from './lib/project.mjs';
import { readLock, compareLock } from './lib/lock.mjs';

const STANDARDS = 'docs/wear-os-quality-standards.md';
const text = fs.readFileSync(path.join(REPO, STANDARDS), 'utf8');
const cells = line => line.split(/(?<!\\)\|/).slice(1, -1).map(c => c.trim());
const rows = text.split('\n').filter(l => /^\| [A-Z0-9]+-\d{2} \|/.test(l)).map(l => {
  const c = cells(l);
  return { id: c[0], level: c[1], check: c.at(-1), line: l };
});
const own = rows.filter(r => /^auto\b/.test(r.check) && !/^auto \(/.test(r.check));
const delegated = rows.filter(r => /^auto \(/.test(r.check));
const byId = new Map(RULES.map(r => [r.id, r]));
const slug = h => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

test('META-01 every auto row in standards has a matching rule with the same level', () => {
  assert.ok(own.length >= 68, `only ${own.length} automated rows`);
  const missing = own.filter(r => !byId.has(r.id)).map(r => r.id);
  assert.deepEqual(missing, [], 'automated rows without a rule');
  const levels = own
    .filter(r => byId.has(r.id) && byId.get(r.id).level !== r.level)
    .map(r => `${r.id}: standard says ${r.level}, rule says ${byId.get(r.id).level}`);
  assert.deepEqual(levels, []);
});

test('META-02 every rule has its own auto row; manual rows have no rule', () => {
  const ownIds = new Set(own.map(r => r.id));
  assert.deepEqual(RULES.map(r => r.id).filter(id => !ownIds.has(id)), []);
});

test('META-03 delegated auto (<ID>) rows point to existing rules', () => {
  assert.ok(delegated.length > 0);
  for (const r of delegated) {
    const targets = r.check.match(/[A-Z0-9]+-\d{2}/g) || [];
    assert.ok(targets.length, `${r.id}: "${r.check}" does not name a target rule`);
    for (const t of targets) assert.ok(byId.has(t), `${r.id} delegates to ${t}, which does not exist`);
  }
});

test('META-04 unique IDs, matching area prefix, and valid documentation anchors', () => {
  const ids = rows.map(r => r.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'duplicate IDs in standards');
  assert.equal(new Set(RULES.map(r => r.id)).size, RULES.length, 'duplicate rule IDs');
  for (const rule of RULES) {
    assert.equal(rule.id.split('-')[0], rule.area, `${rule.id}: area ${rule.area}`);
    assert.ok(rule.doc, `${rule.id} missing doc link`);
    const [file, anchor] = rule.doc.split('#');
    const target = path.join(REPO, file);
    assert.ok(fs.existsSync(target), `${rule.id}: ${file} does not exist`);
    if (anchor) {
      const anchors = fs.readFileSync(target, 'utf8').split('\n').filter(l => /^#{1,6} /.test(l)).map(l => slug(l.replace(/^#+ /, '')));
      assert.ok(anchors.includes(anchor), `${rule.id}: #${anchor} not found in ${file}`);
    }
  }
});

test('META-05 rules.lock.json pins minimum rule count, level, and hash of every rule', () => {
  const lock = readLock();
  assert.ok(lock.minRules >= 68, 'minRules cannot drop below 68');
  assert.deepEqual(compareLock(RULES, lock), [], 'If a rule change is intentional, run: node tools/check-wearos.mjs --update-lock');
});

test('META-06 ratchet.json has valid schema, existing rule IDs, and no duplicates', () => {
  const ratchet = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/wearos/ratchet.json'), 'utf8'));
  assert.equal(ratchet.schema, 'numa-ratchet/1');
  assert.ok(Array.isArray(ratchet.rules));
  assert.equal(new Set(ratchet.rules).size, ratchet.rules.length);
  for (const id of ratchet.rules) assert.ok(byId.has(id), `${id} is in ratchet.json but is not a rule`);
});
