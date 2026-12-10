// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Foreground context: readings, coarse areas, probable stays, patterns and indicators.
// Zone-dependent (local days and hours), so every case runs in the four zones.
import { loadModel, loadFixture, NOW } from '../lib.mjs';

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const clock = () => ({ now: NOW, timeZone: zone(), utcOffset: new Date(NOW).getTimezoneOffset() });
const fix = (t, over = {}) => ({ latitude: 19.4326, longitude: -99.1332, accuracy: 20, observedAt: t, origin: 'device', ...over });
const reading = (over = {}) => ({ id: 'r1', kind: 'steps_total', source: 'sensor.pedometer', origin: 'device', observedAt: NOW - 60000, receivedAt: NOW - 60000, value: 1200, unit: 'steps_since_boot', quality: 'measured', segmentId: 'boot-1', ...over });

export default [{
  model: 'SourceContext', zones: 'all',
  load: () => loadModel('SourceContext'),
  cases: m => [
    { id: 'valid-reading.matrix', covers: ['validReading'], run: () => [reading(), reading({ value: 1.5 }), reading({ value: -1 }), reading({ observedAt: NOW + 1 }), reading({ quality: 'invalid' }), reading({ id: '' }),
      reading({ kind: 'wear', value: 1, unit: 'boolean' }), reading({ kind: 'wear', value: 2 }), reading({ kind: 'heart_rate', value: 72, unit: 'bpm' }), reading({ kind: 'heart_rate', value: 72, unit: 'hz' }),
      reading({ kind: 'linear_acceleration_window', value: 0.4, unit: 'm/s2' }), reading({ kind: 'sleep', value: 1, startTime: NOW - 7200000, endTime: NOW - 60000 }), reading({ kind: 'sleep', value: 1, startTime: NOW, endTime: NOW - 1 }), reading({ kind: 'mystery', value: 1 })]
      .map(r => m.validReading(r, NOW)) },
    { id: 'step-delta.matrix', covers: ['stepDelta'], run: () => [[reading(), reading({ value: 1500, observedAt: NOW })], [reading(), reading({ value: 1100, observedAt: NOW })], [reading(), reading({ value: 1500, segmentId: 'boot-2' })],
      [reading({ segmentId: '' }), reading({ value: 1500 })], [reading(), reading({ value: 1.5 })]].map(([a, b]) => m.stepDelta(a, b)) },
    { id: 'valid-fix.matrix', covers: ['validFix'], run: () => [fix(NOW), fix(NOW + 1), fix(NOW, { latitude: 91 }), fix(NOW, { longitude: -181 }), fix(NOW, { accuracy: 0 }), fix(NOW, { accuracy: NaN }), fix(NOW - 400000), fix(NOW, { origin: 'emulator' })].map(f => m.validFix(f, NOW)) },
    { id: 'retention', covers: ['retentionMs', 'retainedReadings'], run: () => ({ kinds: ['steps_total', 'sleep', 'workout', 'wear'].map(k => m.retentionMs(k)),
      kept: m.retainedReadings([reading(), reading({ id: 'old', observedAt: NOW - 15 * 86400000 }), reading({ id: 'emu', origin: 'emulator' }), reading({ id: 'sleep', kind: 'sleep', value: 1, startTime: NOW - 20 * 86400000, endTime: NOW - 20 * 86400000 + 3600000, observedAt: NOW - 20 * 86400000 })], NOW, 'device').map(r => r.id) }) },
    { id: 'steps-today', covers: ['observedStepsToday'], run: () => {
      const d = new Date(NOW); d.setHours(0, 5, 0, 0); const start = d.getTime();
      const series = [[start - 600000, 900, 'b1'], [start + 60000, 1000, 'b1'], [start + 3600000, 1600, 'b1'], [start + 7200000, 50, 'b2'], [start + 7300000, 400, 'b2'], [start + 7400000, 380, 'b2']]
        .filter(([t]) => t <= NOW).map(([t, v, s], i) => reading({ id: `s${i}`, observedAt: t, receivedAt: t, value: v, segmentId: s, localDay: new Date(t).toDateString(), utcOffset: new Date(t).getTimezoneOffset() }));
      return { n: series.length, steps: m.observedStepsToday(series, NOW) };
    } },
    { id: 'steps-today.absolute', covers: ['observedStepsToday'], run: () => {
      // Hourly readings over the last 20 h at fixed instants: the local midnight falls in a different place in each zone.
      const series = Array.from({ length: 21 }, (_, i) => { const t = NOW - (20 - i) * 3600000;
        return reading({ id: `a${i}`, observedAt: t, receivedAt: t, value: 100 * i * i, segmentId: 'boot-1', localDay: new Date(t).toDateString(), utcOffset: new Date(t).getTimezoneOffset() }); });
      return m.observedStepsToday(series, NOW);
    } }
  ]
}, {
  model: 'CapturePolicy', zones: ['UTC'],
  load: () => loadModel('CapturePolicy'),
  cases: m => [{ id: 'coarse-area.matrix', covers: ['coarseArea'], run: () => [fix(NOW), fix(NOW, { accuracy: 1500 }), fix(NOW, { latitude: 0, longitude: 0 }), fix(NOW, { latitude: 89.999, longitude: 10 }),
    fix(NOW, { latitude: -33.8688, longitude: 151.2093, accuracy: 65 }), fix(NOW, { latitude: 64.1, longitude: 179.999, accuracy: 300 }), fix(NOW, { latitude: 19.42, longitude: -99.12, accuracy: 5 })].map(f => m.coarseArea(f)) }]
}, {
  model: 'SpatialContext', zones: 'all',
  load: () => loadModel('SpatialContext'),
  cases: m => {
    const scenario = steps => { const a = new m.StayAccumulator(), out = [];
      for (const [t, over, seg, z, off] of steps) out.push(a.observe(fix(t, over), seg || 'boot', z || zone(), off ?? clock().utcOffset, Math.max(t, NOW - 3600000)));
      return { observed: out, snapshot: a.snapshot(), ended: a.end('suspended') }; };
    const t0 = NOW - 1800000;
    return [
      { id: 'constants', covers: ['STAY_VERSION', 'STAY_MIN_MS', 'STAY_MAX_GAP_MS', 'STAY_MAX_ACCURACY_M', 'STAY_RADIUS_M', 'STAY_RETENTION_MS'], run: () => ({ v: m.STAY_VERSION, min: m.STAY_MIN_MS, gap: m.STAY_MAX_GAP_MS, acc: m.STAY_MAX_ACCURACY_M, radius: m.STAY_RADIUS_M, retention: m.STAY_RETENTION_MS }) },
      { id: 'distance.matrix', covers: ['geographicDistance'], run: () => [[19.4326, -99.1332, 19.4326, -99.1332], [19.4326, -99.1332, 19.4336, -99.1332], [0, 0, 0, 1], [0, 179.9, 0, -179.9], [89.9, 0, 89.9, 180]].map(a => m.geographicDistance(...a)) },
      { id: 'stay.three-fixes', covers: ['StayAccumulator'], run: () => scenario([[t0], [t0 + 300000], [t0 + 600000]]) },
      { id: 'stay.too-short', run: () => scenario([[t0], [t0 + 300000], [t0 + 590000]]) },
      { id: 'stay.gap', run: () => scenario([[t0], [t0 + 300000], [t0 + 700000], [t0 + 1000000]]) },
      { id: 'stay.poor-accuracy', run: () => scenario([[t0], [t0 + 300000, { accuracy: 101 }], [t0 + 600000]]) },
      { id: 'stay.exit-uncertain-vs-observed', run: () => [0.001, 0.01].map(d => scenario([[t0], [t0 + 300000], [t0 + 600000], [t0 + 900000, { latitude: 19.4326 + d }]])) },
      { id: 'stay.segment-zone-offset', run: () => [[t0 + 600000, {}, 'new'], [t0 + 600000, {}, 'boot', 'UTC'], [t0 + 600000, {}, 'boot', zone(), 7]].map(last => scenario([[t0], [t0 + 300000], last])) },
      { id: 'stay.duplicates', run: () => scenario([[t0], [t0], [t0], [t0 - 1], [t0 + 300000], [t0 + 600000]]) },
      { id: 'valid-stay.matrix', covers: ['validStay'], run: () => { const s = scenario([[t0], [t0 + 300000], [t0 + 600000]]).snapshot;
        return s ? [s, { ...s, lastAt: NOW + 1 }, { ...s, firstAt: s.lastAt }, { ...s, version: 'x' }].map(v => m.validStay(v, NOW)).concat([m.validStay(s, NOW + m.STAY_RETENTION_MS + 1)]) : null; } }
    ];
  }
}, {
  model: 'ContextPatterns', zones: 'all',
  load: async () => ({ ...(await loadModel('ContextPatterns')), ...(await loadFixture('PatternScenarios')) }),
  cases: m => [
    { id: 'version', covers: ['PATTERN_VERSION'], run: () => m.PATTERN_VERSION },
    { id: 'derive.complete', covers: ['derivePatterns'], run: () => m.derivePatterns(m.patternScenario(clock(), true)) },
    { id: 'derive.sparse', run: () => m.derivePatterns(m.patternScenario(clock(), false)) },
    { id: 'derive.truncated', run: () => { const i = m.patternScenario(clock(), true); i.steps = i.steps.slice(0, 360); return m.derivePatterns(i); } },
    { id: 'temporal.matrix', covers: ['deriveTemporal'], run: () => [[['morning'], [], true], [['open'], [{ id: 1, title: 'Pagar luz', dueAt: NOW + 3600000 }], true], [[], [], false], [['afternoon', 'evening'], [{ id: 2, title: 'Cita', dueAt: NOW + 1800000 }], false]]
      .map(([w, c, complete]) => m.deriveTemporal(clock(), w, c, m.patternResponses(clock(), complete))) }
  ]
}, {
  model: 'ContextIndicators', zones: 'all',
  load: async () => ({ ...(await loadModel('ContextIndicators')), ...(await loadFixture('IndicatorScenarios')) }),
  cases: m => [
    { id: 'constants', covers: ['INDICATOR_VERSION', 'RECENT_MS', 'REFERENCE_MS', 'REFERENCE_MIN_WINDOWS', 'REFERENCE_MIN_DAYS'], run: () => ({ v: m.INDICATOR_VERSION, recent: m.RECENT_MS, reference: m.REFERENCE_MS, windows: m.REFERENCE_MIN_WINDOWS, days: m.REFERENCE_MIN_DAYS }) },
    ...['complete', 'low_coverage', 'expired', 'not_worn', 'empty'].map(s => ({ id: `derive.${s}`, covers: ['deriveIndicators', 'recentActivity', 'movementTrend', 'wearStatus', 'heartRateContext', 'referenceCandidates'], run: () => {
      const input = m.indicatorScenarioInput(s, NOW);
      return { all: m.deriveIndicators(input), recent: m.recentActivity(input), trend: m.movementTrend(input), wear: m.wearStatus(input), heart: m.heartRateContext(input), reference: m.referenceCandidates(input.readings || [], NOW).length };
    } })),
    { id: 'reasons', covers: ['indicatorReason'], run: () => ['insufficient_data', 'stale', 'not_worn', 'permission_denied', 'unsupported', 'available', 'x'].map(r => m.indicatorReason(r)) }
  ]
}];
