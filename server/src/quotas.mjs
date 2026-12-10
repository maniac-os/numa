// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Daily usage limits per installation: calls to the model and seconds of speech. Counters are checked
// and reserved before a provider runs, so a caller over its limit never reaches the provider.
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// The installation identifier is chosen by the client, so there is also a ceiling per network address
// (several installations behind one address share it): rotating the identifier cannot drain the
// server. The factor is how many full daily quotas one address may use.
export const NETWORK_FACTOR = 5;
const limits = (calls, speechSeconds, factor) => Object.freeze({ calls, speechSeconds, networkCalls: calls * factor, networkSpeechSeconds: speechSeconds * factor });
// 45 model calls are about three to four complete sessions a day.
export const DAILY_LIMITS = limits(45, 600, NETWORK_FACTOR);
// Usage counters older than this are deleted (they only serve the current local day).
export const USAGE_RETENTION_DAYS = 2;

// Operational override of the daily limits (DAILY_CALLS, DAILY_SPEECH_SECONDS, NETWORK_FACTOR),
// bounded so a typo can neither open nor close the service by accident.
export function dailyLimits(config = {}) {
  const bounded = (value, fallback, min, max) => {
    const number = Number(value);
    return value !== undefined && value !== '' && Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
  };
  return limits(bounded(config.DAILY_CALLS, DAILY_LIMITS.calls, 1, 400),
    bounded(config.DAILY_SPEECH_SECONDS, DAILY_LIMITS.speechSeconds, 20, 3600),
    bounded(config.NETWORK_FACTOR, NETWORK_FACTOR, 1, 50));
}

// Daily quotas follow the calendar day of the people the server serves, so the watch's «vuelven mañana»
// at local midnight matches the server; UTC would reset in the middle of their afternoon. The default
// is Mexico City, the region of the Spanish (es-MX) product; QUOTA_TIME_ZONE changes it.
export const QUOTA_TIME_ZONE = 'America/Mexico_City';
const dayFormats = new Map();
export function quotaDayFor(now, timeZone = QUOTA_TIME_ZONE) {
  if (!dayFormats.has(timeZone)) dayFormats.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  return dayFormats.get(timeZone).format(new Date(now));
}

// Pseudonymous keys for the daily counters: the stored value is an HMAC with the server secret, never the
// installation identifier or the network address themselves.
export function usageKeys(secret, installation, ip) {
  const key = (kind, value) => createHmac('sha256', secret).update('usage:' + kind + ':' + value).digest('hex').slice(0, 32);
  return { installation: key('installation', installation), network: key('network', ip) };
}

export class UsageQuotas {
  constructor(path, limits = DAILY_LIMITS, timeZone = QUOTA_TIME_ZONE) {
    quotaDayFor(0, timeZone);
    this.limits = limits;
    this.timeZone = timeZone;
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS installation_usage(installation TEXT NOT NULL, day TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, speech_seconds INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(installation, day));`);
  }
  day(now) { return quotaDayFor(now, this.timeZone); }
  // Adds to one daily counter (an installation or a network address) unless it would pass its limit.
  count(key, day, column, amount, limit) {
    this.db.prepare('INSERT OR IGNORE INTO installation_usage(installation, day) VALUES(?,?)').run(key, day);
    const usage = this.db.prepare(`UPDATE installation_usage SET ${column}=${column}+? WHERE installation=? AND day=? AND ${column}+?<=?`).run(amount, key, day, amount, limit);
    if (!usage.changes) throw new Error('installation_quota');
  }
  // Reserves one model call against the installation's daily calls and its network ceiling.
  // `network` is the caller's pseudonymous network key.
  reserveCall(installation, network = '', now = Date.now()) {
    const day = this.day(now);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.count(installation, day, 'calls', 1, this.limits.calls);
      if (network) this.count('net:' + network, day, 'calls', 1, this.limits.networkCalls);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  // Speech: reserves the clip length against the installation's daily seconds and its network ceiling.
  reserveSpeech(seconds, installation, network = '', now = Date.now()) {
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 30) throw new Error('invalid_speech');
    const day = this.day(now);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.count(installation, day, 'speech_seconds', seconds, this.limits.speechSeconds);
      if (network) this.count('net:' + network, day, 'speech_seconds', seconds, this.limits.networkSpeechSeconds);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  // Read-only check made before a request reaches the routes, whose own global daily counter is
  // consumed before the provider runs: a caller already over its daily limits is refused without
  // spending that shared capacity. `kind` is 'calls' or 'speech'.
  available(installation, network = '', kind = 'calls', now = Date.now()) {
    const day = this.day(now), speech = kind === 'speech';
    const used = key => { const row = this.db.prepare('SELECT calls, speech_seconds FROM installation_usage WHERE installation=? AND day=?').get(key, day); return row ? (speech ? row.speech_seconds : row.calls) : 0; };
    if (used(installation) >= (speech ? this.limits.speechSeconds : this.limits.calls)) return false;
    return !(network && used('net:' + network) >= (speech ? this.limits.networkSpeechSeconds : this.limits.networkCalls));
  }
  // Retention: daily counters of past days are deleted.
  purge(now = Date.now()) {
    return Number(this.db.prepare('DELETE FROM installation_usage WHERE day<?').run(this.day(now - USAGE_RETENTION_DAYS * 86400000)).changes);
  }
  close() { this.db.close(); }
}
