/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.context

import net.maniacos.numa.core.model.context.ContextClock
import net.maniacos.numa.core.model.context.ContextOrigins
import net.maniacos.numa.core.model.context.LocationFix
import net.maniacos.numa.core.model.context.PatternInput
import net.maniacos.numa.core.model.context.ResponseSeries
import net.maniacos.numa.core.model.context.SourceReading
import net.maniacos.numa.core.model.context.StayAccumulator
import net.maniacos.numa.core.model.context.StaySummary
import net.maniacos.numa.core.model.context.TimedResponse

/**
 * Isolated in-memory fixture for context pattern testing; never passed to device sensors,
 * repositories, or network APIs.
 */
object PatternScenarios {
    private const val MINUTE_MS = 60_000L
    private const val HOUR_MS = 3_600_000L
    private const val DAY_MS = 86_400_000L

    private fun recentHour(clock: ContextClock): Long {
        val offset = clock.utcOffset * MINUTE_MS
        return Math.floorDiv(clock.now - offset, HOUR_MS) * HOUR_MS + offset - HOUR_MS
    }

    fun patternScenario(clock: ContextClock, complete: Boolean): PatternInput {
        val steps = mutableListOf<SourceReading>()
        val stays = mutableListOf<StaySummary>()
        val recent = recentHour(clock)
        for (d in 0 until if (complete) 7 else 2) {
            val start = recent - d * DAY_MS
            for (m in 0 until 60) {
                val time = start + m * MINUTE_MS
                steps += SourceReading(
                    id = "fixture:pattern:$d:$m",
                    kind = "steps_total",
                    source = "fixture.steps_total",
                    origin = ContextOrigins.FIXTURE,
                    observedAt = time,
                    receivedAt = time,
                    value = m * 3.0,
                    unit = "steps_since_boot",
                    quality = "synthetic",
                    segmentId = "fixture:$d",
                    timeZone = clock.timeZone,
                    utcOffset = clock.utcOffset,
                )
            }
            val dwell = StayAccumulator()
            for (m in 0..10 step 5) {
                val time = start + m * MINUTE_MS
                val fix = LocationFix(19.4326, -99.1332, 20.0, time, ContextOrigins.FIXTURE)
                dwell.observe(fix, "fixture:$d", clock.timeZone, clock.utcOffset, time)?.let { stays += it }
            }
        }
        return PatternInput(clock, ContextOrigins.FIXTURE, steps, stays, "available", "available", stepsComplete = true, staysComplete = true)
    }

    fun patternResponses(clock: ContextClock, complete: Boolean): ResponseSeries {
        val start = recentHour(clock)
        val items = (0 until if (complete) 3 else 2).flatMap { day ->
            (0 until 2).map { index ->
                TimedResponse(
                    id = "fixture:response:$day:$index",
                    action = if (index != 0) "dismissed" else "accepted",
                    occurredAt = start - day * DAY_MS + index * 1000L,
                    timeZone = clock.timeZone,
                    utcOffset = clock.utcOffset,
                )
            }
        }
        return ResponseSeries("available", true, items)
    }
}
