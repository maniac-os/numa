// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { externalFixture } from './helpers/external-runtime.mjs';
import { newDayPlan } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
import { validExternalArguments } from '@maniac-os/numa-core/recommendation/ExternalContext.ts';
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
function fixture(t) {
  const urls = [];
  const h = externalFixture(t, async url => {
    urls.push(url);
    if (url.pathname.endsWith('/routing')) {
      const legs = url.searchParams.get('waypoints').split('|').slice(1).map(() => ({ time: 1200, distance: 1400, steps: [{ instruction: { text: 'Never expose route directions' } }] }));
      return Response.json({ results: [{ distance: legs.length * 1400, legs, geometry: [{ lat: 19.43, lon: -99.13 }] }] });
    }
    return Response.json({ features: Array.from({ length: 3 }, (_, index) => ({ properties: { feature_type: 'details', place_id: 'provider-' + index,
      name: 'Lugar ficticio ' + index, lat: 19.431 + index * .001, lon: -99.13, categories: ['catering.cafe'], timezone: { name: 'America/Mexico_City' }, opening_hours: '24/7' } })) });
  });
  h.runtime.sleep = async ms => { h.clock.now += ms; };
  h.input.dayPlan = { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('test', h.clock.now, h.input.timeZone), activityId: '', correction: '',
    requestedAt: h.clock.now, maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' };
  const search = async (id = 'search', radiusM = 5000) => h.run(call(id, 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM, limit: 3 }));
  const route = (id, placeIds, extra = {}) => h.run(call(id, 'route_estimate', { locationEvidenceId: 'location:1', targetAt: 0, mode: 'walk', placeIds, ...extra }));
  return { ...h, urls, search, route };
}
test('a route resolves only authorized public places, rounds the personal area and charges per hop', async t => {
  const h = fixture(t), search = await h.search(), ids = search.references.map(ref => ref.id);
  const result = await h.route('route', ids); assert.equal(result.status, 'available');
  const data = JSON.parse(result.content).data;
  assert.equal(data.length, 3); assert.equal(data[0].allowanceMin, 50); assert.equal(data[1].allowanceMin, 35);
  assert.equal(data[0].approximateOrigin, true); assert.equal(data[1].approximateOrigin, false);
  assert.equal(h.quota.status(h.clock.now).providers.geoapify.dayCredits, 4);
  assert.equal(JSON.parse(result.content).credits, 3);
  const url = h.urls.at(-1); assert.equal(url.pathname, '/v1/routing'); assert.equal(url.searchParams.get('mode'), 'walk');
  assert.equal(url.searchParams.get('waypoints').split('|')[0], '19.43,-99.13');
  assert(!JSON.stringify(result).includes('geometry')); assert(!JSON.stringify(result).includes('Never expose')); assert(!JSON.stringify(result).includes('fixture-geo-key'));
  assert(result.references.every(ref => ref.kind === 'route' && ref.provider === 'geoapify'));
});
test('a plan search asks for one provider page and returns first the places that publish hours', async t => {
  const urls = [];
  const h = externalFixture(t, async url => { urls.push(url); return Response.json({ features: Array.from({ length: 8 }, (_, index) => ({ properties: { place_id: 'provider-' + index,
    name: 'Lugar ficticio ' + index, lat: 19.431 + index * .001, lon: -99.13, categories: ['catering.cafe'], ...(index >= 6 ? { opening_hours: 'Mo-Su 09:00-20:00' } : {}) } })) }); });
  h.input.dayPlan = { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('test', h.clock.now, h.input.timeZone), activityId: '', correction: '',
    requestedAt: h.clock.now, maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' };
  const result = await h.run(call('search', 'places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', radiusM: 5000, limit: 3 }));
  assert.equal(urls[0].searchParams.get('limit'), '20');
  const data = JSON.parse(result.content).data;
  assert.deepEqual(data.map(place => place.name), ['Lugar ficticio 6', 'Lugar ficticio 7', 'Lugar ficticio 0']);
  assert.equal(h.quota.status(h.clock.now).providers.geoapify.dayCredits, 1);
});
test('routes refuse arbitrary coordinates, raw IDs, another evaluation and expired place receipts', async t => {
  const h = fixture(t), search = await h.search(), ids = search.references.map(ref => ref.id);
  assert(!validExternalArguments('route_estimate', { locationEvidenceId: 'location:1', targetAt: 0, mode: 'walk', placeIds: ['provider-0'], latitude: 19.43 }));
  assert.equal((await h.route('foreign', ['external:other:0'])).status, 'stale');
  h.runtime.session('owner', h.input).places.get(ids[0]).validUntil = h.clock.now - 1;
  assert.equal((await h.route('expired', ids)).status, 'stale');
  assert.equal(h.urls.length, 1);
});
test('a scoped plan can research six places and three routes without extending recommendation allowances', async t => {
  const h = fixture(t); let first;
  for (let index = 0; index < 6; index++) { const result = await h.search('search-' + index, 1000 + index * 100); assert.equal(result.status, 'available'); first ||= result; }
  assert.equal((await h.search('search-6', 2000)).status, 'limit_reached');
  const ids = first.references.map(ref => ref.id);
  for (let index = 0; index < 3; index++) assert.equal((await h.route('route-' + index, ids, { targetAt: h.clock.now + index * 900000 })).status, 'available');
  assert.equal((await h.route('route-3', ids, { targetAt: h.clock.now + 3600000 })).status, 'limit_reached');
  const withoutRoutes = externalFixture(t); assert(!withoutRoutes.runtime.available(withoutRoutes.input).includes('route_estimate'));
  assert.throws(() => withoutRoutes.runtime.issue('owner', withoutRoutes.input, [call('no-route', 'route_estimate', { locationEvidenceId: 'location:1', placeIds: ids, mode: 'walk', targetAt: 0 })]));
});
test('route credits are reserved together and a failed multi-hop request keeps its uncertain credits', async t => {
  const h = fixture(t), search = await h.search(), ids = search.references.map(ref => ref.id);
  h.runtime.fetcher = async () => { throw Error('network failure'); };
  const result = await h.route('fails', ids); assert.equal(result.status, 'invalid_provider_response');
  assert.equal(h.quota.status(h.clock.now).providers.geoapify.dayCredits, 4);
  assert.equal(h.quota.status(h.clock.now).providers.geoapify.uncertainCalls, 1);
});
test('the server counts eight actual inferences and cannot be reset by a client remaining counter', t => {
  const h = fixture(t);
  for (let index = 0; index < 8; index++) { assert.equal(h.runtime.remainingInferences('owner', h.input), 8 - index); h.runtime.reserveInference('owner', h.input); }
  assert.equal(h.runtime.remainingInferences('owner', h.input), 0);
  assert.throws(() => h.runtime.reserveInference('owner', h.input), /límite/);
});
