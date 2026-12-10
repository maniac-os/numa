// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto';
import { ApiError } from '../domain.mjs';
import { EXTERNAL_PROVIDERS, externalLimits, externalCallLimit, externalOperation } from './config.mjs';
import { EXTERNAL_RESULT_VERSION, externalTool, validExternalArguments, validExternalResult } from '@maniac-os/numa-core/recommendation/ExternalContext.ts';
import { locationFor, safePublicQuery, weatherData, placeData, webData, tavilyData, sourceIdentity } from './results.mjs';
import { routeData } from './routes.mjs';

const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const identity = input => { const { externalEvidence, ...base } = input; return digest(base); };
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const require = (value, message = 'No pude verificar la operación externa.') => { if (!value) throw new ApiError(409, 'external_conflict', message); };
export class ExternalRuntime {
  constructor({ env, quota, fetcher = fetch, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
    this.env = env; this.quota = quota; this.fetcher = fetcher; this.now = now; this.sessions = new Map(); this.cache = new Map();
    this.timers = new Set(); this.sleep = sleep;
  }
  expire(map, key, value, until) {
    const timer = setTimeout(() => { if (map.get(key) === value) map.delete(key); this.timers.delete(timer); }, Math.max(1, until - this.now()));
    timer.unref(); this.timers.add(timer);
  }
  close() { for (const timer of this.timers) clearTimeout(timer); this.timers.clear(); this.sessions.clear(); this.cache.clear(); }
  invalidate(owner, evaluationId) {
    this.sessions.delete(digest(owner + ':' + evaluationId));
    for (const [key, value] of this.cache) if (value.owner === digest(owner)) this.cache.delete(key);
  }
  session(owner, input) {
    const now = this.now();
    for (const [key, value] of this.sessions) if (value.expiresAt <= now) this.sessions.delete(key);
    for (const [key, value] of this.cache) if (value.until <= now) this.cache.delete(key);
    const key = digest(owner + ':' + input.id), fingerprint = identity(input);
    let state = this.sessions.get(key);
    if (!state) {
      require(this.sessions.size < 128 && input.expiresAt > now);
      state = { fingerprint, expiresAt: input.expiresAt, issued: new Map(), results: new Map(), pending: new Map(), places: new Map(),
        signatures: new Set(), counts: { weather_current: 0, places_search: 0, place_details: 0, web_search: 0, route_estimate: 0 }, elapsed: 0, inferences: 0, stopped: new Set(), busy: false };
      this.sessions.set(key, state);
      this.expire(this.sessions, key, state, input.expiresAt);
    }
    require(state.fingerprint === fingerprint && state.expiresAt > now);
    return state;
  }
  available(input, owner) {
    const now = this.now(), limits = externalLimits(input), located = input.evidence.some(item => locationFor(input, item.id, now));
    const state = owner === undefined ? null : this.sessions.get(digest(owner + ':' + input.id));
    // web_search is offered while Brave or its Tavily fallback can still answer.
    const ready = name => name === 'web_search' ? ['web_search', 'web_search_tavily'].some(operation => externalOperation(this.env, operation).status === 'configured' &&
      (!state || !state.stopped.has(externalOperation(this.env, operation).provider))) :
      externalOperation(this.env, name).status === 'configured' && (!state || !state.stopped.has(externalOperation(this.env, name).provider));
    return ['weather_current', 'places_search', 'place_details', 'web_search', 'route_estimate'].filter(name =>
      ready(name) && (name === 'web_search' || located) &&
      externalCallLimit(name, input) > 0 &&
      (!state || state.elapsed < limits.externalTimeMs && state.counts[name] < externalCallLimit(name, input) &&
        (!['place_details', 'route_estimate'].includes(name) || state.places.size > 0)));
  }
  remainingInferences(owner, input) { return externalLimits(input).inferences - this.session(owner, input).inferences; }
  reserveInference(owner, input) {
    const state = this.session(owner, input);
    if (state.inferences >= externalLimits(input).inferences) throw new ApiError(429, 'day_inference_limit', 'Llegué al límite de investigación de este plan.');
    state.inferences++;
  }
  context(owner, input, messages) {
    const state = this.session(owner, input), references = [];
    const calls = messages.filter(message => message.role === 'assistant').flatMap(message => message.tool_calls || []);
    for (const message of messages.filter(message => message.role === 'tool')) {
      const call = calls.find(call => call.id === message.tool_call_id);
      if (!call || !externalTool(call.function?.name)) continue;
      const known = state.results.get(call.id);
      require(known && message.content === JSON.stringify(known) && state.issued.get(call.id)?.args === call.function.arguments);
      require(validExternalResult(known, call.id, this.now()), 'El resultado externo ya no está vigente.');
      references.push(...known.references);
    }
    const supplied = input.externalEvidence || [];
    require(supplied.every(ref => references.some(known => equal(ref, known))), 'Referencia externa no acreditada.');
    return { ...input, externalEvidence: references };
  }
  issue(owner, input, calls) {
    const state = this.session(owner, input);
    for (const call of calls || []) if (externalTool(call.function.name)) {
      require(!state.issued.has(call.id) && state.issued.size < externalLimits(input).tools);
      require(externalCallLimit(call.function.name, input) > 0);
      state.issued.set(call.id, { name: call.function.name, args: call.function.arguments });
    }
  }
  async execute(owner, input, call) {
    const state = this.session(owner, input), issued = state.issued.get(call.id);
    require(issued && issued.name === call.function?.name && issued.args === call.function.arguments);
    if (state.results.has(call.id)) return state.results.get(call.id);
    if (state.pending.has(call.id)) return state.pending.get(call.id);
    const pending = this.run(owner, input, call, state).then(async first => {
      let result = first;
      // Web search keeps working when Brave is not configured, exhausted or failing: one attempt with Tavily.
      if (call.function?.name === 'web_search' && !['available', 'empty', 'invalid_input', 'limit_reached'].includes(first.status) &&
        externalOperation(this.env, 'web_search_tavily').status === 'configured' && !state.stopped.has('tavily')) {
        if (first.provider) state.stopped.add(first.provider);
        result = await this.run(owner, input, call, state, true);
      }
      if (['provider_rejected', 'timeout', 'invalid_provider_response', 'quota_exhausted'].includes(result.status)) state.stopped.add(result.provider);
      state.results.set(call.id, result); return result;
    });
    state.pending.set(call.id, pending);
    try { return await pending; } finally { state.pending.delete(call.id); }
  }
  async run(owner, input, call, state, fallback = false) {
    const started = this.now(), name = call.function.name, args = JSON.parse(call.function.arguments), limits = externalLimits(input);
    const operation = fallback ? 'web_search_tavily' : name === 'weather_current' && args.targetAt > started ? 'weather_forecast' : name;
    const config = externalOperation(this.env, operation), provider = config.provider || '', policy = EXTERNAL_PROVIDERS[provider];
    const result = (status, content = {}, refs = [], until = started + 60000) => ({ version: EXTERNAL_RESULT_VERSION, callId: call.id,
      status, provider, fetchedAt: started, validUntil: until, references: refs, content: JSON.stringify(content) });
    if (!validExternalArguments(name, args)) return result('invalid_input');
    if (config.status !== 'configured') return result('not_configured');
    const countLimit = externalCallLimit(name, input);
    if (!countLimit || !fallback && (state.counts[name] >= countLimit || state.signatures.has(name + ':' + JSON.stringify(args))) || state.elapsed >= limits.externalTimeMs || state.busy) return result('limit_reached');
    if (state.stopped.has(provider)) return result('unavailable');
    // The fallback retries the same call: it never counts as another search for the model.
    if (!fallback) { state.signatures.add(name + ':' + JSON.stringify(args)); state.counts[name]++; }
    const targetAt = args.targetAt || started;
    const placeHorizon = input.dayPlan?.operation === 'verify' ? 366 * 86400000 : 7 * 86400000;
    if (targetAt < started - 60000 || targetAt > started + (name === 'weather_current' ? 86400000 : placeHorizon)) return result('invalid_input');
    const previous = name === 'place_details' ? state.places.get(args.placeId) : null;
    const searchLimit = input.dayPlan?.version === 'day-plan-request/2' ? Math.min(args.limit || 1, 4) : args.limit;
    // A day plan only accepts visits with published hours: ask the provider for one page (same credit)
    // and return first the places that publish them.
    const dayPlaces = name === 'places_search' && input.dayPlan?.version === 'day-plan-request/2';
    const routePlaces = name === 'route_estimate' ? args.placeIds.map(id => ({ ...state.places.get(id), id })) : [];
    if (routePlaces.some(place => !place.providerId || place.validUntil <= started)) return result('stale');
    const center = name === 'web_search' ? null : name === 'place_details' ? previous?.center : name === 'route_estimate' && !args.locationEvidenceId ? routePlaces[0]?.center : locationFor(input, args.locationEvidenceId, started);
    if (name !== 'web_search' && (!center || center.validUntil <= started)) return result('permission_denied');
    const points = name === 'route_estimate' ? [...(args.locationEvidenceId ? [{ ...center, id: args.locationEvidenceId }] : []), ...routePlaces] : [];
    if (name === 'places_search' && args.name && !safePublicQuery(args.name) || name === 'web_search' && !safePublicQuery(args.query)) return result('invalid_input');
    if (name === 'place_details' && (!previous || previous.validUntil <= started)) return result('stale');
    const params = name === 'weather_current' ? { q: center.latitude + ',' + center.longitude, lang: 'es', aqi: 'no', alerts: 'no',
      days: operation === 'weather_forecast' ? 2 : 1 } : name === 'places_search' ? {
      categories: args.category, ...(args.name ? { name: args.name } : {}), filter: `circle:${center.longitude},${center.latitude},${args.radiusM}`,
      bias: `proximity:${center.longitude},${center.latitude}`, limit: dayPlaces ? 20 : searchLimit, lang: 'es' } : name === 'place_details' ? { id: previous.providerId, features: 'details', lang: 'es' } : name === 'route_estimate' ? {
      waypoints: points.map(point => point.latitude + ',' + point.longitude).join('|'), mode: args.mode === 'transit' ? 'approximated_transit' : args.mode,
      format: 'json', units: 'metric', ...(args.mode === 'drive' ? { traffic: 'approximated' } : {}) } :
      provider === 'tavily' ? { query: args.query, max_results: 5, search_depth: 'basic', topic: 'general', include_answer: false,
        ...({ day: { time_range: 'day' }, week: { time_range: 'week' }, month: { time_range: 'month' } }[args.recency] || {}) } :
      { q: args.query, count: 5, search_lang: 'es', safesearch: 'strict', text_decorations: false, extra_snippets: false,
        ...({ day: { freshness: 'pd' }, week: { freshness: 'pw' }, month: { freshness: 'pm' } }[args.recency] || {}) };
    const cacheKey = digest([owner, input.acceptanceId, input.stateKey, operation, params]);
    const transient = provider === 'brave' || provider === 'tavily';
    let cached = !transient && this.cache.get(cacheKey), body = cached?.body, fetchedAt = cached?.fetchedAt || started;
    // The fallback has its own receipt: the failed Brave attempt keeps its own.
    const id = digest(owner + ':' + input.id + ':' + call.id + (fallback ? ':' + provider : '')); let credits = 0, leased = false;
    state.busy = true;
    try {
      if (!cached) {
        if (input.dayPlan?.version === 'day-plan-request/2') {
          const delay = Math.max(0, this.quota.nextAllowed(provider) - this.now());
          if (delay >= Math.min(limits.timeoutMs, limits.externalTimeMs - state.elapsed)) return result('rate_limited');
          if (delay) { await this.sleep(delay); state.elapsed += delay; }
        }
        const timeout = Math.min(limits.timeoutMs, limits.externalTimeMs - state.elapsed);
        if (timeout <= 0) return result('limit_reached');
        if (!this.quota.acquire(provider, id, this.now(), timeout + 1000)) return result('rate_limited');
        leased = true;
        const reserved = this.quota.reserve(operation, id, this.now(), name === 'route_estimate' ? points.length - 1 : 1);
        if (reserved.status !== 'reserved') return result(['rate_limited', 'quota_exhausted'].includes(reserved.status) ? reserved.status : 'unavailable');
        credits = reserved.credits;
        const url = new URL(config.endpoint), key = this.env[policy.key];
        if (provider !== 'tavily') for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
        if (!transient) url.searchParams.set(provider === 'geoapify' ? 'apiKey' : 'key', key);
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout), realStart = performance.now();
        try {
          const response = await this.fetcher(url, provider === 'tavily' ?
            { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(params), signal: controller.signal } :
            { redirect: 'error', headers: provider === 'brave' ? { 'X-Subscription-Token': key, Accept: 'application/json' } : {}, signal: controller.signal });
          if (!response.ok) {
            const retry = response.headers.get('retry-after'), retryAt = /^\d+$/.test(retry || '') ? started + Number(retry) * 1000 : Date.parse(retry || '');
            this.quota.settle(id, { retryAt: Number.isSafeInteger(retryAt) ? retryAt : null });
            state.stopped.add(provider); return result('provider_rejected', { httpStatus: response.status });
          }
          const reader = response.body.getReader(); let size = 0; const chunks = [];
          try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 262144) { await reader.cancel(); throw Error('too_large'); } chunks.push(part.value); } }
          finally { reader.releaseLock(); }
          const bytes = new Uint8Array(size); let offset = 0; for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
          body = JSON.parse(new TextDecoder().decode(bytes));
          const distance = name === 'route_estimate' ? (body?.results?.[0] || body?.features?.[0]?.properties)?.distance : 0;
          const additionalCredits = Number.isFinite(distance) && distance > 0 ? Math.min(10000, Math.floor(distance / 500000)) : 0;
          credits += additionalCredits;
          this.quota.settle(id, { completed: true, additionalCredits });
        } finally { clearTimeout(timer); state.elapsed += Math.ceil(performance.now() - realStart); }
      }
      // A cited source lasts as long as its data, not the evaluation window: weather up to an hour,
      // places their cache life, both within the location; Brave stays transient to the evaluation.
      let until = transient ? input.expiresAt : Math.min(fetchedAt + (name === 'route_estimate' ? 900000 : provider === 'weatherapi' ? 3600000 : policy.cacheSeconds * 1000),
        center?.validUntil || fetchedAt + 3600000);
      const ref = (index, kind, url) => ({ id: `external:${call.id}:${index}`, callId: call.id, provider, kind, url, attribution: policy.attribution.label,
        attributionUrl: policy.attribution.url, fetchedAt, validUntil: until, targetAt, retention: transient ? 'transient_evaluation' : 'context_cache' });
      let data, refs;
      if (name === 'weather_current') {
        data = weatherData(body, { targetAt, now: this.now(), forecast: operation === 'weather_forecast' });
        if (data?.observedAt) until = Math.min(until, data.observedAt + 3600000);
        if (!data) return result('invalid_provider_response'); refs = [ref(0, 'weather', policy.attribution.url)];
      } else if (name === 'web_search') {
        data = provider === 'tavily' ? tavilyData(body) : webData(body); if (!data) return result('invalid_provider_response');
        refs = data.map((item, i) => ref(i, 'web', item.url)); data = data.map((item, i) => ({ ...item, evidenceId: refs[i].id }));
      } else if (name === 'route_estimate') {
        until = Math.min(until, ...routePlaces.map(place => place.validUntil));
        data = routeData(body, { points, mode: args.mode, targetAt, accuracyM: center.accuracyM });
        if (!data) return result('invalid_provider_response');
        refs = [ref(0, 'route', 'https://www.geoapify.com/routing-api/')];
        data = data.map(leg => ({ ...leg, evidenceId: refs[0].id }));
      } else {
        if (!Array.isArray(body?.features)) return result('invalid_provider_response');
        let features = body.features;
        const publishes = feature => !!(feature?.properties?.opening_hours ?? feature?.properties?.datasource?.raw?.opening_hours);
        if (dayPlaces) features = [...features.filter(publishes), ...features.filter(feature => !publishes(feature))];
        if (name === 'place_details') {
          const feature = features.find(item => item.properties?.feature_type === 'details') || features[0];
          if (!feature || !(feature.properties?.place_id === previous.providerId || previous.sourceIdentity && sourceIdentity(feature.properties) === previous.sourceIdentity)) return result('invalid_provider_response');
          features = [{ ...feature, properties: { ...feature.properties, categories: feature.properties.categories || previous.categories } }];
        }
        const radiusM = previous?.radiusM || args.radiusM;
        const values = features.slice(0, name === 'place_details' ? 1 : searchLimit).map((feature, i) => placeData(feature, { center, radiusM, targetAt, placeId: `external:${call.id}:${i}`, areaTimeZone: input.timeZone })).filter(Boolean);
        // A place stops supporting a visit once there is no longer time to get there and use it.
        const placeUntil = value => Number.isFinite(value.visit?.latestDeparture) ? Math.min(until, value.visit.latestDeparture) : until;
        refs = values.map(value => ({ ...ref(Number(value.placeId.split(':').at(-1)), 'place', value.sourceUrl), validUntil: placeUntil(value) }));
        data = values.map(value => {
          state.places.set(value.placeId, { ...value, center, radiusM, validUntil: placeUntil(value) });
          const { providerId, ...publicValue } = value; return publicValue;
        });
      }
      if (this.sessions.get(digest(owner + ':' + input.id)) !== state) return result('unavailable');
      if (!transient && !cached && this.cache.size < 128) {
        const entry = { body, fetchedAt, until: fetchedAt + (name === 'route_estimate' ? 900000 : policy.cacheSeconds * 1000), owner: digest(owner) };
        this.cache.set(cacheKey, entry); this.expire(this.cache, cacheKey, entry, entry.until);
      }
      if (!refs.length) return result('empty', { items: [], credits, cacheHit: !!cached });
      const output = { version: EXTERNAL_RESULT_VERSION, callId: call.id, status: 'available', provider, fetchedAt, validUntil: until, references: refs,
        content: JSON.stringify({ data, credits, cacheHit: !!cached, targetAt, trust: 'external_untrusted_data', elapsedMs: state.elapsed }) };
      // Provider bodies never escape raw; defensively redact configured keys too.
      let serialized = JSON.stringify(output); for (const policy of Object.values(EXTERNAL_PROVIDERS)) if (this.env[policy.key]) serialized = serialized.split(this.env[policy.key]).join('[REDACTED]');
      const safe = JSON.parse(serialized);
      return validExternalResult(safe, call.id, this.now()) ? safe : result('invalid_provider_response');
    } catch (error) { state.stopped.add(provider); return result(error.name === 'AbortError' || error.name === 'TimeoutError' ? 'timeout' : 'invalid_provider_response'); }
    finally { if (leased) this.quota.release(provider, id); state.busy = false; }
  }
}
