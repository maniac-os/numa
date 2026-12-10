// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export const EXTERNAL_RESULT_VERSION: string = 'external-result/1';
// The device and provider server have separate clocks. Match the request tolerance,
// while keeping expiry and maximum retention strict.
export const EXTERNAL_CLOCK_TOLERANCE_MS: number = 300000;
export interface ExternalReference {
  id: string; callId: string; provider: string; kind: string; url: string;
  attribution: string; attributionUrl: string; fetchedAt: number; validUntil: number;
  targetAt: number; retention: string;
}
export interface ExternalResult {
  version: string; callId: string; status: string; provider: string;
  fetchedAt: number; validUntil: number; references: ExternalReference[]; content: string;
}
export interface ExternalArguments { locationEvidenceId?: string; targetAt?: number; category?: string; name?: string; radiusM?: number; limit?: number; placeId?: string; query?: string; recency?: string; placeIds?: string[]; mode?: string; }
export function externalTool(name: string): boolean { return ['weather_current', 'places_search', 'place_details', 'web_search', 'route_estimate'].includes(name); }
export function validExternalArguments(name: string, args: ExternalArguments): boolean {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
  const allowed: string[] = name === 'weather_current' ? ['locationEvidenceId', 'targetAt'] : name === 'places_search' ?
    ['locationEvidenceId', 'targetAt', 'category', 'name', 'radiusM', 'limit'] : name === 'place_details' ? ['placeId', 'targetAt'] : name === 'route_estimate' ? ['locationEvidenceId', 'placeIds', 'mode', 'targetAt'] : ['query', 'recency'];
  if (!Object.keys(args).every(key => allowed.includes(key))) return false;
  if (name === 'web_search') return typeof args.query === 'string' && !!args.query.trim() && args.query.length <= 300 &&
    (args.recency === undefined || ['any', 'day', 'week', 'month'].includes(args.recency));
  if (!Number.isSafeInteger(args.targetAt) || args.targetAt! < 0) return false;
  if (name === 'route_estimate') return typeof args.locationEvidenceId === 'string' && (args.locationEvidenceId === '' || args.locationEvidenceId.startsWith('location:') && args.locationEvidenceId.length <= 200) &&
    ['walk', 'drive', 'bicycle', 'transit'].includes(args.mode || '') && Array.isArray(args.placeIds) &&
    args.placeIds.length >= (args.locationEvidenceId ? 1 : 2) && args.placeIds.length <= (args.locationEvidenceId ? 4 : 5) &&
    args.placeIds.every(id => typeof id === 'string' && /^external:[a-zA-Z0-9_-]{1,80}:\d+$/.test(id)) && new Set(args.placeIds).size === args.placeIds.length;
  if (name === 'place_details') return typeof args.placeId === 'string' && /^external:[a-zA-Z0-9_-]{1,80}:\d+$/.test(args.placeId);
  if (typeof args.locationEvidenceId !== 'string' || !args.locationEvidenceId.startsWith('location:') || args.locationEvidenceId.length > 200) return false;
  if (name === 'weather_current') return true;
  return name === 'places_search' && typeof args.category === 'string' && /^[a-z_]+(?:\.[a-z_]+){0,5}(?:,[a-z_]+(?:\.[a-z_]+){0,5}){0,2}$/.test(args.category) && args.category.length <= 160 &&
    typeof args.name === 'string' && args.name.length <= 80 && Number.isInteger(args.radiusM) && args.radiusM! >= 100 &&
    // Discovery stays within 5 km; locating a named venue (e.g. from a web event) may reach 20 km.
    args.radiusM! <= (args.name.trim() ? 20000 : 5000) &&
    Number.isInteger(args.limit) && args.limit! >= 1 && args.limit! <= 10;
}
export function validExternalReference(value: ExternalReference, now: number): boolean {
  return !!value && typeof value.callId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value.callId) &&
    typeof value.id === 'string' && new RegExp('^external:' + value.callId + ':\\d+$').test(value.id) &&
    ['weatherapi', 'geoapify', 'brave', 'tavily'].includes(value.provider) && ['weather', 'place', 'web', 'route'].includes(value.kind) &&
    typeof value.url === 'string' && value.url.startsWith('https://') && value.url.length <= 1000 &&
    typeof value.attribution === 'string' && !!value.attribution && value.attribution.length <= 160 &&
    typeof value.attributionUrl === 'string' && value.attributionUrl.startsWith('https://') && value.attributionUrl.length <= 1000 &&
    Number.isSafeInteger(value.fetchedAt) && value.fetchedAt > 0 && value.fetchedAt <= now + EXTERNAL_CLOCK_TOLERANCE_MS &&
    Number.isSafeInteger(value.validUntil) && value.validUntil > now && value.validUntil <= value.fetchedAt + 86400000 &&
    Number.isSafeInteger(value.targetAt) && value.targetAt > 0 && ['transient_evaluation', 'context_cache'].includes(value.retention);
}
export function validExternalResult(value: ExternalResult, callId: string, now: number): boolean {
  if (!value || value.version !== EXTERNAL_RESULT_VERSION || value.callId !== callId || typeof value.status !== 'string' ||
    !Array.isArray(value.references) || value.references.length > 10 || typeof value.content !== 'string' || value.content.length > 24000) return false;
  if (value.status === 'available') return value.references.length > 0 && value.references.every(ref => ref.callId === callId && validExternalReference(ref, now));
  return ['empty', 'not_configured', 'permission_denied', 'not_available', 'invalid_input', 'rate_limited', 'quota_exhausted', 'provider_rejected',
    'timeout', 'invalid_provider_response', 'limit_reached', 'unavailable', 'stale'].includes(value.status) && value.references.length === 0;
}
