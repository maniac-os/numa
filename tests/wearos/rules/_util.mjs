// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Shared helpers for rule modules. Path conventions follow docs/architecture.md section 4.
import { elements } from '../lib/xml.mjs';
import { flatten, matchClose } from '../lib/kotlin-query.mjs';

export const A = 'android:';
export const BASE = 'net/maniacos/numa';
export const P = {
  numaApp: 'app/src/main/kotlin/net/maniacos/numa/app/NumaApp.kt',
  intentRouter: 'app/src/main/kotlin/net/maniacos/numa/app/IntentRouter.kt',
  navHost: 'core/navigation/src/main/kotlin/net/maniacos/numa/core/navigation/NumaNavHost.kt',
  routes: 'core/navigation/src/main/kotlin/net/maniacos/numa/core/navigation/Routes.kt',
  theme: 'core/designsystem/src/main/kotlin/net/maniacos/numa/core/designsystem/theme/',
  jsJson: 'core/model/src/main/kotlin/net/maniacos/numa/core/model/json/JsJson.kt',
  legalGate: 'core/domain/src/main/kotlin/net/maniacos/numa/core/domain/legal/LegalGate.kt',
  eraser: 'core/data/src/main/kotlin/net/maniacos/numa/core/data/LocalDataEraser.kt',
  network: 'core/network/src/main/kotlin/net/maniacos/numa/core/network/',
  platform: 'core/platform/src/main/kotlin/net/maniacos/numa/core/platform/',
  appBuild: 'app/build.gradle.kts',
  settings: 'settings.gradle.kts',
  catalog: 'gradle/libs.versions.toml',
  verification: 'gradle/verification-metadata.xml'
};
P.permissionDir = P.platform + 'permission/';
P.haptics = P.platform + 'haptics/NumaHaptics.kt';
P.reminderScheduler = P.platform + 'alarm/ReminderScheduler.kt';
P.suggestionScheduler = P.platform + 'alarm/SuggestionScheduler.kt';
P.channels = P.platform + 'notification/NotificationChannels.kt';
P.suggestionNotification = P.platform + 'notification/SuggestionNotification.kt';
P.headers = P.network + 'NumaHeaders.kt';
P.httpClient = P.network + 'NumaHttpClient.kt';

// Prohibition rules remain pending when no shipped Kotlin code exists; otherwise every match fails.
export function forbidIdents(ctx, names, message, { files = null, allow = () => false } = {}) {
  const list = files || ctx.project.shipped();
  if (!list.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
  for (const { path, file } of list) {
    if (allow(path)) continue;
    for (const tok of file.idents) if (names.includes(tok.value)) ctx.fail(path, tok.line, `${message}: ${tok.value}`);
  }
}

export function forbidImports(ctx, re, message, files = null) {
  const list = files || ctx.project.shipped();
  if (!list.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
  for (const { path, file } of list) for (const imp of file.imports) if (re.test(imp.path)) ctx.fail(path, imp.line, `${message}: ${imp.path}`);
}

// Line ranges of functions annotated with @Preview / @WearPreview*; literals there are preview samples.
export function previewLines(file) {
  return file.functions()
    .filter(f => f.annotations.some(a => /Preview/.test(a)))
    .map(f => [f.line, (f.bodyEnd >= 0 ? file.tokens[f.bodyEnd]?.line : f.line) || f.line]);
}

export const inRanges = (line, ranges) => ranges.some(([a, b]) => line >= a && line <= b);

export function lambdaTokens(file, call) {
  const t = file.flat();
  if (call.lambdaOpen >= 0) return t.slice(call.lambdaOpen, matchClose(t, call.lambdaOpen, '{', '}') + 1);
  return call.args;
}

export const identsIn = tokens => new Set(tokens.filter(t => t.type === 'ident').map(t => t.value));
export const stringsIn = tokens => flatten(tokens).filter(t => t.type === 'string').map(t => t.value);
export const appComponents = doc => ['activity', 'activity-alias', 'service', 'receiver', 'provider'].flatMap(n => elements(doc, n));
export const resRef = value => { const m = /^@(\w+)\/([\w.]+)$/.exec(value || ''); return m ? { type: m[1], name: m[2] } : null; };

export function resFile(project, module, type, name) {
  const dir = `${project.spec.modules[module].path}/src/main/res/`;
  return project.paths().filter(p => p.startsWith(dir) && new RegExp(`/${type}(-[\\w-]+)?/${name.replace('.', '\\.')}\\.(xml|png|webp)$`).test(p));
}

export const permissionPolicy = project => JSON.parse(project.repoText('tests/wearos/policy/permissions.json'));

export function constStrings(file) {
  const out = new Map(), t = file.tokens;
  for (let i = 0; i < t.length - 3; i++) {
    if (t[i].value === 'val' && t[i + 1].type === 'ident' && t[i + 2].value === '=' && t[i + 3].type === 'string') {
      out.set(t[i + 1].value, t[i + 3].value);
    }
  }
  return out;
}
