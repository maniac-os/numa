// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { elements } from '../lib/xml.mjs';
import { A, P, forbidIdents, forbidImports, previewLines, inRanges, lambdaTokens, identsIn, resRef, resFile } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#2-wear-compose-material-3-ui';
const DS = ':core:designsystem';
const notDesign = ctx => ctx.project.shipped().filter(f => f.module !== DS);
const NAMED_COLORS = ['Red', 'Blue', 'Green', 'Yellow', 'Cyan', 'Magenta', 'Black', 'White', 'Gray', 'DarkGray', 'LightGray'];
const themeFile = (ctx, name) => ctx.project.kotlinFile(P.theme + name);

function numericVals(file) {
  const out = new Map(), t = file.tokens;
  for (let i = 0; i < t.length; i++) {
    if (t[i].value !== 'val' || t[i + 1]?.type !== 'ident') continue;
    let j = i + 2;
    while (j < t.length && t[j].value !== '=' && t[j].line === t[i].line) j++;
    const n = t[j + 1];
    if (t[j]?.value === '=' && n?.type === 'number') {
      out.set(t[i + 1].value, { value: Number(n.value.replace(/[_LlfFuU]/g, '')), unit: t[j + 2]?.value === '.' ? t[j + 3]?.value : null, line: n.line });
    }
  }
  return out;
}

export function colorVals(file) {
  const out = new Map(), t = file.tokens;
  for (let i = 0; i < t.length - 4; i++) {
    if (t[i].type === 'ident' && t[i + 1].value === '=' && t[i + 2].value === 'Color' && t[i + 3].value === '(' && t[i + 4].type === 'number' && /^0x/i.test(t[i + 4].value)) {
      out.set(t[i].value, { argb: parseInt(t[i + 4].value.replace(/_/g, '').slice(2), 16) >>> 0, line: t[i].line });
    }
  }
  return out;
}

export default [
  defineRule({
    id: 'UI-01', area: 'UI', level: 'Required', doc, title: 'Single AppScaffold',
    check: ctx => {
      const calls = ctx.project.shipped().flatMap(({ path, file }) => file.calls('AppScaffold').map(c => ({ path, line: c.line })));
      const anchor = ctx.project.kotlinFile(P.numaApp);
      if (!calls.length && !ctx.project.has(P.numaApp)) return ctx.pending(`${P.numaApp} does not exist yet.`);
      if (calls.length !== 1) for (const c of calls.length ? calls : [{ path: P.numaApp, line: 1 }]) ctx.fail(c.path, c.line, `Expected exactly one AppScaffold; found ${calls.length}.`);
      else if (anchor && !anchor.calls('AppScaffold').length) ctx.fail(calls[0].path, calls[0].line, `AppScaffold must live in ${P.numaApp}.`);
    }
  }),
  defineRule({
    id: 'UI-03', area: 'UI', level: 'Required', doc, title: 'No ScalingLazyColumn, Material 2, or Horologist',
    check: ctx => {
      forbidIdents(ctx, ['ScalingLazyColumn'], 'Use TransformingLazyColumn instead');
      forbidImports(ctx, /^(androidx\.wear\.compose\.material\.|com\.google\.android\.horologist)/, 'Forbidden UI import');
      const toml = ctx.project.text(P.catalog) || '';
      toml.split('\n').forEach((l, i) => {
        if (/horologist|androidx\.wear\.compose:compose-material["\s:]|module\s*=\s*"androidx\.wear\.compose:compose-material"/.test(l)) {
          ctx.fail(P.catalog, i + 1, 'Forbidden dependency (Wear Material 2 or Horologist).');
        }
      });
    }
  }),
  defineRule({
    id: 'UI-04', area: 'UI', level: 'Required', doc, title: 'TransformingLazyColumn passes contentPadding',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const c of file.calls('TransformingLazyColumn')) {
          if (!file.namedArg(c, 'contentPadding')) ctx.fail(path, c.line, 'TransformingLazyColumn must pass contentPadding (from ScreenScaffold or NumaDimens).');
        }
      }
    }
  }),
  defineRule({
    id: 'UI-05', area: 'UI', level: 'Required', doc, title: 'List items use transformedHeight and SurfaceTransformation',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const c of file.calls('TransformingLazyColumn')) {
          const body = lambdaTokens(file, c), ids = identsIn(body);
          if (!ids.has('item') && !ids.has('items') && !ids.has('itemsIndexed')) continue;
          for (const need of ['transformedHeight', 'SurfaceTransformation']) if (!ids.has(need)) ctx.fail(path, c.line, `TransformingLazyColumn items must use ${need}.`);
        }
      }
    }
  }),
  defineRule({
    id: 'UI-06', area: 'UI', level: 'Required', doc, title: 'EdgeButton only inside ScreenScaffold edgeButton slot',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file, module } of files) {
        const slot = new Set(file.calls('ScreenScaffold').flatMap(c => file.namedArg(c, 'edgeButton') || []));
        const wrappers = file.functions().filter(f => /EdgeButton$/.test(f.name)).map(f => [f.line, file.tokens[f.bodyEnd]?.line || f.line]);
        for (const c of file.calls('EdgeButton')) {
          const tok = file.flat()[c.index];
          if (!slot.has(tok) && !(module === DS && inRanges(c.line, wrappers))) ctx.fail(path, c.line, 'EdgeButton must be placed inside ScreenScaffold(edgeButton = { ... }).');
        }
      }
    }
  }),
  defineRule({
    id: 'UI-07', area: 'UI', level: 'Required', doc, title: 'Colors come only from design system',
    check: ctx => {
      const files = notDesign(ctx);
      if (!ctx.project.shipped().length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        const t = file.flat();
        for (let i = 0; i < t.length; i++) {
          if (t[i].value !== 'Color' || t[i].type !== 'ident') continue;
          if (t[i + 1]?.value === '(' && t[i + 2]?.type === 'number') ctx.fail(path, t[i].line, 'Hardcoded Color(...); use NumaColors.');
          if (t[i + 1]?.value === '.' && NAMED_COLORS.includes(t[i + 2]?.value)) ctx.fail(path, t[i].line, `Hardcoded Color.${t[i + 2].value}; use NumaColors.`);
          if (t[i + 1]?.value === '.' && t[i + 2]?.value === 'parseColor') ctx.fail(path, t[i].line, 'Hardcoded Color.parseColor; use NumaColors.');
        }
      }
    }
  }),
  defineRule({
    id: 'UI-08', area: 'UI', level: 'Required', doc, title: 'Font sizes come only from design system',
    check: ctx => {
      if (!ctx.project.shipped().length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of notDesign(ctx)) {
        const t = file.flat();
        for (let i = 0; i < t.length - 2; i++) {
          if (t[i].type === 'number' && t[i + 1].value === '.' && ['sp', 'em'].includes(t[i + 2].value)) {
            ctx.fail(path, t[i].line, `Hardcoded font size ${t[i].value}.${t[i + 2].value}; use NumaTypography.`);
          }
        }
        for (const c of file.calls('TextUnit')) ctx.fail(path, c.line, 'Hardcoded TextUnit; use NumaTypography.');
      }
    }
  }),
  defineRule({
    id: 'UI-09', area: 'UI', level: 'Required', doc, title: 'User-facing strings come from resources',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        const previews = previewLines(file);
        const visible = s => /\p{L}/u.test(s.value.replace(/\$\{\}/g, ''));
        for (const name of ['Text', 'BasicText']) {
          for (const c of file.calls(name)) {
            if (inRanges(c.line, previews)) continue;
            const first = c.args[0], named = file.namedArg(c, 'text');
            const lit = first?.type === 'string' ? first : named?.length === 1 && named[0].type === 'string' ? named[0] : null;
            if (lit && visible(lit)) ctx.fail(path, c.line, `Hardcoded UI text "${lit.value.slice(0, 40)}"; use stringResource.`);
          }
        }
        const t = file.flat();
        for (let i = 0; i < t.length - 2; i++) {
          if (['contentDescription', 'label', 'title', 'stateDescription'].includes(t[i].value) && t[i + 1].value === '=' && t[i + 2].type === 'string' && visible(t[i + 2]) && !inRanges(t[i].line, previews)) {
            ctx.fail(path, t[i].line, `Hardcoded ${t[i].value} "${t[i + 2].value.slice(0, 40)}"; use stringResource.`);
          }
        }
      }
    }
  }),
  defineRule({
    id: 'UI-10', area: 'UI', level: 'Required', doc, title: 'Every screen declares device and font-scale previews',
    check: ctx => {
      const screens = ctx.project.shipped().flatMap(({ path, file }) =>
        file.functions().filter(f => /Screen$/.test(f.name) && f.annotations.includes('Composable')).map(f => ({ path, file, f })));
      if (!screens.length) return ctx.pending('No @Composable *Screen functions exist yet.');
      for (const { path, file, f } of screens) {
        const anns = new Set(file.functions().flatMap(g => g.annotations));
        for (const need of ['WearPreviewDevices', 'WearPreviewFontScales']) {
          if (!anns.has(need)) ctx.fail(path, f.line, `${f.name}: missing @${need} preview in the same file.`);
        }
      }
    }
  }),
  defineRule({
    id: 'UI-11', area: 'UI', level: 'Required', doc, title: 'No keep-screen-on or wake locks',
    check: ctx => forbidIdents(ctx, ['keepScreenOn', 'FLAG_KEEP_SCREEN_ON', 'WakeLock', 'newWakeLock', 'PARTIAL_WAKE_LOCK'], 'Keeping the screen awake is forbidden')
  }),
  defineRule({
    id: 'UI-12', area: 'UI', level: 'Required', doc, title: 'Wear pager only',
    check: ctx => forbidImports(ctx, /^androidx\.compose\.foundation\.pager\b/, 'Use androidx.wear.compose.foundation.pager instead')
  }),
  defineRule({
    id: 'UI-13', area: 'UI', level: 'Required', doc, title: 'Animation durations from NumaMotion with screen transitions >= 200 ms',
    check: ctx => {
      const motion = themeFile(ctx, 'NumaMotion.kt');
      if (!motion) ctx.pending('NumaMotion.kt does not exist yet.');
      const vals = motion ? numericVals(motion) : new Map();
      if (motion && !vals.has('screen')) ctx.fail(P.theme + 'NumaMotion.kt', 1, 'NumaMotion must declare val screen = 220.');
      else if (motion && vals.get('screen').value < 200) ctx.fail(P.theme + 'NumaMotion.kt', vals.get('screen').line, 'Screen transition duration must be at least 200 ms.');
      for (const { path, file } of notDesign(ctx)) {
        for (const fn of ['tween', 'snap', 'keyframes']) {
          for (const c of file.calls(fn)) {
            const d = fn === 'tween' ? (file.namedArg(c, 'durationMillis') || c.args.slice(0, 1)) : (file.namedArg(c, 'delayMillis') || []);
            if (d.length === 1 && d[0].type === 'number') ctx.fail(path, c.line, `${fn}(${d[0].value}): use NumaMotion tokens.`);
          }
        }
        const t = file.flat();
        for (let i = 0; i < t.length - 2; i++) {
          if (t[i].value === 'durationMillis' && t[i + 1].value === '=' && t[i + 2].type === 'number') {
            ctx.fail(path, t[i].line, 'Hardcoded durationMillis: use NumaMotion tokens.');
          }
        }
      }
    }
  }),
  defineRule({
    id: 'UI-14', area: 'UI', level: 'Required', doc, title: 'Pure black background and SplashScreen over black',
    check: ctx => {
      const colors = themeFile(ctx, 'NumaColors.kt');
      const themes = ctx.project.paths().find(p => /^app\/src\/main\/res\/values\/themes?\.xml$/.test(p));
      if (!colors && !themes) return ctx.pending('Neither NumaColors.kt nor app themes.xml exists yet.');
      if (!colors) ctx.pending('NumaColors.kt does not exist yet.');
      else {
        const bg = colorVals(colors).get('background');
        if (!bg || bg.argb !== 0xFF000000) ctx.fail(P.theme + 'NumaColors.kt', bg?.line || 1, 'NumaColors.background must be Color(0xFF000000).');
      }
      if (!themes) return ctx.pending('app/src/main/res/values/themes.xml does not exist yet.');
      const docXml = ctx.project.xml(themes), styles = docXml ? elements(docXml, 'style') : [];
      const splash = styles.find(s => /^Theme\.SplashScreen/.test(s.attrs.parent || ''));
      if (!splash) return ctx.fail(themes, 1, 'Define a starting style inheriting from Theme.SplashScreen.');
      const item = elements(splash, 'item').find(i => i.attrs.name === 'windowSplashScreenBackground');
      const value = item ? (item.children || []).map(c => c.text || '').join('').trim() : '';
      if (!['@android:color/black', '#000000', '#FF000000', '#ff000000', '@color/black'].includes(value)) {
        ctx.fail(themes, (item || splash).line, 'windowSplashScreenBackground must be black.');
      }
      const app = ctx.project.manifest() && elements(ctx.project.manifest(), 'application')[0];
      const launcher = app && [app, ...elements(app, 'activity')].some(e => (e.attrs[A + 'theme'] || '') === '@style/' + splash.attrs.name);
      if (app && !launcher) ctx.fail(ctx.project.manifestPath(), app.line, `Application or launcher activity must apply @style/${splash.attrs.name}.`);
    }
  }),
  defineRule({
    id: 'UI-15', area: 'UI', level: 'Required', doc, title: 'Typography >= 10 sp and touch target >= 48 dp',
    check: ctx => {
      const typo = themeFile(ctx, 'NumaTypography.kt'), dims = themeFile(ctx, 'NumaDimens.kt');
      if (!typo && !dims) return ctx.pending('Neither NumaTypography.kt nor NumaDimens.kt exists yet.');
      if (!typo) ctx.pending('NumaTypography.kt does not exist yet.');
      else {
        const t = typo.flat();
        for (let i = 0; i < t.length - 2; i++) {
          if (t[i].type === 'number' && t[i + 1].value === '.' && t[i + 2].value === 'sp' && Number(t[i].value) < 10 && !(t[i - 2]?.value === 'letterSpacing' || t[i - 2]?.value === 'lineHeight')) {
            ctx.fail(P.theme + 'NumaTypography.kt', t[i].line, `Font size ${t[i].value} sp is below the 10 sp minimum.`);
          }
        }
      }
      if (!dims) return ctx.pending('NumaDimens.kt does not exist yet.');
      const touch = numericVals(dims).get('touchTarget');
      if (!touch || touch.unit !== 'dp' || touch.value < 48) ctx.fail(P.theme + 'NumaDimens.kt', touch?.line || 1, 'NumaDimens.touchTarget must be at least 48.dp.');
    }
  }),
  defineRule({
    id: 'UI-16', area: 'UI', level: 'Required', doc, title: 'App launcher icon and app name',
    check: ctx => {
      const m = ctx.project.manifest();
      if (!m) return ctx.pending('app/src/main/AndroidManifest.xml does not exist yet.');
      const app = elements(m, 'application')[0], file = ctx.project.manifestPath();
      const icon = resRef(app?.attrs[A + 'icon']);
      if (!icon || !['mipmap', 'drawable'].includes(icon.type)) ctx.fail(file, app?.line || 1, 'android:icon must reference @mipmap/numa_launcher.');
      else if (!resFile(ctx.project, ':app', icon.type, icon.name).length) ctx.fail(file, app.line, `Missing icon resource @${icon.type}/${icon.name}.`);
      if (app?.attrs[A + 'label'] !== '@string/app_name') ctx.fail(file, app?.line || 1, 'android:label must be "@string/app_name".');
      const name = ctx.project.strings({ module: ':app' }).find(s => s.name === 'app_name' && /\/values\//.test(s.path));
      if (!name || name.value !== 'Numa') ctx.fail('app/src/main/res/values/strings.xml', name?.line || 1, 'app_name must equal "Numa".');
    }
  })
];
