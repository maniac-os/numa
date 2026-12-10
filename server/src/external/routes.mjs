// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Keep only feasibility data. Never return the route geometry, instructions or API URL.
export function routeData(body, { points, mode, targetAt, accuracyM = 0 }) {
  const route = body?.results?.[0] || body?.features?.[0]?.properties;
  if (!route || !Array.isArray(route.legs) || route.legs.length !== points.length - 1 ||
    !Number.isFinite(route.distance) || route.distance < 0 || route.distance >= 500000) return null;
  const legs = route.legs.map((leg, index) => {
    if (!Number.isFinite(leg.time) || leg.time < 0 || leg.time > 86400 || !Number.isFinite(leg.distance) || leg.distance < 0) return null;
    const approximateOrigin = points[index].id.startsWith('location:');
    const durationMin = Math.ceil(leg.time / 60);
    const uncertaintyMin = approximateOrigin ? Math.ceil(accuracyM / 80) : 0;
    return { from: points[index].id, to: points[index + 1].id, mode, distanceM: Math.ceil(leg.distance), durationMin,
      allowanceMin: Math.ceil((durationMin * 1.25 + 10 + uncertaintyMin) / 5) * 5,
      approximateOrigin, targetAt, basis: 'estimated_route_with_margin_not_live_traffic' };
  });
  return legs.every(Boolean) ? legs : null;
}
