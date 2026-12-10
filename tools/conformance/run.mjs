// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Generates or checks contracts/conformance/<Model>.<zone>.json for every time zone.
//   node tools/conformance/run.mjs           regenerate the vectors after changing packages/core
//   node tools/conformance/run.mjs --check   fail if the vectors differ from what packages/core produces
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, OUT, SCHEMA, ZONES, zoneSlug } from './lib.mjs';

const check = process.argv.includes('--check');
const child = path.join(path.dirname(fileURLToPath(import.meta.url)), 'child.mjs');
const problems = [];
const run = zone => {
  const r = spawnSync(process.execPath, [child, zone], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, TZ: zone, NODE_NO_WARNINGS: '1' }, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`zone ${zone}: ${r.stderr}`);
  return JSON.parse(r.stdout);
};
const files = new Map();
let env = null;
for (const zone of ZONES) {
  const first = run(zone);
  if (check && JSON.stringify(run(zone).models) !== JSON.stringify(first.models)) problems.push(`The vectors for ${zone} are not deterministic.`);
  env ||= first.env;
  for (const [model, data] of Object.entries(first.models)) {
    const doc = { schema: SCHEMA, model, source: data.source, timeZone: zone, now: first.now, cases: data.cases };
    files.set(`${model}.${zoneSlug(zone)}.json`, JSON.stringify(doc, null, 2) + '\n');
  }
}
const existing = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(f => f.endsWith('.json') && f !== 'env.json') : [];
if (check) {
  for (const [name, text] of files) {
    const p = path.join(OUT, name);
    if (!fs.existsSync(p)) problems.push(`Missing ${name}.`);
    else if (fs.readFileSync(p, 'utf8') !== text) problems.push(`${name} differs from what packages/core produces; run node tools/conformance/run.mjs and review the diff.`);
  }
  for (const name of existing) if (!files.has(name)) problems.push(`${name} is not produced by any case.`);
} else {
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of existing) if (!files.has(name)) fs.rmSync(path.join(OUT, name));
  for (const [name, text] of files) fs.writeFileSync(path.join(OUT, name), text);
  fs.writeFileSync(path.join(OUT, 'env.json'), JSON.stringify({ note: 'Runtime that generated the vectors. Informative; --check does not compare it.', ...env }, null, 2) + '\n');
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`conformance: ${files.size} files ${check ? 'checked' : 'written'}.`);
