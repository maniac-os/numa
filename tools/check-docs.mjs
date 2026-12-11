#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Verify local Markdown links, images, and GitHub-style heading anchors with no external dependencies,
// and that every document under docs/ is linked from the docs index.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const SKIP_DIRS = new Set(['.git', 'node_modules', 'build', '.gradle', '.idea', 'data']);
const DOC_ROOTS = ['docs', 'brand', 'contracts', 'legal', 'packages', 'server', 'web', 'wearos'];
const posix = value => value.split(path.sep).join('/');
const INDEX = path.join(root, 'docs', 'README.md');
const indexed = new Set();

function markdownFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (SKIP_DIRS.has(entry.name)) return [];
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? markdownFiles(file) : entry.name.endsWith('.md') ? [file] : [];
  });
}

const files = [
  ...fs.readdirSync(root).filter(name => name.endsWith('.md')).map(name => path.join(root, name)),
  ...DOC_ROOTS.flatMap(dir => markdownFiles(path.join(root, dir)))
].sort();

// Keep newlines so reported line numbers match the original Markdown file.
function withoutCode(text, removeInline = true) {
  let fence = null;
  return text.split('\n').map(line => {
    const match = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (match) {
      if (!fence) fence = match[1];
      else if (match[1][0] === fence[0] && match[1].length >= fence.length) fence = null;
      return '';
    }
    return fence ? '' : removeInline ? line.replace(/(`+).*?\1/g, '') : line.replace(/`+/g, '');
  }).join('\n');
}

const anchorCache = new Map();
function anchors(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const text = withoutCode(fs.readFileSync(file, 'utf8'), false);
  const result = new Set();
  const counts = new Map();
  for (const match of text.matchAll(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const slug = match[1].replace(/<[^>]*>/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, '').replace(/ /g, '-');
    const count = counts.get(slug) || 0;
    counts.set(slug, count + 1);
    result.add(slug + (count ? '-' + count : ''));
  }
  for (const match of text.matchAll(/\b(?:id|name)=["']([^"']+)["']/g)) result.add(match[1]);
  anchorCache.set(file, result);
  return result;
}

const issues = [];
let checked = 0;

function inspect(file, target, index, text) {
  if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) return;
  checked++;
  const location = posix(path.relative(root, file));
  const line = text.slice(0, index).split('\n').length;
  try {
    const [pathname, fragment] = target.split('#', 2);
    const resolved = pathname ? path.resolve(path.dirname(file), decodeURIComponent(pathname.split('?')[0])) : file;
    const relative = path.relative(root, resolved);
    if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) {
      throw new Error('path points outside repository');
    }
    if (!fs.existsSync(resolved)) throw new Error('missing file or directory');
    // Verify exact path casing even on case-insensitive filesystems.
    let current = root;
    for (const part of path.relative(root, resolved).split(path.sep).filter(Boolean)) {
      if (!fs.readdirSync(current).includes(part)) throw new Error('path casing mismatch');
      current = path.join(current, part);
    }
    if (fragment && resolved.endsWith('.md') && !anchors(resolved).has(decodeURIComponent(fragment))) {
      throw new Error('missing heading anchor');
    }
    if (file === INDEX) indexed.add(resolved);
  } catch (error) {
    issues.push({ file: location, line, target, problem: error.message });
  }
}

for (const file of files) {
  const text = withoutCode(fs.readFileSync(file, 'utf8'));
  // Inline Markdown destinations with balanced parentheses and optional titles.
  for (const match of text.matchAll(/!?\[[^\]\n]*\]\(/g)) {
    let cursor = match.index + match[0].length;
    let target = '';
    if (text[cursor] === '<') {
      const end = text.indexOf('>', cursor);
      if (end < 0) continue;
      target = text.slice(cursor + 1, end);
    } else {
      let depth = 0;
      for (; cursor < text.length; cursor++) {
        const char = text[cursor];
        if ((char === ')' && depth === 0) || (/\s/.test(char) && depth === 0)) break;
        if (char === '(') depth++;
        if (char === ')') depth--;
        target += char;
      }
    }
    inspect(file, target, match.index, text);
  }
  for (const match of text.matchAll(/^\s{0,3}\[[^\]\n]+\]:\s*(?:<([^>]+)>|(\S+))/gm)) {
    inspect(file, match[1] || match[2], match.index, text);
  }
  for (const match of text.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
    inspect(file, match[1], match.index, text);
  }
}

for (const file of files) {
  if (file === INDEX || !posix(path.relative(root, file)).startsWith('docs/')) continue;
  if (!indexed.has(file)) {
    issues.push({ file: posix(path.relative(root, file)), line: 1, target: 'docs/README.md', problem: 'not listed in the docs index' });
  }
}

const report = { files: files.length, localLinks: checked, issues };
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
  for (const issue of issues) console.error(`${issue.file}:${issue.line}: ${issue.problem}: ${issue.target}`);
  console.log(`${files.length} documents; ${checked} local links; ${issues.length} errors.`);
}
process.exitCode = issues.length ? 1 : 0;
