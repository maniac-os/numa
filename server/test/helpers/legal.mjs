// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Fictional legal bundles for tests. They mirror the manifest shape only; the texts are placeholders.
const manifest = overrides => ({ materialVersion: 3, effectiveDate: '2026-01-01', locale: 'es-MX', memoryPolicy: 'automatic',
  externalPolicy: 'recommendations/1', appVersion: '0.1.0', draft: true, receiptRetentionDays: 365,
  termsVersion: '3.1.0-test', termsHash: 'a'.repeat(64), privacyVersion: '3.1.0-test', privacyHash: 'b'.repeat(64), bundleId: 'c'.repeat(64), ...overrides });
// The current bundle and an earlier editorial revision of the same material version.
export const CURRENT = manifest();
export const PREVIOUS = manifest({ termsVersion: '3.0.0-test', termsHash: 'd'.repeat(64), privacyVersion: '3.0.0-test', privacyHash: 'e'.repeat(64), bundleId: '1'.repeat(64) });
export function bundle(value = CURRENT) {
  const document = title => ({ version: value.privacyVersion, title, summary: 'Documento de prueba.', sections: [{ heading: 'Prueba', text: 'Texto de prueba sin valor legal.' }] });
  return { manifest: value, privacy: document('Aviso de privacidad de prueba'), terms: { ...document('Términos de prueba'), version: value.termsVersion } };
}
export function legalEnv() {
  return { LEGAL_BUNDLE: bundle(CURRENT), LEGAL_ARCHIVE: [bundle(PREVIOUS)] };
}
export function acceptance(value = CURRENT) {
  return { ...value, kind: 'acceptance', acceptedAt: Date.now(), adultConfirmed: true, termsAccepted: true, ai: true, learning: true };
}
