// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Minimal TOML reader for gradle/libs.versions.toml: tables, strings, inline tables, string arrays.
export class TomlError extends Error {}

export function parseToml(text) {
  const out = {};
  let table = out;
  const lines = text.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const line = stripComment(lines[n]).trim();
    if (!line) continue;
    const header = /^\[([\w.-]+)\]$/.exec(line);
    if (header) { table = header[1].split('.').reduce((t, k) => (t[k] ||= {}), out); continue; }
    const m = /^("?[\w.-]+"?)\s*=\s*(.+)$/.exec(line);
    if (!m) throw new TomlError(`Invalid line ${n + 1}: ${line}`);
    table[m[1].replaceAll('"', '')] = { value: value(m[2].trim(), n + 1), line: n + 1 };
  }
  return out;
}
function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    if (quote) { if (line[i] === quote && line[i - 1] !== '\\') quote = null; }
    else if (line[i] === '"' || line[i] === "'") quote = line[i];
    else if (line[i] === '#') return line.slice(0, i);
  }
  return line;
}
function value(raw, line) {
  if (/^"(?:[^"\\]|\\.)*"$/.test(raw) || /^'[^']*'$/.test(raw)) return raw.slice(1, -1);
  if (/^(true|false)$/.test(raw)) return raw === 'true';
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if (raw.startsWith('[') && raw.endsWith(']')) return raw.slice(1, -1).split(',').map(s => s.trim()).filter(Boolean).map(s => value(s, line));
  if (raw.startsWith('{') && raw.endsWith('}')) {
    const obj = {};
    for (const part of splitTop(raw.slice(1, -1))) {
      const m = /^\s*([\w.-]+)\s*=\s*(.+?)\s*$/.exec(part);
      if (!m) throw new TomlError(`Invalid inline table (line ${line})`);
      obj[m[1]] = value(m[2], line);
    }
    return obj;
  }
  throw new TomlError(`Invalid value (line ${line}): ${raw}`);
}
function splitTop(s) {
  const out = []; let depth = 0, quote = null, cur = '';
  for (const c of s) {
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    if (c === '{' || c === '[') depth++;
    if (c === '}' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
