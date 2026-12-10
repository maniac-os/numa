// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Runs every case file for one time zone (TZ comes from the parent process) and prints the results as JSON.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installDeterminism, encode, sourceOf, NOW } from './lib.mjs';

installDeterminism();
const zone = process.argv[2];
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cases');
const models = {};
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.cases.mjs')).sort()) {
  const suites = (await import(pathToFileURL(path.join(dir, file)).href)).default;
  for (const suite of Array.isArray(suites) ? suites : [suites]) {
    const zones = suite.zones === 'all' ? null : suite.zones || ['UTC'];
    if (zones && !zones.includes(zone)) continue;
    // A suite without a core module (null source) pins JavaScript behavior that clients must reproduce.
    const source = suite.source === null ? null : sourceOf(suite.model);
    const mod = suite.load ? await suite.load() : {};
    const entry = models[suite.model] ||= { source, cases: [] };
    if (entry.source !== source) throw new Error(`${suite.model}: different source in ${file}`);
    const cases = typeof suite.cases === 'function' ? await suite.cases(mod) : suite.cases;
    for (const c of cases) {
      if (entry.cases.some(x => x.id === c.id)) throw new Error(`${suite.model}: duplicated case ${c.id}`);
      if (!c.run && typeof mod[c.fn] !== 'function') throw new Error(`${suite.model}.${c.id}: ${c.fn} is not an exported function`);
      const args = c.fn ? encode(structuredClone(c.args || [])) : undefined;
      let result;
      try {
        result = c.run ? await c.run(mod) : await mod[c.fn](...(c.args || []));
        result = { result: encode(result) };
      } catch (error) { result = { error: String(error && error.message || error) }; }
      const covers = [...new Set([...(c.fn ? [c.fn] : []), ...(c.covers || [])])];
      entry.cases.push({ id: c.id, covers, ...(c.fn ? { call: c.fn, args } : {}), ...(c.note ? { note: c.note } : {}), ...result });
    }
  }
}
process.stdout.write(JSON.stringify({ zone, now: NOW, env: { node: process.version, icu: process.versions.icu, tz: process.versions.tz }, models }));
