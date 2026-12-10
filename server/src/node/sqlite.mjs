// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Small prepared-statement facade over node:sqlite used by the API: statements always bind their
// parameters and a batch runs in one IMMEDIATE transaction. Migrations run once, in file order.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const MIGRATIONS = new URL('../../migrations/', import.meta.url);

export function openDatabase(file, migrationsDir = MIGRATIONS) {
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  const directory = migrationsDir instanceof URL ? migrationsDir : new URL('file://' + path.resolve(migrationsDir) + '/');
  const names = fs.readdirSync(directory).filter(name => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  let version = sqlite.prepare('PRAGMA user_version').get().user_version;
  for (const [i, name] of names.entries()) {
    if (version <= i) { sqlite.exec(fs.readFileSync(new URL(name, directory), 'utf8')); sqlite.exec(`PRAGMA user_version=${i + 1}`); version = i + 1; }
  }
  function statement(sql, values = []) {
    const stmt = sqlite.prepare(sql);
    return { bind: (...v) => statement(sql, v),
      first: async () => stmt.get(...values) || null,
      all: async () => ({ results: stmt.all(...values) }),
      _run: () => ({ meta: { changes: Number(stmt.run(...values).changes) } }),
      run: async () => ({ meta: { changes: Number(stmt.run(...values).changes) } }) };
  }
  // Retention: turn reservations and quota rows of past days (their owner is a pseudonymous key).
  const purge = (now = Date.now()) => {
    const day = new Date(now - 2 * 86400000).toISOString().slice(0, 10);
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      let changes = 0;
      for (const [sql, value] of [['DELETE FROM inference_requests WHERE created_at<?', now - 2 * 86400000], ['DELETE FROM quota WHERE substr(key,-10)<?', day]])
        changes += Number(sqlite.prepare(sql).run(value).changes);
      sqlite.exec('COMMIT'); return changes;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  };
  return { sql: sqlite, purge, prepare: sql => statement(sql), batch: async statements => {
    sqlite.exec('BEGIN IMMEDIATE');
    try { const result = statements.map(s => s._run()); sqlite.exec('COMMIT'); return result; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  }, close: () => sqlite.close() };
}
