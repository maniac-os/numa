// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// rules.lock.json: pins minimum rule count, level, and SHA-256 hash of each rule.
// Updating the lock requires a separate commit reviewed by maintainers.
import fs from 'node:fs';
import path from 'node:path';
import { ruleHash } from './engine.mjs';
import { REPO } from './project.mjs';

export const LOCK_PATH = path.join(REPO, 'tests/wearos/rules.lock.json');
export const LOCK_SCHEMA = 'numa-rules-lock/1';

export function readLock(file = LOCK_PATH) {
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (lock.schema !== LOCK_SCHEMA) throw new Error(`${file}: schema ${lock.schema}, expected ${LOCK_SCHEMA}`);
  return lock;
}

export function computeLock(rules, minRules) {
  return {
    schema: LOCK_SCHEMA,
    minRules,
    rules: Object.fromEntries(
      [...rules].sort((a, b) => a.id.localeCompare(b.id)).map(r => [r.id, { level: r.level, sha256: ruleHash(r) }])
    )
  };
}

export function compareLock(rules, lock) {
  const problems = [];
  if (rules.length < lock.minRules) problems.push(`Found ${rules.length} rules; lock requires at least ${lock.minRules}.`);
  const byId = new Map(rules.map(r => [r.id, r]));
  for (const [id, entry] of Object.entries(lock.rules)) {
    const rule = byId.get(id);
    if (!rule) { problems.push(`${id} is in the lock but no longer exists.`); continue; }
    if (rule.level !== entry.level) problems.push(`${id}: level is ${rule.level}, lock expects ${entry.level}.`);
    else if (ruleHash(rule) !== entry.sha256) problems.push(`${id}: rule implementation changed without updating lock.`);
  }
  for (const id of byId.keys()) if (!lock.rules[id]) problems.push(`${id} is missing from the lock.`);
  return problems;
}
