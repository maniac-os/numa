// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ExternalQuota } from '../src/external/quota.mjs';
import { externalFixture } from './helpers/external-runtime.mjs';
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
test('issued calls are idempotent, owner/context bound and source receipts cannot be forged', async t => {
  const h = externalFixture(t), c = call('weather', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 });
  h.runtime.issue('owner', h.input, [c]); const [a, b] = await Promise.all([h.runtime.execute('owner', h.input, c), h.runtime.execute('owner', h.input, c)]);
  assert.deepEqual(a, b); assert.equal(a.status, 'available'); assert.equal(h.clock.calls, 1); assert.equal(h.quota.status().providers.weatherapi.dayCredits, 1);
  assert(!h.runtime.available(h.input, 'owner').includes('weather_current'));
  assert(!h.runtime.available(h.input, 'owner').includes('place_details'));
  const messages = [{ role: 'assistant', tool_calls: [c] }, { role: 'tool', tool_call_id: c.id, content: JSON.stringify(a) }];
  assert.equal(h.runtime.context('owner', h.input, messages).externalEvidence.length, 1);
  messages[1].content = JSON.stringify({ ...a, content: '{"invented":true}' }); assert.throws(() => h.runtime.context('owner', h.input, messages));
  await assert.rejects(h.runtime.execute('other', h.input, c));
  await assert.rejects(h.runtime.execute('owner', { ...h.input, stateKey: 'revoked-context' }, c));
  await assert.rejects(h.runtime.execute('owner', h.input, call('unissued', 'web_search', { query: 'museum hours' })));
});
test('three place searches and two current Details are bounded, validated and independent of raw provider IDs', async t => {
  const h = externalFixture(t), args = { locationEvidenceId: 'location:1', category: 'catering.cafe', name: '', radiusM: 1000, limit: 5, targetAt: 0 };
  const first = await h.run(call('search1', 'places_search', args)); assert.equal(first.status, 'available');
  assert(h.runtime.available(h.input, 'owner').includes('place_details'));
  h.clock.now += 1000;
  const detail = await h.run(call('details1', 'place_details', { placeId: first.references[0].id, targetAt: 0 })); assert.equal(detail.status, 'available');
  assert(!detail.content.includes('opaque-provider-id')); assert.equal(JSON.parse(detail.content).data[0].timeZone, 'America/Mexico_City');
  h.clock.now += 1000;
  assert.equal((await h.run(call('search2', 'places_search', { ...args, radiusM: 2000 }))).status, 'available');
  // The third search is reserved to locate the venue of a web event by name, up to 20 km away.
  h.clock.now += 1000;
  assert.equal((await h.run(call('search3', 'places_search', { ...args, category: 'entertainment.museum', name: 'Museo de Arte Popular', radiusM: 20000, limit: 2 }))).status, 'available');
  assert.equal((await h.run(call('search4', 'places_search', { ...args, radiusM: 3000 }))).status, 'limit_reached');
  h.clock.now += 1000;
  assert.equal((await h.run(call('details2', 'place_details', { placeId: first.references[0].id, targetAt: h.clock.now + 86400000 }))).status, 'available');
  assert.equal((await h.run(call('details3', 'place_details', { placeId: first.references[0].id, targetAt: 0 }))).status, 'limit_reached');
  assert(!h.runtime.available(h.input, 'owner').includes('place_details'));
  assert(!h.runtime.available(h.input, 'owner').includes('places_search'));
  assert(h.clock.calls <= 4);
});
test('cache is scoped to owner/acceptance/context; weather is reusable but web is transient and redacted', async t => {
  const h = externalFixture(t), args = { locationEvidenceId: 'location:1', targetAt: 0 };
  assert.equal((await h.run(call('weather1', 'weather_current', args))).status, 'available');
  h.input.id = 'next-evaluation'; h.clock.now += 1000;
  const next = await h.run(call('weather2', 'weather_current', args)); assert.equal(next.status, 'available'); assert.equal(h.clock.calls, 1);
  assert.equal(JSON.parse(next.content).cacheHit, true);
  const web = await h.run(call('web1', 'web_search', { query: 'Museo horarios CDMX' })); assert.equal(web.status, 'available');
  assert(web.references.every(ref => ref.retention === 'transient_evaluation')); assert(!JSON.stringify(web).includes(h.env.WEATHERAPI_API_KEY));
  assert.equal(h.runtime.cache.size, 1); assert.equal((await h.run(call('web2', 'web_search', { query: 'Otro museo CDMX' }))).status, 'limit_reached');
  const counters = JSON.stringify(h.quota.db.prepare('SELECT * FROM external_receipts').all()); assert(!counters.includes('Museo') && !counters.includes('-99.13'));
});
test('429/Retry-After and transport failure retain credits without retrying or extending provider access', async t => {
  const h = externalFixture(t, async () => new Response('{}', { status: 429, headers: { 'Retry-After': '60' } }));
  const args = { locationEvidenceId: 'location:1', category: 'catering.cafe', name: '', radiusM: 1000, limit: 5, targetAt: 0 };
  assert.equal((await h.run(call('failed', 'places_search', args))).status, 'provider_rejected'); h.clock.now += 1000;
  assert(!h.runtime.available(h.input, 'owner').some(name => ['places_search', 'place_details'].includes(name)));
  assert.equal((await h.run(call('no-retry', 'places_search', { ...args, radiusM: 2000 }))).status, 'unavailable');
  assert.equal(h.clock.calls, 1); assert.equal(h.quota.status().providers.geoapify.uncertainCalls, 1);
  assert(h.quota.status().providers.geoapify.cooldownUntil > h.clock.now);
});
test('missing key, stale source, malformed response and sensitive query never fabricate results', async t => {
  const h = externalFixture(t, async () => Response.json({ unexpected: true }));
  assert.equal((await h.run(call('bad-data', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 }))).status, 'invalid_provider_response');
  const web = await h.run(call('private', 'web_search', { query: 'Mi nombre es Ana y tengo diabetes' })); assert.equal(web.status, 'invalid_input'); assert.equal(h.clock.calls, 1);
  delete h.env.GEOAPIFY_API_KEY;
  assert.equal((await h.run(call('missing', 'places_search', { locationEvidenceId: 'location:1', category: 'catering.cafe', name: '', radiusM: 1000, limit: 5, targetAt: 0 }))).status, 'not_configured');
  h.input.id = 'old-location'; h.clock.now += 301000;
  assert.equal((await h.run(call('stale', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 }))).status, 'permission_denied');
});
test('provider in-flight leases are shared persistently and a different operation cannot release the lease', t => {
  const h = externalFixture(t), other = new ExternalQuota(path.join(h.directory, 'quota.sqlite')); h.disposers.push(() => other.close());
  assert(h.quota.acquire('brave', 'one', h.clock.now, 9000)); assert(!other.acquire('brave', 'two', h.clock.now + 1200, 9000));
  other.release('brave', 'two'); assert(!other.acquire('brave', 'two', h.clock.now + 1300, 9000));
  h.quota.release('brave', 'one'); assert(other.acquire('brave', 'two', h.clock.now + 1400, 9000));
});
test('aborted transport consumes one uncertain reservation and never retries automatically', async t => {
  const h = externalFixture(t, async () => { throw new DOMException('fixture timeout', 'AbortError'); });
  const result = await h.run(call('timeout', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 }));
  assert.equal(result.status, 'timeout'); assert.equal(h.clock.calls, 1);
  assert.equal(h.quota.status().providers.weatherapi.uncertainCalls, 1);
});
test('a cached schedule recalculates Monday closure and Tuesday opening for each visit without another provider credit', async t => {
  const h = externalFixture(t), base = Date.UTC(2026, 10, 6, 12);
  h.clock.now = base; Object.assign(h.input, { startedAt: base, expiresAt: base + 600000 });
  Object.assign(h.input.evidence[0], { observedAt: base, validUntil: base + 300000 });
  h.feature.properties.opening_hours = 'Tu-Su 09:00-18:00; Mo off';
  const places = await h.run(call('search-cache', 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM: 1000, limit: 3 }));
  h.clock.now += 1000;
  const monday = await h.run(call('details-mon', 'place_details', { placeId: places.references[0].id, targetAt: Date.UTC(2026, 10, 9, 18) }));
  assert.equal(JSON.parse(monday.content).data[0].opening.state, 'closed');
  h.clock.now += 1000;
  const tuesday = await h.run(call('details-tue', 'place_details', { placeId: places.references[0].id, targetAt: Date.UTC(2026, 10, 10, 18) }));
  assert.equal(JSON.parse(tuesday.content).data[0].opening.state, 'open'); assert.equal(JSON.parse(tuesday.content).cacheHit, true); assert.equal(h.clock.calls, 2);
});
test('a place reference expires when there is no longer time to get there and use it', async t => {
  const h = externalFixture(t), base = Date.UTC(2026, 10, 6, 12);
  h.clock.now = base; Object.assign(h.input, { startedAt: base, expiresAt: base + 600000 });
  Object.assign(h.input.evidence[0], { observedAt: base, validUntil: base + 600000 });
  h.feature.properties.opening_hours = 'Mo-Su 05:00-07:00';
  const result = await h.run(call('closing', 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM: 1000, limit: 3 }));
  const visit = JSON.parse(result.content).data[0].visit;
  assert.equal(visit.fit, 'tight'); assert.equal(result.references[0].validUntil, visit.latestDeparture);
  assert(visit.latestDeparture > base && visit.latestDeparture < base + 600000);
});
test('exhausted external time allowance stops before another request or credit reservation', async t => {
  const h = externalFixture(t), c = call('late', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 });
  h.runtime.session('owner', h.input).elapsed = 20000;
  assert.equal((await h.run(c)).status, 'limit_reached'); assert.equal(h.clock.calls, 0); assert.equal(h.quota.status().providers.weatherapi.dayCredits, 0);
});
test('Geoapify may encode different IDs for the same OSM feature; only a matching source identity accepts that alias', async t => {
  let wrong = false;
  const h = externalFixture(t, async url => Response.json({ features: [{ properties: { feature_type: 'details', name: 'Fixture Cafe', lat: 19.431, lon: -99.13,
    categories: ['catering.cafe'], place_id: url.pathname.endsWith('/place-details') ? 'details-alias' : 'search-alias',
    datasource: { raw: { osm_type: 'node', osm_id: wrong ? '999' : '42' } } } }] }));
  const search = await h.run(call('search-alias', 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM: 1000, limit: 3 }));
  h.clock.now += 1000;
  assert.equal((await h.run(call('good-details', 'place_details', { placeId: search.references[0].id, targetAt: 0 }))).status, 'available');
  wrong = true; h.clock.now += 1000;
  h.runtime.cache.clear();
  assert.equal((await h.run(call('wrong-details', 'place_details', { placeId: search.references[0].id, targetAt: h.clock.now }))).status, 'invalid_provider_response');
});

test('weather asks one forecast call with astronomy; web recency maps to Brave freshness', async t => {
  const urls = [];
  const h = externalFixture(t, async (url, _options, clock) => { urls.push(url); return Response.json(url.hostname === 'api.weatherapi.com' ? { location: { name: 'Fixture', tz_id: 'America/Mexico_City' },
    current: { last_updated_epoch: Math.floor(clock.now / 1000), temp_c: 21, condition: { text: 'Fixture' } }, forecast: { forecastday: [{ astro: { sunset: '05:54 PM' }, hour: [] }] } } :
    { web: { results: [{ title: 'Agenda', url: 'https://cartelera.cdmx.gob.mx/evento', description: 'Entrada libre' }] } }); });
  const weather = await h.run(call('w', 'weather_current', { locationEvidenceId: 'location:1', targetAt: 0 }));
  assert.equal(weather.status, 'available'); assert.equal(urls[0].pathname, '/v1/forecast.json'); assert.equal(urls[0].searchParams.get('days'), '1');
  assert.equal(JSON.parse(weather.content).data.sunset, '17:54');
  await h.run(call('web', 'web_search', { query: 'site:cartelera.cdmx.gob.mx gratis hoy', recency: 'day' }));
  assert.equal(urls[1].searchParams.get('freshness'), 'pd'); assert.equal(urls[1].searchParams.get('q'), 'site:cartelera.cdmx.gob.mx gratis hoy');
});

test('a cited place or weather lasts as long as its data and location, not the 10-minute evaluation window', async t => {
  const h = externalFixture(t), base = Date.UTC(2026, 10, 6, 18);
  h.clock.now = base; Object.assign(h.input, { startedAt: base, expiresAt: base + 600000 });
  Object.assign(h.input.evidence[0], { observedAt: base, validUntil: base + 3600000 });
  h.feature.properties.opening_hours = '24/7';
  const places = await h.run(call('long', 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM: 1000, limit: 3 }));
  assert.equal(places.references[0].validUntil, base + 3600000, 'bounded by the location, beyond the evaluation');
  assert(places.references[0].validUntil > h.input.expiresAt);
});
test('web search falls back to Tavily (free) when Brave fails or is not configured, without counting a second search', async t => {
  const urls = [];
  const h = externalFixture(t, async (url, options) => { urls.push({ host: url.hostname, method: options?.method || 'GET', auth: options?.headers?.Authorization, body: options?.body });
    if (url.hostname === 'api.search.brave.com') return new Response('{}', { status: 503 });
    return Response.json({ results: [{ title: 'Agenda cultural', url: 'https://cartelera.cdmx.gob.mx/evento', content: 'Entrada libre hoy', published_date: '2026-11-06' }] }); });
  h.env.TAVILY_API_KEY = 'fixture-tavily-key';
  const result = await h.run(call('web', 'web_search', { query: 'exposiciones gratis Centro Histórico', recency: 'week' }));
  assert.equal(result.status, 'available'); assert.equal(result.provider, 'tavily');
  assert.deepEqual(urls.map(item => item.host), ['api.search.brave.com', 'api.tavily.com']);
  assert.equal(urls[1].method, 'POST'); assert.equal(urls[1].auth, 'Bearer fixture-tavily-key');
  assert.deepEqual(JSON.parse(urls[1].body), { query: 'exposiciones gratis Centro Histórico', max_results: 5, search_depth: 'basic', topic: 'general', include_answer: false, time_range: 'week' });
  assert(result.references.every(ref => ref.provider === 'tavily' && ref.kind === 'web' && ref.retention === 'transient_evaluation'));
  assert(!JSON.stringify(result).includes('fixture-tavily-key'));
  assert.equal((await h.run(call('web2', 'web_search', { query: 'otra consulta CDMX' }))).status, 'limit_reached', 'still one web search per evaluation');
  // Only Tavily configured: web_search is still offered and served by Tavily.
  const only = externalFixture(t, async () => Response.json({ results: [{ title: 'Museo', url: 'https://mexicoescultura.com/x', content: 'Gratis' }] }));
  delete only.env.BRAVE_SEARCH_API_KEY; only.env.TAVILY_API_KEY = 'fixture-tavily-key';
  assert(only.runtime.available(only.input).includes('web_search'));
  assert.equal((await only.run(call('w', 'web_search', { query: 'museos gratis hoy CDMX' }))).provider, 'tavily');
});