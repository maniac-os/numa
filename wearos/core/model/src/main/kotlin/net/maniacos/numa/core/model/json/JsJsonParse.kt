// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.json

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** SyntaxError of `JSON.parse` with V8-compatible error messages (for example when `parseDayState` fails). */
class JsSyntaxError(message: String) : IllegalArgumentException(message)

/**
 * Reproduces V8 `JSON.parse` semantics `packages/core` relies on: strict JSON grammar (only space, tab, LF and CR as
 * whitespace, no leading zeros, lone surrogate escapes preserved), last duplicate key wins in its first position,
 * and V8-compatible error messages with position, line and column.
 */
object JsJsonParse {
    fun parse(source: String): JsonElement = Parser(source).parse()
}

@Suppress("TooManyFunctions")
private class Parser(private val src: String) {
    private var pos = 0

    private enum class Token { STRING, NUMBER, LBRACE, RBRACE, LBRACK, RBRACK, LITERAL, COLON, COMMA, WHITESPACE, ILLEGAL, EOS }

    fun parse(): JsonElement {
        val value = value()
        skipWhitespace()
        if (pos < src.length) fail(peek(), "Unexpected non-whitespace character after JSON")
        return value
    }

    private fun tokenOf(c: Char): Token = when (c) {
        '"' -> Token.STRING
        '-', in '0'..'9' -> Token.NUMBER
        '{' -> Token.LBRACE
        '}' -> Token.RBRACE
        '[' -> Token.LBRACK
        ']' -> Token.RBRACK
        't', 'f', 'n' -> Token.LITERAL
        ':' -> Token.COLON
        ',' -> Token.COMMA
        ' ', '\t', '\n', '\r' -> Token.WHITESPACE
        else -> Token.ILLEGAL
    }

    private fun current(): Token = if (pos < src.length) tokenOf(src[pos]) else Token.EOS

    private fun skipWhitespace() {
        while (pos < src.length && tokenOf(src[pos]) == Token.WHITESPACE) pos++
    }

    private fun peek(): Token {
        skipWhitespace()
        return current()
    }

    private fun value(): JsonElement = when (peek()) {
        Token.STRING -> JsonPrimitive(string())
        Token.NUMBER -> number()
        Token.LBRACE -> obj()
        Token.LBRACK -> array()
        Token.LITERAL -> literal()
        else -> fail(current())
    }

    private fun obj(): JsonElement {
        pos++
        val members = LinkedHashMap<String, JsonElement>()
        if (peek() == Token.RBRACE) {
            pos++
            return JsonObject(members)
        }
        var message = "Expected property name or '}' in JSON"
        while (true) {
            if (peek() != Token.STRING) fail(current(), message)
            val key = string()
            if (peek() != Token.COLON) fail(current(), "Expected ':' after property name in JSON")
            pos++
            members[key] = value()
            if (peek() == Token.COMMA) {
                pos++
                message = "Expected double-quoted property name in JSON"
                continue
            }
            if (current() != Token.RBRACE) fail(current(), "Expected ',' or '}' after property value in JSON")
            pos++
            return JsonObject(members)
        }
    }

    private fun array(): JsonElement {
        pos++
        val items = mutableListOf<JsonElement>()
        if (peek() == Token.RBRACK) {
            pos++
            return JsonArray(items)
        }
        while (true) {
            items += value()
            if (peek() == Token.COMMA) {
                pos++
                continue
            }
            if (current() != Token.RBRACK) fail(current(), "Expected ',' or ']' after array element in JSON")
            pos++
            return JsonArray(items)
        }
    }

    private fun literal(): JsonElement {
        val (text, result) = when (src[pos]) {
            't' -> "true" to JsonPrimitive(true)
            'f' -> "false" to JsonPrimitive(false)
            else -> "null" to JsonNull
        }
        pos++
        for (i in 1 until text.length) {
            if (pos >= src.length) fail(Token.EOS)
            if (src[pos] != text[i]) fail(tokenOf(src[pos]))
            pos++
        }
        return result
    }

    private fun digits() {
        while (pos < src.length && src[pos] in '0'..'9') pos++
    }

    private fun digitAt(index: Int) = index < src.length && src[index] in '0'..'9'

    private fun number(): JsonElement {
        val start = pos
        if (src[pos] == '-') {
            pos++
            if (!digitAt(pos)) fail(Token.ILLEGAL, "No number after minus sign in JSON")
        }
        if (src[pos] == '0') {
            pos++
            if (digitAt(pos)) fail(Token.NUMBER)
        } else {
            digits()
        }
        if (pos < src.length && src[pos] == '.') {
            pos++
            if (!digitAt(pos)) fail(Token.ILLEGAL, "Unterminated fractional number in JSON")
            digits()
        }
        if (pos < src.length && (src[pos] == 'e' || src[pos] == 'E')) {
            pos++
            if (pos < src.length && (src[pos] == '-' || src[pos] == '+')) pos++
            if (!digitAt(pos)) fail(Token.ILLEGAL, "Exponent part is missing a number in JSON")
            digits()
        }
        val value = src.substring(start, pos).toDouble()
        val integral = value == Math.rint(value) && kotlin.math.abs(value) <= JsonChecks.MAX_SAFE_INTEGER
        return if (integral && !(value == 0.0 && 1.0 / value < 0)) JsonPrimitive(value.toLong()) else JsonPrimitive(value)
    }

    private fun string(): String {
        pos++
        val out = StringBuilder()
        while (true) {
            if (pos >= src.length) fail(Token.ILLEGAL, "Unterminated string in JSON")
            val c = src[pos]
            when {
                c == '"' -> {
                    pos++
                    return out.toString()
                }
                c == '\\' -> escape(out)
                c < ' ' -> fail(Token.ILLEGAL, "Bad control character in string literal in JSON")
                else -> {
                    out.append(c)
                    pos++
                }
            }
        }
    }

    private fun escape(out: StringBuilder) {
        pos++
        if (pos >= src.length) fail(Token.EOS)
        val c = src[pos]
        if (c.code > LATIN1_MAX) fail(Token.ILLEGAL)
        val simple = when (c) {
            '"' -> '"'
            '\\' -> '\\'
            '/' -> '/'
            'b' -> '\b'
            'f' -> '\u000C'
            'n' -> '\n'
            'r' -> '\r'
            't' -> '\t'
            else -> null
        }
        when {
            simple != null -> {
                out.append(simple)
                pos++
            }
            c == 'u' -> {
                var code = 0
                repeat(HEX_DIGITS) {
                    pos++
                    val digit = if (pos < src.length) Character.digit(src[pos], HEX) else -1
                    if (digit < 0) fail(Token.ILLEGAL, "Bad Unicode escape in JSON")
                    code = code * HEX + digit
                }
                out.append(code.toChar())
                pos++
            }
            else -> fail(Token.ILLEGAL, "Bad escaped character in JSON")
        }
    }

    /** V8's ReportUnexpectedToken: an explicit message template, or the one LookUpErrorMessageForJsonToken picks. */
    private fun fail(token: Token, message: String? = null): Nothing {
        val at = minOf(pos, src.length)
        if (message != null) throw JsSyntaxError("$message at ${location(at)}")
        throw JsSyntaxError(
            when (token) {
                Token.EOS -> "Unexpected end of JSON input"
                Token.NUMBER -> "Unexpected number in JSON at ${location(at)}"
                Token.STRING -> "Unexpected string in JSON at ${location(at)}"
                else -> unexpectedToken(at)
            },
        )
    }

    private fun unexpectedToken(at: Int): String {
        if (src in SPECIAL) return "\"$src\" is not valid JSON"
        val token = src[at]
        if (src.length <= MIN_LENGTH_FOR_CONTEXT) return "Unexpected token '$token', \"$src\" is not valid JSON"
        return when {
            at < CONTEXT -> "Unexpected token '$token', \"${src.substring(0, at + CONTEXT)}\"... is not valid JSON"
            at < src.length - CONTEXT ->
                "Unexpected token '$token', ...\"${src.substring(at - CONTEXT, at + CONTEXT)}\"... is not valid JSON"
            else -> "Unexpected token '$token', ...\"${src.substring(at - CONTEXT)}\" is not valid JSON"
        }
    }

    /** "position N (line L column C)", counting CRLF, CR and LF as one line break each. */
    private fun location(at: Int): String {
        var line = 1
        var lineStart = 0
        var i = 0
        while (i < at) {
            if (src[i] == '\r' && i < at - 1 && src[i + 1] == '\n') i++
            if (src[i] == '\r' || src[i] == '\n') {
                line++
                lineStart = i + 1
            }
            i++
        }
        return "position $at (line $line column ${1 + i - lineStart})"
    }

    private companion object {
        const val LATIN1_MAX = 0xFF
        const val HEX = 16
        const val HEX_DIGITS = 4
        const val CONTEXT = 10
        const val MIN_LENGTH_FOR_CONTEXT = CONTEXT * 2
        val SPECIAL = setOf("[object Object]", "undefined", "Infinity", "NaN")
    }
}
