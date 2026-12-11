// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { elements } from '../lib/xml.mjs';
import { A, appComponents, resRef, resFile } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#4-permissions-and-privacy';

function withManifest(ctx, fn) {
  const m = ctx.project.manifest();
  if (!m) return ctx.pending('app/src/main/AndroidManifest.xml does not exist yet.');
  const manifest = elements(m, 'manifest')[0];
  const app = elements(m, 'application')[0];
  if (!manifest || !app) return ctx.fail(ctx.project.manifestPath(), 1, 'Manifest is missing <manifest> or <application>.');
  fn(manifest, app, ctx.project.manifestPath());
}

const launcher = el =>
  elements(el, 'intent-filter').some(f =>
    elements(f, 'action').some(a => a.attrs[A + 'name'] === 'android.intent.action.MAIN') &&
    elements(f, 'category').some(c => c.attrs[A + 'name'] === 'android.intent.category.LAUNCHER'));

export default [
  defineRule({
    id: 'MAN-01', area: 'MAN', level: 'Required', doc, title: 'Declares watch hardware as required',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      const f = elements(manifest, 'uses-feature').find(e => e.attrs[A + 'name'] === 'android.hardware.type.watch');
      if (!f) ctx.fail(file, manifest.line, 'Missing <uses-feature android:name="android.hardware.type.watch"/>.');
      else if (f.attrs[A + 'required'] === 'false') ctx.fail(file, f.line, 'android.hardware.type.watch must set required="true".');
    })
  }),
  defineRule({
    id: 'MAN-02', area: 'MAN', level: 'Required', doc, title: 'Standalone Wear OS app',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      const m = elements(app, 'meta-data').find(e => e.attrs[A + 'name'] === 'com.google.android.wearable.standalone');
      if (!m || m.attrs[A + 'value'] !== 'true') ctx.fail(file, (m || app).line, 'com.google.android.wearable.standalone must be "true".');
    })
  }),
  defineRule({
    id: 'MAN-03', area: 'MAN', level: 'Required', doc, title: 'No backups or device transfers',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      if (app.attrs[A + 'allowBackup'] !== 'false') ctx.fail(file, app.line, 'android:allowBackup must be "false".');
      if (app.attrs[A + 'fullBackupContent'] && app.attrs[A + 'fullBackupContent'] !== 'false') ctx.fail(file, app.line, 'android:fullBackupContent must be omitted or "false".');
      const ref = resRef(app.attrs[A + 'dataExtractionRules']);
      if (!ref || ref.type !== 'xml') return ctx.fail(file, app.line, 'Missing android:dataExtractionRules="@xml/...".');
      const [rules] = resFile(ctx.project, ':app', 'xml', ref.name);
      const x = rules && ctx.project.xml(rules);
      if (!x) return ctx.fail(file, app.line, `Missing res/xml/${ref.name}.xml.`);
      for (const section of ['cloud-backup', 'device-transfer']) {
        const s = elements(x, section)[0];
        if (!s) ctx.fail(rules, 1, `Missing <${section}>.`);
        else if (elements(s, 'include').length) ctx.fail(rules, s.line, `<${section}> must not include any domains.`);
        else if (!elements(s, 'exclude').length) ctx.fail(rules, s.line, `<${section}> must exclude app domains.`);
      }
    })
  }),
  defineRule({
    id: 'MAN-04', area: 'MAN', level: 'Required', doc, title: 'No cleartext traffic or user certificates',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      if (app.attrs[A + 'usesCleartextTraffic'] === 'true') ctx.fail(file, app.line, 'android:usesCleartextTraffic="true" is forbidden.');
      const ref = resRef(app.attrs[A + 'networkSecurityConfig']);
      if (!ref) return ctx.fail(file, app.line, 'Missing android:networkSecurityConfig="@xml/...".');
      const [cfgPath] = resFile(ctx.project, ':app', 'xml', ref.name);
      const cfg = cfgPath && ctx.project.xml(cfgPath);
      if (!cfg) return ctx.fail(file, app.line, `Missing res/xml/${ref.name}.xml in main.`);
      const base = elements(cfg, 'base-config')[0];
      if (!base || base.attrs.cleartextTrafficPermitted !== 'false') ctx.fail(cfgPath, (base || { line: 1 }).line, '<base-config cleartextTrafficPermitted="false"> is required.');
      for (const d of elements(cfg, 'domain-config')) if (d.attrs.cleartextTrafficPermitted === 'true') ctx.fail(cfgPath, d.line, 'Cleartext domain exceptions are forbidden in main (use src/dev only).');
      for (const c of elements(cfg, 'certificates')) if (c.attrs.src !== 'system') ctx.fail(cfgPath, c.line, `Trust system certificates only, not "${c.attrs.src}".`);
    })
  }),
  defineRule({
    id: 'MAN-05', area: 'MAN', level: 'Required', doc, title: 'Explicit and minimal component export surface',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      for (const c of appComponents(app)) {
        const exported = c.attrs[A + 'exported'], name = c.attrs[A + 'name'] || '?';
        if (exported === undefined) { ctx.fail(file, c.line, `${name}: declare android:exported explicitly.`); continue; }
        if (exported !== 'true') continue;
        const allowed = (c.name === 'activity' && launcher(c)) ||
          (c.name === 'service' && /^com\.google\.android\.wearable\.permission\.BIND_/.test(c.attrs[A + 'permission'] || ''));
        if (!allowed) ctx.fail(file, c.line, `${name}: only the launcher activity and BIND_-protected tile/widget services may be exported.`);
      }
    })
  }),
  defineRule({
    id: 'MAN-06', area: 'MAN', level: 'Required', doc, title: 'Single launcher activity',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      const list = [...elements(app, 'activity'), ...elements(app, 'activity-alias')].filter(launcher);
      if (list.length !== 1) ctx.fail(file, app.line, `Expected exactly one MAIN/LAUNCHER activity; found ${list.length}.`);
    })
  }),
  defineRule({
    id: 'MAN-07', area: 'MAN', level: 'Required', doc, title: 'No debuggable or testOnly flags in manifest',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      for (const attr of ['debuggable', 'testOnly']) {
        if (app.attrs[A + attr] !== undefined && app.attrs[A + attr] !== 'false') ctx.fail(file, app.line, `android:${attr} is forbidden in the manifest.`);
      }
    })
  }),
  defineRule({
    id: 'MAN-08', area: 'MAN', level: 'Required', doc, title: 'Queries map apps with geo: scheme',
    check: ctx => withManifest(ctx, (manifest, app, file) => {
      const ok = elements(manifest, 'queries').some(q => elements(q, 'intent').some(i =>
        elements(i, 'action').some(a => a.attrs[A + 'name'] === 'android.intent.action.VIEW') &&
        elements(i, 'data').some(d => d.attrs[A + 'scheme'] === 'geo')));
      if (!ok) ctx.fail(file, manifest.line, 'Missing <queries><intent> for ACTION_VIEW with scheme geo.');
    })
  })
];
