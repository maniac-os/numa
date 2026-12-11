// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Builds a legal bundle from a documents source (legal/schema.json):
//   <out>/archive/<bundleId>.json  every bundle generated so far, so earlier acceptances stay verifiable;
//   <out>/bundle.json              { manifest, privacy, terms, archive } for the server (LEGAL_BUNDLE_PATH);
//   <core>                         the manifests TypeScript clients cite when the person accepts (packages/core);
//   <kotlin>                       the manifests the Wear OS client cites when the person accepts (wearos).
// Usage (Node 24):
//   node tools/legal/generate.mjs [--source <documents.json>] [--out <dir>] [--core <file>] [--kotlin <file>] [--check] [--publication]
//   --check        writes nothing; fails when an output is missing or differs from the source.
//   --publication  fails unless the documents are final: not a draft, legally reviewed, with the operator's
//                  identity and contact, no pending fields and a material version never used by a draft.
// Defaults generate the development placeholder: legal/placeholder, packages/core/src/legal/LegalManifests.ts
// and wearos/core/model/src/main/kotlin/net/maniacos/numa/core/model/legal/LegalManifests.kt.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Failures print their reason only and exit with status 1.
process.setUncaughtExceptionCaptureCallback(error => { console.error(error.message); process.exitCode = 1; });
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, 'legal/schema.json'), 'utf8'));
const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 && process.argv[at + 1] ? path.resolve(process.argv[at + 1]) : path.join(ROOT, fallback); };
const SOURCE = option('--source', 'legal/placeholder/documents.json');
const OUT = option('--out', 'legal/placeholder');
const CORE = option('--core', 'packages/core/src/legal/LegalManifests.ts');
const KOTLIN = option('--kotlin', 'wearos/core/model/src/main/kotlin/net/maniacos/numa/core/model/legal/LegalManifests.kt');
const check = process.argv.includes('--check'), publication = process.argv.includes('--publication');

// The subset of JSON Schema 2020-12 that legal/schema.json uses.
function validate(schema, value, at = '$') {
  if (schema.$ref) return validate(schema.$ref.split('/').slice(1).reduce((node, key) => node[key], SCHEMA), value, at);
  const fail = message => { throw new Error(`Invalid legal source at ${at}: ${message}.`); };
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) ? 'integer' : typeof value;
  if (schema.type && schema.type !== type) fail(`expected ${schema.type}`);
  if (schema.enum && !schema.enum.includes(value)) fail(`expected one of ${schema.enum.join(', ')}`);
  if (schema.minimum !== undefined && value < schema.minimum) fail(`below ${schema.minimum}`);
  if (schema.minLength !== undefined && value.length < schema.minLength) fail('empty');
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(`does not match ${schema.pattern}`);
  if (schema.minItems !== undefined && value.length < schema.minItems) fail('empty list');
  if (schema.items) value.forEach((item, i) => validate(schema.items, item, `${at}[${i}]`));
  if (type === 'object') {
    for (const key of schema.required || []) if (!(key in value)) fail(`missing ${key}`);
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties?.[key]) validate(schema.properties[key], item, `${at}.${key}`);
      else if (schema.additionalProperties === false) fail(`unexpected ${key}`);
    }
  }
}

const source = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
validate(SCHEMA, source);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const filled = key => source.operator[key].trim();
const ready = !source.draft && source.legalReviewApproved === true && ['name', 'address', 'email'].every(filled) && source.operator.email.includes('@');
if (publication && !ready) {
  throw new Error('Publication blocked: complete the operator identity, address and contact, approve the legal review and leave draft.');
}
// Missing operator fields stay visible in the rendered text (product copy, es-MX).
const PENDING = { name: 'responsable', address: 'domicilio', email: 'contacto de privacidad', phone: 'teléfono' };
const operator = Object.fromEntries(Object.keys(PENDING).map(key => [key, filled(key) || `PENDIENTE: ${PENDING[key]}`]));
const fill = text => text.replace(/\{\{(name|address|email|phone)\}\}/g, (_, key) => operator[key]);
const render = document => ({ ...document, ...(document.summary ? { summary: fill(document.summary) } : {}),
  sections: document.sections.map(section => ({ heading: section.heading, text: fill(section.text) })) });
const privacy = render(source.privacy), terms = render(source.terms);
if (publication && /\{\{|PENDIENTE:|borrador de desarrollo/i.test(JSON.stringify([privacy, terms]))) {
  throw new Error('Publication blocked: the texts still contain pending fields or draft notices.');
}
// Field order is part of the format: bundleId is the SHA-256 of JSON.stringify of the other fields in this order,
// and clients recompute it.
const manifest = { materialVersion: source.materialVersion, effectiveDate: source.effectiveDate, locale: source.locale,
  // The policies are part of what the person accepts; clients and the server read them from the accepted manifest.
  ...(source.memoryPolicy ? { memoryPolicy: source.memoryPolicy } : {}),
  ...(source.externalPolicy ? { externalPolicy: source.externalPolicy } : {}),
  appVersion: source.appVersion, draft: !ready, receiptRetentionDays: ready ? source.receiptRetentionDays : 7,
  termsVersion: terms.version, termsHash: digest(terms), privacyVersion: privacy.version, privacyHash: digest(privacy) };
manifest.bundleId = digest(manifest);
const current = { manifest, privacy, terms };

const relative = file => path.relative(ROOT, file) || file;
const write = (file, content) => {
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) throw new Error(`Legal outputs are out of date: run node tools/legal/generate.mjs (${relative(file)}).`);
  } else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); }
};
const ARCHIVE = path.join(OUT, 'archive');
write(path.join(ARCHIVE, manifest.bundleId + '.json'), JSON.stringify(current, null, 2) + '\n');
const archive = fs.readdirSync(ARCHIVE).filter(name => name.endsWith('.json')).sort()
  .map(name => JSON.parse(fs.readFileSync(path.join(ARCHIVE, name), 'utf8')));
for (const bundle of archive) {
  if (digest(bundle.terms) !== bundle.manifest.termsHash || digest(bundle.privacy) !== bundle.manifest.privacyHash) throw new Error('Altered legal archive: a document does not match its hash.');
  const { bundleId, ...base } = bundle.manifest;
  if (digest(base) !== bundleId) throw new Error('Altered legal archive: a manifest does not match its bundleId.');
}
// Accepting a draft must never authorize final documents of the same material version.
if (publication && archive.some(bundle => bundle.manifest.draft && bundle.manifest.materialVersion === manifest.materialVersion)) {
  throw new Error('Publication blocked: use a new material version so that accepting a draft cannot authorize the final documents.');
}
write(path.join(OUT, 'bundle.json'), JSON.stringify({ ...current, archive }, null, 2) + '\n');
write(CORE, `// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Generated by tools/legal/generate.mjs from the legal documents source. Do not edit.
export interface LegalManifest {
  materialVersion: number; effectiveDate: string; locale: string; memoryPolicy?: string; externalPolicy?: string;
  appVersion: string; draft: boolean; receiptRetentionDays: number;
  termsVersion: string; termsHash: string; privacyVersion: string; privacyHash: string; bundleId: string;
}
// The documents in force.
export const LEGAL_MANIFEST: LegalManifest = ${JSON.stringify(manifest, null, 2)};
// Every manifest a valid acceptance may cite, current and earlier.
export const LEGAL_KNOWN_MANIFESTS: LegalManifest[] = ${JSON.stringify(archive.map(bundle => bundle.manifest), null, 2)};
`);
const kotlinValue = value => typeof value === 'string' ? JSON.stringify(value).replace(/\$/g, '\\$') : String(value);
const renderKotlinManifest = (item, indent) => {
  const fields = Object.entries(item)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${indent}    ${key} = ${kotlinValue(value)},`);
  return `${indent}LegalManifest(\n${fields.join('\n')}\n${indent})`;
};
write(KOTLIN, `// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

// Generated by tools/legal/generate.mjs. Do not edit.
package net.maniacos.numa.core.model.legal

object LegalManifests {
    /** The manifest of the documents in force (LEGAL_MANIFEST). */
    val LEGAL_MANIFEST: LegalManifest = ${renderKotlinManifest(manifest, '    ').trimStart()}

    /** Every manifest a valid receipt may cite, current and earlier (LEGAL_KNOWN_MANIFESTS). */
    val LEGAL_KNOWN_MANIFESTS: List<LegalManifest> = listOf(
${archive.map(bundle => renderKotlinManifest(bundle.manifest, '        ')).join(',\n')},
    )
}
`);
console.log(`Legal documents ${check ? 'verified' : 'generated'} (${manifest.draft ? 'draft; publication blocked' : 'ready for publication review'}).`);
