// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { elements } from '../lib/xml.mjs';
import { A, P, permissionPolicy } from './_util.mjs';

const doc = 'docs/permissions.md';

function declared(ctx) {
  const m = ctx.project.manifest();
  if (!m) { ctx.pending('app/src/main/AndroidManifest.xml does not exist yet.'); return null; }
  // tools:node="remove" strips transitive library permissions and is not a declaration.
  return [...elements(m, 'uses-permission'), ...elements(m, 'uses-permission-sdk-23')]
    .filter(e => e.attrs['tools:node'] !== 'remove')
    .map(e => ({ name: e.attrs[A + 'name'], max: e.attrs[A + 'maxSdkVersion'], line: e.line }));
}

const matches = (name, pattern) => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern);
const REQUEST = ['RequestPermission', 'RequestMultiplePermissions', 'requestPermissions', 'shouldShowRequestPermissionRationale', 'rememberPermissionState', 'rememberMultiplePermissionsState'];

export default [
  defineRule({
    id: 'PERM-01', area: 'PERM', level: 'Required', doc, title: 'Approved permissions only',
    check: ctx => {
      const list = declared(ctx); if (!list) return;
      const approved = new Set(permissionPolicy(ctx.project).approved.map(p => p.name));
      for (const p of list) if (!approved.has(p.name)) ctx.fail(ctx.project.manifestPath(), p.line, `${p.name} is not in tests/wearos/policy/permissions.json.`);
    }
  }),
  defineRule({
    id: 'PERM-02', area: 'PERM', level: 'Required', doc, title: 'No forbidden permissions',
    check: ctx => {
      const list = declared(ctx); if (!list) return;
      const forbidden = permissionPolicy(ctx.project).forbidden;
      for (const p of list) {
        if (forbidden.some(f => matches(p.name, f))) {
          ctx.fail(ctx.project.manifestPath(), p.line, `${p.name} is forbidden; strip transitive entries with tools:node="remove".`);
        }
      }
    }
  }),
  defineRule({
    id: 'PERM-03', area: 'PERM', level: 'Required', doc, title: 'BODY_SENSORS capped at API 35 alongside READ_HEART_RATE',
    check: ctx => {
      const list = declared(ctx); if (!list) return;
      const body = list.find(p => p.name === 'android.permission.BODY_SENSORS');
      const heart = list.find(p => p.name === 'android.permission.health.READ_HEART_RATE');
      if (body && body.max !== '35') ctx.fail(ctx.project.manifestPath(), body.line, 'BODY_SENSORS must declare android:maxSdkVersion="35".');
      if (Boolean(body) !== Boolean(heart)) ctx.fail(ctx.project.manifestPath(), (body || heart).line, 'BODY_SENSORS and health.READ_HEART_RATE must be declared together.');
    }
  }),
  defineRule({
    id: 'PERM-04', area: 'PERM', level: 'Required', doc, title: 'Permission requests only under core/platform/permission',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        if (path.startsWith(P.permissionDir)) continue;
        for (const tok of file.idents) if (REQUEST.includes(tok.value)) ctx.fail(path, tok.line, `${tok.value} is allowed only under ${P.permissionDir}.`);
      }
    }
  }),
  defineRule({
    id: 'PERM-05', area: 'PERM', level: 'Required', doc, title: 'Coarse and fine location requested together',
    check: ctx => {
      const m = ctx.project.manifest(), files = ctx.project.shipped();
      if (!m && !files.length) return ctx.pending('No manifest or shipped code exists yet.');
      if (m) {
        const names = elements(m, 'uses-permission').filter(e => e.attrs['tools:node'] !== 'remove').map(e => e.attrs[A + 'name']);
        if (names.includes('android.permission.ACCESS_FINE_LOCATION') !== names.includes('android.permission.ACCESS_COARSE_LOCATION')) {
          ctx.fail(ctx.project.manifestPath(), 1, 'ACCESS_FINE_LOCATION and ACCESS_COARSE_LOCATION must be declared together.');
        }
      }
      for (const { path, file } of files) {
        const fine = file.idents.filter(t => t.value === 'ACCESS_FINE_LOCATION');
        if (!fine.length) continue;
        const grouped = new Set();
        for (const fn of ['arrayOf', 'listOf', 'setOf']) {
          for (const call of file.calls(fn)) {
            const ids = call.args.filter(t => t.type === 'ident').map(t => t.value);
            if (ids.includes('ACCESS_FINE_LOCATION')) {
              if (!ids.includes('ACCESS_COARSE_LOCATION')) ctx.fail(path, call.line, 'Request ACCESS_FINE_LOCATION together with ACCESS_COARSE_LOCATION.');
              for (const t of call.args) if (t.value === 'ACCESS_FINE_LOCATION') grouped.add(t);
            }
          }
        }
        if (path.startsWith(P.permissionDir)) {
          for (const t of fine) if (!grouped.has(t)) ctx.fail(path, t.line, 'ACCESS_FINE_LOCATION must be requested in the same array as ACCESS_COARSE_LOCATION.');
        }
      }
    }
  }),
  defineRule({
    id: 'PERM-06', area: 'PERM', level: 'Required', doc, title: 'Every declared runtime permission is documented in docs/permissions.md',
    check: ctx => {
      const list = declared(ctx); if (!list) return;
      const runtime = new Set(permissionPolicy(ctx.project).approved.filter(p => p.runtime).map(p => p.name));
      const matrix = ctx.project.repoText('docs/permissions.md') || '';
      const section = matrix.split(/^## /m).find(s => s.startsWith('1.')) || '';
      for (const p of list) {
        if (runtime.has(p.name) && !section.includes('`' + p.name + '`')) {
          ctx.fail(ctx.project.manifestPath(), p.line, `${p.name} is missing from section 1 of docs/permissions.md.`);
        }
      }
    }
  })
];
