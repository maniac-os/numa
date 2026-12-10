// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { publishedOpening } from './place-hours.mjs';
const bounded = (value, size) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f]/g, ' ').slice(0, size) : '';
export function publicUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /^[a-z\d.-]+\.[a-z]{2,}$/i.test(url.hostname) && !/localhost|\.local$|\.internal$|(?:api.?key|token|secret)=/i.test(url.href) ? url.href.slice(0, 1000) : ''; } catch { return ''; }
}
export function safePublicQuery(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 300 && !/[\r\n{}<>@]|https?:|\b\d{6,}\b|\b\d{1,3}\.\d{3,}/i.test(value) &&
    !/contrase|password|api.?key|token|credencial|me llamo|mi nombre|\b(?:tengo|padezco|diagnostic|medicaci|medication|diagnosis)\b|(?:domicilio|sexual|religio|politic|depresi|diabet|cancer)/i.test(value);
}
// The watch freezes the evaluation evidence when it starts. A location that was fresh (five minutes or
// less) at that moment stays usable for the rest of that evaluation (ten minutes at most), so the place
// tools do not disappear half way through a plan. Outside a live evaluation the current time applies.
export function locationAnchor(input, now) {
  return Number.isSafeInteger(input?.startedAt) && input.startedAt <= now && now < input.expiresAt ? input.startedAt : now;
}
export function locationFor(input, id, now) {
  const item = input.evidence.find(item => item.id === id && item.kind === 'observation' && ['device', 'emulator'].includes(item.origin) && item.validUntil > now);
  if (!item || locationAnchor(input, now) - item.observedAt > 300000) return null;
  try {
    const value = JSON.parse(item.text);
    if (value.kind !== 'approximate_location' || !Number.isFinite(value.latitude) || Math.abs(value.latitude) > 90 || !Number.isFinite(value.longitude) || Math.abs(value.longitude) > 180 ||
      !Number.isFinite(value.accuracyM) || value.accuracyM <= 0) return null;
    return { latitude: Math.round(value.latitude * 100) / 100, longitude: Math.round(value.longitude * 100) / 100,
      accuracyM: Math.max(1200, value.accuracyM), observedAt: item.observedAt, origin: item.origin, validUntil: item.validUntil };
  } catch { return null; }
}
function distance(a, b) {
  const rad = v => v * Math.PI / 180, dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2));
}
const number = value => Number.isFinite(value) ? value : null;
function localClock(at, timeZone) {
  try { return new Intl.DateTimeFormat('es-MX', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at); } catch { return null; }
}
function astroClock(value) {
  const match = typeof value === 'string' && /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]) % 12 + (match[3] === 'PM' ? 12 : 0);
  return String(hour).padStart(2, '0') + ':' + match[2];
}
function uvLevel(uv) { return uv === null ? null : uv < 3 ? 'bajo' : uv < 6 ? 'moderado' : uv < 8 ? 'alto' : uv < 11 ? 'muy alto' : 'extremo'; }
// Readable, model-friendly weather: one Spanish summary plus the structured fields behind it.
export function weatherData(body, { targetAt, now, forecast }) {
  const zone = body?.location?.tz_id;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); if (!zone) return null; } catch { return null; }
  const hours = body.forecast?.forecastday?.flatMap(day => day.hour || []) || [];
  const value = forecast ? hours.find(hour => hour.time_epoch * 1000 <= targetAt && targetAt < hour.time_epoch * 1000 + 3600000) : body.current;
  const at = value?.[forecast ? 'time_epoch' : 'last_updated_epoch'] * 1000;
  if (!value || !Number.isFinite(value.temp_c) || !Number.isSafeInteger(at) || at <= 0 || !forecast && (at > now || now - at > 3600000)) return null;
  const reference = forecast ? at : now;
  const day = body.forecast?.forecastday?.find(item => (item.hour || []).some(hour => hour.time_epoch * 1000 <= reference && reference < hour.time_epoch * 1000 + 3600000)) || body.forecast?.forecastday?.[0];
  const nextHours = hours.filter(hour => hour.time_epoch * 1000 > reference).slice(0, 3).map(hour => ({ hour: localClock(hour.time_epoch * 1000, zone),
    temperatureC: number(hour.temp_c), chanceOfRainPct: number(hour.chance_of_rain), condition: bounded(hour.condition?.text, 80) }));
  const feelsLikeC = number(value.feelslike_c), humidityPct = number(value.humidity), uvIndex = number(value.uv);
  const chanceOfRainPct = forecast ? number(value.chance_of_rain) : null;
  const rainNext = nextHours.map(hour => hour.chanceOfRainPct).filter(item => item !== null);
  const sunrise = astroClock(day?.astro?.sunrise), sunset = astroClock(day?.astro?.sunset);
  const isDay = value.is_day === 1 ? true : value.is_day === 0 ? false : null;
  const parts = [(forecast ? 'Pronóstico para las ' + localClock(at, zone) : 'Ahora') + ': ' + Math.round(value.temp_c) + ' °C' +
    (feelsLikeC !== null ? ' (sensación ' + Math.round(feelsLikeC) + ' °C)' : '') + (value.condition?.text ? ', ' + bounded(value.condition.text, 80).toLowerCase() : '')];
  if (chanceOfRainPct !== null) parts.push('probabilidad de lluvia ' + chanceOfRainPct + ' %');
  else if (rainNext.length) parts.push('lluvia en las próximas horas: hasta ' + Math.max(...rainNext) + ' %');
  if (uvIndex !== null) parts.push('UV ' + uvIndex + ' (' + uvLevel(uvIndex) + ')');
  if (humidityPct !== null) parts.push('humedad ' + humidityPct + ' %');
  if (isDay !== null) parts.push(isDay ? 'de día' : 'de noche');
  if (sunset) parts.push('puesta de sol ' + sunset);
  return { location: bounded(body.location.name, 100), region: bounded(body.location.region, 100), timeZone: zone, type: forecast ? 'forecast' : 'observation',
    observedAt: forecast ? null : at, forecastFor: forecast ? at : null, targetAt, summary: parts.join('; ') + '.',
    temperatureC: value.temp_c, feelsLikeC, condition: bounded(value.condition?.text, 160), chanceOfRainPct, humidityPct, uvIndex, uvLevel: uvLevel(uvIndex),
    precipitationMm: number(value.precip_mm), windKph: number(value.wind_kph), isDay, sunrise, sunset, nextHours,
    warning: 'Información meteorológica orientativa; no acredita seguridad ni certeza del pronóstico.' };
}
export function sourceIdentity(properties) {
  const raw = properties?.datasource?.raw || {}, type = String(raw.osm_type || '').toLowerCase().slice(0, 1), id = String(raw.osm_id || '');
  return ['n', 'w', 'r'].includes(type) && /^\d+$/.test(id) ? 'osm:' + type + ':' + id : null;
}
// Published facilities only (OpenStreetMap tags normalised by Geoapify); absent means unknown.
const FACILITIES = { wheelchair: 'accesible en silla de ruedas', internet_access: 'internet/wifi', outdoor_seating: 'mesas al aire libre',
  toilets: 'baños', air_conditioning: 'aire acondicionado', takeaway: 'para llevar', dogs: 'admite perros', smoking: 'se permite fumar' };
function facilityList(value) {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(FACILITIES).filter(([key]) => value[key] === true).map(([, label]) => label);
}
// Minimum useful stay by category; the first matching prefix wins.
const STAYS = [['entertainment.museum', 60], ['entertainment.culture', 60], ['entertainment.cinema', 60], ['commercial.marketplace', 60],
  ['catering.restaurant', 45]];
export function minimumStay(categories) {
  const match = STAYS.find(([prefix]) => categories.some(value => value === prefix || value.startsWith(prefix + '.')));
  return match ? match[1] : 30;
}
// Conservative travel margin from the far edge of the person's approximate area: walking
// with detours up to 1.5 km, urban transport (waiting + ~15 km/h) beyond. Internal only.
export function travelAllowance(metres, accuracyM) {
  const reach = (metres + accuracyM) * 1.3;
  const minutes = reach <= 1500 * 1.3 ? Math.ceil(reach / 80) : 15 + Math.ceil(reach / 250);
  return Math.min(60, Math.max(10, minutes));
}
// Whether a visit at targetAt still fits: travel + minimum stay before the published close.
export function visitWindow(opening, { metres, accuracyM, categories, targetAt }) {
  const travelAllowanceMin = travelAllowance(metres, accuracyM), minStayMin = minimumStay(categories), need = travelAllowanceMin + minStayMin;
  const base = { travelAllowanceMin, minStayMin, basis: 'conservative_estimate_from_approximate_area' };
  if (opening.always) return { ...base, fit: 'ok', latestDeparture: null, summary: 'Abierto las 24 horas: cabe con holgura.' };
  if (opening.state === 'open' && Number.isFinite(opening.minutesUntilClose)) {
    const left = opening.minutesUntilClose;
    // Five extra minutes so the window does not expire while the evaluation finishes.
    if (left < need + 5) return { ...base, fit: 'too_late', latestDeparture: null, summary: 'Cierra a las ' + opening.closesAt + ': ya no da tiempo de llegar y aprovecharlo.' };
    const latestDeparture = targetAt + (left - need) * 60000;
    return left >= need + 30 ? { ...base, fit: 'ok', latestDeparture, summary: 'Cabe con holgura antes de que cierre a las ' + opening.closesAt + '.' }
      : { ...base, fit: 'tight', latestDeparture, summary: 'Justo: cierra a las ' + opening.closesAt + '; sólo para una visita breve.' };
  }
  if (opening.state === 'closed') {
    if (opening.opensAt && Number.isFinite(opening.minutesUntilCloseAfterOpen) &&
      opening.minutesUntilCloseAfterOpen - Math.max(opening.minutesUntilOpen, travelAllowanceMin) >= minStayMin)
      return { ...base, fit: 'opens_later', latestDeparture: null, summary: 'Cerrado ahora; abre a las ' + opening.opensAt + ': propónlo para esa hora.' };
    return { ...base, fit: 'closed', latestDeparture: null, summary: 'Cerrado y no da tiempo de visitarlo ese día.' };
  }
  return { ...base, fit: 'unknown', latestDeparture: null, summary: 'Horario desconocido: no se sabe si da tiempo; confirma antes de ir.' };
}
export function placeData(feature, { center, radiusM, targetAt, placeId, areaTimeZone = null }) {
  const p = feature?.properties, coord = feature?.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
  if (!p) return null;
  const latitude = p.lat ?? coord?.[1], longitude = p.lon ?? coord?.[0];
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !p.name || !p.place_id) return null;
  const categories = Array.isArray(p.categories) ? p.categories.filter(value => typeof value === 'string').slice(0, 6) : [];
  if (!categories.length || categories.every(value => value.startsWith('administrative'))) return null;
  const metres = distance(center, { latitude, longitude }); if (metres > radiusM) return null;
  // Search results usually omit the zone; a place within the 5 km search radius shares the evaluation's zone.
  const providerZone = typeof p.timezone?.name === 'string' ? p.timezone.name : null;
  const timeZone = providerZone || (typeof areaTimeZone === 'string' ? areaTimeZone : null);
  const hours = bounded(p.opening_hours ?? p.datasource?.raw?.opening_hours, 1200) || null;
  const opening = publishedOpening(hours, timeZone, targetAt);
  const visit = visitWindow(opening, { metres, accuracyM: center.accuracyM, categories, targetAt });
  return { placeId, name: bounded(p.name, 120), address: bounded(p.formatted || [p.street, p.housenumber, p.city].filter(Boolean).join(', '), 240),
    // The person's location is approximate: describe the relation to that area, never a precise personal distance.
    latitude, longitude, categories, areaUncertaintyM: center.accuracyM, proximity: metres <= center.accuracyM
      ? 'Dentro de la zona aproximada de la persona (incertidumbre ±' + center.accuracyM + ' m); distancia personal desconocida.'
      : 'A unos ' + Math.round(metres / 100) * 100 + ' m del centro de la zona aproximada (incertidumbre ±' + center.accuracyM + ' m); distancia personal desconocida.',
    timeZone, timeZoneSource: providerZone ? 'provider' : timeZone ? 'evaluation_area' : null, publishedHours: hours, opening, visit, website: publicUrl(p.website),
    facilities: facilityList(p.facilities), description: bounded(p.description ?? p.datasource?.raw?.description, 200) || null,
    sourceUrl: 'https://www.openstreetmap.org/?mlat=' + latitude + '&mlon=' + longitude,
    providerId: String(p.place_id), sourceIdentity: sourceIdentity(p), note: 'Validar sucursal/recinto; la ubicación de la persona es aproximada: sin distancia personal ni ruta; visit estima un traslado conservador que no debe mostrarse como minutos exactos. Horario publicado no acredita apertura efectiva.' };
}
// Tavily returns { results: [{ title, url, content, published_date }] }; same public shape as Brave.
export function tavilyData(body) {
  if (!Array.isArray(body?.results)) return null;
  return body.results.slice(0, 5).map(item => ({ title: bounded(item.title, 160), url: publicUrl(item.url), snippet: bounded(item.content, 700),
    publishedAt: typeof item.published_date === 'string' && Number.isFinite(Date.parse(item.published_date)) ? new Date(item.published_date).toISOString() : null }))
    .filter(item => item.url && item.title);
}
export function webData(body) {
  if (!Array.isArray(body?.web?.results)) return null;
  return body.web.results.slice(0, 5).map(item => ({ title: bounded(item.title, 160), url: publicUrl(item.url), snippet: bounded(item.description, 700),
    publishedAt: typeof item.page_age === 'string' && Number.isFinite(Date.parse(item.page_age)) ? new Date(item.page_age).toISOString() : null }))
    .filter(item => item.url && item.title);
}
