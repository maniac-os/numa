// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.profile

import net.maniacos.numa.core.model.json.JsJson
import java.security.MessageDigest

/**
 * Computes `answersFingerprint` for `/v1/persona/initialize`: SHA-256 of `JSON.stringify(copyProfile(profile))`,
 * which the server recomputes over the received profile. Only [JsJson.stringify] produces the exact bytes.
 * Kotlin implementation of `packages/core/src/profile/UserProfile.ts`.
 */
object AnswersFingerprint {
    fun answersFingerprint(profile: UserProfile): String = sha256(profileText(profile))

    /** The exact text that is hashed: the normalized profile copy. */
    fun profileText(profile: UserProfile): String =
        JsJson.stringify(UserProfile.copyProfile(profile).toJsValue()) ?: "{}"

    private fun sha256(text: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        return buildString(digest.size * 2) {
            for (byte in digest) {
                val value = byte.toInt() and BYTE_MASK
                append(HEX[value ushr NIBBLE]).append(HEX[value and NIBBLE_MASK])
            }
        }
    }

    private const val HEX = "0123456789abcdef"
    private const val BYTE_MASK = 0xFF
    private const val NIBBLE = 4
    private const val NIBBLE_MASK = 0x0F
}
