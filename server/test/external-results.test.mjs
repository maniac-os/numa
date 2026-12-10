// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedOpening } from '../src/external/place-hours.mjs';
import { weatherData, placeData, webData, safePublicQuery, publicUrl, locationFor, travelAllowance, minimumStay } from '../src/external/results.mjs';
import { validExternalArguments } from '@maniac-os/numa-core/recommendation/ExternalContext.ts';
const at = text => Date.parse(text), now = at('2026-11-06T04:00:00Z');
test('published schedules use the establishment zone, weekday, overnight and explicit dated exceptions', () => {
  const state = (hours, date, zone = 'America/Mexico_City') => publishedOpening(hours, zone, at(date)).state;
  assert.equal(state('Tu-Su 09:00-18:00; Mo off', '2026-11-02T18:00:00Z'), 'closed');
  assert.equal(state('Tu-Su 09:00-18:00', '2026-11-03T18:00:00Z'), 'open');
  assert.equal(state('Fr 22:00-02:00', '2026-11-07T07:00:00Z'), 'open');
  assert.equal(state('Fr 22:00-02:00', '2026-11-07T08:00:00Z'), 'closed');
  assert.equal(state('Mo-Su 09:00-18:00; 2026-11-03 off', '2026-11-03T18:00:00Z'), 'closed');
  assert.equal(state('Mo-Su 09:00-18:00', '2026-11-03T17:30:00Z', 'Asia/Tokyo'), 'closed');
  assert.equal(state('Mo-Fr 09:00-18:00; We 09:00-12:00', '2026-11-04T20:00:00Z'), 'closed');
  assert.equal(state('24/7', '2026-11-03T18:00:00Z', 'invented/zone'), 'unknown');
  assert.equal(state('Mo-Su 09:00-18:00; PH off', '2026-11-03T18:00:00Z'), 'unknown');
  assert.equal(state('', '2026-11-03T18:00:00Z'), 'unknown');
});
test('weather separates observation/forecast, rejects old/missing fields and does not guess outside hourly coverage', () => {
  const body = { location: { name: 'Fixture', tz_id: 'America/Mexico_City' }, current: { last_updated_epoch: now / 1000 - 60, temp_c: 20, condition: { text: 'Fixture' } },
    forecast: { forecastday: [{ hour: [{ time_epoch: (now + 3600000) / 1000, temp_c: 18, condition: { text: 'Fixture forecast' } }] }] } };
  assert.equal(weatherData(body, { targetAt: now, now, forecast: false }).type, 'observation');
  const forecast = weatherData(body, { targetAt: now + 3700000, now, forecast: true });
  assert.equal(forecast.observedAt, null); assert.equal(forecast.forecastFor, now + 3600000);
  assert.equal(weatherData(body, { targetAt: now + 9000000, now, forecast: true }), null);
  body.current.last_updated_epoch -= 3600; assert.equal(weatherData(body, { targetAt: now, now, forecast: false }), null);
});
test('places retain identity, actual coordinates, geographic distance and unknown schedule; reject city/far-away matches', () => {
  const options = { center: { latitude: 19.43, longitude: -99.13, accuracyM: 1200 }, radiusM: 1000, targetAt: now, placeId: 'external:search:0' };
  const feature = { properties: { name: 'Fixture Cafe', place_id: 'provider-fixture', lat: 19.431, lon: -99.13, categories: ['catering.cafe'], formatted: 'Fixture address' } };
  const value = placeData(feature, options); assert.equal(value.opening.state, 'unknown'); assert.equal(value.placeId, 'external:search:0');
  assert.equal(value.areaUncertaintyM, 1200); assert.equal(value.straightLineDistanceM, undefined, 'no precise personal distance from an approximate location');
  assert.match(value.proximity, /Dentro de la zona aproximada.*±1200 m.*distancia personal desconocida/);
  const far = placeData({ properties: { ...feature.properties, lat: 19.4425 } }, { ...options, radiusM: 3000, center: { ...options.center, accuracyM: 500 } });
  assert.match(far.proximity, /^A unos 1400 m del centro de la zona aproximada \(incertidumbre ±500 m\)/);
  assert.equal(placeData({ properties: { ...feature.properties, categories: ['administrative.city'] } }, options), null);
  assert.equal(placeData({ properties: { ...feature.properties, lat: 20 } }, options), null);
});
test('queries and URLs reject direct secrets/obvious personal data without opening arbitrary hosts', () => {
  assert(safePublicQuery('Museo Frida Kahlo horarios martes CDMX'));
  for (const query of ['Mi nombre es Ana', 'tengo diabetes', 'token=secret', 'mail@private.test', '19.503221,-99.13421']) assert(!safePublicQuery(query));
  for (const url of ['http://official.test', 'https://localhost/x', 'https://10.0.0.1/x', 'https://a:b@official.test/', 'https://official.test/?apiKey=secret']) assert.equal(publicUrl(url), '');
  assert.equal(webData({ web: { results: [{ title: 'Fixture', url: 'https://official.test', description: '<b>Datos</b>', page_age: '2026-11-01' }] } })[0].snippet, 'Datos');
});
test('locations must come from fresh authorized approximate evidence; model cannot provide arbitrary coordinates', () => {
  const input = { evidence: [{ id: 'location:1', kind: 'observation', origin: 'emulator', observedAt: now - 1000, validUntil: now + 30000,
    text: JSON.stringify({ kind: 'approximate_location', latitude: 19.5032, longitude: -99.1589, accuracyM: 7 }) }] };
  assert.equal(locationFor(input, 'location:1', now).latitude, 19.5);
  assert.equal(locationFor(input, 'location:invented', now), null);
  assert.equal(locationFor(input, 'location:1', now + 30000), null);
  assert(validExternalArguments('weather_current', { locationEvidenceId: 'location:1', targetAt: 0 }));
  assert(!validExternalArguments('weather_current', { locationEvidenceId: 'location:1', targetAt: 0, latitude: 19 }));
  assert(!validExternalArguments('place_details', { placeId: 'raw-provider-id', targetAt: 0 }));
  assert(!validExternalArguments('places_search', { locationEvidenceId: 'location:1', targetAt: 0, category: 'catering.cafe', name: '', limit: 11, radiusM: 99999 }));
});

test('weather is readable: summary with feels-like, rain chance, UV, humidity, day/night, sunset and next hours', () => {
  const now = Date.UTC(2026, 10, 6, 19, 30), hour = (offset, rain) => ({ time_epoch: Math.floor((now + offset * 3600000) / 1000), temp_c: 22 - offset,
    chance_of_rain: rain, condition: { text: 'Parcialmente nublado' }, feelslike_c: 21, humidity: 40, uv: 7, is_day: 1 });
  const body = { location: { name: 'Mexico City', region: 'Distrito Federal', tz_id: 'America/Mexico_City' },
    current: { last_updated_epoch: Math.floor(now / 1000) - 300, temp_c: 22.4, feelslike_c: 21.2, humidity: 40, uv: 7, is_day: 1, precip_mm: 0, wind_kph: 9, condition: { text: 'Soleado' } },
    forecast: { forecastday: [{ astro: { sunrise: '06:42 AM', sunset: '05:54 PM' }, hour: [hour(0, 0), hour(1, 10), hour(2, 40), hour(3, 70)] }] } };
  const value = weatherData(body, { targetAt: now, now, forecast: false });
  assert.equal(value.feelsLikeC, 21.2); assert.equal(value.uvLevel, 'alto'); assert.equal(value.sunset, '17:54'); assert.equal(value.isDay, true);
  assert.deepEqual(value.nextHours.map(item => item.chanceOfRainPct), [10, 40, 70]);
  assert.match(value.summary, /^Ahora: 22 °C \(sensación 21 °C\), soleado; lluvia en las próximas horas: hasta 70 %; UV 7 \(alto\); humedad 40 %; de día; puesta de sol 17:54\.$/);
  const forecast = weatherData(body, { targetAt: now + 2 * 3600000 + 60000, now, forecast: true });
  assert.equal(forecast.chanceOfRainPct, 40); assert.match(forecast.summary, /^Pronóstico para las \d{2}:\d{2}: 20 °C.*probabilidad de lluvia 40 %/);
});

test('published hours tell until when a place is open or when it opens; facilities only when published', () => {
  const at = (h, m) => Date.UTC(2026, 10, 6, h + 6, m);
  const open = publishedOpening('Mo-Su 10:00-18:00', 'America/Mexico_City', at(13, 0));
  assert.deepEqual([open.state, open.closesAt, open.todayHours], ['open', '18:00', '10:00–18:00']); assert.match(open.summary, /cierra a las 18:00/);
  const early = publishedOpening('Mo-Su 10:00-14:00,16:00-20:00', 'America/Mexico_City', at(15, 0));
  assert.deepEqual([early.state, early.opensAt], ['closed', '16:00']); assert.match(early.summary, /abre a las 16:00/);
  assert.match(publishedOpening('Mo-Su 10:00-14:00', 'America/Mexico_City', at(21, 0)).summary, /no vuelve a abrir ese día/);
  assert.match(publishedOpening('', 'America/Mexico_City', at(12, 0)).summary, /confirma antes de ir/);
  const place = placeData({ properties: { name: 'Librería', place_id: 'p', lat: 19.431, lon: -99.13, categories: ['commercial.books'],
    facilities: { wheelchair: true, internet_access: false, outdoor_seating: true }, description: 'Librería de viejo' } },
    { center: { latitude: 19.43, longitude: -99.13, accuracyM: 1200 }, radiusM: 1000, targetAt: at(12, 0), placeId: 'external:x:0' });
  assert.deepEqual(place.facilities, ['accesible en silla de ruedas', 'mesas al aire libre']); assert.equal(place.description, 'Librería de viejo');
});

test('a visit fits only with a conservative travel margin plus a minimum stay before the published close', () => {
  const at = (h, m) => Date.UTC(2026, 10, 6, h + 6, m);
  const place = (hours, targetAt, categories = ['catering.cafe']) => placeData({ properties: { name: 'Lugar', place_id: 'p', lat: 19.431, lon: -99.13, categories,
    opening_hours: hours, timezone: { name: 'America/Mexico_City' } } }, { center: { latitude: 19.43, longitude: -99.13, accuracyM: 1200 }, radiusM: 1000, targetAt, placeId: 'external:x:0' });
  // ~111 m from the centre + 1200 m uncertainty, walking with detours: 22 min; a cafe needs 30 more.
  const roomy = place('Mo-Su 10:00-18:00', at(15, 0));
  assert.deepEqual([roomy.opening.minutesUntilClose, roomy.visit.travelAllowanceMin, roomy.visit.minStayMin, roomy.visit.fit], [180, 22, 30, 'ok']);
  assert.equal(roomy.visit.latestDeparture, at(15, 0) + (180 - 52) * 60000);
  const tight = place('Mo-Su 10:00-18:00', at(16, 45));
  assert.equal(tight.visit.fit, 'tight'); assert.match(tight.visit.summary, /cierra a las 18:00/);
  assert.equal(place('Mo-Su 10:00-18:00', at(17, 15)).visit.fit, 'too_late');
  assert.equal(place('Mo-Su 10:00-18:00', at(16, 45), ['entertainment.museum']).visit.fit, 'too_late', 'a museum needs a longer stay');
  const later = place('Mo-Su 10:00-14:00,16:00-20:00', at(15, 0));
  assert.deepEqual([later.opening.minutesUntilOpen, later.visit.fit, later.visit.latestDeparture], [60, 'opens_later', null]);
  assert.equal(place('Mo-Su 10:00-14:00', at(21, 0)).visit.fit, 'closed');
  assert.equal(place('24/7', at(23, 0)).visit.fit, 'ok');
  assert.equal(place(undefined, at(12, 0)).visit.fit, 'unknown');
  assert.equal(publishedOpening('Fr 22:00-02:00', 'America/Mexico_City', Date.parse('2026-11-07T07:00:00Z')).minutesUntilClose, 60, 'overnight close');
  assert.equal(publishedOpening('Fr 22:00-02:00', 'America/Mexico_City', Date.parse('2026-11-07T05:00:00Z')).minutesUntilClose, 180, 'closes after midnight');
  assert.deepEqual([travelAllowance(3000, 1200), travelAllowance(10000, 1200), travelAllowance(0, 100)], [37, 60, 10]);
  // Search results usually omit the zone: the evaluation's zone applies within the search radius.
  const searched = placeData({ properties: { name: 'Museo', place_id: 'm', lat: 19.431, lon: -99.13, categories: ['entertainment.museum'], opening_hours: 'Tu-Su 10:00-18:00' } },
    { center: { latitude: 19.43, longitude: -99.13, accuracyM: 1200 }, radiusM: 1000, targetAt: at(17, 30), placeId: 'external:x:1', areaTimeZone: 'America/Mexico_City' });
  assert.deepEqual([searched.timeZoneSource, searched.opening.state, searched.visit.fit], ['evaluation_area', 'open', 'too_late']);
  assert.equal(roomy.timeZoneSource, 'provider');
  assert.deepEqual([minimumStay(['entertainment.culture.gallery']), minimumStay(['catering.restaurant']), minimumStay(['leisure.park'])], [60, 45, 30]);
});

test('searches accept up to three categories and web recency, nothing else', () => {
  const base = { locationEvidenceId: 'location:1', targetAt: 0, name: '', radiusM: 1500, limit: 10 };
  assert(validExternalArguments('places_search', { ...base, category: 'commercial.books,entertainment.culture.gallery,education.library' }));
  assert(!validExternalArguments('places_search', { ...base, category: 'a.b,c.d,e.f,g.h' }), 'four categories');
  assert(!validExternalArguments('places_search', { ...base, category: 'cafés y museos' }));
  assert(validExternalArguments('web_search', { query: 'site:cartelera.cdmx.gob.mx gratis hoy', recency: 'day' }));
  assert(validExternalArguments('web_search', { query: 'exposiciones gratuitas Centro Histórico' }), 'recency is optional');
  assert(!validExternalArguments('web_search', { query: 'x', recency: 'year' }));
});
