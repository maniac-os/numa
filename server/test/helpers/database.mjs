// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// In-memory SQLite with the server migrations, through the same facade the Node server uses.
// `db.sql` is the raw node:sqlite handle for assertions.
import { openDatabase } from '../../src/node/sqlite.mjs';

export function database() {
  return openDatabase(':memory:');
}
