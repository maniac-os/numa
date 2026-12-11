// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { P, forbidIdents } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#4-permissions-and-privacy';
const GATED = ['SensorManager', 'MeasureClient', 'PassiveMonitoringClient', 'FusedLocationProviderClient', 'LocationManager', 'getCurrentLocation', 'AudioRecord', 'MediaRecorder', 'OkHttpClient', 'HttpURLConnection', 'NumaApi'];
const TRACKERS = /firebase-(analytics|crashlytics|perf)|crashlytics|sentry|bugsnag|appcenter|mixpanel|amplitude|segment\.analytics|flurry|play-services-ads|play-services-analytics|facebook|adjust|appsflyer|onesignal|datadog|newrelic|instabug|countly|posthog/i;

export default [
  defineRule({
    id: 'PRIV-01', area: 'PRIV', level: 'Required', doc, title: 'Sensors, location, audio, and network gated by LegalGate',
    check: ctx => {
      const files = ctx.project.shipped().filter(f => ![':core:model', ':core:domain'].includes(f.module));
      const gate = ctx.project.kotlinFile(P.legalGate);
      if (gate && !gate.functions().length && !gate.hasIdent('LegalGate')) ctx.fail(P.legalGate, 1, 'LegalGate.kt must declare LegalGate.');
      for (const { path, file } of files) {
        const uses = file.idents.filter(t => GATED.includes(t.value));
        if (!uses.length || file.hasIdent('LegalGate')) continue;
        ctx.fail(path, uses[0].line, `${uses[0].value} used without checking LegalGate in the same file.`);
      }
      if (!gate) ctx.pending(`${P.legalGate} does not exist yet.`);
    }
  }),
  defineRule({
    id: 'PRIV-02', area: 'PRIV', level: 'Required', doc, title: 'No third-party analytics, ads, or crash-reporting SDKs',
    check: ctx => {
      const scripts = [...ctx.project.gradleScripts(), P.catalog].filter(p => ctx.project.has(p));
      if (!scripts.length && !ctx.project.shipped().length) return ctx.pending('No build scripts or shipped code exist yet.');
      for (const p of scripts) {
        ctx.project.text(p).split('\n').forEach((l, i) => {
          if (TRACKERS.test(l) && !/^\s*(\/\/|#)/.test(l)) ctx.fail(p, i + 1, `Forbidden tracking dependency: ${l.trim()}`);
        });
      }
      for (const { path, file } of ctx.project.shipped()) {
        for (const imp of file.imports) {
          if (TRACKERS.test(imp.path) || /^com\.google\.firebase\.(analytics|crashlytics)/.test(imp.path)) {
            ctx.fail(path, imp.line, `Forbidden tracking import: ${imp.path}`);
          }
        }
      }
    }
  }),
  defineRule({
    id: 'PRIV-03', area: 'PRIV', level: 'Required', doc, title: 'No Log, println, or printStackTrace in main',
    check: ctx => {
      const files = ctx.project.kotlin({ sets: ['main', 'prod', 'release'] });
      if (!files.length) return ctx.pending('No Kotlin code exists in src/main yet.');
      for (const { path, file } of files) {
        for (const imp of file.imports) if (/^android\.util\.Log$|^timber\./.test(imp.path)) ctx.fail(path, imp.line, `${imp.path}: route development logging through DevLog (src/dev).`);
        for (const name of ['println', 'print', 'printStackTrace']) for (const c of file.calls(name)) if (c.receiver !== 'DevLog') ctx.fail(path, c.line, `${name}: forbidden in main.`);
        for (const fn of ['v', 'd', 'i', 'w', 'e', 'wtf']) for (const c of file.calls(fn)) if (c.receiver === 'Log') ctx.fail(path, c.line, `Log.${fn}: forbidden in main.`);
      }
    }
  }),
  defineRule({
    id: 'PRIV-04', area: 'PRIV', level: 'Required', doc, title: 'No hardware or persistent device identifiers',
    check: ctx => {
      forbidIdents(
        ctx,
        ['ANDROID_ID', 'AdvertisingIdClient', 'getAdvertisingIdInfo', 'getSerial', 'getDeviceId', 'getImei', 'getMeid', 'getSubscriberId', 'getLine1Number', 'getSimSerialNumber'],
        'Forbidden device identifier'
      );
      for (const { path, file } of ctx.project.shipped()) {
        for (const line of file.chainLines(['Build', 'SERIAL'])) ctx.fail(path, line, 'Build.SERIAL is forbidden.');
      }
    }
  }),
  defineRule({
    id: 'PRIV-05', area: 'PRIV', level: 'Required', doc, title: 'LocalDataEraser clears every database',
    check: ctx => {
      const dbs = ctx.project.shipped().flatMap(({ path, file }) => {
        const t = file.tokens, out = [];
        for (let i = 0; i < t.length; i++) {
          if (t[i].type === 'annotation' && t[i].value === 'Database') {
            let j = i + 1; while (j < t.length && !(t[j].value === 'class' && t[j - 1]?.value !== '::')) j++;
            if (t[j + 1]) out.push({ path, name: t[j + 1].value, line: t[i].line });
          }
        }
        return out;
      });
      const eraser = ctx.project.kotlinFile(P.eraser);
      if (!eraser && !dbs.length) return ctx.pending(`${P.eraser} does not exist yet.`);
      if (!eraser) return dbs.forEach(d => ctx.fail(d.path, d.line, `${d.name} exists without LocalDataEraser.`));
      for (const d of dbs) if (!eraser.hasIdent(d.name)) ctx.fail(P.eraser, 1, `LocalDataEraser does not clear ${d.name}.`);
      for (const need of ['deleteDatabase', 'clear']) {
        if (!eraser.idents.some(x => x.value === need || x.value.startsWith(need))) {
          ctx.fail(P.eraser, 1, `LocalDataEraser must call ${need}... to erase databases and preferences.`);
        }
      }
    }
  })
];
