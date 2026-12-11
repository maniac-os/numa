// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Locale

/** Reproduces the JavaScript Date semantics `packages/core` relies on. */
object JsDate {
    /**
     * Date.prototype.toISOString (and so JSON.stringify of a Date): always milliseconds and "Z"; years outside
     * 0–9999 use the expanded form ±YYYYYY.
     */
    fun toIsoString(epochMillis: Long): String {
        val t = Instant.ofEpochMilli(epochMillis).atOffset(ZoneOffset.UTC)
        val year = t.year
        val y = when (year) {
            in 0..9999 -> year.toString().padStart(4, '0')
            else -> (if (year < 0) "-" else "+") + kotlin.math.abs(year).toString().padStart(6, '0')
        }
        return String.format(
            Locale.ROOT,
            "%s-%02d-%02dT%02d:%02d:%02d.%03dZ",
            y,
            t.monthValue, t.dayOfMonth, t.hour, t.minute, t.second, t.nano / NANOS_PER_MILLI,
        )
    }

    /**
     * Date.prototype.toDateString in [zone]: "Sun Dec 06 2026", always with English names whatever the
     * device language.
     */
    fun toDateString(epochMillis: Long, zone: ZoneId): String {
        val t = Instant.ofEpochMilli(epochMillis).atZone(zone)
        val year = t.year
        val y = if (year < 0) "-" + kotlin.math.abs(year).toString().padStart(6, '0') else year.toString().padStart(4, '0')
        val day = DAYS[t.dayOfWeek.value % DAYS.size]
        val month = MONTHS[t.monthValue - 1]
        return "$day $month ${t.dayOfMonth.toString().padStart(2, '0')} $y"
    }

    /**
     * Date.prototype.getTimezoneOffset in [zone]: minutes from local time to UTC, so zones west of Greenwich are
     * positive (Mexico City is 360).
     */
    fun timezoneOffset(epochMillis: Long, zone: ZoneId): Int =
        -zone.rules.getOffset(Instant.ofEpochMilli(epochMillis)).totalSeconds / SECONDS_PER_MINUTE

    /** `new Date(epochMillis).getUTCHours()`. */
    fun utcHours(epochMillis: Long): Int = Math.floorMod(epochMillis, DAY_MS).div(HOUR_MS).toInt()

    /** `new Date(epochMillis).toISOString().slice(0, 10)`: the UTC day as yyyy-MM-dd. */
    fun isoDay(epochMillis: Long): String = toIsoString(epochMillis).substringBefore('T')

    private val DAYS = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
    private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    private const val NANOS_PER_MILLI = 1_000_000
    private const val SECONDS_PER_MINUTE = 60
    private const val HOUR_MS = 3_600_000L
    private const val DAY_MS = 86_400_000L
}
