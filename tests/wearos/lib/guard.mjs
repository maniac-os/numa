// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Guard against weakening the Wear OS quality gate. Compares a change against its base commit
// and reports any regression in rules, lock, ratchet, standards, mutations, or protected gate files.
// Additions never trigger findings; weakening requires maintainer review.

export const FILES = {
  ratchet: 'tests/wearos/ratchet.json',
  lock: 'tests/wearos/rules.lock.json',
  standards: 'docs/wear-os-quality-standards.md',
  mutations: 'tests/wearos/fixtures/mutations.mjs'
};

// Modifying or deleting these paths requires maintainer review; adding new files under them does not.
export const PROTECTED = [
  'tests/wearos/rules/',
  'tests/wearos/lib/',
  'tests/wearos/policy/',
  'tests/wearos/fixtures/project/',
  /^tests\/wearos\/[^/]+\.test\.mjs$/,
  'tools/check-wearos.mjs',
  'tools/check-wearos-guard.mjs',
  '.github/workflows/wearos-quality.yml',
  'wearos/architecture/modules.json'
];

export const isProtected = p =>
  PROTECTED.some(x => (typeof x === 'string' ? (x.endsWith('/') ? p.startsWith(x) : p === x) : x.test(p)));

const json = text => {
  try {
    return text == null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

const cells = line => line.split(/(?<!\\)\|/).slice(1, -1).map(c => c.trim());

function standardsRows(text) {
  const rows = new Map();
  for (const line of (text || '').split('\n')) {
    if (!/^\| [A-Z0-9]+-\d{2} \|/.test(line)) continue;
    const c = cells(line);
    rows.set(c[0], { level: c[1], auto: /^auto\b/.test(c.at(-1)) && !/^auto \(/.test(c.at(-1)), check: c.at(-1) });
  }
  return rows;
}

const MUTATION = /\(\s*'([A-Z0-9]+-\d{2})',\s*'((?:[^'\\]|\\.)*)'/g;
const mutationNames = text => new Set([...(text || '').matchAll(MUTATION)].map(m => `${m[1]} · ${m[2]}`));

// base and head: { files: Map(path -> text | null), changed: [{ status, path }] }
export function compareGate(base, head) {
  const findings = [];
  const add = (kind, message) => findings.push({ kind, message });
  const b = p => base.files.get(p) ?? null;
  const h = p => head.files.get(p) ?? null;

  const bRatchet = json(b(FILES.ratchet));
  const hRatchet = json(h(FILES.ratchet));
  if (bRatchet) {
    const now = new Set(hRatchet?.rules || []);
    for (const id of bRatchet.rules || []) {
      if (!now.has(id)) add('ratchet', `${id} was removed from the ratchet.`);
    }
  }

  const bLock = json(b(FILES.lock));
  const hLock = json(h(FILES.lock));
  if (bLock) {
    if (!hLock) {
      add('lock', 'rules.lock.json was removed.');
    } else {
      if ((hLock.minRules ?? 0) < (bLock.minRules ?? 0)) {
        add('lock', `minRules decreased from ${bLock.minRules} to ${hLock.minRules}.`);
      }
      for (const [id, entry] of Object.entries(bLock.rules || {})) {
        const now = hLock.rules?.[id];
        if (!now) add('lock', `${id} was removed from the lock.`);
        else if (entry.level === 'Required' && now.level !== 'Required') {
          add('lock', `${id} lowered level: ${entry.level} -> ${now.level}.`);
        } else if (entry.sha256 !== now.sha256) {
          add('lock', `${id} changed its implementation hash.`);
        }
      }
    }
  }

  if (b(FILES.standards) != null) {
    const before = standardsRows(b(FILES.standards));
    const after = standardsRows(h(FILES.standards));
    for (const [id, row] of before) {
      const now = after.get(id);
      if (!now) add('standards', `${id} was removed from the quality standards.`);
      else {
        if (row.level === 'Required' && now.level !== 'Required') {
          add('standards', `${id} lowered level: ${row.level} -> ${now.level}.`);
        }
        if (row.auto && !now.auto) {
          add('standards', `${id} is no longer automated: "${row.check}" -> "${now.check}".`);
        }
      }
    }
  }

  if (b(FILES.mutations) != null) {
    const before = mutationNames(b(FILES.mutations));
    const after = mutationNames(h(FILES.mutations));
    for (const name of before) {
      if (!after.has(name)) add('mutations', `Mutation removed: ${name}.`);
    }
  }

  for (const { status, path } of head.changed || []) {
    if (status !== 'A' && isProtected(path)) {
      add('protected', `${status === 'D' ? 'Deleted' : 'Modified'} protected gate file: ${path}.`);
    }
  }

  return findings;
}
