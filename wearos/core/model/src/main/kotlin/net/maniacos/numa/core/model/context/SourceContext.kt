// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.context

import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.json.JsonChecks
import java.time.ZoneId
import kotlin.math.abs

/** Where a reading comes from: «device», «emulator» or «fixture». */
object ContextOrigins {
    const val DEVICE = "device"
    const val EMULATOR = "emulator"
    const val FIXTURE = "fixture"
    val ALL: List<String> = listOf(DEVICE, EMULATOR, FIXTURE)
}

/** A foreground sensor observation kept on the watch. */
data class SourceReading(
    val id: String,
    val kind: String,
    val source: String,
    val origin: String,
    val observedAt: Long,
    val receivedAt: Long,
    val value: Double,
    val unit: String,
    val quality: String,
    val minValue: Double? = null,
    val maxValue: Double? = null,
    val meanValue: Double? = null,
    val gapCount: Long? = null,
    val trigger: String? = null,
    val coverageMs: Double? = null,
    val timeZone: String? = null,
    val localDay: String? = null,
    val utcOffset: Int? = null,
    val sensorTimestamp: Long? = null,
    val sampleCount: Long? = null,
    val segmentId: String? = null,
    val startTime: Long? = null,
    val endTime: Long? = null,
)

/** The availability of one kind of source. */
data class SourceState(val kind: String, val status: String, val updatedAt: Long)

/** A location fix as it arrives, before it becomes a coarse area or part of a stay. */
data class LocationFix(
    val latitude: Double,
    val longitude: Double,
    val accuracy: Double,
    val observedAt: Long,
    val origin: String,
)

/** Validity, retention and step counting of sensor readings. Kotlin implementation of `packages/core/src/context/SourceContext.ts`. */
object SourceContext {
    private const val DAY_MS = 86_400_000L
    private const val FIX_MAX_AGE_MS = 300_000L
    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
    private val WINDOW_KINDS = setOf(
        "acceleration", "linear_acceleration", "acceleration_window", "linear_acceleration_window", "sleep", "workout",
    )

    fun validReading(item: SourceReading, now: Long): Boolean {
        if (item.id.isEmpty() || item.source.isEmpty() || !item.value.isFinite() ||
            item.observedAt !in 0..minOf(now, MAX_SAFE_INTEGER) || item.quality == "invalid"
        ) {
            return false
        }
        if (item.kind == "sleep" || item.kind == "workout") {
            val start = item.startTime ?: return false
            val end = item.endTime ?: return false
            if (end <= start || end > now) return false
        }
        return when (item.kind) {
            "steps_total", "steps_daily" -> JsonChecks.isSafeInteger(item.value) && item.value >= 0
            "wear" -> item.value == 0.0 || item.value == 1.0
            "heart_rate" -> item.value > 0 && item.unit == "bpm"
            else -> item.kind in WINDOW_KINDS && item.value >= 0
        }
    }

    /** Steps between two snapshots of the same boot counter, or null when they cannot be compared. */
    fun stepDelta(before: SourceReading, after: SourceReading): Long? {
        val segment = before.segmentId
        val comparable = !segment.isNullOrEmpty() && !after.segmentId.isNullOrEmpty() &&
            JsonChecks.isSafeInteger(before.value) && before.value >= 0 &&
            JsonChecks.isSafeInteger(after.value) && after.value >= 0 &&
            segment == after.segmentId && before.kind == "steps_total" && after.kind == before.kind &&
            before.origin == after.origin && before.source == after.source &&
            after.observedAt > before.observedAt && after.value >= before.value
        return if (comparable) (after.value - before.value).toLong() else null
    }

    /** A fix inside the globe, with a positive accuracy and at most five minutes old. */
    fun validFix(fix: LocationFix, now: Long): Boolean =
        fix.latitude.isFinite() && abs(fix.latitude) <= 90 && fix.longitude.isFinite() && abs(fix.longitude) <= 180 &&
            fix.accuracy.isFinite() && fix.accuracy > 0 && fix.observedAt <= now && now - fix.observedAt <= FIX_MAX_AGE_MS

    fun retentionMs(kind: String): Long = (if (kind == "sleep" || kind == "workout") 30 else 14) * DAY_MS

    fun retainedReadings(items: List<SourceReading>, now: Long, origin: String): List<SourceReading> =
        items.filter { it.origin == origin && validReading(it, now) && now - it.observedAt <= retentionMs(it.kind) }

    /** Steps observed today between consecutive snapshots of the same local day, offset and boot. */
    fun observedStepsToday(items: List<SourceReading>, now: Long, zone: ZoneId): Long {
        val today = JsDate.toDateString(now, zone)
        val offset = JsDate.timezoneOffset(now, zone)
        val sorted = items.filter { it.kind == "steps_total" && validReading(it, now) }.sortedBy { it.observedAt }
        var total = 0L
        for (i in 1 until sorted.size) {
            val before = sorted[i - 1]
            val after = sorted[i]
            if (before.localDay != today || after.localDay != before.localDay || before.utcOffset != offset ||
                after.utcOffset != before.utcOffset
            ) {
                continue
            }
            stepDelta(before, after)?.let { total += it }
        }
        return total
    }
}
