// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// External providers for weather, places, routes and web search: endpoints, credit caps and per-evaluation limits.
// A provider is available only when the server operator configures its key.
export const EXTERNAL_POLICY_VERSION = 'numa-external/1';
export const EXTERNAL_OPERATIONS = Object.freeze({
  // forecast.json (days=1) includes current conditions plus sunrise/sunset and hourly rain chance, same credit.
  weather_current: { provider: 'weatherapi', endpoint: 'https://api.weatherapi.com/v1/forecast.json', evaluationLimit: 1 },
  weather_forecast: { provider: 'weatherapi', endpoint: 'https://api.weatherapi.com/v1/forecast.json', evaluationLimit: 1 },
  places_search: { provider: 'geoapify', endpoint: 'https://api.geoapify.com/v2/places', evaluationLimit: 3 },
  place_details: { provider: 'geoapify', endpoint: 'https://api.geoapify.com/v2/place-details', evaluationLimit: 2 },
  route_estimate: { provider: 'geoapify', endpoint: 'https://api.geoapify.com/v1/routing', evaluationLimit: 3 },
  web_search: { provider: 'brave', endpoint: 'https://api.search.brave.com/res/v1/web/search', evaluationLimit: 1 },
  // Optional fallback for the same web_search tool.
  web_search_tavily: { provider: 'tavily', endpoint: 'https://api.tavily.com/search', evaluationLimit: 1 }
});
export const EXTERNAL_PROVIDERS = Object.freeze({
  weatherapi: { key: 'WEATHERAPI_API_KEY', dailyCredits: 1000, monthlyCredits: 25000, intervalMs: 1000,
    cacheSeconds: 900, attribution: { label: 'WeatherAPI.com', url: 'https://www.weatherapi.com/' } },
  geoapify: { key: 'GEOAPIFY_API_KEY', dailyCredits: 2000, monthlyCredits: null, intervalMs: 500,
    cacheSeconds: 86400, attribution: { label: 'Geoapify · OpenStreetMap contributors', url: 'https://www.geoapify.com/' } },
  // The monthly cap keeps one key inside its plan; the daily cap stops one active person from draining the day.
  // Keep these caps within the plan and terms of the key in use.
  brave: { key: 'BRAVE_SEARCH_API_KEY', dailyCredits: 100, monthlyCredits: 1000, intervalMs: 1200,
    cacheSeconds: 0, attribution: { label: 'Brave Search', url: 'https://search.brave.com/' } },
  tavily: { key: 'TAVILY_API_KEY', dailyCredits: 30, monthlyCredits: 900, intervalMs: 1200,
    cacheSeconds: 0, attribution: { label: 'Tavily', url: 'https://tavily.com/' } }
});
export const EXTERNAL_EVALUATION_LIMITS = Object.freeze({ weather: 1, placesSearch: 3, placeDetails: 2, web: 1,
  timeoutMs: 8000, externalTimeMs: 20000, inferences: 5, tools: 12 });
export const DAY_EXTERNAL_LIMITS = Object.freeze({ weather: 1, placesSearch: 6, placeDetails: 6, web: 5, routes: 3,
  timeoutMs: 8000, externalTimeMs: 45000, inferences: 8, tools: 24 });
export function externalLimits(input) {
  return input.dayPlan?.version === 'day-plan-request/2' ? DAY_EXTERNAL_LIMITS : EXTERNAL_EVALUATION_LIMITS;
}
export function externalCallLimit(name, input) {
  const limits = externalLimits(input);
  return ({ weather_current: limits.weather, places_search: limits.placesSearch, place_details: limits.placeDetails,
    web_search: limits.web, route_estimate: limits.routes || 0 })[name] || 0;
}
export function externalConfiguration(env) {
  const providers = Object.fromEntries(Object.entries(EXTERNAL_PROVIDERS).map(([name, policy]) => {
    const key = env[policy.key];
    const configured = typeof key === 'string' && !!key.trim() && !/^(?:YOUR_|your-|example|placeholder)/i.test(key.trim());
    return [name, { configured, status: configured ? 'configured' : 'not_configured',
      credentialScope: 'server', dailyCredits: policy.dailyCredits, monthlyCredits: policy.monthlyCredits,
      intervalMs: policy.intervalMs, cacheSeconds: policy.cacheSeconds, attribution: policy.attribution }];
  }));
  return { policyVersion: EXTERNAL_POLICY_VERSION, status: 'configured', providers,
    unavailableProducts: ['brave_place_search'], limits: EXTERNAL_EVALUATION_LIMITS };
}

export function externalOperation(env, name) {
  const operation = Object.hasOwn(EXTERNAL_OPERATIONS, name) ? EXTERNAL_OPERATIONS[name] : null;
  if (!operation) return { status: 'unsupported_operation' };
  if (!externalConfiguration(env).providers[operation.provider].configured) return { status: 'not_configured', provider: operation.provider };
  // The runtime reads the key internally from env. Never expose it here.
  return { status: 'configured', ...operation };
}
