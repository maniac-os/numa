// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// JavaScript serialization semantics that every client reproduces byte for byte: request bodies are
// JSON.stringify(...) of shapes like these, and the server hashes some of them.
const samples = [
  ['ascii', { a: 'hola', b: 1, c: true, d: null }],
  ['key-order', { z: 1, a: 2, m: { y: 1, b: 2 } }],
  ['integer-keys', { 2: 'b', 1: 'a', x: 'c', '-1': 'd', '01': 'e' }],
  ['escapes', { s: '"\\/\b\f\n\r\t\u0000\u001f\u007f' }],
  ['unicode', { s: 'ñáéíóú ¿¡ — “” …', e: '✓ ✗ 🙂 👩🏽‍💻' }],
  ['lone-surrogates', { hi: '\ud83d', lo: '\ude00', pair: '😀' }],
  ['line-separators', { s: 'a b c' }],
  ['numbers', [0, -0, 1, -1, 0.1, 0.1 + 0.2, 1e21, 1e-7, 123456789012345680000, 5e-324, 1.7976931348623157e308, 2 ** 53, 2 ** 53 + 1, 1 / 3, 100, 1.5e300, -2.5e-8]],
  ['non-finite', [NaN, Infinity, -Infinity]],
  ['undefined-members', { a: undefined, b: [undefined, 1], c: () => 1 }],
  ['nested-empty', { a: {}, b: [], c: [[]], d: [{}] }],
  ['dates', { at: new Date(Date.UTC(2026, 11, 6, 15, 30, 0, 7)) }],
  ['profile-shape', { nickname: '  Ana ', context: '', tone: 'calma', tones: ['calma'], customTone: '', reminderTopics: ['study', 'work'],
    reminderDetails: 'Pagar la luz', currentNeed: '', difficulties: [], dayRhythm: 'regular', suggestionWindows: ['morning', 'afternoon'], currentNeedId: '', currentNeedAt: 0 }]
];
export default {
  model: 'JsJson', source: null, zones: ['UTC'],
  cases: samples.flatMap(([id, value]) => [
    { id: `stringify.${id}`, covers: ['JSON.stringify'], run: () => ({ text: JSON.stringify(value), utf8Bytes: Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8') }) },
    { id: `stringify-indent.${id}`, covers: ['JSON.stringify'], run: () => JSON.stringify(value, null, 2) }
  ]).concat([
    { id: 'string-length.code-points', run: () => ['a', 'ñ', '🙂', '👩🏽‍💻', '\ud83d'].map(s => ({ s, length: s.length, codePoints: Array.from(s).length })) },
    { id: 'trim.js-whitespace', run: () => [' a ', '﻿a', ' a ', '​a​', '　a', '\t\n a \r\v\f'].map(s => ({ s, trim: s.trim() })) },
    { id: 'number-to-string', run: () => [0.000001, 0.0000001, 1e20, 1e21, 123.456, -0, 2 ** 31, 0.1 * 3].map(n => ({ n, s: String(n), fixed1: n.toFixed(1) })) },
    { id: 'to-lower-upper', run: () => ['ÁRBOL', 'İstanbul', 'straße', 'ǅ'].map(s => ({ s, lower: s.toLowerCase(), upper: s.toUpperCase() })) },
    { id: 'slice-utf16', run: () => ({ s: '🙂abc'.slice(0, 1), sub: '🙂abc'.substring(1, 3) }) }
  ])
};
