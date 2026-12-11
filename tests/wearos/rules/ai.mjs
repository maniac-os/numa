// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { P } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#7-generative-ai';
const LABEL_NAMES = ['ai_generated_label', 'ai_memory_label'];
const refs = (file, name) => file.chainLines(['R', 'string', name]).length > 0 || file.chainLines(['string', name]).length > 0;

export default [
  defineRule({
    id: 'AI-02', area: 'AI', level: 'Required', doc, title: 'Report action alongside every AI label',
    check: ctx => {
      const files = ctx.project.shipped().filter(({ file }) => LABEL_NAMES.some(n => refs(file, n)));
      if (!files.length) return ctx.pending('No screens with an AI disclosure label exist yet.');
      for (const { path, file } of files) {
        if (!file.calls('AiReportAction').length && !refs(file, 'ai_report_action')) {
          ctx.fail(path, 1, 'Screens with an AI label must offer AiReportAction (R.string.ai_report_action).');
        }
      }
      const s = ctx.project.strings().find(x => x.name === 'ai_report_action');
      if (!s) ctx.fail('res/values/strings.xml', 0, 'Missing <string name="ai_report_action"> resource.');
    }
  }),
  defineRule({
    id: 'AI-03', area: 'AI', level: 'Recommended', doc, title: 'Short AI label on tile and suggestion notification',
    check: ctx => {
      const tile = ctx.project.shipped({ modules: [':surface:tile'] });
      const notif = ctx.project.kotlinFile(P.suggestionNotification);
      if (!tile.length && !notif) return ctx.pending('Neither the tile nor the suggestion notification exists yet.');
      if (notif && !refs(notif, 'ai_short_label')) ctx.fail(P.suggestionNotification, 1, 'Suggestion notification should show R.string.ai_short_label.');
      if (tile.length && !tile.some(({ file }) => refs(file, 'ai_short_label'))) ctx.fail('surface/tile', 0, 'Tile should show R.string.ai_short_label.');
    }
  })
];
