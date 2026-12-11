// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import java.text.Collator
import java.util.Locale

/**
 * Reproduces the JavaScript string semantics `packages/core` relies on. `\s` in a JS regular expression and `String.trim()`
 * use the WhiteSpace and LineTerminator sets of ECMAScript, wider than Kotlin's `\s` and narrower than
 * Char.isWhitespace (U+200B is not included). Numbers are [JsNumber]; JSON.stringify is
 * [net.maniacos.numa.core.model.json.JsJson].
 *
 * Kotlin strings are UTF-16 like JavaScript ones, so `length`, `slice` and `substring` need no adapter.
 */
object JsText {
    /** WhiteSpace + LineTerminator of ECMAScript 2024 (sections 12.2 and 12.3). */
    const val WHITESPACE: String =
        "\u0009\u000A\u000B\u000C\u000D           " +
            "       　﻿"

    fun isWhitespace(c: Char): Boolean = WHITESPACE.indexOf(c) >= 0

    /** String.prototype.trim. */
    fun trim(s: String): String = s.trim(::isWhitespace)

    /** Array.from(s).length: code points, with a lone surrogate counted as one. */
    fun codePointLength(s: String): Int = s.codePointCount(0, s.length)

    /** String.prototype.toLowerCase: Unicode default case conversion, never the device language. */
    fun toLowerCase(s: String): String = s.lowercase(Locale.ROOT)

    /**
     * String.prototype.localeCompare without arguments: root collation at tertiary strength, as the ICU of
     * Android and of JavaScript engines order it. `packages/core` only uses it to break ties between equal timestamps.
     */
    fun localeCompare(a: String, b: String): Int = Collator.getInstance(Locale.ROOT).compare(a, b)

    /** String.prototype.toUpperCase: Unicode default case conversion («ß» → «SS»). */
    fun toUpperCase(s: String): String = s.uppercase(Locale.ROOT)
}
