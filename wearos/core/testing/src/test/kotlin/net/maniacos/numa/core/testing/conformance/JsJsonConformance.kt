/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.js.JsNumber
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.json.JsJson
import net.maniacos.numa.core.model.json.JsValue
import net.maniacos.numa.core.model.json.JsValue.Companion.arr
import net.maniacos.numa.core.model.json.JsValue.Companion.bool
import net.maniacos.numa.core.model.json.JsValue.Companion.num
import net.maniacos.numa.core.model.json.JsValue.Companion.obj
import net.maniacos.numa.core.model.json.JsValue.Companion.str
import java.time.LocalDateTime
import java.time.ZoneOffset

/** Kotlin adapter for the `JsJson` conformance vectors. */
internal object JsJsonConformance {
    private val samples: List<Pair<String, JsValue>> = listOf(
        "ascii" to obj("a" to str("hola"), "b" to num(1L), "c" to bool(true), "d" to JsValue.Null),
        "key-order" to obj("z" to num(1L), "a" to num(2L), "m" to obj("y" to num(1L), "b" to num(2L))),
        "integer-keys" to obj("2" to str("b"), "1" to str("a"), "x" to str("c"), "-1" to str("d"), "01" to str("e")),
        "escapes" to obj("s" to str("\"\\/\b\u000C\n\r\t\u0000\u001F\u007F")),
        "unicode" to obj(
            "s" to str("ñáéíóú ¿¡ — “” …"),
            "e" to str("✓ ✗ 🙂 👩🏽‍💻"),
        ),
        "lone-surrogates" to obj("hi" to str("\uD83D"), "lo" to str("\uDE00"), "pair" to str("😀")),
        "line-separators" to obj("s" to str("a b c")),
        "numbers" to JsValue.Arr(
            listOf(
                0.0, -0.0, 1.0, -1.0, 0.1, 0.1 + 0.2, 1e21, 1e-7, 123456789012345680000.0, 5e-324,
                1.7976931348623157e308, TWO_53, TWO_53 + 1, 1.0 / 3, 100.0, 1.5e300, -2.5e-8,
            ).map(::num),
        ),
        "non-finite" to arr(num(Double.NaN), num(Double.POSITIVE_INFINITY), num(Double.NEGATIVE_INFINITY)),
        // Function properties serialize as undefined and are omitted from objects.
        "undefined-members" to obj(
            "a" to JsValue.Undefined,
            "b" to arr(JsValue.Undefined, num(1L)),
            "c" to JsValue.Undefined,
        ),
        "nested-empty" to obj("a" to obj(), "b" to arr(), "c" to arr(arr()), "d" to arr(obj())),
        "dates" to obj("at" to str(JsDate.toIsoString(utcMillis(2026, 12, 6, 15, 30, 0, 7)))),
        "profile-shape" to obj(
            "nickname" to str("  Ana "), "context" to str(""), "tone" to str("calma"), "tones" to arr(str("calma")),
            "customTone" to str(""), "reminderTopics" to arr(str("study"), str("work")),
            "reminderDetails" to str("Pagar la luz"), "currentNeed" to str(""), "difficulties" to arr(),
            "dayRhythm" to str("regular"), "suggestionWindows" to arr(str("morning"), str("afternoon")),
            "currentNeedId" to str(""), "currentNeedAt" to num(0L),
        ),
    )

    val cases: Map<String, ConformanceAdapter> = buildMap {
        for ((id, value) in samples) {
            put("stringify.$id") {
                val text = JsJson.stringify(value)
                JsonObject(mapOf("text" to JsonPrimitive(text), "utf8Bytes" to JsonPrimitive(JsJson.utf8Length(text ?: ""))))
            }
            put("stringify-indent.$id") { JsonPrimitive(JsJson.stringify(value, indent = 2)) }
        }
        put("string-length.code-points") {
            list("a", "ñ", "🙂", "👩🏽‍💻", "\uD83D") { s ->
                mapOf("s" to JsonPrimitive(s), "length" to JsonPrimitive(s.length), "codePoints" to JsonPrimitive(JsText.codePointLength(s)))
            }
        }
        put("trim.js-whitespace") {
            list(" a ", "﻿a", " a ", "​a​", "　a", "\t\n a \r\u000B\u000C") { s ->
                mapOf("s" to JsonPrimitive(s), "trim" to JsonPrimitive(JsText.trim(s)))
            }
        }
        put("number-to-string") {
            JsonArray(
                listOf(0.000001, 0.0000001, 1e20, 1e21, 123.456, -0.0, 2147483648.0, 0.1 * 3).map { n ->
                    JsonObject(
                        mapOf(
                            "n" to number(n),
                            "s" to JsonPrimitive(JsNumber.toString(n)),
                            "fixed1" to JsonPrimitive(JsNumber.toFixed(n, 1)),
                        ),
                    )
                },
            )
        }
        put("to-lower-upper") {
            list("ÁRBOL", "İstanbul", "straße", "ǅ") { s ->
                mapOf("s" to JsonPrimitive(s), "lower" to JsonPrimitive(JsText.toLowerCase(s)), "upper" to JsonPrimitive(JsText.toUpperCase(s)))
            }
        }
        put("slice-utf16") {
            val s = "🙂abc"
            JsonObject(mapOf("s" to JsonPrimitive(s.substring(0, 1)), "sub" to JsonPrimitive(s.substring(1, 3))))
        }
    }

    private fun list(vararg inputs: String, row: (String) -> Map<String, JsonElement>): JsonArray =
        JsonArray(inputs.map { JsonObject(row(it)) })

    private fun number(n: Double): JsonElement =
        if (n == 0.0 && 1.0 / n < 0) JsonObject(mapOf("\$number" to JsonPrimitive("-0"))) else JsonPrimitive(n)

    private fun utcMillis(year: Int, month: Int, day: Int, hour: Int, minute: Int, second: Int, millis: Int): Long =
        LocalDateTime.of(year, month, day, hour, minute, second, millis * 1_000_000).toInstant(ZoneOffset.UTC).toEpochMilli()

    private const val TWO_53 = 9007199254740992.0
}
