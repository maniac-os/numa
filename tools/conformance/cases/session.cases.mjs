// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Recommendation pacing (RecommendationSession): automatic budget, cache and cold start.
import { loadModel, NOW } from '../lib.mjs';

const M = 60000;
export default {
  model: 'RecommendationSession', zones: 'all',
  load: () => loadModel('RecommendationSession'),
  cases: m => [
    { id: 'constants', covers: ['RENEW_MIN_GAP_MS', 'CACHE_LIMIT_MS', 'AUTOMATIC_PER_HOUR', 'AUTOMATIC_MIN_GAP_MS', 'COLD_START_AFTER_MS', 'FAILURE_BACKOFF_MS'],
      run: () => ({ renew: m.RENEW_MIN_GAP_MS, cache: m.CACHE_LIMIT_MS, perHour: m.AUTOMATIC_PER_HOUR, gap: m.AUTOMATIC_MIN_GAP_MS, cold: m.COLD_START_AFTER_MS, backoff: m.FAILURE_BACKOFF_MS }) },
    { id: 'session.script', covers: ['RecommendationSession'], run: () => {
      const s = new m.RecommendationSession(), log = [];
      const step = (name, fn) => log.push({ name, value: fn(), pacing: s.pacing() });
      step('auto@0', () => s.begin('k', NOW, false));
      step('auto-busy', () => s.begin('k', NOW + M, false));
      step('finish', () => { s.finish(1, 'k', NOW + 2 * M, NOW + 5 * 3600000); return s.current(1); });
      step('auto-gap<1m', () => s.begin('k', NOW + 2.5 * M, false));
      step('auto@10m', () => s.begin('k', NOW + 10 * M, false));
      step('cancel', () => { s.cancel(); return s.current(2); });
      step('auto@25m', () => s.begin('k', NOW + 25 * M, false));
      step('cancel2', () => { s.cancel(); return 0; });
      step('auto@50m-budget', () => s.begin('k', NOW + 50 * M, false));
      step('explicit@50m', () => s.begin('k', NOW + 50.5 * M, true));
      step('cancel3', () => { s.cancel(); return 0; });
      step('allowImmediate', () => { s.allowImmediate(); return s.begin('k', NOW + 51 * M, true); });
      step('cancel4', () => { s.cancel(); return 0; });
      step('force', () => s.begin('k', NOW + 51.2 * M, false, true));
      step('remember', () => { s.remember({ day: 'Sun Dec 06 2026', cell: '[3887,-19827]', permissions: '[true,false]' }); return s.dataPrint(); });
      step('lastAutomaticAt', () => s.lastAutomaticAt());
      step('allowed@2h', () => s.automaticAllowed(NOW + 120 * M));
      step('noteAutomatic', () => { s.noteAutomatic(NOW + 121 * M); return s.automaticAllowed(NOW + 125 * M, 3); });
      return log;
    } },
    { id: 'session.restore', run: () => [
      { attemptedAt: NOW - M, cachedKey: 'k', cachedUntil: NOW + 7200000, automatic: [NOW - 2 * M, NOW + M, 0, NOW - 90000000, NOW - 3 * M], print: { day: 'd', cell: 'null', permissions: '[]' } },
      { attemptedAt: NOW + M, cachedKey: 'x'.repeat(401), cachedUntil: NOW + M, automatic: 'no', print: { day: 1 } },
      null
    ].map(saved => { const s = new m.RecommendationSession(); s.restore(saved, NOW); return s.pacing(); }) },
    { id: 'trigger.matrix', covers: ['automaticTrigger'], run: () => {
      const p = { day: 'd1', cell: '[1,2]', permissions: '[true,false]' };
      const input = { coldStart: false, usefulCards: 2, lastAutomaticAt: NOW - 2 * 3600000, now: NOW };
      return [[null, p, input], [p, { ...p, day: 'd2' }, input], [p, { ...p, cell: '[1,3]' }, input], [p, { ...p, cell: 'null' }, input],
        [p, { ...p, permissions: '[true,true]' }, input], [p, { ...p, permissions: '[false,false]' }, input], [p, p, { ...input, usefulCards: 0 }],
        [p, p, { ...input, coldStart: true }], [p, p, { ...input, coldStart: true, lastAutomaticAt: NOW - M }], [p, p, input]]
        .map(([a, b, i]) => m.automaticTrigger(a, b, i));
    } },
    { id: 'stored-pacing.matrix', covers: ['parseStoredPacing'], run: () => ['', 'x', '{}', JSON.stringify({ session: {}, widgetAt: NOW - 1, limitUntil: NOW + 600000, limitMessage: 'Espera' }),
      JSON.stringify({ session: {}, widgetAt: NOW + 1, limitUntil: NOW + 90000000, limitMessage: 'x' }), JSON.stringify({ session: {}, limitUntil: NOW + 1000, limitMessage: 'm'.repeat(200) }), 'y'.repeat(2001)].map(r => m.parseStoredPacing(r, NOW)) },
    { id: 'period.matrix', covers: ['suggestionPeriod'], run: () => ({ local: [0, 5, 6, 11, 12, 17, 18, 21, 22, 23].map(h => { const d = new Date(NOW); d.setHours(h, 30, 0, 0); return m.suggestionPeriod(d); }),
      instants: Array.from({ length: 12 }, (_, i) => m.suggestionPeriod(new Date(NOW + i * 2 * 3600000))) }) },
    { id: 'location-cell.matrix', covers: ['locationCell'], run: () => [[19.4326, -99.1332], [0, 0], [-0.0024, 0.0025], [0.0025, -0.0025], [40.7128, -74.006], [28.6139, 77.209], [89.99, 179.99]].map(([a, b]) => m.locationCell(a, b)) }
  ]
};
