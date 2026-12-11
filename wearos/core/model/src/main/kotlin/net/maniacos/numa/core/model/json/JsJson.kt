// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.json

import net.maniacos.numa.core.model.js.JsNumber

/**
 * Reproduces ECMAScript 2019+ `JSON.stringify` behavior `packages/core` relies on, byte for byte, so request bodies
 * and fingerprints match the server.
 *
 * - Object keys follow [JsValue.Obj.keys]; undefined members are left out of objects and become null in arrays.
 * - NaN and ±Infinity become null; numbers use [JsNumber.toString], so -0 is "0".
 * - Strings escape `"`, `\`, the control characters below U+0020 (\b \t \n \f \r or \u00xx) and lone
 *   surrogates (\udxxx, lowercase); U+007F, U+2028, U+2029 and `/` stay as they are.
 */
object JsJson {
    /** JSON.stringify(value, null, indent); null where JavaScript returns undefined. */
    fun stringify(value: JsValue, indent: Int = 0): String? {
        val gap = " ".repeat(indent.coerceIn(0, MAX_INDENT))
        return StringBuilder().let { out -> if (write(out, value, gap, "")) out.toString() else null }
    }

    /** The quoted JSON string of [s] (QuoteJSONString). */
    fun quote(s: String): String = StringBuilder(s.length + 2).also { quote(it, s) }.toString()

    /** UTF-8 length of [s], counting a lone surrogate as U+FFFD (3 bytes), as Buffer.byteLength does. */
    fun utf8Length(s: String): Int {
        var bytes = 0
        var i = 0
        while (i < s.length) {
            val c = s[i]
            bytes += when {
                c.code < 0x80 -> 1
                c.code < 0x800 -> 2
                c.isHighSurrogate() && i + 1 < s.length && s[i + 1].isLowSurrogate() -> {
                    i += 1
                    4
                }
                else -> 3
            }
            i += 1
        }
        return bytes
    }

    private fun write(out: StringBuilder, value: JsValue, gap: String, indent: String): Boolean {
        when (value) {
            JsValue.Undefined -> return false
            JsValue.Null -> out.append("null")
            is JsValue.Bool -> out.append(value.value)
            is JsValue.Num -> out.append(if (value.value.isFinite()) JsNumber.toString(value.value) else "null")
            is JsValue.Str -> quote(out, value.value)
            is JsValue.Arr -> writeArray(out, value, gap, indent)
            is JsValue.Obj -> writeObject(out, value, gap, indent)
        }
        return true
    }

    private fun writeArray(out: StringBuilder, value: JsValue.Arr, gap: String, indent: String) {
        if (value.items.isEmpty()) {
            out.append("[]")
            return
        }
        val inner = indent + gap
        out.append('[')
        value.items.forEachIndexed { i, item ->
            if (i > 0) out.append(',')
            if (gap.isNotEmpty()) out.append('\n').append(inner)
            if (!write(out, item, gap, inner)) out.append("null")
        }
        if (gap.isNotEmpty()) out.append('\n').append(indent)
        out.append(']')
    }

    private fun writeObject(out: StringBuilder, value: JsValue.Obj, gap: String, indent: String) {
        val inner = indent + gap
        val start = out.length
        out.append('{')
        var written = 0
        for (key in value.keys) {
            val member = value[key] ?: continue
            val mark = out.length
            if (written > 0) out.append(',')
            if (gap.isNotEmpty()) out.append('\n').append(inner)
            quote(out, key)
            out.append(':')
            if (gap.isNotEmpty()) out.append(' ')
            if (write(out, member, gap, inner)) written += 1 else out.setLength(mark)
        }
        if (written == 0) {
            out.setLength(start)
            out.append("{}")
            return
        }
        if (gap.isNotEmpty()) out.append('\n').append(indent)
        out.append('}')
    }

    private fun quote(out: StringBuilder, s: String) {
        out.append('"')
        var i = 0
        while (i < s.length) {
            val c = s[i]
            when {
                c == '"' -> out.append("\\\"")
                c == '\\' -> out.append("\\\\")
                c == '\b' -> out.append("\\b")
                c == '\t' -> out.append("\\t")
                c == '\n' -> out.append("\\n")
                c == '\u000C' -> out.append("\\f")
                c == '\r' -> out.append("\\r")
                c.code < 0x20 -> unicodeEscape(out, c)
                c.isHighSurrogate() && i + 1 < s.length && s[i + 1].isLowSurrogate() -> {
                    out.append(c).append(s[i + 1])
                    i += 1
                }
                c.isSurrogate() -> unicodeEscape(out, c)
                else -> out.append(c)
            }
            i += 1
        }
        out.append('"')
    }

    private fun unicodeEscape(out: StringBuilder, c: Char) {
        out.append("\\u").append(c.code.toString(16).padStart(4, '0'))
    }

    private const val MAX_INDENT = 10
}
