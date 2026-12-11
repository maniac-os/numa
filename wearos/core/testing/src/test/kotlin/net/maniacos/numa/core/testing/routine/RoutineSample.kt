/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.routine

import net.maniacos.numa.core.model.routine.RoutineEvent
import net.maniacos.numa.core.model.routine.RoutineSuggestions
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/** Synthetic routine history for offline testing; kept in test sources outside shipped code. */
object RoutineSample {
    private const val HOUR = 3_600_000L

    private fun atMinute(day: Long, offsetDays: Int, minute: Int, zone: ZoneId): Long =
        LocalDateTime.ofInstant(Instant.ofEpochMilli(day), zone).toLocalDate().atStartOfDay()
            .plusDays(offsetDays.toLong()).plusMinutes(minute.toLong()).atZone(zone).toInstant().toEpochMilli()

    fun sampleRoutine(now: Long, zone: ZoneId): List<RoutineEvent> {
        val today = atMinute(now, 0, 0, zone)
        var log = emptyList<RoutineEvent>()
        listOf(12 * 60, 12 * 60 + 30, 12 * 60 + 45).forEachIndexed { index, minute ->
            val dueAt = atMinute(today, 1 - 7 * (index + 1), minute, zone)
            log = RoutineSuggestions.appendRoutineEvent(log, "Tarea para mañana", dueAt, "user", dueAt - 3 * HOUR)
        }
        for (offset in 1..6) {
            val dueAt = atMinute(today, -offset, 21 * 60, zone)
            log = RoutineSuggestions.appendRoutineEvent(log, "Tomar medicina", dueAt, "user", dueAt - HOUR)
        }
        return RoutineSuggestions.sanitizedRoutineLog(log, now)
    }
}
