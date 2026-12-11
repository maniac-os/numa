#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Guard of the Wear OS quality gate: fails if a change weakens rules, lock, ratchet, standards,
// mutations, or protected gate files without maintainer review.
//
//   node tools/check-wearos-guard.mjs --base <commit>            compare working tree with <commit>
//   node tools/check-wearos-guard.mjs --base <commit> --report   print findings without failing
//   --json   machine-readable output
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REPO } from '../tests/wearos/lib/project.mjs';
import { FILES, compareGate } from '../tests/wearos/lib/guard.mjs';

function git(args) {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout, err: r.stderr };
}

export function parseArgs(argv) {
  const o = { base: null, report: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') { o.base = argv[++i]; if (!o.base) throw new Error('--base requires a commit'); }
    else if (a === '--report') o.report = true;
    else if (a === '--json') o.json = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!o.base) throw new Error('Missing --base <commit>');
  return o;
}

export function collect(base) {
  if (!git(['cat-file', '-e', `${base}^{commit}`]).ok) throw new Error(`Base commit ${base} not found. Is fetch-depth: 0 enabled?`);
  const show = p => { const r = git(['show', `${base}:${p}`]); return r.ok ? r.out : null; };
  const read = p => { const f = path.join(REPO, p); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };
  const diff = git(['diff', '--name-status', '--no-renames', base, '--']);
  if (!diff.ok) throw new Error(`git diff failed: ${diff.err}`);
  const changed = diff.out.split('\n').filter(Boolean).map(l => {
    const [status, p] = l.split('\t');
    return { status: status[0], path: p };
  });
  return {
    base: { files: new Map(Object.values(FILES).map(p => [p, show(p)])) },
    head: { files: new Map(Object.values(FILES).map(p => [p, read(p)])), changed }
  };
}

function summary(findings, options) {
  const lines = ['# Wear OS Quality Gate Integrity', ''];
  if (!findings.length) {
    lines.push('No weakening of the Wear OS quality gate detected.');
  } else {
    lines.push(options.report ? 'Gate changes detected (report mode):' : 'Gate changes require maintainer review:', '');
    lines.push('| Kind | Change |', '| --- | --- |', ...findings.map(f => `| ${f.kind} | ${f.message.replaceAll('|', '\\|')} |`));
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const { base, head } = collect(options.base);
    const findings = compareGate(base, head);
    const text = summary(findings, options);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
    console.log(options.json ? JSON.stringify({ base: options.base, report: options.report, findings }, null, 2) : text);
    process.exit(findings.length && !options.report ? 1 : 0);
  } catch (error) {
    console.error(`check-wearos-guard: ${error.message}`);
    process.exit(2);
  }
}
