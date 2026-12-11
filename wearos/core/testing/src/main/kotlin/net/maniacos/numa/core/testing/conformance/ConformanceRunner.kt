/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.io.File
import java.math.BigDecimal
import java.time.ZoneId

/**
 * One case of a conformance vector file: its id, covered symbols, and the result produced by `packages/core`.
 * A case whose function threw encodes `{"$error": message}` as its expected result, so an adapter must
 * report the same failure (see [errorResult]) rather than matching against null.
 */
data class ConformanceCase(val id: String, val covers: List<String>, val result: JsonElement)

/** Result wrapper for a case that fails with [message]. */
fun errorResult(message: String): JsonElement = JsonObject(mapOf(ERROR_KEY to JsonPrimitive(message)))

private const val ERROR_KEY = "\$error"

/** A vector file in `contracts/conformance/` (`schema` `numa-conformance/1`): one model in one time zone. */
data class ConformanceFile(
    val file: File,
    val model: String,
    val source: String?,
    val timeZone: String,
    val now: Long,
    val cases: List<ConformanceCase>,
)

/** Frozen clock and time zone of a vector file: Kotlin adapters receive them instead of reading system state. */
data class ConformanceContext(val now: Long, val zone: ZoneId)

/** Kotlin equivalent of one `packages/core` case: same inputs, result encoded as JSON. */
fun interface ConformanceAdapter {
    fun run(context: ConformanceContext): JsonElement
}

/**
 * Reads conformance vectors exported from `packages/core` and compares Kotlin results against them.
 * Objects compare structurally (key order ignored); arrays, strings, and booleans compare strictly so
 * serialized JSON and digests match byte for byte; numbers compare by mathematical value.
 */
object ConformanceRunner {
    const val DIR_PROPERTY = "numa.conformance.dir"
    const val SCHEMA = "numa-conformance/1"
    private val json = Json { isLenient = false }

    fun directory(): File {
        val path = System.getProperty(DIR_PROPERTY)
            ?: error("Missing $DIR_PROPERTY system property (configured by :core:testing).")
        return File(path).also { require(it.isDirectory) { "Conformance directory does not exist: $it." } }
    }

    fun files(directory: File = directory()): List<ConformanceFile> =
        directory.listFiles { f -> f.isFile && f.name.endsWith(".json") && f.name != "env.json" }
            .orEmpty()
            .sortedBy { it.name }
            .map(::parse)

    fun parse(file: File): ConformanceFile {
        val root = json.parseToJsonElement(file.readText()).jsonObject
        val schema = root.string("schema")
        require(schema == SCHEMA) { "${file.name}: schema $schema, expected $SCHEMA." }
        val cases = root.getValue("cases").jsonArray.map { element ->
            val case = element.jsonObject
            ConformanceCase(
                id = case.string("id"),
                covers = case["covers"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(),
                result = case["result"] ?: case["error"]?.let { errorResult(it.jsonPrimitive.content) } ?: JsonNull,
            )
        }
        return ConformanceFile(
            file = file,
            model = root.string("model"),
            source = root["source"]?.takeUnless { it is JsonNull }?.jsonPrimitive?.content,
            timeZone = root.string("timeZone"),
            now = root.getValue("now").jsonPrimitive.long,
            cases = cases,
        )
    }

    fun context(file: ConformanceFile) = ConformanceContext(now = file.now, zone = ZoneId.of(file.timeZone))

    /** Returns null when [expected] and [actual] match; otherwise returns the first mismatch with its JSON path. */
    fun difference(expected: JsonElement, actual: JsonElement, path: String = "$"): String? = when {
        expected is JsonObject && actual is JsonObject -> {
            val keys = expected.keys + actual.keys
            keys.sorted().firstNotNullOfOrNull { key ->
                val e = expected[key]
                val a = actual[key]
                when {
                    e == null -> "$path.$key unexpected in Kotlin"
                    a == null -> "$path.$key missing in Kotlin"
                    else -> difference(e, a, "$path.$key")
                }
            }
        }
        expected is JsonArray && actual is JsonArray ->
            if (expected.size != actual.size) {
                "$path: ${expected.size} elements in expected, ${actual.size} in Kotlin"
            } else {
                expected.indices.firstNotNullOfOrNull { i -> difference(expected[i], actual[i], "$path[$i]") }
            }
        expected is JsonPrimitive && actual is JsonPrimitive -> primitiveDifference(expected, actual, path)
        else -> "$path: different types (${expected::class.simpleName} vs ${actual::class.simpleName})"
    }

    private fun primitiveDifference(e: JsonPrimitive, a: JsonPrimitive, path: String): String? {
        val same = when {
            e is JsonNull || a is JsonNull -> e is JsonNull && a is JsonNull
            e.isString || a.isString -> e.isString && a.isString && e.content == a.content
            e.booleanOrNull != null || a.booleanOrNull != null -> e.booleanOrNull == a.booleanOrNull
            else -> numbersEqual(e.content, a.content)
        }
        return if (same) null else "$path: expected = $e, Kotlin = $a"
    }

    private fun numbersEqual(e: String, a: String): Boolean {
        val x = e.toBigDecimalOrNull()
        val y = a.toBigDecimalOrNull()
        return if (x != null && y != null) x.compareTo(y) == 0 else e == a
    }

    private fun String.toBigDecimalOrNull(): BigDecimal? = runCatching { BigDecimal(this) }.getOrNull()

    private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.content
}
