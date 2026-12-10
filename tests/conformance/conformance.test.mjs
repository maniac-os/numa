// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const OUT = path.join(root, 'contracts', 'conformance');
const CORE = path.join(root, 'packages', 'core', 'src');
const ZONES = ['UTC', 'America/Mexico_City', 'America/New_York', 'Asia/Kolkata'];
const docs = fs.readdirSync(OUT).filter(f => f.endsWith('.json') && f !== 'env.json').sort()
  .map(file => ({ file, ...JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8')) }));
const uncovered = JSON.parse(fs.readFileSync(path.join(root, 'tools', 'conformance', 'uncovered.json'), 'utf8'));

test('the vectors match packages/core and are deterministic', () => {
  const r = spawnSync(process.execPath, ['tools/conformance/run.mjs', '--check'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('every file follows numa-conformance/1 and names an existing source', () => {
  assert.ok(docs.length >= 20, `only ${docs.length} vector files`);
  for (const d of docs) {
    assert.equal(d.schema, 'numa-conformance/1', d.file);
    assert.ok(ZONES.includes(d.timeZone), `${d.file}: unknown zone ${d.timeZone}`);
    assert.equal(d.file, `${d.model}.${d.timeZone.replace(/\//g, '_')}.json`);
    assert.equal(typeof d.now, 'number', d.file);
    if (d.source === null) assert.equal(d.model, 'JsJson', `${d.file}: only JavaScript semantics may omit the source`);
    else {
      assert.match(d.source, /^packages\/core\/src\/.+\.ts$/, d.file);
      assert.equal(path.basename(d.source, '.ts'), d.model, d.file);
      assert.ok(fs.existsSync(path.join(root, d.source)), `${d.file}: ${d.source} does not exist`);
    }
    const ids = d.cases.map(c => c.id);
    assert.equal(new Set(ids).size, ids.length, `${d.file}: duplicated case ids`);
    for (const c of d.cases) assert.ok(('result' in c) !== ('error' in c), `${d.file}#${c.id}: result or error, not both`);
  }
});

test('zone-dependent models run in the four zones and their results differ', () => {
  const byModel = new Map();
  for (const d of docs) byModel.set(d.model, [...(byModel.get(d.model) || []), d]);
  // ContextIndicators works on relative windows: it runs in every zone to prove that it does not depend on the zone.
  const differ = ['WidgetRecommendation', 'RecommendationSession', 'SourceContext', 'SpatialContext', 'ContextPatterns', 'DayPlan', 'DayPlanReview', 'RoutineSuggestions'];
  for (const model of [...differ, 'ContextIndicators']) {
    const list = byModel.get(model) || [];
    assert.equal(list.length, ZONES.length, `${model}: missing zones`);
    const results = new Set(list.map(d => JSON.stringify(d.cases.map(c => c.result ?? c.error))));
    if (differ.includes(model)) assert.ok(results.size > 1, `${model}: the four zones gave the same result; the zone was not applied`);
    else assert.equal(results.size, 1, `${model}: should not depend on the time zone`);
  }
});

test('every export of packages/core has vectors or an entry in uncovered.json', () => {
  const covered = new Set();
  for (const d of docs) for (const c of d.cases) for (const name of c.covers || []) covered.add(`${d.model}.${name}`);
  const exportsOf = new Map();
  for (const file of fs.readdirSync(CORE, { recursive: true }).filter(f => f.endsWith('.ts'))) {
    const text = fs.readFileSync(path.join(CORE, file), 'utf8');
    exportsOf.set(path.basename(file, '.ts'), [...text.matchAll(/^export (?:async )?(?:function|const|class|let) ([A-Za-z_]\w*)/gm)].map(m => m[1]));
  }
  const keys = { ...uncovered.excluded, ...uncovered.pending };
  const missing = [], stale = [];
  for (const [model, names] of exportsOf) for (const name of names) {
    if (!covered.has(`${model}.${name}`) && !(`${model}.${name}` in keys) && !(model in keys)) missing.push(`${model}.${name}`);
  }
  for (const key of Object.keys(keys)) {
    const [model, name] = key.split('.');
    if (!exportsOf.has(model)) stale.push(`${key}: no such module`);
    else if (name && !exportsOf.get(model).includes(name)) stale.push(`${key}: no such export`);
    else if (name && covered.has(key)) stale.push(`${key}: already has vectors`);
    else if (!name && exportsOf.get(model).every(n => covered.has(`${model}.${n}`))) stale.push(`${key}: every export already has vectors`);
  }
  assert.deepEqual(missing, [], 'exports without vectors or an entry in uncovered.json');
  assert.deepEqual(stale, [], 'stale entries in uncovered.json');
  for (const [key, reason] of Object.entries(keys)) assert.ok(typeof reason === 'string' && reason.length > 20, `${key}: give a reason`);
});
