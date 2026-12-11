// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { elements, textOf } from '../lib/xml.mjs';
import { P, forbidIdents } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#5-stability-security-and-networking';
const SECRET_FILES = /(\.(jks|keystore|p12|pfx|pem|pk8|key)|(^|\/)(keystore\.properties|google-services\.json|\.dev\.vars|local\.properties|service-account[^/]*\.json))$/;
const SECRET_TEXT = [/AIza[0-9A-Za-z_-]{35}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-[A-Za-z0-9_-]{20,}/, /\b(store|key)Password\s*=\s*"[^"$]+"/, /\bghp_[A-Za-z0-9]{30,}/, /\bxox[baprs]-[A-Za-z0-9-]{10,}/];
const buildText = ctx => [...ctx.project.gradleScripts()].map(p => [p, ctx.project.text(p)]);

export default [
  defineRule({
    id: 'SEC-01', area: 'SEC', level: 'Required', doc, title: 'Release builds enable R8 and resource shrinking',
    check: ctx => {
      const scripts = buildText(ctx).filter(([p]) => p === P.appBuild || p.startsWith('build-logic/'));
      const app = ctx.project.kts(P.appBuild);
      if (!app) return ctx.pending(`${P.appBuild} does not exist yet.`);
      const all = scripts.map(([, t]) => t).join('\n');
      const logic = ctx.project.paths().filter(p => p.startsWith('build-logic/') && p.endsWith('.kt')).map(p => ctx.project.text(p)).join('\n');
      const text = all + '\n' + logic;
      for (const flag of ['isMinifyEnabled', 'isShrinkResources']) {
        if (!new RegExp(`${flag}\\s*=\\s*true`).test(text)) ctx.fail(P.appBuild, 1, `Release build must declare ${flag} = true.`);
        const release = /release\s*\{([^}]*)\}/s.exec(text);
        if (release && new RegExp(`${flag}\\s*=\\s*false`).test(release[1])) ctx.fail(P.appBuild, 1, `${flag} = false in release build.`);
      }
    }
  }),
  defineRule({
    id: 'SEC-02', area: 'SEC', level: 'Required', doc, title: 'No secrets, keys, or signing files in repository',
    check: ctx => {
      const paths = ctx.project.paths();
      if (!paths.some(p => /\.(kt|kts|xml|toml)$/.test(p))) return ctx.pending('No Gradle project files exist yet.');
      for (const p of paths) {
        if (SECRET_FILES.test(p)) ctx.fail(p, 0, 'Signing or secret file committed inside repository.');
        const text = ctx.project.text(p); if (text == null) continue;
        text.split('\n').forEach((l, i) => {
          if (SECRET_TEXT.some(re => re.test(l))) ctx.fail(p, i + 1, 'Possible secret literal in source file.');
        });
      }
    }
  }),
  defineRule({
    id: 'SEC-03', area: 'SEC', level: 'Required', doc, title: 'Immutable PendingIntents only',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const tok of file.idents) if (tok.value === 'FLAG_MUTABLE') ctx.fail(path, tok.line, 'FLAG_MUTABLE is forbidden.');
        for (const fn of ['getBroadcast', 'getActivity', 'getService', 'getActivities']) {
          for (const c of file.calls(fn)) {
            if (c.receiver === 'PendingIntent' && !c.args.some(t => t.value === 'FLAG_IMMUTABLE')) {
              ctx.fail(path, c.line, `PendingIntent.${fn} must include FLAG_IMMUTABLE.`);
            }
          }
        }
      }
    }
  }),
  defineRule({
    id: 'SEC-04', area: 'SEC', level: 'Required', doc, title: 'Strict Gradle dependency verification',
    check: ctx => {
      if (!ctx.project.has(P.settings)) return ctx.pending(`${P.settings} does not exist yet.`);
      const x = ctx.project.xml(P.verification);
      if (!x) return ctx.fail(P.verification, 0, 'Missing gradle/verification-metadata.xml.');
      const v = elements(x, 'verify-metadata')[0];
      if (!v || textOf(v).trim() !== 'true') ctx.fail(P.verification, 1, '<verify-metadata>true</verify-metadata> is required.');
      if (!elements(x, 'components')[0]) ctx.fail(P.verification, 1, 'Missing <components> checksum entries.');
    }
  }),
  defineRule({
    id: 'SEC-05', area: 'SEC', level: 'Required', doc, title: 'Official Maven repositories only',
    check: ctx => {
      if (!ctx.project.has(P.settings)) return ctx.pending(`${P.settings} does not exist yet.`);
      for (const [p] of buildText(ctx)) {
        const f = ctx.project.kts(p); if (!f) continue;
        for (const name of ['mavenLocal', 'jcenter', 'maven', 'ivy', 'flatDir']) {
          for (const c of f.calls(name)) ctx.fail(p, c.line, `${name}(): allow google(), mavenCentral(), and gradlePluginPortal() only.`);
        }
      }
      const settings = ctx.project.kts(P.settings);
      if (settings && !settings.calls('repositoriesMode').length && !/repositoriesMode\.set\(RepositoriesMode\.FAIL_ON_PROJECT_REPOS\)/.test(ctx.project.text(P.settings))) {
        ctx.fail(P.settings, 1, 'dependencyResolutionManagement must set RepositoriesMode.FAIL_ON_PROJECT_REPOS.');
      }
    }
  }),
  defineRule({
    id: 'SEC-06', area: 'SEC', level: 'Required', doc, title: 'No WebView usage',
    check: ctx => {
      forbidIdents(ctx, ['WebView', 'WebViewClient', 'WebChromeClient'], 'WebView is forbidden');
      for (const { path, file } of ctx.project.shipped()) {
        for (const i of file.importsMatching(/^android\.webkit\./)) ctx.fail(path, i.line, `Forbidden import: ${i.path}`);
      }
    }
  }),
  defineRule({
    id: 'SEC-07', area: 'SEC', level: 'Required', doc, title: 'No http:// literals in shipped code',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) for (const s of file.strings) if (/http:\/\//i.test(s.value)) ctx.fail(path, s.line, `Forbidden http:// literal: ${s.value.slice(0, 60)}`);
      for (const s of ctx.project.strings()) if (/http:\/\//i.test(s.value)) ctx.fail(s.path, s.line, `String resource contains http://: ${s.name}`);
    }
  }),
  defineRule({
    id: 'SEC-08', area: 'SEC', level: 'Required', doc, title: 'No custom TrustManager or HostnameVerifier',
    check: ctx => forbidIdents(ctx, ['TrustManager', 'X509TrustManager', 'X509ExtendedTrustManager', 'HostnameVerifier', 'sslSocketFactory', 'hostnameVerifier', 'ALLOW_ALL_HOSTNAME_VERIFIER'], 'Custom TLS validation is forbidden')
  }),
  defineRule({
    id: 'SEC-09', area: 'SEC', level: 'Required', doc, title: 'No MODE_WORLD file modes or external storage',
    check: ctx => forbidIdents(ctx, ['MODE_WORLD_READABLE', 'MODE_WORLD_WRITEABLE', 'getExternalStorageDirectory', 'getExternalFilesDir', 'getExternalFilesDirs', 'getExternalCacheDir', 'getExternalStoragePublicDirectory', 'MediaStore'], 'Shared or external storage is forbidden')
  }),
  defineRule({
    id: 'SEC-10', area: 'SEC', level: 'Required', doc, title: 'Encrypted storage key protected by AndroidKeyStore',
    check: ctx => {
      const data = ctx.project.shipped({ modules: [':core:data'] });
      const usesDb = ctx.project.shipped().some(({ file }) => file.annotations.some(a => a.value === 'Database') || file.hasIdent('SupportOpenHelperFactory') || file.hasIdent('SupportFactory'));
      const keystore = data.some(({ file }) => file.strings.some(s => s.value === 'AndroidKeyStore'));
      if (!usesDb && !keystore) return ctx.pending('No encrypted database exists in :core:data yet.');
      if (!keystore) ctx.fail('core/data', 0, 'Encrypted database keys must be protected with KeyStore.getInstance("AndroidKeyStore").');
      for (const { path, file } of data) for (const s of file.strings) if (/^(passphrase|password|secret)$/i.test(s.value)) ctx.fail(path, s.line, 'Hardcoded database secret literal.');
    }
  })
];
