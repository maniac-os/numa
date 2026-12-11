// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.legal

import net.maniacos.numa.core.model.json.JsJson
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.security.MessageDigest

/**
 * Verifies that each generated manifest's bundleId matches the SHA-256 of JSON.stringify of its other fields.
 */
class LegalManifestsTest {
    private fun sha256(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            .joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') }

    @Test
    fun `every bundleId matches its manifest`() {
        for (manifest in LegalManifests.LEGAL_KNOWN_MANIFESTS + LegalManifests.LEGAL_MANIFEST) {
            assertEquals(manifest.bundleId, sha256(JsJson.stringify(manifest.bundleBase()) ?: ""), manifest.bundleId)
        }
    }

    @Test
    fun `the manifest in force is one of the known ones`() {
        assertTrue(LegalManifests.LEGAL_MANIFEST in LegalManifests.LEGAL_KNOWN_MANIFESTS)
    }
}
