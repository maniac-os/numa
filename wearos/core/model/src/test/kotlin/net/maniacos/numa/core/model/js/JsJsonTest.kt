// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import net.maniacos.numa.core.model.json.JsJson
import net.maniacos.numa.core.model.json.JsValue
import net.maniacos.numa.core.model.json.JsValue.Companion.arr
import net.maniacos.numa.core.model.json.JsValue.Companion.num
import net.maniacos.numa.core.model.json.JsValue.Companion.obj
import net.maniacos.numa.core.model.json.JsValue.Companion.str
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource

/** Expected values match Node 24 output; the JsJson conformance vectors cover full object shapes. */
class JsJsonTest {
    @ParameterizedTest
    @CsvSource(
        "1e21, 1e+21",
        "1.23e-18, 1.23e-18",
        "0.000001, 0.000001",
        "1e-7, 1e-7",
        "9.223372036854776E18, 9223372036854776000",
        "5e-324, 5e-324",
        "2.2250738585072014e-308, 2.2250738585072014e-308",
        "1.7976931348623157e308, 1.7976931348623157e+308",
        "123456.789, 123456.789",
        "-42.5, -42.5",
        "1e100, 1e+100",
    )
    fun `Number toString`(input: Double, expected: String) {
        assertEquals(expected, JsNumber.toString(input))
    }

    @ParameterizedTest
    @CsvSource(
        "4.35, 1, 4.3",
        "1.005, 2, 1.00",
        "2.5, 0, 3",
        "-2.5, 0, -3",
        "0.5, 0, 1",
        "1e21, 2, 1e+21",
        "0, 2, 0.00",
    )
    fun `Number toFixed`(input: Double, digits: Int, expected: String) {
        assertEquals(expected, JsNumber.toFixed(input, digits))
    }

    @Test
    fun `array indices come first, then insertion order`() {
        val value = obj("b" to num(1L), "10" to num(2L), "2" to num(3L), "a" to num(4L), "4294967295" to num(5L))
        assertEquals("""{"2":3,"10":2,"b":1,"a":4,"4294967295":5}""", JsJson.stringify(value))
    }

    @Test
    fun `a repeated key keeps its first position and its last value`() {
        assertEquals("""{"a":3,"b":2}""", JsJson.stringify(obj("a" to num(1L), "b" to num(2L), "a" to num(3L))))
    }

    @Test
    fun `undefined at the top level gives undefined`() {
        assertNull(JsJson.stringify(JsValue.Undefined))
        assertEquals("[null]", JsJson.stringify(arr(JsValue.Undefined)))
        assertEquals("{}", JsJson.stringify(obj("a" to JsValue.Undefined), indent = 2))
    }

    @Test
    fun `escapes lone surrogates and control characters in lowercase hex`() {
        assertEquals("\"\\ud800\\u001b\u007f\"", JsJson.stringify(str("\uD800\u001B\u007F")))
    }

    @Test
    fun `UTF-8 length counts a lone surrogate as three bytes`() {
        assertEquals(1 + 2 + 3 + 4 + 3, JsJson.utf8Length("añ✓🙂\uD83D"))
    }

    @Test
    fun `ISO dates always carry milliseconds`() {
        assertEquals("1970-01-01T00:00:00.000Z", JsDate.toIsoString(0))
        assertEquals("+275760-09-13T00:00:00.000Z", JsDate.toIsoString(8_640_000_000_000_000))
    }

    @Test
    fun `array index detection`() {
        assertTrue(JsValue.isArrayIndex("0"))
        assertTrue(JsValue.isArrayIndex("4294967294"))
        assertFalse(JsValue.isArrayIndex("4294967295"))
        assertFalse(JsValue.isArrayIndex("01"))
        assertFalse(JsValue.isArrayIndex("-1"))
        assertFalse(JsValue.isArrayIndex(""))
    }
}
