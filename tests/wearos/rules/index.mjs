// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Every automated rule in docs/wear-os-quality-standards.md. tests/wearos/meta.test.mjs keeps both in sync.
import manifest from './manifest.mjs';
import permissions from './permissions.mjs';
import privacy from './privacy.mjs';
import ui from './ui.mjs';
import navigation from './navigation.mjs';
import alarms from './alarms.mjs';
import security from './security.mjs';
import network from './network.mjs';
import architecture from './architecture.mjs';
import ai from './ai.mjs';

export const RULES = [...ui, ...navigation, ...manifest, ...permissions, ...privacy, ...alarms, ...security, ...network, ...architecture, ...ai]
  .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));

const ids = RULES.map(r => r.id);
if (new Set(ids).size !== ids.length) throw new Error('Duplicate rule IDs detected.');
