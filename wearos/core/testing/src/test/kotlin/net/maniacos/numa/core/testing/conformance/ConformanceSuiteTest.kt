/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/**
 * Verifies every Kotlin conformance adapter against the vector suite across all four reference time zones,
 * ensuring every model and case is either verified in Kotlin or explicitly documented as uncovered.
 */
class ConformanceSuiteTest {
    private val files = ConformanceRunner.files()
    private val models = files.map { it.model }.toSet()

    @Test
    fun `the conformance directory has vectors in four time zones`() {
        assertTrue(files.isNotEmpty(), "No vectors found in ${ConformanceRunner.directory()}.")
        val zones = files.map { it.timeZone }.toSet()
        assertTrue(
            zones.containsAll(setOf("UTC", "America/Mexico_City", "America/New_York", "Asia/Kolkata")),
            "Zones: $zones",
        )
    }

    @Test
    fun `every model is covered or explicitly listed as uncovered, never both`() {
        val covered = ConformanceAdapters.byModel.keys
        val missing = models - covered - UNCOVERED_MODELS.keys
        assertEquals(emptySet<String>(), missing, "Models without a Kotlin adapter or uncovered rationale.")
        val both = covered intersect UNCOVERED_MODELS.keys
        assertEquals(emptySet<String>(), both, "Models covered in Kotlin must not appear in UNCOVERED_MODELS.")
        val stale = (covered + UNCOVERED_MODELS.keys) - models
        assertEquals(emptySet<String>(), stale, "Models that no longer have vector files.")
    }

    @Test
    fun `a covered model adapts every one of its cases`() {
        for (file in files) {
            val adapters = ConformanceAdapters.byModel[file.model] ?: continue
            val missing = file.cases.map { it.id }.filterNot { it in adapters }
            assertEquals(emptyList<String>(), missing, "${file.file.name}: cases missing a Kotlin adapter.")
        }
    }

    @TestFactory
    fun `covered models match the conformance vectors`(): List<DynamicTest> = files.flatMap { file ->
        val adapters = ConformanceAdapters.byModel[file.model].orEmpty()
        val context = ConformanceRunner.context(file)
        file.cases.mapNotNull { case ->
            val adapter = adapters[case.id] ?: return@mapNotNull null
            DynamicTest.dynamicTest("${file.model} · ${file.timeZone} · ${case.id}") {
                val difference = ConformanceRunner.difference(case.result, adapter.run(context))
                assertEquals(null, difference, "${file.file.name} ${case.id}")
            }
        }
    }
}
