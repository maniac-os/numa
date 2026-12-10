// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { RecommendationEvaluator } from '@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts';
import { prepareRecommendationStep, recommendationStep } from '../../src/recommendation/agent.mjs';
import { ApiError } from '../../src/domain.mjs';
import { externalTool } from '@maniac-os/numa-core/recommendation/ExternalContext.ts';

// Drives the client evaluation loop (RecommendationEvaluator from packages/core) against the server step
// exactly as src/api/v2.mjs serves /v2/recommendations/step and /tool, without HTTP: server-side context
// and inference budget, the offered tools, issue/execute of external calls and a JSON round trip for every
// response. An HTTP error reaches the client as a thrown Error, as in the watch API client.
export async function runLikeWatch({ input, runtime, complete, owner = 'owner', tick = () => {}, onStep = () => {} }) {
  const http = [];
  const port = {
    now: () => Date.now(), authorized: () => true, stateKey: () => input.stateKey, memoryRevision: () => input.memoryRevision,
    async step(evaluation, messages, step, remainingInferences) {
      tick(step);
      const body = JSON.parse(JSON.stringify({ evaluation, messages, step, aiConsent: true, canRepair: evaluation.dayPlan?.version === 'day-plan-request/2',
        ...(remainingInferences !== undefined ? { remainingInferences } : {}) }));
      try {
        const context = runtime.context(owner, body.evaluation, body.messages);
        const v2 = context.dayPlan?.version === 'day-plan-request/2';
        const remaining = v2 ? Math.min(body.remainingInferences ?? 8, runtime.remainingInferences(owner, context)) : body.remainingInferences;
        if (v2 && remaining !== undefined && remaining <= 0) throw new ApiError(429, 'day_inference_limit', 'Llegué al límite de investigación de este plan.');
        const offered = runtime.available(context, owner);
        const prepared = prepareRecommendationStep({ ...body, evaluation: context, remainingInferences: remaining }, Date.now(), offered);
        if (v2) prepared.takeInference = () => runtime.reserveInference(owner, context);
        const result = await recommendationStep({ AI_COMPLETION: complete }, prepared);
        runtime.issue(owner, context, result.message.tool_calls);
        const entry = { step, status: 200, remaining, offered, tools: (result.message.tool_calls || []).map(call => call.function.name),
          retry: !!result.retry, providerCalls: result.receipt?.providerCalls || 0 };
        http.push(entry); onStep(entry, result);
        return JSON.parse(JSON.stringify(result));
      } catch (error) {
        const known = error instanceof ApiError;
        const entry = { step, status: known ? error.status : 502, code: known ? error.code : 'service_failed', message: String(error?.message || error).slice(0, 300) };
        http.push(entry); onStep(entry, null);
        throw new Error(entry.message);
      }
    },
    // External tools go to the server runtime (/v2/recommendations/tool). The watch answers its own tools
    // locally, as AgentExecutor does for Recommendations: no reminders known, no newer context readings.
    async execute(call) {
      if (externalTool(call.function.name)) return JSON.stringify(await runtime.execute(owner, input, call));
      if (call.function.name === 'reminders_list') return JSON.stringify({ status: 'read', complete: false,
        detail: 'Sólo compromisos conocidos por Numa, no disponibilidad ni agenda completa.', omitted: 0, reminders: [] });
      return JSON.stringify({ status: 'unavailable' });
    },
    cancel() {}
  };
  const outcome = await new RecommendationEvaluator().evaluate(input, port);
  return { outcome, http };
}

// Scripted model for deterministic replays: each call receives the payload and its index.
export function scriptedModel(answer) {
  const calls = [];
  const complete = async payload => {
    calls.push(payload);
    const message = await answer(payload, calls.length - 1);
    return { choices: [{ message: { role: 'assistant', content: null, ...message } }], usage: { inputTokens: 1, outputTokens: 1 } };
  };
  return { complete, calls };
}
export const toolCall = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
export const offeredTools = payload => (payload.tools || []).map(tool => tool.function.name);
export const finalStep = payload => !!payload.response_format || payload.tool_choice === 'none' || !payload.tools?.length;
export function decisionIdentity(payload) {
  const data = JSON.parse(payload.messages[1].content);
  return { version: 'recommendation-decision/1', evaluationId: data.evaluation.id, memoryRevision: data.evaluation.memoryRevision, stateKey: data.evaluation.stateKey };
}

// Fictional public venues with simulated Geoapify, routing and Brave answers (no provider is contacted).
export const SIMULATED_VENUES = Object.freeze([
  { name: 'Café Luz de prueba', category: 'catering.cafe', hours: 'Mo-Su 09:00-19:00' },
  { name: 'Museo de los Patios de prueba', category: 'entertainment.museum', hours: 'Mo-Su 10:00-18:00' },
  { name: 'Comedor del Patio de prueba', category: 'catering.restaurant', hours: 'Mo-Su 12:00-20:00' },
  { name: 'Jardín de los Arcos de prueba', category: 'leisure.park', hours: 'Mo-Su 08:00-19:00' },
  { name: 'Biblioteca de los Arcos de prueba', category: 'education.library', hours: 'Mo-Su 09:00-18:00' }
]);
const normalize = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function simulatedProviders({ zone, venues = SIMULATED_VENUES, unknown = false, sparse = false, event = false, eventDay = '' } = {}) {
  const foro = { name: 'Foro de los Arcos de prueba', category: 'entertainment.culture', hours: '' };
  const allVenues = event ? venues.concat([foro]) : venues;
  return async url => {
    if (url.pathname.endsWith('/routing')) {
      const seconds = url.searchParams.get('mode') === 'drive' ? 600 : 1800;
      const legs = url.searchParams.get('waypoints').split('|').slice(1).map(() => ({ time: seconds, distance: 2000 }));
      return Response.json({ results: [{ distance: legs.length * 2000, legs }] });
    }
    if (url.hostname.includes('search.brave')) {
      // The web knows the hours the map omits, except in the scenario where nobody publishes them.
      const query = normalize(url.searchParams.get('q') || '');
      if (event && !/horario/.test(query)) return Response.json({ web: { results: [{ title: 'Concierto gratuito de jazz en el Foro de los Arcos de prueba', url: 'https://cartelera.cdmx.gob.mx/evento/jazz-arcos-prueba',
        description: 'Hoy, ' + eventDay + ', a las 17:00 horas. Concierto de jazz con entrada libre en el Foro de los Arcos de prueba. Duración aproximada: 90 minutos.' }] } });
      const asked = venues.filter(venue => normalize(venue.name).split(' ').some(word => word.length > 4 && word !== 'prueba' && query.includes(word)));
      return Response.json({ web: { results: (asked.length ? asked : [venues[1]]).map((venue, index) => ({ title: 'Horario de ' + venue.name, url: 'https://lugar' + index + '.example/horarios',
        description: unknown ? 'No hay horario verificable para este recinto ficticio.' : 'El recinto ficticio abre todos los días, horario ' + venue.hours.replace('Mo-Su ', '') + '.' +
          (venue.category.includes('museum') ? ' Un recorrido completo toma unas dos horas.' : '') })) } });
    }
    const index = url.searchParams.get('id');
    const requested = normalize(url.searchParams.get('name') || '');
    const categories = (url.searchParams.get('categories') || '').split(',');
    const matching = allVenues.map((venue, index) => ({ ...venue, index })).filter(venue => index ? String(venue.index) === index.replace('fictional-', '') :
      (requested ? normalize(venue.name).includes(requested) || requested.includes(normalize(venue.name)) : categories.some(category => venue.category.startsWith(category))));
    return Response.json({ features: matching.slice(0, Number(url.searchParams.get('limit') || 1)).map(venue => ({ properties: { feature_type: 'details',
      name: venue.name, place_id: 'fictional-' + venue.index, lat: 19.431 + venue.index * .003, lon: -99.13,
      formatted: 'Dirección pública ficticia', categories: [venue.category], timezone: { name: zone },
      ...(unknown || !venue.hours || sparse && venue.index !== 0 ? {} : { opening_hours: venue.hours }) } })) });
  };
}
