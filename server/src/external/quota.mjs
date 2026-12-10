// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { DatabaseSync } from 'node:sqlite';
import { EXTERNAL_PROVIDERS, EXTERNAL_OPERATIONS } from './config.mjs';

// Opaque receipts and credit counters only: never coordinates, queries or keys.
export class ExternalQuota {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS external_usage(provider TEXT NOT NULL, period TEXT NOT NULL, credits INTEGER NOT NULL, PRIMARY KEY(provider,period));
      CREATE TABLE IF NOT EXISTS external_receipts(id TEXT PRIMARY KEY, operation TEXT NOT NULL, provider TEXT NOT NULL, created_at INTEGER NOT NULL, state TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS external_receipt_provider ON external_receipts(provider,created_at);
      CREATE TABLE IF NOT EXISTS external_cooldown(provider TEXT PRIMARY KEY, until_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS external_inflight(provider TEXT PRIMARY KEY, id TEXT NOT NULL, until_at INTEGER NOT NULL);`);
  }
  acquire(provider, id, now, duration) {
    if (!Object.hasOwn(EXTERNAL_PROVIDERS, provider) || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return false;
    const result = this.db.prepare(`INSERT INTO external_inflight VALUES(?,?,?) ON CONFLICT(provider) DO UPDATE SET id=excluded.id, until_at=excluded.until_at
      WHERE external_inflight.until_at<=?`).run(provider, id, now + duration, now);
    return result.changes === 1;
  }
  release(provider, id) { this.db.prepare('DELETE FROM external_inflight WHERE provider=? AND id=?').run(provider, id); }
  nextAllowed(provider) {
    const cooldown = this.db.prepare('SELECT until_at FROM external_cooldown WHERE provider=?').get(provider)?.until_at || 0;
    const last = this.db.prepare('SELECT MAX(created_at) AS at FROM external_receipts WHERE provider=?').get(provider)?.at;
    return Math.max(cooldown, last === null || last === undefined ? 0 : last + EXTERNAL_PROVIDERS[provider].intervalMs);
  }
  reserve(operationName, id, now = Date.now(), credits = 1) {
    if (!Object.hasOwn(EXTERNAL_OPERATIONS, operationName) || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) || !Number.isSafeInteger(now) || now < 0 || now > 8640000000000000)
      return { status: 'invalid_request' };
    if (!Number.isInteger(credits) || credits < 1 || credits > (operationName === 'route_estimate' ? 4 : 1)) return { status: 'invalid_request' };
    const operation = EXTERNAL_OPERATIONS[operationName], provider = operation.provider, policy = EXTERNAL_PROVIDERS[provider];
    const date = new Date(now).toISOString(), day = date.slice(0, 10), month = date.slice(0, 7);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db.prepare('SELECT operation,state FROM external_receipts WHERE id=?').get(id);
      if (prior) { this.db.exec('COMMIT'); return { status: prior.operation === operationName ? 'duplicate' : 'conflict', state: prior.state }; }
      const cooldown = this.db.prepare('SELECT until_at FROM external_cooldown WHERE provider=?').get(provider)?.until_at || 0;
      const last = this.db.prepare('SELECT MAX(created_at) AS at FROM external_receipts WHERE provider=?').get(provider)?.at;
      const allowedAt = Math.max(cooldown, last === null || last === undefined ? 0 : last + policy.intervalMs);
      if (allowedAt > now) { this.db.exec('COMMIT'); return { status: 'rate_limited', retryAt: allowedAt }; }
      const used = period => this.db.prepare('SELECT credits FROM external_usage WHERE provider=? AND period=?').get(provider, period)?.credits || 0;
      if (used(day) + credits > policy.dailyCredits || policy.monthlyCredits !== null && used(month) + credits > policy.monthlyCredits) {
        this.db.exec('COMMIT'); return { status: 'quota_exhausted' };
      }
      for (const period of [day, month]) this.db.prepare(`INSERT INTO external_usage VALUES(?,?,?)
        ON CONFLICT(provider,period) DO UPDATE SET credits=credits+excluded.credits`).run(provider, period, credits);
      this.db.prepare("INSERT INTO external_receipts VALUES(?,?,?,?,'uncertain')").run(id, operationName, provider, now);
      this.db.exec('COMMIT');
      return { status: 'reserved', provider, credits };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  settle(id, { completed = false, retryAt = null, additionalCredits = 0 } = {}) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT provider,created_at,state FROM external_receipts WHERE id=?').get(id);
      if (row) {
        // HTTP failure/timeout may have consumed a credit. Never refund a call.
        if (completed) this.db.prepare("UPDATE external_receipts SET state='accounted' WHERE id=?").run(id);
        if (row.state !== 'accounted' && Number.isInteger(additionalCredits) && additionalCredits > 0 && additionalCredits <= 10000) {
          const date = new Date(row.created_at).toISOString();
          for (const period of [date.slice(0, 10), date.slice(0, 7)]) this.db.prepare('UPDATE external_usage SET credits=credits+? WHERE provider=? AND period=?').run(additionalCredits, row.provider, period);
        }
        if (Number.isSafeInteger(retryAt) && retryAt > 0) this.db.prepare(`INSERT INTO external_cooldown VALUES(?,?)
          ON CONFLICT(provider) DO UPDATE SET until_at=MAX(until_at,excluded.until_at)`).run(row.provider, retryAt);
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  status(now = Date.now()) {
    const date = new Date(now).toISOString();
    return { periodBasis: 'UTC', scope: 'local_server_calls_only', providers: Object.fromEntries(Object.keys(EXTERNAL_PROVIDERS).map(provider => {
      const used = period => this.db.prepare('SELECT credits FROM external_usage WHERE provider=? AND period=?').get(provider, period)?.credits || 0;
      return [provider, { dayCredits: used(date.slice(0, 10)), monthCredits: used(date.slice(0, 7)),
        uncertainCalls: this.db.prepare("SELECT count(*) AS n FROM external_receipts WHERE provider=? AND state='uncertain'").get(provider).n,
        cooldownUntil: this.db.prepare('SELECT until_at FROM external_cooldown WHERE provider=?').get(provider)?.until_at || 0 }];
    })) };
  }
  // Retention: opaque receipts after 35 days (the monthly counters stay in external_usage) and usage
  // periods older than about two months.
  purge(now = Date.now()) {
    const receipts = this.db.prepare('DELETE FROM external_receipts WHERE created_at<?').run(now - 35 * 86400000).changes;
    const usage = this.db.prepare('DELETE FROM external_usage WHERE substr(period,1,7)<?').run(new Date(now - 62 * 86400000).toISOString().slice(0, 7)).changes;
    return Number(receipts) + Number(usage);
  }
  close() { this.db.close(); }
}
