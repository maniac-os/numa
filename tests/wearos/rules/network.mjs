// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { P } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#5-stability-security-and-networking';
const HEADERS = ['Authorization', 'X-Numa-Installation'];
const NET = ['OkHttpClient', 'NumaApi', 'NumaHttpClient', 'newCall', 'HttpURLConnection', 'openConnection', 'Retrofit', 'HttpClient'];
const BACKGROUND = ['BroadcastReceiver', 'Worker', 'CoroutineWorker', 'ListenableWorker', 'TileService', 'GlanceWearWidget', 'GlanceWearWidgetService', 'JobService'];

function openApiRoutes(ctx) {
  const spec = JSON.parse(ctx.project.repoText('contracts/api/openapi.json'));
  const exact = new Set();
  const patterns = [];
  for (const route of Object.keys(spec.paths || {})) {
    if (route.includes('{')) {
      patterns.push(new RegExp('^' + route.replace(/\{[^}]+\}/g, '[^/]+') + '$'));
    } else {
      exact.add(route);
    }
  }
  return { exact, patterns };
}

export default [
  defineRule({
    id: 'NET-01', area: 'NET', level: 'Required', doc, title: 'Production API URL comes from numa.apiUrl property and uses HTTPS',
    check: ctx => {
      const files = ctx.project.shipped();
      for (const { path, file } of files) {
        for (const s of file.strings) {
          const m = /^https:\/\/([^/"]+)/.exec(s.value);
          if (m) ctx.fail(path, s.line, `Hardcoded host ${m[1]} in shipped Kotlin code; read BuildConfig.NUMA_API_URL instead.`);
        }
      }
      const app = ctx.project.text(P.appBuild);
      if (!app && !ctx.project.has(P.httpClient)) return ctx.pending('Neither app/build.gradle.kts nor NumaHttpClient exists yet.');
      if (!app) return;
      if (!/gradleProperty\s*\(\s*"numa\.apiUrl"\s*\)/.test(app)) {
        ctx.fail(P.appBuild, 1, 'Production builds must read numa.apiUrl from Gradle properties.');
      }
      if (!/"NUMA_API_URL"/.test(app)) {
        ctx.fail(P.appBuild, 1, 'app/build.gradle.kts must configure BuildConfig field NUMA_API_URL.');
      }
      if (!/startsWith\s*\(\s*"https:\/\/"\s*\)/.test(app)) {
        ctx.fail(P.appBuild, 1, 'Production builds must enforce https:// on numa.apiUrl.');
      }
      app.split('\n').forEach((line, idx) => {
        if (/BuildConfigField|buildConfigField/.test(line) && /https:\/\//.test(line)) {
          ctx.fail(P.appBuild, idx + 1, 'Hardcoded HTTPS host in BuildConfigField; read numa.apiUrl from Gradle properties.');
        }
      });
    }
  }),
  defineRule({
    id: 'NET-02', area: 'NET', level: 'Required', doc, title: 'Never send Origin header',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const s of file.strings) if (/^origin$/i.test(s.value)) ctx.fail(path, s.line, 'Sending an Origin header causes the watch API to return HTTP 403.');
      }
    }
  }),
  defineRule({
    id: 'NET-03', area: 'NET', level: 'Required', doc, title: 'Numa auth headers only in NumaHeaders',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        if (path !== P.headers) {
          for (const s of file.strings) {
            if (HEADERS.some(h => h.toLowerCase() === s.value.toLowerCase())) {
              ctx.fail(path, s.line, `${s.value} must be attached only in NumaHeaders.`);
            }
          }
        }
      }
      if (!ctx.project.has(P.headers)) ctx.pending(`${P.headers} does not exist yet.`);
    }
  }),
  defineRule({
    id: 'NET-04', area: 'NET', level: 'Required', doc, title: 'Only documented OpenAPI server routes',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      const { exact, patterns } = openApiRoutes(ctx);
      for (const { path, file } of files) {
        for (const s of file.strings) {
          const m = /^\/v[12]\/[a-z0-9/_-]*/.exec(s.value);
          if (!m) continue;
          const route = m[0].replace(/\/$/, '');
          if (!exact.has(route) && !patterns.some(re => re.test(route))) {
            ctx.fail(path, s.line, `${route} is not a documented route in contracts/api/openapi.json.`);
          }
        }
      }
    }
  }),
  defineRule({
    id: 'NET-05', area: 'NET', level: 'Required', doc, title: 'answersFingerprint uses JsJson',
    check: ctx => {
      const users = ctx.project.shipped().filter(({ file }) => file.hasIdent('answersFingerprint') && (file.hasIdent('MessageDigest') || file.hasIdent('sha256')));
      const anchor = ctx.project.kotlinFile(P.jsJson);
      if (!anchor && !users.length) return ctx.pending(`${P.jsJson} does not exist yet.`);
      if (!anchor) ctx.fail(P.jsJson, 0, 'Missing JsJson.kt, the JSON.stringify-compatible serializer.');
      else if (!anchor.functions().some(f => f.name === 'stringify')) ctx.fail(P.jsJson, 1, 'JsJson must declare fun stringify(...).');
      for (const { path, file } of users) {
        if (!file.hasIdent('JsJson')) ctx.fail(path, 1, 'answersFingerprint must serialize through JsJson.stringify.');
        if (file.hasIdent('encodeToString') || file.hasIdent('toJson')) ctx.fail(path, 1, 'answersFingerprint must not use another JSON serializer.');
      }
    }
  }),
  defineRule({
    id: 'NET-06', area: 'NET', level: 'Required', doc, title: 'No network calls in receivers, workers, tile, or widget',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file, module } of files) {
        const background = module === ':surface:tile' || BACKGROUND.some(b => file.tokens.some((t, i) => t.value === b && [':', ','].includes(file.tokens[i - 1]?.value)));
        if (!background) continue;
        for (const tok of file.idents) if (NET.includes(tok.value)) ctx.fail(path, tok.line, `${tok.value}: background components and tiles must not perform network calls.`);
        for (const imp of file.imports) if (/^(okhttp3|retrofit2|io\.ktor\.client)|\.core\.network\./.test(imp.path)) ctx.fail(path, imp.line, `Network import in background component: ${imp.path}`);
      }
    }
  }),
  defineRule({
    id: 'NET-07', area: 'NET', level: 'Required', doc, title: 'HTTP client declares connect and read timeouts',
    check: ctx => {
      for (const { path, file } of ctx.project.shipped()) {
        if (path !== P.httpClient && file.chainLines(['OkHttpClient', 'Builder']).length) {
          ctx.fail(path, file.chainLines(['OkHttpClient', 'Builder'])[0], 'Construct OkHttpClient only in NumaHttpClient.');
        }
      }
      const c = ctx.project.kotlinFile(P.httpClient);
      if (!c) return ctx.pending(`${P.httpClient} does not exist yet.`);
      for (const need of ['connectTimeout', 'readTimeout']) if (!c.hasIdent(need)) ctx.fail(P.httpClient, 1, `NumaHttpClient must configure ${need}.`);
    }
  })
];
