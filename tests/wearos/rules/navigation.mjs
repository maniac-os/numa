// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { P, forbidImports, lambdaTokens, previewLines, inRanges } from './_util.mjs';
import { colorVals } from './ui.mjs';

const doc = 'docs/wear-os-quality-standards.md#3-navigation-rotary-input-accessibility-and-haptics';
const EXTRAS = ['getStringExtra', 'getIntExtra', 'getLongExtra', 'getBooleanExtra', 'getParcelableExtra', 'getSerializableExtra', 'getBundleExtra', 'getStringArrayExtra', 'hasExtra'];
const HAPTICS = ['Vibrator', 'VibratorManager', 'VIBRATOR_SERVICE', 'VIBRATOR_MANAGER_SERVICE', 'VibrationEffect', 'performHapticFeedback', 'LocalHapticFeedback'];

// WCAG relative luminance of an opaque ARGB color.
const lum = argb => [16, 8, 0]
  .map(s => ((argb >>> s) & 255) / 255)
  .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);

export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

export const CONTRAST_PAIRS = [
  ['text', 'background', 8],
  ['text', 'surface', 8],
  ['text', 'selectedSurface', 8],
  ['text', 'iconSurface', 8],
  ['muted', 'background', 8],
  ['muted', 'surface', 8],
  ['danger', 'surface', 8],
  ['background', 'accent', 5]
];

export default [
  defineRule({
    id: 'NAV-01', area: 'NAV', level: 'Required', doc, title: 'Wear Navigation 3 with swipe-to-dismiss',
    check: ctx => {
      forbidImports(ctx, /^androidx\.navigation\.compose\b|^androidx\.wear\.compose\.navigation\.(SwipeDismissableNavHost|rememberSwipeDismissableNavController)/, 'Use Wear Navigation 3');
      const host = ctx.project.kotlinFile(P.navHost);
      if (!host) return ctx.pending(`${P.navHost} does not exist yet.`);
      for (const need of ['NavDisplay', 'rememberSwipeDismissableSceneStrategy']) {
        if (!host.calls(need).length) ctx.fail(P.navHost, 1, `NumaNavHost must call ${need}.`);
      }
    }
  }),
  defineRule({
    id: 'NAV-03', area: 'NAV', level: 'Required', doc, title: 'No empty BackHandler or loading-blocked back navigation',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const name of ['BackHandler', 'PredictiveBackHandler']) {
          for (const c of file.calls(name)) {
            const body = lambdaTokens(file, c);
            if (body.length <= 2) ctx.fail(path, c.line, `Empty ${name}: system back must perform an action.`);
            const enabled = (file.namedArg(c, 'enabled') || c.args).filter(x => x.type === 'ident').map(x => x.value).join(' ');
            if (/loading|busy|saving|sending|inProgress|working/i.test(enabled)) {
              ctx.fail(path, c.line, `${name} disabled while loading (${enabled}); back must cancel the operation cleanly.`);
            }
          }
        }
      }
    }
  }),
  defineRule({
    id: 'NAV-04', area: 'NAV', level: 'Required', doc, title: 'Entry intent extras parsed only in IntentRouter',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        if (path === P.intentRouter || file.hasIdent('BroadcastReceiver')) continue;
        for (const tok of file.idents) if (EXTRAS.includes(tok.value)) ctx.fail(path, tok.line, `${tok.value}: read launch intent extras only in IntentRouter.`);
      }
      if (!ctx.project.has(P.intentRouter)) ctx.pending(`${P.intentRouter} does not exist yet.`);
    }
  }),
  defineRule({
    id: 'A11Y-01', area: 'A11Y', level: 'Required', doc, title: 'Icon and Image declare contentDescription',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const name of ['Icon', 'Image']) {
          for (const c of file.calls(name)) {
            if (c.open < 0) continue;
            const positional = c.args.filter(x => x.value === ',').length >= 1 && !c.args.some(x => x.value === '=');
            if (!file.namedArg(c, 'contentDescription') && !positional) {
              ctx.fail(path, c.line, `${name} must declare contentDescription (null only when decorative).`);
            }
          }
        }
      }
    }
  }),
  defineRule({
    id: 'A11Y-02', area: 'A11Y', level: 'Required', doc, title: 'Never override fontScale outside previews and tests',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        const previews = previewLines(file), t = file.flat();
        for (let i = 0; i < t.length; i++) {
          if (t[i].value === 'fontScale' && (t[i + 1]?.value === '=' || (t[i - 1]?.value === '(' && t[i - 2]?.value === 'Density')) && !inRanges(t[i].line, previews)) {
            ctx.fail(path, t[i].line, 'Do not override fontScale; respect system font scaling.');
          }
        }
        for (const c of file.calls('Density')) {
          if (c.args.filter(x => x.value === ',').length >= 1 && !inRanges(c.line, previews)) {
            ctx.fail(path, c.line, 'Density(..., fontScale) overrides system font scaling.');
          }
        }
      }
    }
  }),
  defineRule({
    id: 'A11Y-03', area: 'A11Y', level: 'Required', doc, title: 'Color pair contrast ratios',
    check: ctx => {
      const path = P.theme + 'NumaColors.kt', file = ctx.project.kotlinFile(path);
      if (!file) return ctx.pending('NumaColors.kt does not exist yet.');
      const colors = colorVals(file);
      for (const [fg, bg, min] of CONTRAST_PAIRS) {
        const a = colors.get(fg), b = colors.get(bg);
        if (!a || !b) { ctx.fail(path, 1, `NumaColors must declare ${!a ? fg : bg} with Color(0xAARRGGBB).`); continue; }
        if ((a.argb >>> 24) !== 255 || (b.argb >>> 24) !== 255) { ctx.fail(path, a.line, `${fg} and ${bg} must be opaque.`); continue; }
        const r = contrast(a.argb, b.argb);
        if (r < min) ctx.fail(path, a.line, `${fg} on ${bg}: ${r.toFixed(2)}:1, minimum ${min}:1.`);
      }
    }
  }),
  defineRule({
    id: 'A11Y-04', area: 'A11Y', level: 'Required', doc, title: 'Vibration only through NumaHaptics, disabled by default',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        if (path !== P.haptics) {
          for (const tok of file.idents) if (HAPTICS.includes(tok.value)) ctx.fail(path, tok.line, `${tok.value}: route vibration exclusively through NumaHaptics.`);
        }
      }
      const h = ctx.project.kotlinFile(P.haptics);
      if (!h) return ctx.pending(`${P.haptics} does not exist yet.`);
      const t = h.tokens, i = t.findIndex((x, k) => x.value === 'DEFAULT_ENABLED' && t[k - 1]?.value === 'val');
      if (i < 0 || t[i + 1]?.value !== '=' || t[i + 2]?.value !== 'false') ctx.fail(P.haptics, 1, 'NumaHaptics must declare const val DEFAULT_ENABLED = false.');
      if (!h.idents.some(x => /[eE]nabled/.test(x.value) && x.value !== 'DEFAULT_ENABLED')) ctx.fail(P.haptics, 1, 'NumaHaptics must check the enabled setting before vibrating.');
    }
  })
];
