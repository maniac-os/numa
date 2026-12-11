// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.json

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs
import kotlin.math.floor

/**
 * Reproduces the JavaScript runtime checks (`typeof`, `Number.isInteger`, `Array.isArray`) `packages/core` relies on
 * over `kotlinx.serialization.json.JsonElement`.
 */
object JsonChecks {
    /** Number.MAX_SAFE_INTEGER. */
    const val MAX_SAFE_INTEGER: Double = 9_007_199_254_740_991.0

    /** `typeof x === 'string'`. */
    fun string(value: JsonElement?): String? = (value as? JsonPrimitive)?.takeIf { it.isString }?.content

    /** `typeof x === 'number'`: a JSON number (JSON.parse turns overflow into ±Infinity). */
    fun number(value: JsonElement?): Double? =
        (value as? JsonPrimitive)?.takeIf { !it.isString && it !is JsonNull }?.content?.toDoubleOrNull()

    /** `typeof x === 'boolean'`. */
    fun boolean(value: JsonElement?): Boolean? =
        (value as? JsonPrimitive)?.takeIf { !it.isString && it !is JsonNull }?.content?.toBooleanStrictOrNull()

    /** Number.isInteger(x). */
    fun isInteger(value: JsonElement?): Boolean = number(value)?.let(::isInteger) == true

    /** Number.isSafeInteger(x). */
    fun isSafeInteger(value: JsonElement?): Boolean = number(value)?.let(::isSafeInteger) == true

    fun isInteger(x: Double): Boolean = x.isFinite() && x == floor(x)

    fun isSafeInteger(x: Double): Boolean = isInteger(x) && abs(x) <= MAX_SAFE_INTEGER

    /** A non-array object (`typeof x === 'object' && x && !Array.isArray(x)`). */
    fun obj(value: JsonElement?): JsonObject? = value as? JsonObject

    /** Array.isArray(x). */
    fun array(value: JsonElement?): JsonArray? = value as? JsonArray
}
