/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.context

import net.maniacos.numa.core.model.context.ContextOrigins
import net.maniacos.numa.core.model.context.IndicatorInput
import net.maniacos.numa.core.model.context.IndicatorSeries
import net.maniacos.numa.core.model.context.SourceReading

/**
 * Standalone synthetic inputs for evaluating indicator calculations. Observation timestamps stay anchored
 * so recomputation never makes synthetic evidence look fresh.
 */
object IndicatorScenarios {
    val INDICATOR_SCENARIOS: List<String> = listOf("complete", "low_coverage", "expired", "not_worn", "empty")

    private const val DAY_MS = 86_400_000L
    private const val HOUR_MS = 3_600_000L
    private const val SAMPLE_MS = 200L

    fun indicatorPreviewAllowed(capture: Boolean, developer: Boolean, emulator: Boolean): Boolean = capture && developer && emulator

    fun indicatorScenarioLabel(scenario: String): String = when (scenario) {
        "complete" -> "Completo"
        "low_coverage" -> "Cobertura baja"
        "expired" -> "Caducados"
        "not_worn" -> "Reloj retirado"
        else -> "Sin datos"
    }

    private fun observation(kind: String, at: Long, value: Double) = SourceReading(
        id = "fixture:indicators:1:$kind:$at",
        kind = kind,
        source = "fixture.indicators.$kind",
        origin = ContextOrigins.FIXTURE,
        observedAt = at,
        receivedAt = at,
        value = value,
        unit = when (kind) {
            "steps_total" -> "steps_since_boot"
            "heart_rate" -> "bpm"
            "wear" -> "boolean"
            else -> "m/s2"
        },
        quality = "receipt_time_only",
        segmentId = "fixture:indicators:boot",
        utcOffset = 0,
    )

    private fun motion(at: Long, value: Double, duration: Long) = observation("linear_acceleration_window", at, value).copy(
        startTime = at - duration,
        endTime = at,
        coverageMs = duration.toDouble(),
        sampleCount = (duration + SAMPLE_MS - 1) / SAMPLE_MS + 1,
        gapCount = 0,
        quality = "window_aggregate",
    )

    private fun pulse(at: Long, value: Double) = observation("heart_rate", at, value).copy(
        startTime = at - 20_000,
        endTime = at,
        sampleCount = 100,
        meanValue = value,
        minValue = value,
        maxValue = value,
    )

    @Suppress("MagicNumber")
    fun indicatorScenarioInput(scenario: String, anchor: Long): IndicatorInput {
        val at = if (scenario == "expired") anchor - 360_000 else anchor
        var steps = listOf(
            observation("steps_total", at - 600_000, 1000.0),
            observation("steps_total", at - 300_000, 1120.0),
            observation("steps_total", at, 1300.0),
        )
        val linear = (0 until 30).map { index ->
            motion(at - 1_800_000 + (index + 1) * 60_000L, if (scenario == "not_worn" || index < 15) 0.1 else 0.3, 60_000)
        }.toMutableList()
        val wear = mutableListOf(observation("wear", at - 1000, if (scenario == "not_worn") 0.0 else 1.0))
        val heart = mutableListOf(pulse(at, 80.0))
        val midnightUtc = Math.floorDiv(at, DAY_MS) * DAY_MS
        for (day in 1..3) {
            for (slot in 0 until 4) {
                val end = midnightUtc - day * DAY_MS + (9 + slot) * HOUR_MS
                heart += pulse(end, if (day == 1 && slot == 0) 95.0 else 70.0)
                wear += observation("wear", end - 1000, 1.0)
                linear += motion(end, 0.3, 20_000)
            }
        }
        if (scenario == "not_worn") steps = steps.map { it.copy(value = 1000.0) }
        var motionItems: List<SourceReading> = linear
        if (scenario == "low_coverage") {
            steps = steps.drop(2)
            motionItems = linear.map { it.copy(coverageMs = (it.coverageMs ?: 0.0) * 0.4) }
        }
        val series = listOf(
            IndicatorSeries("steps_total", "available", true, steps),
            IndicatorSeries("linear_acceleration_window", "available", true, motionItems),
            IndicatorSeries("wear", "available", true, wear),
            IndicatorSeries("heart_rate", "available", true, heart),
        )
        return IndicatorInput(
            now = anchor,
            origin = ContextOrigins.FIXTURE,
            series = if (scenario == "empty") series.map { it.copy(items = emptyList()) } else series,
        )
    }
}
