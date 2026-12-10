// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export type HistoryCollection = 'observations' | 'areas' | 'sessions';
export type HistoryStatus = 'available' | 'permission_denied' | 'unavailable' | 'invalid_query' | 'unsupported' | 'stale';
export interface HistoryCursor { at: number; id: string; }
export interface HistoryRequest { from: number; to: number; limit: number; before: HistoryCursor | null; }
export interface HistoryPage<T> { status: HistoryStatus; items: T[]; next: HistoryCursor | null; from: number; to: number; }
export interface HistoryPlan { sql: string; args: (string | number)[]; limit: number; from: number; to: number; }
export function historyPlan(collection: HistoryCollection, origin: string, kind: string, request: HistoryRequest, now: number): HistoryPlan | null {
  if (!request || !['device', 'emulator', 'fixture'].includes(origin) || !['observations', 'areas', 'sessions'].includes(collection) ||
    !Number.isSafeInteger(now) || !Number.isSafeInteger(request.from) || request.from < 0 || request.from > now || !Number.isSafeInteger(request.to) || request.to < request.from ||
    !Number.isSafeInteger(request.limit) || request.limit < 1) return null;
  const cursor = request.before;
  if (cursor && (!Number.isSafeInteger(cursor.at) || cursor.at < 0 || typeof cursor.id !== 'string' || !cursor.id || cursor.id.length > 512)) return null;
  const from = Math.max(request.from, now - 14 * 86400000), to = Math.min(request.to, now), limit = Math.min(200, request.limit);
  const table = collection === 'observations' ? 'context_observations' : collection === 'areas' ? 'context_areas' : 'context_sessions';
  const time = collection === 'sessions' ? 'end_at' : 'observed_at';
  let sql = 'SELECT ' + time + ', id, payload FROM ' + table + ' WHERE origin = ?';
  const args: (string | number)[] = [origin];
  if (collection === 'observations') { sql += ' AND kind = ?'; args.push(kind); }
  sql += ' AND ' + time + ' >= ? AND ' + time + ' <= ?'; args.push(from, to);
  if (cursor) { sql += ' AND (' + time + ' < ? OR (' + time + ' = ? AND id < ?))'; args.push(cursor.at, cursor.at, cursor.id); }
  sql += ' ORDER BY ' + time + ' DESC, id DESC LIMIT ?'; args.push(limit + 1);
  return { sql, args, limit, from, to };
}
