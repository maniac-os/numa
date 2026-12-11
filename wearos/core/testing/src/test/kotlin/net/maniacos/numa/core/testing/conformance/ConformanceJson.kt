/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Encodes plain Kotlin adapter inputs and results into JSON matching the conformance schema conventions. */
internal object ConformanceJson {
    fun of(value: Any?): JsonElement = when (value) {
        null -> JsonNull
        is JsonElement -> value
        is String -> JsonPrimitive(value)
        is Boolean -> JsonPrimitive(value)
        is Double -> number(value)
        is Number -> JsonPrimitive(value)
        is Map<*, *> -> JsonObject(value.entries.associate { (k, v) -> k.toString() to of(v) })
        is Pair<*, *> -> JsonArray(listOf(of(value.first), of(value.second)))
        is Iterable<*> -> JsonArray(value.map(::of))
        is Array<*> -> JsonArray(value.map(::of))
        else -> error("Type has no JSON equivalent: ${value::class}")
    }

    /** Encodes non-finite IEEE-754 doubles and `-0.0` as `{"$number": ...}` markers. */
    fun number(value: Double): JsonElement = when {
        value.isNaN() -> special("NaN")
        value == Double.POSITIVE_INFINITY -> special("Infinity")
        value == Double.NEGATIVE_INFINITY -> special("-Infinity")
        value == 0.0 && 1.0 / value < 0 -> special("-0")
        else -> JsonPrimitive(value)
    }

    private fun special(text: String): JsonObject = JsonObject(mapOf("\$number" to JsonPrimitive(text)))

    fun obj(vararg entries: Pair<String, Any?>): JsonObject = JsonObject(entries.associate { (k, v) -> k to of(v) })

    fun arr(vararg items: Any?): JsonArray = JsonArray(items.map(::of))

    /** Shallow-merges [entries] over a [JsonObject]. */
    fun JsonObject.with(vararg entries: Pair<String, Any?>): JsonObject =
        JsonObject(this + entries.associate { (k, v) -> k to of(v) })
}
