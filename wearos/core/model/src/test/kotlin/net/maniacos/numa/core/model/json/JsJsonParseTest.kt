// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.json

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/**
 * Differential test against V8: js-json-parse.json holds what JSON.parse of Node 24 returns or throws for each
 * input (valid values written back with JSON.stringify; -0 and ±Infinity as "num:" text).
 */
class JsJsonParseTest {
    private val corpus = Json.parseToJsonElement(
        checkNotNull(javaClass.getResource("/js-json-parse.json")).readText(),
    ).jsonObject["cases"]!!.jsonArray

    @Test
    fun `parse matches V8 values and error messages`() {
        val mismatches = corpus.mapNotNull { case ->
            val o = case.jsonObject
            val input = o["input"]!!.jsonPrimitive.content
            val actual = try {
                "value:" + text(JsJsonParse.parse(input))
            } catch (e: JsSyntaxError) {
                "error:" + e.message
            }
            val expected = o["error"]?.let { "error:" + it.jsonPrimitive.content }
                ?: ("value:" + text(Json.parseToJsonElement(o["value"]!!.jsonPrimitive.content)))
            if (actual == expected) null else "${JsJson.quote(input)}\n  expected $expected\n  actual   $actual"
        }
        assertEquals("", mismatches.joinToString("\n"))
    }

    /** A canonical text of a value: numbers by value (-0 and ±Infinity as V8 strings them), keys in order. */
    private fun text(value: JsonElement): String = when (value) {
        JsonNull -> "null"
        is JsonPrimitive -> when {
            value.isString && value.content.startsWith("num:") -> value.content.removePrefix("num:")
            value.isString -> JsJson.quote(value.content)
            value.content == "true" || value.content == "false" -> value.content
            else -> value.content.toDouble().let { if (it == 0.0 && 1.0 / it < 0) "-0" else if (it.isInfinite()) (if (it > 0) "Infinity" else "-Infinity") else it.toString() }
        }
        is JsonArray -> value.joinToString(",", "[", "]") { text(it) }
        is JsonObject -> value.entries.joinToString(",", "{", "}") { (k, v) -> JsJson.quote(k) + ":" + text(v) }
    }
}
