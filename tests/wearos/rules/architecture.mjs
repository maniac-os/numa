// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { P } from './_util.mjs';

const doc = 'docs/architecture.md';
const CLOCK = [
  ['System', 'currentTimeMillis'], ['System', 'nanoTime'], ['Instant', 'now'], ['LocalDateTime', 'now'],
  ['LocalDate', 'now'], ['ZonedDateTime', 'now'], ['ZoneId', 'systemDefault'], ['TimeZone', 'getDefault'],
  ['Clock', 'systemDefaultZone'], ['Clock', 'systemUTC'], ['Clock', 'System']
];
const DEV_NAMES = /(Debug|Diagnostic|Fixture|Demo|Scenario|DevTools|DevLogImpl|ContextScreen|AmbientPanel|ConsentChoice|BackgroundProbe)/;

function moduleDeps(text) {
  const out = [];
  const re = /(\w+)\s*\(\s*project\s*\(\s*"(:[\w:-]+)"\s*\)\s*\)/g;
  let m; while ((m = re.exec(text))) out.push({ config: m[1], module: m[2], line: text.slice(0, m.index).split('\n').length });
  const re2 = /(\w+)\s*\(\s*projects\.([\w.]+)\s*\)/g;
  while ((m = re2.exec(text))) out.push({ config: m[1], module: ':' + m[2].replace(/\./g, ':').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(), line: text.slice(0, m.index).split('\n').length });
  return out;
}

export default [
  defineRule({
    id: 'ARCH-01', area: 'ARCH', level: 'Required', doc, title: 'Modules and dependencies match modules.json',
    check: ctx => {
      const settings = ctx.project.text(P.settings);
      if (!settings) return ctx.pending(`${P.settings} does not exist yet.`);
      const spec = ctx.project.spec.modules;
      const included = new Set([...settings.matchAll(/include\s*\(([^)]*)\)/g)].flatMap(m => [...m[1].matchAll(/"(:[\w:-]+)"/g)].map(x => x[1])));
      for (const id of Object.keys(spec)) if (!included.has(id)) ctx.fail(P.settings, 1, `settings.gradle.kts must include ${id}.`);
      for (const id of included) if (!spec[id]) ctx.fail(P.settings, 1, `${id} is not listed in wearos/architecture/modules.json.`);
      for (const [id, m] of Object.entries(spec)) {
        const build = `${m.path}/build.gradle.kts`, text = ctx.project.text(build);
        if (!text) { if (included.has(id)) ctx.fail(build, 0, `Missing ${build}.`); continue; }
        const allowed = new Set(m.dependsOn), testOnly = new Set(ctx.project.spec.testOnly || []);
        for (const d of moduleDeps(text)) {
          if (/^(test|androidTest)/.test(d.config) && (allowed.has(d.module) || testOnly.has(d.module))) continue;
          if (!allowed.has(d.module)) ctx.fail(build, d.line, `${id} cannot depend on ${d.module} (see modules.json).`);
        }
      }
    }
  }),
  defineRule({
    id: 'ARCH-02', area: 'ARCH', level: 'Required', doc, title: 'Pure model and domain; domain never reads system clock',
    check: ctx => {
      const files = ctx.project.kotlin({ modules: [':core:model', ':core:domain'], sets: ['main'] });
      if (!files.length) return ctx.pending('No Kotlin code exists in :core:model or :core:domain yet.');
      for (const { path, file, module } of files) {
        for (const imp of file.imports) if (/^(android|androidx)\./.test(imp.path)) ctx.fail(path, imp.line, `${module} must not import ${imp.path}.`);
        if (module === ':core:domain') {
          for (const chain of CLOCK) for (const line of file.chainLines(chain)) ctx.fail(path, line, `${chain.join('.')}: domain must receive clock and zone explicitly.`);
        }
      }
    }
  }),
  defineRule({
    id: 'ARCH-03', area: 'ARCH', level: 'Required', doc, title: 'Pinned versions in version catalog',
    check: ctx => {
      if (!ctx.project.has(P.settings)) return ctx.pending(`${P.settings} does not exist yet.`);
      const toml = ctx.project.toml();
      if (!toml) return ctx.fail(P.catalog, 0, 'Missing gradle/libs.versions.toml.');
      for (const [k, v] of Object.entries(toml.versions || {})) if (typeof v.value !== 'string' || /[+\[\](),]|latest/i.test(v.value)) ctx.fail(P.catalog, v.line, `Unpinned version: ${k} = ${v.value}`);
      for (const section of ['libraries', 'plugins']) {
        for (const [k, v] of Object.entries(toml[section] || {})) {
          const val = v.value, version = typeof val === 'string' ? val.split(':')[2] : val.version;
          if (typeof version === 'string' && /[+\[\](),]|latest/i.test(version)) ctx.fail(P.catalog, v.line, `Unpinned version: ${k}`);
          if (typeof val === 'object' && val.version && typeof val.version === 'object' && !val.version.ref) ctx.fail(P.catalog, v.line, `${k}: use version.ref or a pinned version.`);
        }
      }
      for (const p of ctx.project.gradleScripts()) {
        ctx.project.text(p).split('\n').forEach((l, i) => {
          if (/"[\w.-]+:[\w.-]+:[^"$]+"/.test(l) && !/^\s*\/\//.test(l)) ctx.fail(p, i + 1, 'Hardcoded dependency version in build script; use libs.versions.toml.');
          if (/\bversion\s+"[^"]+"/.test(l) && !p.startsWith('build-logic/')) ctx.fail(p, i + 1, 'Hardcoded plugin version in build script; use alias(libs.plugins.*).');
        });
      }
    }
  }),
  defineRule({
    id: 'ARCH-04', area: 'ARCH', level: 'Required', doc, title: 'Every module applies its numa.* convention plugin',
    check: ctx => {
      if (!ctx.project.has(P.settings)) return ctx.pending(`${P.settings} does not exist yet.`);
      const logic = ctx.project.paths().filter(p => p.startsWith('build-logic/') && p.endsWith('.gradle.kts')).map(p => ctx.project.text(p)).join('\n');
      if (!/includeBuild\s*\(\s*"build-logic"\s*\)/.test(ctx.project.text(P.settings))) ctx.fail(P.settings, 1, 'settings.gradle.kts must declare pluginManagement { includeBuild("build-logic") }.');
      for (const [id, m] of Object.entries(ctx.project.spec.modules)) {
        const build = `${m.path}/build.gradle.kts`, text = ctx.project.text(build);
        if (!text) continue;
        if (!new RegExp(`id\\s*\\(\\s*"${m.plugin.replace(/\./g, '\\.')}"\\s*\\)`).test(text)) ctx.fail(build, 1, `${id} must apply id("${m.plugin}").`);
        if (!new RegExp(`id\\s*=\\s*"${m.plugin.replace(/\./g, '\\.')}"`).test(logic)) ctx.fail('build-logic', 0, `build-logic must register plugin ${m.plugin}.`);
      }
    }
  }),
  defineRule({
    id: 'ARCH-05', area: 'ARCH', level: 'Required', doc, title: 'applicationId net.maniacos.numa with no suffix in prod',
    check: ctx => {
      const text = ctx.project.text(P.appBuild);
      if (!text) return ctx.pending(`${P.appBuild} does not exist yet.`);
      const id = /applicationId\s*=\s*"([^"]+)"/.exec(text);
      if (!id || id[1] !== ctx.project.spec.applicationId) ctx.fail(P.appBuild, 1, `applicationId must be "${ctx.project.spec.applicationId}".`);
      if (!/namespace\s*=\s*"net\.maniacos\.numa"/.test(text)) ctx.fail(P.appBuild, 1, 'namespace must be "net.maniacos.numa".');
      const prod = /create\s*\(\s*"prod"\s*\)\s*\{([^}]*)\}/s.exec(text);
      if (!prod) ctx.fail(P.appBuild, 1, 'Declare dev and prod flavors.');
      else if (/applicationIdSuffix|versionNameSuffix/.test(prod[1])) ctx.fail(P.appBuild, 1, 'prod flavor must not define applicationIdSuffix or versionNameSuffix.');
    }
  }),
  defineRule({
    id: 'ARCH-06', area: 'ARCH', level: 'Required', doc, title: 'Development tools live only in dev or debug source sets',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        const name = path.split('/').pop().replace(/\.kt$/, '');
        if (DEV_NAMES.test(name)) ctx.fail(path, 0, `${name}: development tools belong in src/dev or src/debug.`);
        for (const f of file.functions()) if (DEV_NAMES.test(f.name)) ctx.fail(path, f.line, `${f.name}: development helper in shipped code.`);
        for (const line of file.chainLines(['BuildConfig', 'DEBUG'])) ctx.fail(path, line, 'BuildConfig.DEBUG in main: isolate development tools in src/debug or src/dev.');
      }
    }
  }),
  defineRule({
    id: 'ARCH-07', area: 'ARCH', level: 'Required', doc, title: 'Feature module boundaries',
    check: ctx => {
      const files = ctx.project.kotlin({ modules: [/^:feature:/] });
      if (!files.length) return ctx.pending('No code exists in feature modules yet.');
      for (const { path, file, module } of files) {
        const own = module.split(':').pop();
        for (const imp of file.imports) {
          const m = /^net\.maniacos\.numa\.feature\.([a-z]+)/.exec(imp.path);
          if (m && m[1] !== own) ctx.fail(path, imp.line, `${module} must not import another feature (${m[1]}).`);
          if (/^net\.maniacos\.numa\.core\.(data|network)\b/.test(imp.path)) ctx.fail(path, imp.line, `${module} must not import ${imp.path}; depend on :core:domain interfaces.`);
        }
      }
    }
  }),
  defineRule({
    id: 'ARCH-08', area: 'ARCH', level: 'Required', doc, title: 'minSdk 33, targetSdk 36, and compileSdk 37',
    check: ctx => {
      const sdk = ctx.project.spec.sdk;
      const sources = [...ctx.project.gradleScripts(), ...ctx.project.paths().filter(p => p.startsWith('build-logic/') && p.endsWith('.kt')), P.catalog].filter(p => ctx.project.has(p));
      const found = { min: [], target: [], compile: [] };
      for (const p of sources) {
        ctx.project.text(p).split('\n').forEach((l, i) => {
          if (/^\s*(\/\/|#)/.test(l)) return;
          let m;
          if ((m = /\bminSdk(?:Version)?\s*=\s*"?(\d+)/.exec(l))) found.min.push([p, i + 1, +m[1]]);
          if ((m = /\btargetSdk(?:Version)?\s*=\s*"?(\d+)/.exec(l))) found.target.push([p, i + 1, +m[1]]);
          if ((m = /\bcompileSdk(?:Version)?\s*=\s*"?(\d+)/.exec(l)) || (m = /\brelease\s*\(\s*(\d+)\s*\)/.exec(l))) found.compile.push([p, i + 1, +m[1]]);
        });
      }
      if (!found.min.length && !found.target.length && !found.compile.length) return ctx.pending('SDK levels are not declared yet.');
      for (const [key, want] of [['min', sdk.min], ['target', sdk.target], ['compile', sdk.compile]]) {
        if (!found[key].length) ctx.fail(P.appBuild, 0, `Missing ${key}Sdk = ${want}.`);
        for (const [p, line, v] of found[key]) if (v !== want) ctx.fail(p, line, `${key}Sdk = ${v}; expected ${want}.`);
      }
      if (sdk.target < 35) ctx.fail('wearos/architecture/modules.json', 0, 'Wear OS requires targetSdk 35 or higher.');
    }
  })
];
