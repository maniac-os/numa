// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { dayAt, dayKey, dayDateOffset, flexibleDayReplacement, protectedDayActivities } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
import { minimumStay, travelAllowance, locationAnchor } from '../external/results.mjs';
import { publishedOpening } from '../external/place-hours.mjs';
import { requireValue as check } from '../memory/conversation-policy.mjs';

export function sameDayPlace(a, b) {
  return !!a && !!b && a.name === b.name && Math.abs(a.latitude - b.latitude) < 0.0001 && Math.abs(a.longitude - b.longitude) < 0.0001;
}
export function routeReceipts(messages, input, now) {
  const result = [];
  for (const message of messages || []) {
    if (message.role !== 'tool') continue;
    try {
      const receipt = JSON.parse(message.content);
      const ref = receipt.references?.find(ref => ref.kind === 'route' && ref.validUntil > now &&
        input.externalEvidence?.some(known => known.id === ref.id && known.callId === receipt.callId));
      const data = JSON.parse(receipt.content).data;
      if (receipt.status === 'available' && ref && Array.isArray(data)) result.push(...data.map(leg => ({ ...leg, evidenceId: ref.id, checkedAt: receipt.fetchedAt })));
    } catch { /* Other tools are not routes. */ }
  }
  return result;
}
// Whether a web search of this evaluation asked about the place: its query shares a word of the name
// (a distinctive one when the name has any).
const GENERIC = new Set(['cafe', 'cafeteria', 'restaurante', 'museo', 'parque', 'plaza', 'centro', 'casa', 'bar', 'tienda', 'mercado', 'jardin', 'biblioteca', 'galeria', 'teatro', 'cine', 'del', 'los', 'las', 'the', 'and', 'prueba']);
const words = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 3);
export function webSearchedPlace(messages, name) {
  const all = words(name), wanted = all.some(word => !GENERIC.has(word)) ? all.filter(word => !GENERIC.has(word)) : all;
  return (messages || []).some(message => message.role === 'assistant' && (message.tool_calls || []).some(call => {
    if (call.function?.name !== 'web_search') return false;
    try { const query = words(JSON.parse(call.function.arguments).query); return wanted.some(word => query.includes(word)); } catch { return false; }
  }));
}
function wholeVisitOpening(place, startAt, endAt) {
  const opening = publishedOpening(place.publishedHours, place.timeZone, startAt);
  return opening.state === 'open' && (!Number.isFinite(opening.minutesUntilClose) || endAt <= startAt + opening.minutesUntilClose * 60000);
}

// This validates the assembled itinerary, including unchanged neighbors. Provenance is
// checked by ExternalRuntime before these receipts reach the decision validator.
// webAvailable: web_search can still be requested in this step. A visit whose map entry publishes no
// hours then needs that search first; once searched, or without the tool, it is kept as unconfirmed.
// estimateRoutes (last chance only): a missing route_estimate gets the same conservative estimate the
// place search already computes (distance + area uncertainty, slow walking) instead of losing the plan.
function metresBetween(a, b) {
  const rad = v => v * Math.PI / 180, dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2));
}
export function validateDayFeasibility(activities, input, places, messages, targetDate, now, webAvailable = false, estimateRoutes = false) {
  const livePlaces = [...places].filter(([id]) => input.externalEvidence?.some(ref => ref.id === id && ref.kind === 'place' && ref.validUntil > now));
  const routes = routeReceipts(messages, input, now);
  const match = activity => livePlaces.find(([, raw]) => sameDayPlace(activity.place, raw));
  const rawForId = id => places.get(id);
  const freshOrigins = input.evidence.filter(item => item.id.startsWith('location:') && item.validUntil > now && locationAnchor(input, now) - item.observedAt <= 300000);
  const currentDate = dayKey(now, input.dayPlan.plan.timeZone);
  const task = input.dayPlan, endOfDay = dayAt(dayDateOffset(targetDate, 1), task.plan.timeZone);
  const protectedIds = new Set(protectedDayActivities(task).map(item => item.id));
  const targetIndex = task.plan.activities.findIndex(item => item.id === task.activityId);
  const anchors = input.evidence.filter(item => item.kind === 'commitment' && item.validUntil > now).flatMap(item => {
    try {
      const value = JSON.parse(item.text);
      return Number.isSafeInteger(value.dueAt) && !task.plan.activities.some(activity => activity.startAt === value.dueAt && activity.title === value.title) ? [value.dueAt] : [];
    } catch { return []; }
  });
  // A dated event (fixedTime) is never retimed by the server.
  const canMove = activity => !activity.fixedTime && (['generate','regenerate'].includes(task.operation) || task.operation === 'remaining' && !protectedIds.has(activity.id) ||
    flexibleDayReplacement(task) && task.plan.activities.findIndex(item => item.id === activity.id) >= targetIndex);
  const rounded = value => Math.ceil(value / 900000) * 900000;
  let lastPlace = null, previous = null;
  const problems = [], failed = new Set(), webPending = [], visitIds = [];
  let routeMissing = false;
  const clock = at => new Intl.DateTimeFormat('es-MX', { timeZone: input.dayPlan.plan.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  const result = activities.map((activity, index) => {
    const proposed = activity;
    const problem = text => { problems.push(text); failed.add(index); };
    // A scheduled past activity does not prove the person visited that place.
    // Likewise a new idea whose start passed while deciding is placed forward below.
    if (activity.startAt <= now && !canMove(activity)) return activity;
    // One itinerary, one date: a new idea for another day is not silently moved across midnight.
    if (canMove(activity) && dayKey(activity.startAt, task.plan.timeZone) !== targetDate && activity.startAt > now) {
      problem('Actividad ' + (index + 1) + ': está fuera de la fecha elegida (' + targetDate + '); todas las actividades van en esa fecha.'); return activity;
    }
    const duration = activity.endAt - activity.startAt;
    const base = previous?.endAt || (targetDate === currentDate ? now + 15 * 60000 : dayAt(targetDate, task.plan.timeZone));
    if (!activity.place) {
      if (canMove(activity) && activity.startAt < base) {
        const startAt = rounded(base); activity = { ...activity, startAt, endAt: startAt + duration };
      }
      if (anchors.some(at => activity.startAt <= at && activity.endAt > at && !(proposed.startAt <= at && proposed.endAt > at))) problem('Un ajuste cruza un compromiso con hora conocida; no asumas su duración ni disponibilidad posterior.');
      previous = activity; return activity;
    }
    const found = match(activity), raw = found?.[1];
    const label = 'Actividad ' + (index + 1) + ': ';
    if (!raw && protectedIds.has(activity.id)) {
      // A kept neighbor the new search did not return again keeps the checks made when it was planned.
      // Its stored place gives a conservative travel estimate; if it has to move, its opening is unconfirmed.
      const place = activity.place;
      const allowanceMin = lastPlace ? (sameDayPlace(lastPlace.raw, place) ? 0 : Math.ceil(travelAllowance(metresBetween(lastPlace.raw, place), 0) / 5) * 5)
        : activity.travel?.allowanceMin ?? 30;
      let kept = activity;
      if (canMove(activity)) { const startAt = Math.max(activity.startAt, rounded(base + allowanceMin * 60000)); kept = { ...activity, startAt, endAt: startAt + duration }; }
      // Only a new activity right before it can make the kept one unreachable: name that one (the last chance
      // drops it). A conflict between activities the person already had is not the proposal's to fix.
      const previousIndex = previous ? activities.findIndex(item => item.id === previous.id) : -1;
      const previousNew = previousIndex >= 0 && !protectedIds.has(previous.id) && !task.plan.activities.some(old => old.id === previous.id);
      if (previousNew && kept.startAt < base + allowanceMin * 60000) {
        problems.push(label + 'no cabe el traslado con margen hasta esta actividad que se conserva; acorta o mueve la nueva, o elige otra más cercana.');
        failed.add(estimateRoutes ? previousIndex : index);
      }
      if (anchors.some(at => kept.startAt <= at && kept.endAt > at && !(proposed.startAt <= at && proposed.endAt > at))) problem(label + 'el ajuste cruza un compromiso con hora conocida; conserva esa obligación.');
      const travel = { from: lastPlace?.activity.id || 'approximate_area', mode: lastPlace?.mode || activity.travel?.mode || 'walk', minutes: allowanceMin, allowanceMin,
        approximateOrigin: true, checkedAt: now };
      lastPlace = { raw: place, activity: kept, mode: travel.mode, stored: true }; previous = kept;
      return { ...kept, travel, ...(kept.startAt !== activity.startAt ? { opening: 'unknown', checkedAt: 0, openingHours: undefined } : {}) };
    }
    if (!raw) { problem(label + 'falta lugar vigente verificado.'); previous = activity; return activity; }
    visitIds.push(found[0]);
    const minStayMin = raw.visit?.minStayMin || minimumStay(raw.categories || []);
    // A movable visit below the published minimum is lengthened to it; never shortened.
    if (canMove(activity) && activity.endAt - activity.startAt < minStayMin * 60000) activity = { ...activity, endAt: activity.startAt + minStayMin * 60000 };
    const stay = activity.endAt - activity.startAt;
    if (stay < minStayMin * 60000) problem(label + 'visita demasiado corta: mínimo ' + minStayMin + ' minutos, y más si lo merece.');
    let travel = null;
    if (lastPlace && sameDayPlace(lastPlace.raw, raw)) {
      travel = { from: lastPlace.activity.id, mode: lastPlace.mode || 'walk', minutes: 0, allowanceMin: 0, approximateOrigin: false, checkedAt: now };
    } else {
      const leg = routes.find(leg => sameDayPlace(rawForId(leg.to), raw) && (lastPlace ? sameDayPlace(rawForId(leg.from), lastPlace.raw) : freshOrigins.some(origin => origin.id === leg.from)));
      const validLeg = leg && Number.isFinite(leg.durationMin) && leg.durationMin >= 0 && Number.isInteger(leg.allowanceMin) && leg.allowanceMin >= Math.ceil((leg.durationMin * 1.25 + 10) / 5) * 5;
      // Leaving a kept neighbor that has no receipt in this pass, no route can name it: estimate.
      if (!validLeg && (estimateRoutes || lastPlace?.stored)) {
        const estimate = lastPlace ? travelAllowance(metresBetween(lastPlace.raw, raw), 0) : raw.visit?.travelAllowanceMin || 60;
        const allowanceMin = Math.ceil(estimate / 5) * 5;
        travel = { from: lastPlace?.activity.id || 'approximate_area', mode: 'walk', minutes: allowanceMin, allowanceMin, approximateOrigin: true, checkedAt: now };
      } else if (!validLeg) {
        problem(label + 'falta comprobar el traslado ' + (lastPlace ? 'entre actividades' : 'desde la zona inicial') + ' con route_estimate.'); routeMissing = true;
        lastPlace = { raw, activity }; previous = activity; return activity;
      } else travel = { from: lastPlace?.activity.id || 'approximate_area', mode: leg.mode, minutes: leg.durationMin,
        allowanceMin: leg.allowanceMin, approximateOrigin: !lastPlace, checkedAt: leg.checkedAt };
    }
    const earliest = base;
    const unknownHours = publishedOpening(raw.publishedHours, raw.timeZone, activity.startAt).state === 'unknown';
    // Last chance: this activity keeps its time because the previous one is dropped instead.
    let keepsTime = false;
    if (canMove(activity)) {
      // Only place already-chosen, full-duration activities. No routing optimisation,
      // new venue, shortened stay or mutation of fixed neighboring appointments.
      let startAt = Math.max(activity.startAt, rounded(earliest + travel.allowanceMin * 60000));
      // Unknown hours cannot be fixed by moving: keep the travel-safe start and report only that.
      while (!unknownHours && startAt + stay <= endOfDay && !wholeVisitOpening(raw, startAt, startAt + stay)) startAt += 900000;
      // A small adjustment is fine; a large one would distort the plan (an event keeps its time). While a
      // correction is possible, ask the model to make room instead; only the last chance moves freely.
      // How much time the model itself failed to leave after the previous activity it proposed (not the cascade
      // of small adjustments before it).
      const prior = index > 0 ? activities[index - 1] : null;
      const tooFar = !!prior && prior.endAt + travel.allowanceMin * 60000 - proposed.startAt > 3600000;
      const previousIndex = previous ? activities.findIndex(item => item.id === previous.id) : -1;
      if (tooFar && !estimateRoutes) problem(label + 'el traslado no cabe a la hora propuesta (inicio mínimo ' + clock(startAt) + '): deja más tiempo antes, acortando o quitando la actividad anterior, en lugar de mover ésta; un evento conserva su hora.');
      else if (tooFar && previousIndex >= 0 && !protectedIds.has(previous.id) && !task.plan.activities.some(old => old.id === previous.id)) {
        // Last chance: keep the chosen time and drop the new activity that leaves no room before it.
        problems.push('Actividad ' + (previousIndex + 1) + ': no deja tiempo para llegar a la siguiente.'); failed.add(previousIndex); keepsTime = true;
      } else if (startAt + stay <= endOfDay) activity = { ...activity, startAt, endAt: startAt + stay };
    }
    const unconfirmed = unknownHours && (!webAvailable || webSearchedPlace(messages, raw.name));
    if (unknownHours && !unconfirmed) {
      webPending.push(raw.name);
      problem(label + '«' + raw.name + '» no publica horario en el mapa: busca su horario con web_search (por ejemplo «horario ' + raw.name + '» y la ciudad) antes de proponerlo.');
    } else if (!unknownHours && !wholeVisitOpening(raw, activity.startAt, activity.endAt)) problem(label +
      'el horario publicado no cubre toda la visita; cambia intervalo/lugar, o elige una actividad sin esa dependencia.');
    if (anchors.some(at => activity.startAt <= at && activity.endAt > at && !(proposed.startAt <= at && proposed.endAt > at))) problem(label + 'el ajuste cruza un compromiso con hora conocida; conserva esa obligación.');
    const previousNew = previous ? activities.findIndex(item => item.id === previous.id) : -1;
    if (activity.fixedTime && estimateRoutes && activity.startAt < earliest + travel.allowanceMin * 60000 && previousNew >= 0 &&
      !protectedIds.has(previous.id) && !task.plan.activities.some(old => old.id === previous.id)) {
      // Last chance: the event keeps its time and the new activity before it that leaves no room is dropped.
      problems.push('Actividad ' + (previousNew + 1) + ': no deja tiempo para llegar al evento.'); failed.add(previousNew); keepsTime = true;
    }
    // A kept activity that cannot move is never the proposal's fault: blame the new activity right before
    // it (the last chance drops that one), and nothing when there is none (the conflict was already there).
    const kept = protectedIds.has(activity.id) && !canMove(activity);
    const newBefore = previousNew >= 0 && !protectedIds.has(previous.id) && !task.plan.activities.some(old => old.id === previous.id);
    if (!keepsTime && activity.startAt < earliest + travel.allowanceMin * 60000 && (!kept || newBefore)) {
      problems.push(label + (activity.fixedTime ? 'es un evento con hora fija y no cabe su traslado; quita o acorta lo anterior. ' : '') + (kept ? 'no cabe el traslado con margen hasta esta actividad que se conserva; acorta o mueve la nueva, o elige otra más cercana. ' : '') + 'no cabe el traslado con margen; inicio mínimo ' +
        new Intl.DateTimeFormat('es-MX', { timeZone: input.dayPlan.plan.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(earliest + travel.allowanceMin * 60000) + ' en esa fecha.');
      failed.add(kept && estimateRoutes ? previousNew : index);
    }
    lastPlace = { raw, activity, mode: travel.mode }; previous = activity;
    // Do not rewrite the content/minimum of protected neighbors; refreshed checks are metadata.
    // Unconfirmed: the app tells the person that the opening could not be checked.
    return { ...activity, opening: unconfirmed ? 'unknown' : 'open', checkedAt: unconfirmed ? 0 : now, travel,
      openingHours: publishedOpening(raw.publishedHours, raw.timeZone, activity.startAt).todayHours || activity.openingHours,
      ...(input.dayPlan.plan.activities.some(old => old.id === activity.id) ? {} : { minStayMin }) };
  });
  try {
    check(!problems.length, problems.join(' ') + (routeMissing ? ' Antes de decidir llama UNA vez a route_estimate con locationEvidenceId y los placeIds de TODAS las visitas en su orden: ' + JSON.stringify(visitIds) + '.' : '') + ' Las actividades no señaladas son válidas: consérvalas. Conserva también las visitas señaladas sólo por falta de horario una vez que lo busques en la web; cambia las cerradas o imposibles por otro lugar o por una actividad personal completa, sin bajar del mínimo de activityTarget; si no cabe todo con sus traslados, quita una actividad antes que mover un evento de hora fija. Revisa los intervalos con timeOptions.', 502);
  } catch (error) { error.dayFailed = [...failed]; error.dayWebPending = webPending; throw error; }
  return result;
}
