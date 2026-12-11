// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.memory

import kotlinx.serialization.Serializable
import net.maniacos.numa.core.model.js.JsText

/** How much of a persona document is used, measured in Unicode code points. */
@Serializable
data class DocumentCapacity(val document: String, val used: Int, val limit: Int, val remaining: Int, val overBy: Int)

/** Character limits of the persona documents, shared with the server. Kotlin implementation of `packages/core/src/memory/MemoryCapacity.ts`. */
object MemoryCapacity {
    const val SOUL_CHAR_LIMIT: Int = 20_000
    const val USER_CHAR_LIMIT: Int = 1_375
    const val MEMORY_CHAR_LIMIT: Int = 2_200

    /** USER.md written before the 1 375 limit may keep up to 1 800 characters. */
    private const val STORED_USER_CHAR_LIMIT = 1_800

    /** Characters as the person sees them: code points (Array.from(value).length). */
    fun characterCount(value: String): Int = JsText.codePointLength(value)

    fun documentLimit(document: String): Int = when (document) {
        "SOUL.md" -> SOUL_CHAR_LIMIT
        "USER.md" -> USER_CHAR_LIMIT
        "MEMORY.md" -> MEMORY_CHAR_LIMIT
        else -> 0
    }

    fun storedDocumentLimit(document: String): Int =
        if (document == "USER.md") STORED_USER_CHAR_LIMIT else documentLimit(document)

    fun documentCapacity(document: String, text: String): DocumentCapacity {
        val used = characterCount(text)
        val limit = documentLimit(document)
        return DocumentCapacity(document, used, limit, maxOf(0, limit - used), maxOf(0, used - limit))
    }

    fun validDocumentText(document: String, value: String, stored: Boolean = false): Boolean {
        val limit = if (stored) storedDocumentLimit(document) else documentLimit(document)
        return limit > 0 && JsText.trim(value).isNotEmpty() && characterCount(value) <= limit
    }
}
