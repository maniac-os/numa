#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Runs Wear OS quality rules against wearos/ and checks rules.lock.json and ratchet.json.
//
//   node tools/check-wearos.mjs                     check wearos/ (pending allowed)
//   node tools/check-wearos.mjs --ratchet           fail if any ratcheted rule stops passing
//   node tools/check-wearos.mjs --strict --merged <manifest>   release gate (no pending/warn)
//   node tools/check-wearos.mjs --json              machine-readable output
//   node tools/check-wearos.mjs --update-lock       regenerate tests/wearos/rules.lock.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Project, REPO } from '../tests/wearos/lib/project.mjs';
import { runRules } from '../tests/wearos/lib/engine.mjs';
import { RULES } from '../tests/wearos/rules/index.mjs';
import { LOCK_PATH, readLock, computeLock, compareLock } from '../tests/wearos/lib/lock.mjs';

const RATCHET = 'tests/wearos/ratchet.json';

export function parseArgs(argv) {
  const options = { strict: false, ratchet: false, json: false, updateLock: false, merged: null, root: path.join(REPO, 'wearos') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--strict') options.strict = true;
    else if (a === '--ratchet') options.ratchet = true;
    else if (a === '--json') options.json = true;
    else if (a === '--update-lock') options.updateLock = true;
    else if (a === '--merged' || a === '--root') {
      const value = argv[++i];
      if (!value) throw new Error(`${a} requires a path`);
      options[a.slice(2)] = path.resolve(value);
    } else throw new Error(`Unknown option: ${a}`);
  }
  return options;
}

const readJson = rel => JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8'));

export function check(options) {
  const merged = options.merged ? fs.readFileSync(options.merged, 'utf8') : null;
  const project = Project.fromDir(options.root, { merged });
  const results = runRules(RULES, project, { strict: options.strict });
  const gate = [];
  for (const problem of compareLock(RULES, readLock())) gate.push({ check: 'lock', message: problem });
  const ratchet = readJson(RATCHET);
  if (ratchet.schema !== 'numa-ratchet/1') gate.push({ check: 'ratchet', message: `${RATCHET}: unknown schema.` });
  for (const id of ratchet.rules) {
    const r = results.find(x => x.id === id);
    if (!r) gate.push({ check: 'ratchet', message: `${id} is in ratchet.json but does not exist.` });
    else if (options.ratchet && r.status !== 'pass') gate.push({ check: 'ratchet', message: `${id} regressed from pass to ${r.status}.` });
  }
  if (options.strict && !merged) {
    gate.push({ check: 'merged', message: 'Release check (--strict) requires --merged <merged-release-manifest>.' });
  }
  const count = s => results.filter(r => r.status === s).length;
  const summary = { rules: RULES.length, pass: count('pass'), fail: count('fail'), warn: count('warn'), pending: count('pending'), gate: gate.length };
  return {
    root: path.relative(REPO, options.root) || '.',
    strict: options.strict,
    ratchet: options.ratchet,
    summary,
    results,
    gate,
    ok: summary.fail === 0 && gate.length === 0
  };
}

function report(out) {
  const lines = [`check-wearos · ${out.root}${out.strict ? ' · --strict' : ''}${out.ratchet ? ' · --ratchet' : ''}`];
  const areas = [...new Set(out.results.map(r => r.area))];
  for (const area of areas) {
    const rs = out.results.filter(r => r.area === area);
    const c = s => rs.filter(r => r.status === s).length;
    lines.push(`  ${area.padEnd(6)} ${String(c('pass')).padStart(3)} pass  ${String(c('fail')).padStart(3)} fail  ${String(c('warn')).padStart(3)} warn  ${String(c('pending')).padStart(3)} pending`);
  }
  for (const r of out.results.filter(x => x.status === 'fail' || x.status === 'warn')) {
    lines.push(`\n${r.status === 'fail' ? '✖' : '⚠'} ${r.id} ${r.title}${r.pendingReason && !r.findings.length ? ` — ${r.pendingReason}` : ''}`);
    for (const f of r.findings.slice(0, 20)) lines.push(`    ${f.file}${f.line ? ':' + f.line : ''} ${f.message}`);
    if (r.findings.length > 20) lines.push(`    ... and ${r.findings.length - 20} more`);
  }
  for (const g of out.gate) lines.push(`✖ [${g.check}] ${g.message}`);
  const s = out.summary;
  lines.push(`\n${s.rules} rules: ${s.pass} pass, ${s.fail} fail, ${s.warn} warn, ${s.pending} pending; ${s.gate} gate issues. ${out.ok ? 'OK' : 'FAIL'}`);
  return lines.join('\n');
}

function updateLock() {
  let previous = null;
  try { previous = readLock(); } catch {}
  const minRules = Math.max(RULES.length, previous?.minRules ?? 0);
  if (RULES.length < minRules) throw new Error(`Found ${RULES.length} rules but lock requires ${minRules}; refusing to lower minRules.`);
  fs.writeFileSync(LOCK_PATH, JSON.stringify(computeLock(RULES, minRules), null, 2) + '\n');
  return `${path.relative(REPO, LOCK_PATH)}: ${RULES.length} rules, minRules ${minRules}.`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.updateLock) { console.log(updateLock()); process.exit(0); }
    const out = check(options);
    console.log(options.json ? JSON.stringify(out, null, 2) : report(out));
    process.exit(out.ok ? 0 : 1);
  } catch (error) {
    console.error(`check-wearos: ${error.message}`);
    process.exit(2);
  }
}
