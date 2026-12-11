// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Minimal XML reader for Android manifests and resources: elements, attributes, text, and comments.
export class XmlError extends Error {}

export function parseXml(text) {
  let i = 0, line = 1;
  const root = { name: '#document', attrs: {}, children: [], line: 1 };
  const stack = [root];
  const step = n => { for (let k = 0; k < n; k++) if (text[i++] === '\n') line++; };
  const decode = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e]
    ?? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
  while (i < text.length) {
    if (text.startsWith('<!--', i)) { const end = text.indexOf('-->', i); if (end < 0) throw new XmlError(`Unterminated comment (line ${line})`); step(end + 3 - i); continue; }
    if (text.startsWith('<![CDATA[', i)) { const end = text.indexOf(']]>', i); stack.at(-1).children.push({ text: text.slice(i + 9, end) }); step(end + 3 - i); continue; }
    if (text.startsWith('<?', i) || text.startsWith('<!', i)) { const end = text.indexOf('>', i); step(end + 1 - i); continue; }
    if (text.startsWith('</', i)) {
      const end = text.indexOf('>', i), name = text.slice(i + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) throw new XmlError(`Unexpected closing </${name}> (line ${line})`);
      step(end + 1 - i); continue;
    }
    if (text[i] === '<') {
      const startLine = line;
      let k = i + 1; while (k < text.length && !/[\s/>]/.test(text[k])) k++;
      const el = { name: text.slice(i + 1, k), attrs: {}, children: [], line: startLine };
      step(k - i);
      for (;;) {
        while (/\s/.test(text[i])) step(1);
        if (text[i] === '/' && text[i + 1] === '>') { step(2); stack.at(-1).children.push(el); break; }
        if (text[i] === '>') { step(1); stack.at(-1).children.push(el); stack.push(el); break; }
        const m = /^([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/.exec(text.slice(i));
        if (!m) throw new XmlError(`Invalid attribute on <${el.name}> (line ${line})`);
        el.attrs[m[1]] = decode(m[3] ?? m[4]); step(m[0].length);
      }
      continue;
    }
    const end = text.indexOf('<', i), raw = text.slice(i, end < 0 ? text.length : end);
    if (raw.trim()) stack.at(-1).children.push({ text: decode(raw) });
    step(raw.length);
  }
  if (stack.length !== 1) throw new XmlError(`Unclosed element <${stack.at(-1).name}>`);
  return root;
}
export function* walk(node) {
  for (const child of node.children || []) if (child.name) { yield child; yield* walk(child); }
}
export const elements = (node, name) => [...walk(node)].filter(e => e.name === name);
export const textOf = node => (node.children || []).map(c => c.text ?? textOf(c)).join('');
