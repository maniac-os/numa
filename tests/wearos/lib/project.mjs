// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Virtual view of a Wear OS Gradle project (wearos/ or a fixture): a Map of POSIX paths to text.
// Rules read through this abstraction so self-test mutations never write to disk.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KotlinFile } from './kotlin-query.mjs';
import { parseXml } from './xml.mjs';
import { parseToml } from './toml.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TEXT = /\.(kt|kts|xml|toml|json|properties|pro|md|txt|gradle)$/;
const SKIP_DIRS = new Set(['build', '.gradle', '.kotlin', '.idea', 'captures', '.scratch', 'node_modules']);
export const SHIPPED_SETS = new Set(['main', 'prod', 'release', 'prodRelease']);

export function readTree(root) {
  const files = new Map();
  const walk = dir => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p); continue; }
      const rel = path.relative(root, p).split(path.sep).join('/');
      files.set(rel, TEXT.test(e.name) ? fs.readFileSync(p, 'utf8') : null);
    }
  };
  walk(root);
  return files;
}

export class Project {
  constructor(files, { spec, merged = null, repo = REPO } = {}) {
    this.files = files;
    this.repo = repo;
    this.spec = spec || JSON.parse(fs.readFileSync(path.join(repo, 'wearos/architecture/modules.json'), 'utf8'));
    this.mergedManifestText = merged;
    this.lexErrors = [];
    this._kt = new Map();
    this._xml = new Map();
    this.modules = Object.entries(this.spec.modules).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.path.length - a.path.length);
  }
  static fromDir(root, options) { return new Project(readTree(root), options); }
  // Keys starting with @repo/ override repository files (docs, contracts) inside self-test mutations.
  paths() { return [...this.files.keys()].filter(p => !p.startsWith('@repo/')); }
  has(p) { return this.files.has(p); }
  text(p) { return this.files.get(p) ?? null; }
  repoText(rel) {
    if (this.files.has('@repo/' + rel)) return this.files.get('@repo/' + rel);
    const p = path.join(this.repo, rel);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  moduleOf(p) { return this.modules.find(m => p.startsWith(m.path + '/')) || null; }
  sourceSetOf(p) { const m = /(?:^|\/)src\/([^/]+)\//.exec(p); return m ? m[1] : null; }
  kotlinPath(moduleId, rest, set = 'main') {
    const m = this.spec.modules[moduleId];
    return `${m.path}/src/${set}/kotlin/${m.package.replaceAll('.', '/')}/${rest}`;
  }
  kotlinFile(p) {
    if (!this.has(p)) return null;
    if (!this._kt.has(p)) {
      let file = null;
      try { file = new KotlinFile(p, this.text(p) ?? ''); }
      catch (error) { this.lexErrors.push({ file: p, line: error.line || 0, message: error.message }); }
      this._kt.set(p, file);
    }
    return this._kt.get(p);
  }
  kotlin({ sets = null, modules = null, shipped = false } = {}) {
    const out = [];
    for (const p of this.paths()) {
      if (!p.endsWith('.kt') || p.startsWith('build-logic/')) continue;
      const set = this.sourceSetOf(p), module = this.moduleOf(p);
      if (shipped && !SHIPPED_SETS.has(set)) continue;
      if (sets && !sets.includes(set)) continue;
      if (modules && (!module || !modules.some(m => typeof m === 'string' ? module.id === m : m.test(module.id)))) continue;
      const file = this.kotlinFile(p);
      if (file) out.push({ path: p, file, set, module: module?.id || null });
    }
    return out;
  }
  shipped(options = {}) { return this.kotlin({ ...options, shipped: true }); }
  gradleScripts() { return this.paths().filter(p => p.endsWith('.gradle.kts')); }
  kts(p) { return this.has(p) ? this.kotlinFile(p) : null; }
  xml(p) {
    if (!this.has(p)) return null;
    if (!this._xml.has(p)) {
      try { this._xml.set(p, parseXml(this.text(p))); }
      catch (error) { this.lexErrors.push({ file: p, line: 0, message: error.message }); this._xml.set(p, null); }
    }
    return this._xml.get(p);
  }
  manifestPath() { return this.mergedManifestText != null ? '<merged>' : 'app/src/main/AndroidManifest.xml'; }
  manifest() {
    if (this.mergedManifestText != null) return this._merged ||= parseXml(this.mergedManifestText);
    return this.xml('app/src/main/AndroidManifest.xml');
  }
  toml(p = 'gradle/libs.versions.toml') {
    if (!this.has(p)) return null;
    try { return parseToml(this.text(p)); }
    catch (error) { this.lexErrors.push({ file: p, line: 0, message: error.message }); return null; }
  }
  strings({ module = null } = {}) {
    const out = [];
    for (const p of this.paths()) {
      if (!/\/src\/(main|prod|release)\/res\/values(-[a-zA-Z-]+)?\/[^/]+\.xml$/.test(p)) continue;
      if (module && this.moduleOf(p)?.id !== module) continue;
      const doc = this.xml(p); if (!doc) continue;
      for (const res of doc.children.filter(c => c.name === 'resources')) {
        for (const s of res.children.filter(c => c.name === 'string')) {
          out.push({ path: p, name: s.attrs.name, value: (s.children || []).map(c => c.text ?? '').join(''), line: s.line });
        }
      }
    }
    return out;
  }
}
