// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

/**
 * Reproduces the JavaScript regular expression behavior `packages/core` relies on (without the `u` flag), compiled for `java.util.regex` with the same meaning on the
 * JVM and on Android (whose engine is ICU, where `\w`, `\d`, `\b`, `\s` and case folding follow Unicode).
 *
 * The translation makes explicit what JS defines: `\s` is [JsText.WHITESPACE]; `\w`, `\d` and `\b` are ASCII;
 * `$` is only the end of the input; `.` excludes the four JS line terminators; and with [ignoreCase] each letter
 * matches only the case variants that JS Canonicalize treats as equal (an uppercase that crosses U+0080, such as
 * «ſ» → «S», does not count, and neither does the Kelvin sign for «k»).
 *
 * Supported subset: literals, classes with ranges, groups `(…)`, `(?:…)`, `(?=…)`, `(?!…)`, quantifiers,
 * alternation, `^`, `$` and the escapes `\s \S \w \W \d \D \b \B \n \r \t \f \v \0 \xHH \uHHHH` plus escaped
 * punctuation. Anything else fails when the pattern is built, so a pattern outside it never compiles silently.
 */
object JsRegex {
    private const val WORD = "A-Za-z0-9_"
    private const val DIGIT = "0-9"
    private val SPACE: String = JsText.WHITESPACE.map(::escape).joinToString("")

    /** JS `\b`: a word character on exactly one side, with ASCII word characters. */
    private const val BOUNDARY = "(?:(?<=[$WORD])(?![$WORD])|(?<![$WORD])(?=[$WORD]))"
    private const val NOT_BOUNDARY = "(?:(?<=[$WORD])(?=[$WORD])|(?<![$WORD])(?![$WORD]))"
    private const val ANY = "[^\\n\\r\\u2028\\u2029]"
    private const val ASCII_LIMIT = 0x80

    fun compile(source: String, ignoreCase: Boolean = false): Regex = Regex(translate(source, ignoreCase))

    /** The java.util.regex source equivalent to `/source/` (with the i flag when [ignoreCase]). */
    fun translate(source: String, ignoreCase: Boolean = false): String = Translator(source, ignoreCase).run()

    /** Collapses runs of JS whitespace into one space: `s.replace(/\s+/g, ' ')`. */
    fun collapseWhitespace(s: String): String = WHITESPACE_RUN.replace(s, " ")

    private val WHITESPACE_RUN = Regex("[$SPACE]+")

    private fun escape(c: Char): String = "\\u" + c.code.toString(16).padStart(4, '0')

    private fun isAsciiLetter(c: Char) = c in 'A'..'Z' || c in 'a'..'z'

    /** The characters that JS Canonicalize (non-u, case-insensitive) maps to the same value as [c]. */
    private fun caseVariants(c: Char): Set<Char> {
        val variants = linkedSetOf(c)
        val upper = c.uppercaseChar()
        for (other in listOf(upper, c.lowercaseChar(), c.titlecaseChar(), upper.lowercaseChar())) {
            if (other != c && canonicalize(other) == canonicalize(c)) variants += other
        }
        return variants
    }

    private fun canonicalize(c: Char): Char {
        val upper = c.toString().uppercase(java.util.Locale.ROOT)
        if (upper.length != 1) return c
        val u = upper[0]
        return if (c.code >= ASCII_LIMIT && u.code < ASCII_LIMIT) c else u
    }

    private class Translator(private val src: String, private val ignoreCase: Boolean) {
        private val out = StringBuilder()
        private var i = 0

        fun run(): String {
            while (i < src.length) {
                val c = src[i]
                when (c) {
                    '\\' -> outsideEscape()
                    '[' -> characterClass()
                    '(' -> group()
                    '.' -> { out.append(ANY); i++ }
                    '$' -> { out.append("\\z"); i++ }
                    else -> { literal(c); i++ }
                }
            }
            return out.toString()
        }

        private fun literal(c: Char) {
            val variants = if (ignoreCase) caseVariants(c) else setOf(c)
            when {
                variants.size > 1 -> out.append('[').append(variants.joinToString("") { escape(it) }).append(']')
                c in "^|?*+{}),:=!-" || c.isLetterOrDigit() || c == ' ' -> out.append(c)
                else -> out.append(escape(c))
            }
        }

        private fun group() {
            i++
            if (src.startsWith("?:", i) || src.startsWith("?=", i) || src.startsWith("?!", i)) {
                out.append('(').append(src, i, i + 2)
                i += 2
            } else {
                require(src.getOrNull(i) != '?') { "Unsupported JS group: ${src.substring(i - 1)}" }
                out.append('(')
            }
        }

        private fun outsideEscape() {
            val next = src.getOrNull(i + 1) ?: error("Incomplete escape at end of /$src/")
            i += 2
            when (next) {
                's' -> out.append("[$SPACE]")
                'S' -> out.append("[^$SPACE]")
                'w' -> out.append("[$WORD]")
                'W' -> out.append("[^$WORD]")
                'd' -> out.append("[$DIGIT]")
                'D' -> out.append("[^$DIGIT]")
                'b' -> out.append(BOUNDARY)
                'B' -> out.append(NOT_BOUNDARY)
                else -> out.append(commonEscape(next))
            }
        }

        /** Escapes with the same meaning inside and outside a class; letters JS does not define are rejected. */
        private fun commonEscape(next: Char): String = when (next) {
            'n', 'r', 't', 'f' -> "\\$next"
            'v' -> "\\u000b"
            '0' -> "\\u0000"
            'x' -> hex(2)
            'u' -> hex(4)
            else -> {
                require(!next.isLetterOrDigit()) { "Unsupported JS escape: \\$next in /$src/" }
                escape(next)
            }
        }

        private fun hex(digits: Int): String {
            val value = src.substring(i, (i + digits).coerceAtMost(src.length))
            require(value.length == digits && value.all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }) {
                "Incomplete hexadecimal escape in /$src/"
            }
            i += digits
            return escape(value.toInt(16).toChar())
        }

        private fun characterClass() {
            i++
            out.append('[')
            if (src.getOrNull(i) == '^') { out.append('^'); i++ }
            while (true) {
                val c = src.getOrNull(i) ?: error("Unclosed character class in /$src/")
                when {
                    c == ']' -> { out.append(']'); i++; return }
                    c == '\\' -> classEscape()
                    src.getOrNull(i + 1) == '-' && src.getOrNull(i + 2)?.let { it != ']' } == true -> range(c)
                    else -> { classMember(c); i++ }
                }
            }
        }

        private fun range(from: Char) {
            val to = src[i + 2]
            require(to != '\\') { "Unsupported escaped range in /$src/" }
            require(!ignoreCase || (!from.isLetter() && !to.isLetter()) || (isAsciiLetter(from) && isAsciiLetter(to))) {
                "Non-ASCII letter range with /i in /$src/"
            }
            out.append(escape(from)).append('-').append(escape(to))
            if (ignoreCase && isAsciiLetter(from) && isAsciiLetter(to)) {
                // A-Z with /i also matches a-z and the reverse; only ASCII ranges keep this simple.
                val lower = from.lowercaseChar()..to.lowercaseChar()
                val upper = from.uppercaseChar()..to.uppercaseChar()
                out.append(escape(lower.first)).append('-').append(escape(lower.last))
                out.append(escape(upper.first)).append('-').append(escape(upper.last))
            }
            i += 3
        }

        private fun classMember(c: Char) {
            val variants = if (ignoreCase) caseVariants(c) else setOf(c)
            variants.forEach { out.append(escape(it)) }
        }

        private fun classEscape() {
            val next = src.getOrNull(i + 1) ?: error("Incomplete escape in /$src/")
            i += 2
            when (next) {
                's' -> out.append(SPACE)
                'S' -> out.append("[^$SPACE]")
                'w' -> out.append(WORD)
                'W' -> out.append("[^$WORD]")
                'd' -> out.append(DIGIT)
                'D' -> out.append("[^$DIGIT]")
                'b' -> out.append("\\u0008")
                else -> out.append(commonEscape(next))
            }
        }
    }
}
