// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Kotlin lexer for the Wear OS rules. Yields tokens precise enough to distinguish
// code from comments and strings, and inspect imports, calls, annotations, and string literals.
//
// Token: { type, value, line, col, space }
//   type: ident | number | string | char | annotation | label | punct
//   string: value = literal text with each template replaced by "${}"; templates = token arrays;
//           raw = true for """...""". space = whitespace or comment before the token.

export class LexError extends Error {
  constructor(message, line) {
    super(`${message} (line ${line})`);
    this.line = line;
  }
}

const PUNCT3 = ['===', '!==', '..<', '?.:'];
const PUNCT2 = ['?.', '?:', '::', '->', '==', '!=', '<=', '>=', '&&', '||', '..', '++', '--', '+=', '-=', '*=', '/=', '%=', '!!'];
const isIdentStart = c => /[\p{L}_]/u.test(c);
const isIdentPart = c => /[\p{L}\p{N}_]/u.test(c);

export function lexKotlin(text) {
  const state = { text, i: 0, line: 1, col: 1 };
  return lexUntil(state, null);
}

function advance(s, n = 1) {
  for (let k = 0; k < n; k++) {
    if (s.text[s.i] === '\n') { s.line++; s.col = 1; } else s.col++;
    s.i++;
  }
}

function lexUntil(s, closing) {
  const out = [];
  let depth = 0, space = true;
  const t = s.text;
  while (s.i < t.length) {
    const c = t[s.i], n = t[s.i + 1];
    if (c === '\n' || c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\uFEFF') { advance(s); space = true; continue; }
    if (c === '/' && n === '/') { while (s.i < t.length && t[s.i] !== '\n') advance(s); space = true; continue; }
    if (c === '/' && n === '*') { blockComment(s); space = true; continue; }
    const start = { line: s.line, col: s.col, space };
    space = false;
    if (closing && c === '}' && depth === 0) { advance(s); return out; }
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === '$') {
      let k = s.i; while (t[k] === '$') k++;
      if (t[k] === '"') { const dollars = k - s.i; advance(s, dollars); out.push({ ...start, ...string(s, dollars) }); continue; }
    }
    if (c === '"') { out.push({ ...start, ...string(s, 1) }); continue; }
    if (c === "'") { out.push({ ...start, ...char(s) }); continue; }
    if (c === '`') {
      const end = t.indexOf('`', s.i + 1);
      if (end < 0 || t.slice(s.i, end).includes('\n')) throw new LexError('Unterminated backtick identifier', s.line);
      const value = t.slice(s.i + 1, end); advance(s, end - s.i + 1);
      out.push({ ...start, type: 'ident', value, quoted: true }); continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(n) && !(out.at(-1) && ['ident', 'number', 'string'].includes(out.at(-1).type)))) {
      out.push({ ...start, type: 'number', value: number(s) }); continue;
    }
    if (isIdentStart(c)) {
      let k = s.i; while (k < t.length && isIdentPart(t[k])) k++;
      const value = t.slice(s.i, k); advance(s, k - s.i);
      if (t[s.i] === '@' && isIdentStart(t[s.i + 1] || '') && ['return', 'break', 'continue', 'this', 'super'].includes(value)) {
        out.push({ ...start, type: 'ident', value });
        const at = { line: s.line, col: s.col, space: false }; advance(s);
        let e = s.i; while (e < t.length && isIdentPart(t[e])) e++;
        out.push({ ...at, type: 'label', value: t.slice(s.i, e) }); advance(s, e - s.i);
        continue;
      }
      if (t[s.i] === '@' && !isIdentStart(t[s.i + 1] || '')) {
        out.push({ ...start, type: 'label', value, definition: true }); advance(s); continue;
      }
      out.push({ ...start, type: 'ident', value }); continue;
    }
    if (c === '@') {
      advance(s);
      let k = s.i; while (k < t.length && (isIdentPart(t[k]) || t[k] === '`')) k++;
      let name = t.slice(s.i, k).replaceAll('`', ''); advance(s, k - s.i);
      let target = null;
      if (t[s.i] === ':' && t[s.i + 1] !== ':' && ['file', 'get', 'set', 'field', 'param', 'property', 'receiver', 'setparam', 'delegate', 'all'].includes(name)) {
        target = name; advance(s);
        if (t[s.i] === '[') { out.push({ ...start, type: 'annotation', value: '', target }); continue; }
        let e = s.i; while (e < t.length && isIdentPart(t[e])) e++;
        name = t.slice(s.i, e); advance(s, e - s.i);
      }
      while (t[s.i] === '.' && isIdentStart(t[s.i + 1] || '')) {
        advance(s); let e = s.i; while (e < t.length && isIdentPart(t[e])) e++;
        name += '.' + t.slice(s.i, e); advance(s, e - s.i);
      }
      if (!name) throw new LexError('Empty annotation', start.line);
      out.push({ ...start, type: 'annotation', value: name.split('.').at(-1), qualified: name, target }); continue;
    }
    const p3 = t.slice(s.i, s.i + 3), p2 = t.slice(s.i, s.i + 2);
    const value = PUNCT3.includes(p3) ? p3 : PUNCT2.includes(p2) ? p2 : c;
    advance(s, value.length);
    out.push({ ...start, type: 'punct', value });
  }
  if (closing) throw new LexError('Unterminated ${...} template', s.line);
  return out;
}

function blockComment(s) {
  const line = s.line;
  let depth = 0;
  do {
    if (s.i >= s.text.length) throw new LexError('Unterminated /* comment', line);
    if (s.text[s.i] === '/' && s.text[s.i + 1] === '*') { depth++; advance(s, 2); }
    else if (s.text[s.i] === '*' && s.text[s.i + 1] === '/') { depth--; advance(s, 2); }
    else advance(s);
  } while (depth > 0);
}

function string(s, dollars) {
  const t = s.text, line = s.line;
  const raw = t.startsWith('"""', s.i);
  advance(s, raw ? 3 : 1);
  let value = '';
  const templates = [];
  for (;;) {
    if (s.i >= t.length) throw new LexError('Unterminated string literal', line);
    const c = t[s.i];
    if (raw && t.startsWith('"""', s.i)) {
      let k = s.i; while (t[k] === '"') k++;
      value += '"'.repeat(k - s.i - 3); advance(s, k - s.i);
      return { type: 'string', value, templates, raw, dollars };
    }
    if (!raw && c === '"') { advance(s); return { type: 'string', value, templates, raw, dollars }; }
    if (!raw && c === '\n') throw new LexError('Newline inside string literal', s.line);
    if (!raw && c === '\\') {
      const e = t[s.i + 1];
      const map = { n: '\n', t: '\t', r: '\r', b: '\b', '\\': '\\', '"': '"', "'": "'", $: '$' };
      if (e === 'u') { value += String.fromCharCode(parseInt(t.slice(s.i + 2, s.i + 6), 16)); advance(s, 6); continue; }
      if (!(e in map)) throw new LexError(`Invalid escape \\${e}`, s.line);
      value += map[e]; advance(s, 2); continue;
    }
    if (c === '$' && t.startsWith('$'.repeat(dollars), s.i) && (t[s.i + dollars] === '{' || isIdentStart(t[s.i + dollars] || ''))) {
      advance(s, dollars);
      if (t[s.i] === '{') { advance(s); templates.push(lexUntil(s, '}')); }
      else {
        let k = s.i; while (k < t.length && isIdentPart(t[k])) k++;
        templates.push([{ type: 'ident', value: t.slice(s.i, k), line: s.line, col: s.col, space: false }]); advance(s, k - s.i);
      }
      value += '${}';
      continue;
    }
    value += c; advance(s);
  }
}

function char(s) {
  const t = s.text, line = s.line;
  advance(s);
  let value;
  if (t[s.i] === '\\') {
    if (t[s.i + 1] === 'u') { value = String.fromCharCode(parseInt(t.slice(s.i + 2, s.i + 6), 16)); advance(s, 6); }
    else { value = { n: '\n', t: '\t', r: '\r', b: '\b', '\\': '\\', "'": "'", '"': '"', $: '$' }[t[s.i + 1]]; advance(s, 2); }
  } else {
    const cp = t.codePointAt(s.i); value = String.fromCodePoint(cp); advance(s, value.length);
  }
  if (t[s.i] !== "'" || value === undefined) throw new LexError('Unterminated character literal', line);
  advance(s);
  return { type: 'char', value };
}

function number(s) {
  const t = s.text;
  let k = s.i;
  if (t[k] === '0' && /[xX]/.test(t[k + 1])) { k += 2; while (/[0-9a-fA-F_]/.test(t[k] || '')) k++; }
  else if (t[k] === '0' && /[bB]/.test(t[k + 1])) { k += 2; while (/[01_]/.test(t[k] || '')) k++; }
  else {
    while (/[0-9_]/.test(t[k] || '')) k++;
    if (t[k] === '.' && /[0-9]/.test(t[k + 1] || '')) { k++; while (/[0-9_]/.test(t[k] || '')) k++; }
    if (/[eE]/.test(t[k] || '') && /[0-9+-]/.test(t[k + 1] || '')) { k += 2; while (/[0-9_]/.test(t[k] || '')) k++; }
  }
  while (/[uUlLfF]/.test(t[k] || '')) k++;
  const value = t.slice(s.i, k);
  advance(s, k - s.i);
  return value;
}
