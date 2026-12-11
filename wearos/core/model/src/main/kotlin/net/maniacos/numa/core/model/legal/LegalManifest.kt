// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.legal

import net.maniacos.numa.core.model.json.JsValue

/** Versions and hashes of a set of legal documents that a receipt cites. Kotlin implementation of `packages/core/src/legal/LegalManifests.ts`. */
data class LegalManifest(
    val materialVersion: Int,
    val effectiveDate: String,
    val locale: String,
    val memoryPolicy: String? = null,
    val externalPolicy: String? = null,
    val appVersion: String,
    val draft: Boolean,
    val receiptRetentionDays: Int,
    val termsVersion: String,
    val termsHash: String,
    val privacyVersion: String,
    val privacyHash: String,
    val bundleId: String,
) {
    /**
     * The manifest as JSON.stringify saw it when its [bundleId] was computed: the same fields in the same order,
     * without the policies it did not have and without the bundleId itself.
     */
    fun bundleBase(): JsValue.Obj = JsValue.obj(
        "materialVersion" to JsValue.num(materialVersion.toLong()),
        "effectiveDate" to JsValue.str(effectiveDate),
        "locale" to JsValue.str(locale),
        "memoryPolicy" to (memoryPolicy?.let(JsValue::str) ?: JsValue.Undefined),
        "externalPolicy" to (externalPolicy?.let(JsValue::str) ?: JsValue.Undefined),
        "appVersion" to JsValue.str(appVersion),
        "draft" to JsValue.bool(draft),
        "receiptRetentionDays" to JsValue.num(receiptRetentionDays.toLong()),
        "termsVersion" to JsValue.str(termsVersion),
        "termsHash" to JsValue.str(termsHash),
        "privacyVersion" to JsValue.str(privacyVersion),
        "privacyHash" to JsValue.str(privacyHash),
    )
}
