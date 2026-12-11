// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { lexKotlin, LexError } from './lib/kotlin-lexer.mjs';
import { KotlinFile } from './lib/kotlin-query.mjs';
import { parseXml, elements } from './lib/xml.mjs';
import { parseToml } from './lib/toml.mjs';

const values = (src, type) => lexKotlin(src).filter(t => !type || t.type === type).map(t => t.value);

test('LEX-01 nested and line comments emit no tokens', () => {
  assert.deepEqual(values('a /* x /* y */ z */ b // c d\ne'), ['a', 'b', 'e']);
  assert.throws(() => lexKotlin('a /* /* */'), LexError);
});

test('LEX-02 string templates including nested strings', () => {
  const [s] = lexKotlin('"Hello ${user.name ?: "guest"} and $count}"').filter(t => t.type === 'string');
  assert.equal(s.value, 'Hello ${} and ${}}');
  assert.equal(s.templates.length, 2);
  assert.deepEqual(s.templates[0].map(t => t.value), ['user', '.', 'name', '?:', 'guest']);
  assert.equal(s.templates[1][0].value, 'count');
  const f = new KotlinFile('x.kt', 'val a = "x ${Log.d("t", "${1 + 2}")} y"');
  assert.deepEqual(f.calls('d').map(c => c.receiver), ['Log']);
});

test('LEX-03 raw strings, trailing quotes, and multi-dollar strings', () => {
  const raw = lexKotlin('val s = """a "b" ""c"""" + x').find(t => t.type === 'string');
  assert.equal(raw.value, 'a "b" ""c"');
  assert.equal(raw.raw, true);
  const md = lexKotlin('val j = $$"""{"price": "$5", "v": $${'+'value}}"""').find(t => t.type === 'string');
  assert.equal(md.value, '{"price": "$5", "v": ${}}');
  assert.equal(md.templates.length, 1);
  assert.throws(() => lexKotlin('val s = "abc'), LexError);
  assert.throws(() => lexKotlin('val s = "a\nb"'), LexError);
});

test('LEX-04 numbers with units, char literals, and escapes', () => {
  assert.deepEqual(values('48.dp 1.5f 0xFF000000 1_000L = .5 10.sp', 'number'), ['48', '1.5f', '0xFF000000', '1_000L', '.5', '10']);
  assert.deepEqual(values("'a' '\\n' '\\u0041' '🙂'", 'char'), ['a', '\n', 'A', '🙂']);
  assert.equal(lexKotlin('"\\u00f1\\$x"')[0].value, 'ñ$x');
});

test('LEX-05 annotations, use-site targets, labels, and backtick identifiers', () => {
  const t = lexKotlin('@file:JvmName("X")\n@get:Rule val r = 1\n@androidx.compose.runtime.Composable fun `a b`() { loop@ for (i in x) break@loop; return@forEach }');
  assert.deepEqual(t.filter(x => x.type === 'annotation').map(x => [x.value, x.target]), [['JvmName', 'file'], ['Rule', 'get'], ['Composable', null]]);
  assert.deepEqual(t.filter(x => x.type === 'label').map(x => x.value), ['loop', 'loop', 'forEach']);
  assert.ok(t.some(x => x.type === 'ident' && x.value === 'a b' && x.quoted));
});

test('LEX-06 queries: package, imports, calls, named args, and functions', () => {
  const f = new KotlinFile('x.kt', `package net.maniacos.numa.feature.home
import androidx.compose.ui.Modifier
import android.util.Log as L
@WearPreviewDevices
@Composable
private fun HomeScreen(items: List<String>) {
  ScreenScaffold(modifier = Modifier.testTag("screen.home"), edgeButton = { EdgeButton(onClick = {}) { } }) { pad ->
    TransformingLazyColumn(contentPadding = pad) { }
  }
}
fun <T> List<T>.ext(): Int = size
`);
  assert.equal(f.package, 'net.maniacos.numa.feature.home');
  assert.deepEqual(f.imports.map(i => [i.path, i.alias]), [['androidx.compose.ui.Modifier', null], ['android.util.Log', 'L']]);
  const [scaffold] = f.calls('ScreenScaffold');
  assert.equal(f.namedArg(scaffold, 'modifier').find(t => t.type === 'string').value, 'screen.home');
  assert.ok(f.namedArg(scaffold, 'edgeButton').some(t => t.value === 'EdgeButton'));
  assert.equal(f.calls('TransformingLazyColumn').length, 1);
  assert.deepEqual(f.functions().map(x => [x.name, x.annotations]), [['HomeScreen', ['WearPreviewDevices', 'Composable']], ['ext', []]]);
  assert.deepEqual(f.chainLines(['Modifier', 'testTag']), [7]);
  assert.equal(new KotlinFile('y.kt', 'fun x() { val s = "Log.d(" }').calls('d').length, 0);
});

test('LEX-07 minimal XML and TOML parsers', () => {
  const x = parseXml('<?xml version="1.0"?><!-- c --><manifest a:b="1 &amp; 2"><application><activity x="y"/></application><![CDATA[<raw>]]></manifest>');
  assert.equal(elements(x, 'manifest')[0].attrs['a:b'], '1 & 2');
  assert.equal(elements(x, 'activity').length, 1);
  assert.throws(() => parseXml('<a><b></a>'));
  const t = parseToml('[versions]\nagp = "9.5.3" # c\n[libraries]\nx = { module = "g:a", version.ref = "agp" }\n');
  assert.equal(t.versions.agp.value, '9.5.3');
  assert.equal(t.libraries.x.value['version.ref'], 'agp');
});
