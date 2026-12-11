/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** Unit tests for [ConformanceRunner]: structural objects, strict strings, numeric equality, and error cases. */
class ConformanceRunnerTest {
    private fun j(text: String) = Json.parseToJsonElement(text)

    @Test
    fun `object key order does not matter`() {
        assertNull(ConformanceRunner.difference(j("""{"a":1,"b":[1,2]}"""), j("""{"b":[1,2],"a":1}""")))
    }

    @Test
    fun `numbers compare by value`() {
        assertNull(ConformanceRunner.difference(j("[1, 0.5, 1e21]"), j("[1.0, 0.50, 1000000000000000000000]")))
        assertNotNull(ConformanceRunner.difference(j("[0.30000000000000004]"), j("[0.3]")))
    }

    @Test
    fun `strings compare byte for byte`() {
        assertNotNull(ConformanceRunner.difference(j("\"ñ\""), j("\"ñ\"")))
        assertNotNull(ConformanceRunner.difference(j("\"1\""), j("1")))
        assertNull(ConformanceRunner.difference(j("\"{\\\"a\\\":1}\""), j("\"{\\\"a\\\":1}\"")))
    }

    @Test
    fun `arrays keep their order and size`() {
        assertEquals("$: 2 elements in expected, 1 in Kotlin", ConformanceRunner.difference(j("[1,2]"), j("[1]")))
        assertEquals("$[0]: expected = 1, Kotlin = 2", ConformanceRunner.difference(j("[1,2]"), j("[2,1]")))
    }

    @Test
    fun `missing and extra keys are reported with their path`() {
        assertEquals("$.a.b missing in Kotlin", ConformanceRunner.difference(j("""{"a":{"b":1}}"""), j("""{"a":{}}""")))
        assertEquals("$.c unexpected in Kotlin", ConformanceRunner.difference(j("""{}"""), j("""{"c":null}""")))
    }

    @Test
    fun `null booleans and strings do not mix`() {
        assertNotNull(ConformanceRunner.difference(j("null"), j("false")))
        assertNotNull(ConformanceRunner.difference(j("true"), j("\"true\"")))
        assertNull(ConformanceRunner.difference(j("null"), j("null")))
    }

    @Test
    fun `a case that throws expects the same error, not null`() {
        val file = kotlin.io.path.createTempFile(suffix = ".json").toFile()
        try {
            file.writeText(
                """{"schema":"numa-conformance/1","model":"M","source":null,"timeZone":"UTC","now":1,""" +
                    """"cases":[{"id":"bad","error":"Message"},{"id":"ok","result":null}]}""",
            )
            val cases = ConformanceRunner.parse(file).cases
            assertEquals(errorResult("Message"), cases[0].result)
            assertNotNull(ConformanceRunner.difference(cases[0].result, j("null")))
            assertNull(ConformanceRunner.difference(cases[1].result, j("null")))
        } finally {
            file.delete()
        }
    }

    @Test
    fun `every conformance file parses with its frozen clock and zone`() {
        for (file in ConformanceRunner.files()) {
            val context = ConformanceRunner.context(file)
            assertEquals(file.timeZone, context.zone.id, file.file.name)
            assertEquals(file.now, context.now, file.file.name)
        }
    }
}
