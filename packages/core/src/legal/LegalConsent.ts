// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Local ledger of legal acceptances: what the person accepted, under which documents, and the receipts still to
// deliver to a server that records them. The manifests come from tools/legal/generate.mjs.
import { LEGAL_MANIFEST, LEGAL_KNOWN_MANIFESTS } from './LegalManifests.ts';
import type { LegalManifest } from './LegalManifests.ts';

export interface LegalEvent {
  id: string;
  installationId: string;
  sequence: number;
  kind: string;
  acceptedAt: number;
  appVersion: string;
  bundleId: string;
  materialVersion: number;
  termsVersion: string;
  termsHash: string;
  privacyVersion: string;
  privacyHash: string;
  adultConfirmed: boolean;
  termsAccepted: boolean;
  ai: boolean;
  learning: boolean;
  // Pulse (health data) authorization in force: the system grant was given under these documents.
  // Optional: a receipt without it reads as not authorized.
  health?: boolean;
}
export class LegalState {
  installationId: string = '';
  writeKey: string = '';
  sequence: number = 0;
  current: LegalEvent | null = null;
  pending: LegalEvent[] = [];
  confirmedId: string = '';
  receivedAt: number = 0;
}
export function hasLegalAcceptance(state: LegalState): boolean {
  const event = state.current;
  const known = event && LEGAL_KNOWN_MANIFESTS.find((manifest: LegalManifest) => manifest.bundleId === event.bundleId &&
    manifest.termsHash === event.termsHash && manifest.privacyHash === event.privacyHash && manifest.termsVersion === event.termsVersion &&
    manifest.privacyVersion === event.privacyVersion && manifest.materialVersion === event.materialVersion);
  return !!event && event.termsAccepted === true && event.adultConfirmed === true &&
    !!known && (known.memoryPolicy !== 'automatic' || (event.ai === true && event.learning === true)) &&
    event.materialVersion === LEGAL_MANIFEST.materialVersion && Number.isFinite(event.acceptedAt) && event.acceptedAt > 0;
}
export function automaticMemoryPolicy(): boolean { return LEGAL_MANIFEST.memoryPolicy === 'automatic'; }
export function legalAllowsAutomaticMemory(state: LegalState): boolean { return automaticMemoryPolicy() && hasLegalAcceptance(state); }
export function legalAllowsAi(state: LegalState): boolean { return legalAllowsAutomaticMemory(state) || (hasLegalAcceptance(state) && state.current !== null && state.current.ai === true); }
export function legalAllowsLearning(state: LegalState): boolean { return legalAllowsAutomaticMemory(state) || (hasLegalAcceptance(state) && state.current !== null && state.current.learning === true); }
export function recordLegalChoice(state: LegalState, required: boolean, ai: boolean, learning: boolean,
  eventId: string, installationId: string, writeKey: string, now: number, withdrawal: boolean = false): LegalState {
  if ((!required && !withdrawal) || !Number.isSafeInteger(now) || now <= 0) throw new Error('Confirma tu mayoría de edad y las condiciones para continuar.');
  const next = JSON.parse(JSON.stringify(state)) as LegalState;
  if (!next.installationId) { next.installationId = installationId; next.writeKey = writeKey; }
  if (!next.installationId || !next.writeKey || !eventId) throw new Error('No pude preparar el comprobante de aceptación.');
  next.sequence++;
  const event: LegalEvent = { id: eventId, installationId: next.installationId, sequence: next.sequence,
    kind: withdrawal ? 'withdrawal' : (hasLegalAcceptance(state) ? 'preferences' : 'acceptance'),
    acceptedAt: now, appVersion: LEGAL_MANIFEST.appVersion, bundleId: LEGAL_MANIFEST.bundleId,
    materialVersion: LEGAL_MANIFEST.materialVersion, termsVersion: LEGAL_MANIFEST.termsVersion,
    termsHash: LEGAL_MANIFEST.termsHash, privacyVersion: LEGAL_MANIFEST.privacyVersion, privacyHash: LEGAL_MANIFEST.privacyHash,
    adultConfirmed: withdrawal ? state.current?.adultConfirmed === true : required,
    termsAccepted: !withdrawal && required, ai: !withdrawal && (ai || automaticMemoryPolicy()), learning: !withdrawal && (learning || automaticMemoryPolicy()),
    health: !withdrawal && state.current?.health === true };
  next.current = event; next.pending.push(event);
  return next;
}
export function legalAllowsHealth(state: LegalState): boolean {
  return hasLegalAcceptance(state) && state.current !== null && state.current.health === true;
}
// The system health-data permission dialog is the express act; this ledger entry proves when and under
// which documents it was given or ended, and is delivered with the other legal receipts.
// Without a valid acceptance nothing is recorded and pulse stays unauthorized.
export function recordHealthConsent(state: LegalState, granted: boolean, eventId: string, now: number): LegalState {
  const current = state.current;
  if (!current || !hasLegalAcceptance(state) || (current.health === true) === granted) return state;
  if (!eventId || !Number.isSafeInteger(now) || now <= 0) throw new Error('No pude preparar el comprobante del pulso.');
  const next = JSON.parse(JSON.stringify(state)) as LegalState;
  next.sequence++;
  const event: LegalEvent = { id: eventId, installationId: next.installationId, sequence: next.sequence, kind: 'preferences',
    acceptedAt: now, appVersion: LEGAL_MANIFEST.appVersion, bundleId: LEGAL_MANIFEST.bundleId,
    materialVersion: LEGAL_MANIFEST.materialVersion, termsVersion: LEGAL_MANIFEST.termsVersion,
    termsHash: LEGAL_MANIFEST.termsHash, privacyVersion: LEGAL_MANIFEST.privacyVersion, privacyHash: LEGAL_MANIFEST.privacyHash,
    adultConfirmed: current.adultConfirmed, termsAccepted: current.termsAccepted, ai: current.ai, learning: current.learning, health: granted };
  next.current = event; next.pending.push(event);
  return next;
}
export function confirmLegalEvent(state: LegalState, id: string, receivedAt: number): LegalState {
  if (!Number.isSafeInteger(receivedAt) || receivedAt <= 0 || !state.pending.some((event: LegalEvent) => event.id === id)) return state;
  const next = JSON.parse(JSON.stringify(state)) as LegalState;
  next.pending = next.pending.filter((event: LegalEvent) => event.id !== id);
  if (next.current?.id === id) { next.confirmedId = id; next.receivedAt = receivedAt; }
  return next;
}
export interface ReceiptConfirmation { id: string; confirmed: boolean; receivedAt: number; }
export interface LegalOutboxPort {
  read: () => LegalState;
  send: (event: LegalEvent, writeKey: string) => Promise<ReceiptConfirmation>;
  commit: (state: LegalState) => void;
}
export class LegalOutbox {
  private sending: boolean = false;
  async flush(port: LegalOutboxPort): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      for (let at = 0; at < 8; at++) {
        const current = port.read(), event = current.pending[0];
        if (!event) return;
        const receipt = await port.send(event, current.writeKey);
        if (!receipt.confirmed || receipt.id !== event.id || !Number.isSafeInteger(receipt.receivedAt) || receipt.receivedAt <= 0) return;
        // Read again after the request so a new local choice cannot be overwritten by an old acknowledgement.
        port.commit(confirmLegalEvent(port.read(), event.id, receipt.receivedAt));
      }
    } catch (_) { /* Retain uncertain events and continue local use; retry on the next foreground. */ }
    finally { this.sending = false; }
  }
}
