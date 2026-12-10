// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Validators shared with the server and character limits measured in code points.
import { loadModel, NOW } from '../lib.mjs';

export default [{
  model: 'MemoryCapacity', zones: ['UTC'],
  load: () => loadModel('MemoryCapacity'),
  cases: m => [
    { id: 'limits', covers: ['SOUL_CHAR_LIMIT', 'USER_CHAR_LIMIT', 'MEMORY_CHAR_LIMIT', 'documentLimit', 'storedDocumentLimit'],
      run: () => ['SOUL.md', 'USER.md', 'MEMORY.md', 'OTHER.md', ''].map(d => ({ d, limit: m.documentLimit(d), stored: m.storedDocumentLimit(d) })).concat([{ soul: m.SOUL_CHAR_LIMIT, user: m.USER_CHAR_LIMIT, memory: m.MEMORY_CHAR_LIMIT }]) },
    { id: 'count.matrix', covers: ['characterCount'], run: () => ['', 'abc', 'ñandú', '🙂🙂', '👩🏽‍💻', 'é', '\ud83d'].map(s => m.characterCount(s)) },
    { id: 'capacity.matrix', covers: ['documentCapacity', 'validDocumentText'], run: () => [['USER.md', 'a'.repeat(1375)], ['USER.md', 'a'.repeat(1376)], ['USER.md', '🙂'.repeat(1375)], ['MEMORY.md', 'x'.repeat(2200)], ['MEMORY.md', 'x'.repeat(2201)], ['SOUL.md', ''], ['OTHER.md', 'x']]
      .map(([d, t]) => ({ d, n: t.length, capacity: m.documentCapacity(d, t), valid: m.validDocumentText(d, t), stored: m.validDocumentText(d, t, true) })) }
  ]
}, {
  model: 'ExternalContext', zones: ['UTC'],
  load: () => loadModel('ExternalContext'),
  cases: m => [
    { id: 'tools', covers: ['externalTool', 'EXTERNAL_RESULT_VERSION', 'EXTERNAL_CLOCK_TOLERANCE_MS'], run: () => ({ version: m.EXTERNAL_RESULT_VERSION, tolerance: m.EXTERNAL_CLOCK_TOLERANCE_MS, tools: ['weather_current', 'places_search', 'place_details', 'web_search', 'route_estimate', 'memory_read', ''].map(t => [t, m.externalTool(t)]) }) },
    { id: 'arguments.matrix', covers: ['validExternalArguments'], run: () => {
      const loc = 'location:area:1', t = NOW + 3600000, ok = { locationEvidenceId: loc, targetAt: t, category: 'catering.cafe', name: '', radiusM: 800, limit: 5 };
      return [
        ['weather_current', { locationEvidenceId: loc, targetAt: t }], ['weather_current', { locationEvidenceId: loc }], ['weather_current', { locationEvidenceId: 'area:1', targetAt: t }], ['weather_current', { locationEvidenceId: loc, targetAt: t, extra: 1 }],
        ['places_search', ok], ['places_search', { ...ok, radiusM: 5001 }], ['places_search', { ...ok, name: 'Museo', radiusM: 20000 }], ['places_search', { ...ok, name: 'Museo', radiusM: 20001 }],
        ['places_search', { ...ok, radiusM: 99 }], ['places_search', { ...ok, limit: 11 }], ['places_search', { ...ok, category: 'catering.cafe,leisure.park,sport,tourism' }], ['places_search', { ...ok, category: 'Café' }],
        ['place_details', { placeId: 'external:call_1:0', targetAt: t }], ['place_details', { placeId: 'external:call 1:0', targetAt: t }],
        ['web_search', { query: 'horario museo', recency: 'week' }], ['web_search', { query: '  ' }], ['web_search', { query: 'x'.repeat(301) }], ['web_search', { query: 'x', recency: 'year' }],
        ['route_estimate', { locationEvidenceId: loc, placeIds: ['external:c1:0'], mode: 'walk', targetAt: t }], ['route_estimate', { locationEvidenceId: '', placeIds: ['external:c1:0'], mode: 'walk', targetAt: t }],
        ['route_estimate', { locationEvidenceId: '', placeIds: ['external:c1:0', 'external:c1:1'], mode: 'transit', targetAt: t }], ['route_estimate', { locationEvidenceId: loc, placeIds: ['external:c1:0', 'external:c1:0'], mode: 'walk', targetAt: t }],
        ['route_estimate', { locationEvidenceId: loc, placeIds: ['external:c1:0'], mode: 'fly', targetAt: t }], ['nope', {}], ['web_search', []], ['web_search', null]
      ].map(([n, a]) => ({ n, a, valid: m.validExternalArguments(n, a) }));
    } },
    { id: 'reference.matrix', covers: ['validExternalReference', 'validExternalResult'], run: () => {
      const ref = { id: 'external:c1:0', callId: 'c1', provider: 'geoapify', kind: 'place', url: 'https://maps.example/p', attribution: '© OpenStreetMap', attributionUrl: 'https://www.openstreetmap.org/copyright',
        fetchedAt: NOW - 1000, validUntil: NOW + 600000, targetAt: NOW + 3600000, retention: 'context_cache' };
      const refs = [ref, { ...ref, id: 'external:c2:0' }, { ...ref, provider: 'google' }, { ...ref, url: 'http://x' }, { ...ref, fetchedAt: NOW + 300001 }, { ...ref, fetchedAt: NOW + 300000 },
        { ...ref, validUntil: NOW }, { ...ref, validUntil: ref.fetchedAt + 86400001 }, { ...ref, retention: 'session' }, { ...ref, attribution: '' }];
      const result = { version: 'external-result/1', callId: 'c1', status: 'available', provider: 'geoapify', fetchedAt: NOW, validUntil: NOW + 600000, references: [ref], content: '[]' };
      return { refs: refs.map(r => m.validExternalReference(r, NOW)), results: [result, { ...result, references: [] }, { ...result, status: 'empty', references: [] }, { ...result, status: 'timeout' },
        { ...result, status: 'weird', references: [] }, { ...result, callId: 'c2' }, { ...result, version: 'external-result/0' }, { ...result, content: 'x'.repeat(24001) }].map(r => m.validExternalResult(r, 'c1', NOW)) };
    } }
  ]
}, {
  model: 'RecommendationEvaluation', zones: ['UTC'],
  load: () => loadModel('RecommendationEvaluation'),
  cases: m => [
    { id: 'ids-text-bytes', covers: ['evaluationId', 'evaluationText', 'evaluationBytes', 'EVALUATION_VERSION'], run: () => ({
      version: m.EVALUATION_VERSION,
      ids: ['a', 'a-b_C9', '', 'x'.repeat(80), 'x'.repeat(81), 'á', 'a b'].map(v => m.evaluationId(v)),
      text: [['hola', 4], ['  ', 4], ['🙂🙂', 2], ['🙂🙂🙂', 2]].map(([v, n]) => m.evaluationText(v, n)),
      bytes: ['', 'a', 'ñ', '🙂', JSON.stringify({ a: 'ñ' })].map(v => m.evaluationBytes(v)) }) },
    { id: 'evidence', covers: ['momentaryEvidence', 'limitsIdea', 'limitsIdeaReference'], run: () => ({
      evidence: [{ id: 'context:steps', kind: 'context', text: 'x' }, { id: 'location:area', kind: 'location', text: 'x' }, { id: 'memory:1', kind: 'memory', text: 'x' }, { id: 'reminder:1', kind: 'reminder', text: 'x' }]
        .map(e => ({ e: e.id, momentary: m.momentaryEvidence(e), limits: m.limitsIdea(e) })),
      refs: [{ kind: 'web' }, { kind: 'route' }, { kind: 'place', retention: 'session' }, { kind: 'place', retention: 'transient_evaluation' }].map(r => m.limitsIdeaReference(r)) }) }
  ]
}];
