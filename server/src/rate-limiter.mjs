// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Fixed-window in-memory limiter: `limit({ key })` resolves to `{ success }`. Counters of earlier windows
// are dropped when a window starts; a flood of new keys never resets the counters of the current window:
// beyond `maxKeys` unknown keys are refused until the next window.
export function memoryLimiter(limit, windowMs = 60000, maxKeys = 10000, clock = Date.now) {
  let current = -1, entries = new Map();
  return { limit: async ({ key }) => {
    const window = Math.floor(clock() / windowMs);
    if (window !== current) { current = window; entries = new Map(); }
    if (!entries.has(key) && entries.size >= maxKeys) return { success: false };
    const count = (entries.get(key) || 0) + 1; entries.set(key, count);
    return { success: count <= limit };
  } };
}
