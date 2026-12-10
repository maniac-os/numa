// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Deterministic host for the conformance vectors (schema numa-conformance/1): frozen clock, seeded
// Math.random, counter UUIDs, loading of packages/core modules and a JSON encoding that keeps the values
// JSON.stringify would lose.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const OUT = path.join(ROOT, 'contracts', 'conformance');
export const SCHEMA = 'numa-conformance/1';
export const NOW = Date.UTC(2026, 11, 6, 15, 30, 0); // 2026-12-06T15:30:00Z
export const ZONES = ['UTC', 'America/Mexico_City', 'America/New_York', 'Asia/Kolkata'];
export const zoneSlug = zone => zone.replace(/\//g, '_');

// Model name -> repository-relative path of its module in packages/core.
const CORE = path.join(ROOT, 'packages', 'core', 'src');
const modules = fs.readdirSync(CORE, { recursive: true }).filter(file => file.endsWith('.ts')).sort();
export const MODELS = Object.fromEntries(modules.map(file => [path.basename(file, '.ts'), ['packages', 'core', 'src', ...file.split(path.sep)].join('/')]));
if (Object.keys(MODELS).length !== modules.length) throw new Error('Two packages/core modules share a file name; model names must be unique.');
export function sourceOf(model) {
  if (!MODELS[model]) throw new Error(`${model} is not a module of packages/core`);
  return MODELS[model];
}
export const loadModel = model => import(pathToFileURL(path.join(ROOT, sourceOf(model))).href);
export const loadFixture = name => import(pathToFileURL(path.join(ROOT, 'tools', 'conformance', 'fixtures', `${name}.ts`)).href);

let installed = false;
export function installDeterminism() {
  if (installed) return; installed = true;
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(NOW); else super(...args); }
    static now() { return NOW; }
  }
  globalThis.Date = FrozenDate;
  let seed = 20261206;
  Math.random = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let uuid = 0;
  const next = () => `00000000-0000-4000-8000-${(++uuid).toString(16).padStart(12, '0')}`;
  if (globalThis.crypto) Object.defineProperty(globalThis.crypto, 'randomUUID', { value: next, configurable: true });
}

export function encode(value) {
  if (value === undefined) return { $undefined: true };
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return { $number: 'NaN' };
    if (!Number.isFinite(value)) return { $number: value > 0 ? 'Infinity' : '-Infinity' };
    if (Object.is(value, -0)) return { $number: '-0' };
    return value;
  }
  if (typeof value === 'bigint') return { $bigint: String(value) };
  if (typeof value === 'function') return { $function: value.name || 'anonymous' };
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return { $date: Number.isNaN(value.getTime()) ? 'Invalid' : value.toISOString() };
  if (value instanceof Map) return { $map: [...value].map(([k, v]) => [encode(k), encode(v)]) };
  if (value instanceof Set) return { $set: [...value].map(encode) };
  if (value instanceof ArrayBuffer) return { $bytes: Buffer.from(value).toString('base64') };
  if (ArrayBuffer.isView(value)) return { $bytes: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64') };
  if (Array.isArray(value)) return value.map(encode);
  const out = {};
  for (const key of Object.keys(value)) out[key] = encode(value[key]);
  return out;
}
