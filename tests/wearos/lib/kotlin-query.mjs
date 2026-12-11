// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Queries over Kotlin tokens: package, imports, calls, functions with annotations, and string literals.
import { lexKotlin } from './kotlin-lexer.mjs';

const MODIFIERS = new Set(['private', 'internal', 'public', 'protected', 'override', 'suspend', 'inline', 'operator', 'infix', 'tailrec',
  'external', 'open', 'abstract', 'final', 'data', 'sealed', 'enum', 'annotation', 'inner', 'value', 'expect', 'actual', 'const', 'lateinit', 'noinline', 'crossinline', 'reified']);

export class KotlinFile {
  constructor(path, text) {
    this.path = path;
    this.text = text;
    this.tokens = lexKotlin(text);
    this.package = '';
    this.imports = [];
    const t = this.tokens;
    for (let i = 0; i < t.length; i++) {
      const tok = t[i];
      if (tok.type !== 'ident' || (tok.value !== 'package' && tok.value !== 'import')) continue;
      if (i > 0 && t[i - 1].line === tok.line && !(t[i - 1].type === 'punct' && t[i - 1].value === ';')) continue;
      let j = i + 1, name = '', wantIdent = true;
      while (j < t.length && t[j].line === tok.line) {
        const x = t[j];
        if (wantIdent && (x.type === 'ident' || x.value === '*')) { name += x.value; wantIdent = false; }
        else if (!wantIdent && x.value === '.') { name += '.'; wantIdent = true; }
        else break;
        j++;
      }
      let alias = null;
      if (t[j]?.value === 'as' && t[j].line === tok.line) alias = t[j + 1]?.value || null;
      if (tok.value === 'package') this.package = name;
      else this.imports.push({ path: name, alias, line: tok.line });
    }
  }
  get strings() { return collect(this.tokens, x => x.type === 'string'); }
  get idents() { return collect(this.tokens, x => x.type === 'ident'); }
  get annotations() { return collect(this.tokens, x => x.type === 'annotation'); }
  hasIdent(name) { return this.idents.some(x => x.value === name); }
  identLines(name) { return this.idents.filter(x => x.value === name).map(x => x.line); }
  importsMatching(re) { return this.imports.filter(x => re.test(x.path)); }
  chainLines(parts) {
    const t = this.flat(), lines = [];
    for (let i = 0; i < t.length; i++) {
      let ok = true;
      for (let k = 0; k < parts.length && ok; k++) {
        const tok = t[i + k * 2], dot = t[i + k * 2 + 1];
        ok = tok?.type === 'ident' && tok.value === parts[k] && (k === parts.length - 1 || (dot?.value === '.' || dot?.value === '?.'));
      }
      if (ok) lines.push(t[i].line);
    }
    return lines;
  }
  flat() { return this._flat ||= flatten(this.tokens); }
  calls(name) {
    const t = this.flat(), out = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i].type !== 'ident' || t[i].value !== name) continue;
      const prev = t[i - 1];
      if (prev?.type === 'ident' && ['fun', 'class', 'interface', 'object', 'val', 'var', 'typealias'].includes(prev.value)) continue;
      let j = i + 1;
      if (t[j]?.value === '<') { j = matchAngle(t, j); if (j < 0) continue; j++; }
      if (t[j]?.value === '(') {
        const end = matchClose(t, j, '(', ')');
        const lambda = t[end + 1]?.value === '{' ? end + 1 : -1;
        out.push({ line: t[i].line, index: i, open: j, close: end, args: t.slice(j + 1, end), lambdaOpen: lambda, receiver: receiverOf(t, i) });
      } else if (t[j]?.value === '{' && !(t[j - 1]?.type === 'ident' && ['else', 'try', 'finally', 'do'].includes(t[j - 1].value))) {
        out.push({ line: t[i].line, index: i, open: -1, close: j - 1, args: [], lambdaOpen: j, receiver: receiverOf(t, i) });
      }
    }
    return out;
  }
  namedArg(call, name) {
    const a = call.args;
    let depth = 0;
    for (let i = 0; i < a.length; i++) {
      const v = a[i].value;
      if (['(', '[', '{'].includes(v)) depth++;
      else if ([')', ']', '}'].includes(v)) depth--;
      else if (depth === 0 && a[i].type === 'ident' && v === name && a[i + 1]?.value === '=' && (i === 0 || a[i - 1].value === ',')) {
        const out = []; let d = 0;
        for (let j = i + 2; j < a.length; j++) {
          const w = a[j].value;
          if (d === 0 && w === ',') break;
          if (['(', '[', '{'].includes(w)) d++;
          if ([')', ']', '}'].includes(w)) d--;
          out.push(a[j]);
        }
        return out;
      }
    }
    return null;
  }
  functions() {
    if (this._functions) return this._functions;
    const t = this.tokens, out = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i].type !== 'ident' || t[i].value !== 'fun') continue;
      let j = i + 1;
      if (t[j]?.value === '<') { j = matchAngle(t, j); if (j < 0) continue; j++; }
      let name = t[j]?.value, k = j + 1;
      while (t[k]?.value === '.' || t[k]?.value === '<' || t[k]?.value === '?') {
        if (t[k].value === '<') { k = matchAngle(t, k) + 1; continue; }
        if (t[k].value === '?') { k++; continue; }
        name = t[k + 1]?.value; k += 2;
      }
      if (t[k]?.value !== '(') continue;
      const close = matchClose(t, k, '(', ')');
      let body = -1, bodyEnd = -1;
      for (let m = close + 1; m < t.length; m++) {
        const v = t[m].value;
        if (v === '{') { body = m; bodyEnd = matchClose(t, m, '{', '}'); break; }
        if (v === '=') { body = m; bodyEnd = expressionEnd(t, m + 1); break; }
        if (t[m].type === 'ident' && ['fun', 'val', 'var', 'class', 'object', 'interface'].includes(v)) break;
        if (v === '}') break;
      }
      const annotations = [];
      for (let m = i - 1; m >= 0; m--) {
        const tok = t[m];
        if (tok.type === 'annotation') { annotations.unshift(tok); continue; }
        if (tok.type === 'ident' && MODIFIERS.has(tok.value)) continue;
        if (tok.value === ')') { const open = matchOpen(t, m, '(', ')'); if (open > 0 && t[open - 1]?.type === 'annotation') { m = open; continue; } }
        break;
      }
      out.push({ name, line: t[i].line, annotations: annotations.map(a => a.value), paramsOpen: k, paramsClose: close, body, bodyEnd, index: i });
    }
    return this._functions = out;
  }
  bodyTokens(fn) { return fn.body < 0 ? [] : flatten(this.tokens.slice(fn.body, fn.bodyEnd + 1)); }
}

function collect(tokens, pred) {
  const out = [];
  for (const tok of tokens) {
    if (pred(tok)) out.push(tok);
    if (tok.type === 'string') for (const tpl of tok.templates) out.push(...collect(tpl, pred));
  }
  return out;
}
export function flatten(tokens) {
  const out = [];
  for (const tok of tokens) {
    out.push(tok);
    if (tok.type === 'string') for (const tpl of tok.templates) out.push(...flatten(tpl));
  }
  return out;
}
function receiverOf(t, i) {
  if (t[i - 1]?.value !== '.' && t[i - 1]?.value !== '?.') return null;
  return t[i - 2]?.type === 'ident' ? t[i - 2].value : t[i - 2]?.value === ')' ? '()' : null;
}
export function matchClose(t, i, open, close) {
  let depth = 0;
  for (let k = i; k < t.length; k++) {
    if (t[k].value === open) depth++;
    else if (t[k].value === close && --depth === 0) return k;
  }
  return t.length - 1;
}
function matchOpen(t, i, open, close) {
  let depth = 0;
  for (let k = i; k >= 0; k--) {
    if (t[k].value === close) depth++;
    else if (t[k].value === open && --depth === 0) return k;
  }
  return -1;
}
function matchAngle(t, i) {
  let depth = 0;
  for (let k = i; k < t.length && k < i + 60; k++) {
    const v = t[k].value;
    if (v === '<') depth++;
    else if (v === '>') { if (--depth === 0) return k; }
    else if (v === '->' || v === '::') continue;
    else if (t[k].type === 'punct' && !['.', ',', '?', '*', '(', ')', ':'].includes(v)) return -1;
  }
  return -1;
}
function expressionEnd(t, i) {
  let depth = 0;
  for (let k = i; k < t.length; k++) {
    const v = t[k].value;
    if (['(', '[', '{'].includes(v)) depth++;
    else if ([')', ']', '}'].includes(v)) { if (depth === 0) return k - 1; depth--; }
    else if (depth === 0 && t[k].type === 'ident' && ['fun', 'val', 'var', 'class', 'object'].includes(v) && t[k].line > t[i].line) return k - 1;
    else if (depth === 0 && t[k].type === 'annotation' && t[k].line > t[i].line) return k - 1;
  }
  return t.length - 1;
}
export const tokenText = tokens => tokens.map(t => t.type === 'string' ? JSON.stringify(t.value) : t.value).join(' ');
