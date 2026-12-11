// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

/** Where java.util.regex and JavaScript (without the u flag) disagree, the translation follows JavaScript. */
class JsRegexTest {
    @Test
    fun `word boundary uses ASCII word characters`() {
        val claim = JsRegex.compile("\\bya quedó\\b", ignoreCase = true)
        // «ó» is not a word character in JS, so «quedó.» has no boundary after it and «quedóX» has one.
        assertFalse(claim.containsMatchIn("Ya quedó."))
        assertTrue(claim.containsMatchIn("ya quedóX"))
        val done = JsRegex.compile("\\bprogramado\\b", ignoreCase = true)
        assertTrue(done.containsMatchIn("PROGRAMADO hoy"))
        assertFalse(done.containsMatchIn("reprogramado"))
        assertTrue(done.containsMatchIn("programadoñ"))
        assertTrue(JsRegex.compile("a\\Bb").containsMatchIn("ab"))
    }

    @Test
    fun `whitespace is the ECMAScript set`() {
        val space = JsRegex.compile("^\\s$")
        for (c in listOf(" ", "﻿", " ", "　", "\u000B")) assertTrue(space.containsMatchIn(c), c)
        for (c in listOf("\u0085", "​", "᠎")) assertFalse(space.containsMatchIn(c), c)
        assertTrue(JsRegex.compile("^[\\s]$").containsMatchIn("﻿"))
        assertEquals("a b", JsRegex.collapseWhitespace("a  \t b"))
        assertEquals("a​b", JsRegex.collapseWhitespace("a​b"))
    }

    @Test
    fun `dollar is only the end of the input and dot follows JS line terminators`() {
        assertFalse(JsRegex.compile("a$").containsMatchIn("a\n"))
        assertTrue(JsRegex.compile("^.$").containsMatchIn("\u0085"))
        assertFalse(JsRegex.compile("^.$").containsMatchIn(" "))
    }

    @Test
    fun `ignoring case does not cross U+0080 and keeps non-ASCII pairs`() {
        assertFalse(JsRegex.compile("s", ignoreCase = true).containsMatchIn("ſ"))
        assertFalse(JsRegex.compile("k", ignoreCase = true).containsMatchIn("K"))
        assertTrue(JsRegex.compile("ó", ignoreCase = true).containsMatchIn("Ó"))
        assertTrue(JsRegex.compile("fr[ií]o", ignoreCase = true).containsMatchIn("FRÍO"))
        assertTrue(JsRegex.compile("[a-c]", ignoreCase = true).containsMatchIn("B"))
        assertFalse(JsRegex.compile("fr[ií]o").containsMatchIn("FRÍO"))
    }

    @Test
    fun `digit and word classes are ASCII`() {
        assertFalse(JsRegex.compile("^\\w$").containsMatchIn("é"))
        assertFalse(JsRegex.compile("^\\d$").containsMatchIn("٣"))
        assertTrue(JsRegex.compile("^\\W$").containsMatchIn("é"))
    }

    @Test
    fun `punctuation, groups and escapes keep their JS meaning`() {
        val edges = JsRegex.compile("^[«\"'¿¡\\s]+|[»\"'?!.\\s]+$")
        assertEquals("Agua", edges.replace(" ¿Agua?! ", ""))
        assertEquals("«x»", JsRegex.compile("«([^»]+)»").find("di «x» hoy")?.value)
        assertTrue(JsRegex.compile("^(?:a|b)+(?=c)").containsMatchIn("abac"))
        assertTrue(JsRegex.compile("[[]").containsMatchIn("["))
        assertTrue(JsRegex.compile("\\x41\\u0042\\v").containsMatchIn("AB\u000B"))
    }

    @Test
    fun `patterns outside the supported subset fail when built`() {
        assertThrows<IllegalArgumentException> { JsRegex.translate("(?<n>a)") }
        assertThrows<IllegalArgumentException> { JsRegex.translate("\\p{L}") }
        assertThrows<IllegalArgumentException> { JsRegex.translate("[á-é]", ignoreCase = true) }
    }
}
