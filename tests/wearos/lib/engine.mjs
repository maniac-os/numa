// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Rule registry and runner for docs/wear-os-quality-standards.md.
import { createHash } from 'node:crypto';

export const LEVELS = ['Required', 'Recommended'];
const ID = /^[A-Z0-9]+-\d{2}$/;

export function defineRule(spec) {
  for (const key of ['id', 'area', 'level', 'title', 'check']) {
    if (!spec[key]) throw new Error(`Rule missing ${key}: ${spec.id}`);
  }
  if (!ID.test(spec.id)) throw new Error(`Invalid rule ID: ${spec.id}`);
  if (!LEVELS.includes(spec.level)) throw new Error(`${spec.id}: unknown level ${spec.level}`);
  return Object.freeze({ ...spec });
}

export function ruleHash(rule) {
  return createHash('sha256').update(`${rule.id}\n${rule.level}\n${rule.check.toString()}`).digest('hex');
}

// Result status: pass | fail | warn (Recommended that fails) | pending (nothing to check yet).
export function runRule(rule, project, { strict = false } = {}) {
  const findings = [];
  let pendingReason = null;
  const ctx = {
    project,
    fail: (file, line, message) => findings.push({ file, line: line || 0, message }),
    pending: reason => { pendingReason ||= reason; }
  };
  try {
    rule.check(ctx);
  } catch (error) {
    findings.push({ file: '', line: 0, message: `Rule threw an error: ${error.stack || error}` });
  }
  let status = findings.length ? 'fail' : pendingReason ? 'pending' : 'pass';
  if (status === 'fail' && rule.level === 'Recommended' && !strict) status = 'warn';
  if (status === 'pending' && strict) status = 'fail';
  return { id: rule.id, area: rule.area, level: rule.level, title: rule.title, status, findings, pendingReason };
}

export function runRules(rules, project, options = {}) {
  const results = rules.map(rule => runRule(rule, project, options));
  if (project.lexErrors.length) {
    const seen = new Set();
    results.push({
      id: 'LEX',
      area: 'LEX',
      level: 'Required',
      title: 'Files the lexer could not parse',
      status: 'fail',
      findings: project.lexErrors.filter(e => !seen.has(e.file + e.line) && seen.add(e.file + e.line)),
      pendingReason: null
    });
  }
  return results;
}
