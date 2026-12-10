-- SPDX-FileCopyrightText: 2026 The Numa Authors
-- SPDX-License-Identifier: AGPL-3.0-only

-- Daily inference counters and the turn identifiers that stop a turn from being charged twice.
-- No conversation content is stored.
CREATE TABLE quota (
  key TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE inference_requests (
  owner TEXT NOT NULL, turn_id TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY(owner, turn_id)
);
