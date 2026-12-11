// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.context

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** A probable stay: at least ten minutes within 100 m, summarised without the individual fixes. */
data class StaySummary(
    val id: String,
    val version: String,
    val origin: String,
    val source: String,
    val precision: String,
    val firstAt: Long,
    val lastAt: Long,
    val latitude: Double,
    val longitude: Double,
    val radiusM: Double,
    val maxAccuracyM: Double,
    val samples: Int,
    val maxGapMs: Long,
    val segmentId: String,
    val timeZone: String,
    val utcOffset: Int,
    val endReason: String,
    val continuous: Boolean,
)

/** Probable stays from foreground fixes. Trigonometry uses [StrictMath] (fdlibm). Kotlin implementation of `packages/core/src/context/SpatialContext.ts`. */
object SpatialContext {
    const val STAY_VERSION: String = "probable-stay/1"
    const val STAY_MIN_MS: Long = 600_000
    const val STAY_MAX_GAP_MS: Long = 360_000
    const val STAY_MAX_ACCURACY_M: Double = 100.0
    const val STAY_RADIUS_M: Double = 100.0
    const val STAY_RETENTION_MS: Long = 14 * 86_400_000L

    /** Source label stored in every stay. */
    const val STAY_SOURCE: String = "system_location"

    internal const val MAX_WINDOW_MS: Long = 21_600_000
    internal const val MAX_OFFSET_MINUTES: Int = 840
    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
    private const val EARTH_RADIUS_M = 6_371_000.0
    private val END_REASONS = setOf(
        "ongoing", "observed_exit", "uncertain_change", "gap", "suspended", "invalid_fix", "segment_changed", "bounded_window",
    )

    /** Haversine distance in metres. */
    fun geographicDistance(aLat: Double, aLon: Double, bLat: Double, bLon: Double): Double {
        val radians = Math.PI / 180
        val dLat = (bLat - aLat) * radians
        val dLon = (bLon - aLon) * radians
        val sinLat = StrictMath.sin(dLat / 2)
        val sinLon = StrictMath.sin(dLon / 2)
        val value = sinLat * sinLat + StrictMath.cos(aLat * radians) * StrictMath.cos(bLat * radians) * (sinLon * sinLon)
        return EARTH_RADIUS_M * 2 * StrictMath.asin(StrictMath.sqrt(max(0.0, min(1.0, value))))
    }

    @Suppress("CyclomaticComplexMethod")
    fun validStay(value: StaySummary, now: Long): Boolean {
        val duration = value.lastAt - value.firstAt
        return value.version == STAY_VERSION && value.id.isNotEmpty() && value.id.length <= 200 &&
            value.origin in ContextOrigins.ALL && value.source == STAY_SOURCE && value.precision == "precise" &&
            !value.continuous && safe(value.firstAt) && safe(value.lastAt) &&
            value.firstAt >= now - STAY_RETENTION_MS && value.lastAt <= now && duration in STAY_MIN_MS..MAX_WINDOW_MS &&
            value.latitude.isFinite() && abs(value.latitude) <= 90 && value.longitude.isFinite() && abs(value.longitude) <= 180 &&
            value.radiusM.isFinite() && value.radiusM > 0 && value.radiusM <= 300 &&
            value.maxAccuracyM.isFinite() && value.maxAccuracyM > 0 && value.maxAccuracyM <= STAY_MAX_ACCURACY_M &&
            value.samples >= 3 && value.maxGapMs in 1..STAY_MAX_GAP_MS &&
            value.segmentId.isNotEmpty() && value.timeZone.isNotEmpty() && value.timeZone.length <= 100 &&
            abs(value.utcOffset) <= MAX_OFFSET_MINUTES && value.endReason in END_REASONS
    }

    internal fun safe(value: Long) = abs(value) <= MAX_SAFE_INTEGER
}

/**
 * Accumulates consecutive fixes of one boot segment, zone and offset into a probable stay. A stay ends when the
 * person leaves (observed or uncertain), when fixes stop for more than six minutes, after six hours, or when the
 * segment changes. Not thread-safe: one accumulator per capture session.
 */
class StayAccumulator {
    private class Candidate(
        val first: LocationFix,
        var lastAt: Long,
        var samples: Int,
        var x: Double,
        var y: Double,
        var z: Double,
        var maxDistance: Double,
        var maxAccuracy: Double,
        var maxGap: Long,
        val segmentId: String,
        val timeZone: String,
        val utcOffset: Int,
    )

    private var candidate: Candidate? = null

    fun reset() {
        candidate = null
    }

    private fun begin(fix: LocationFix, segment: String, timeZone: String, offset: Int) {
        val lat = fix.latitude * Math.PI / 180
        val lon = fix.longitude * Math.PI / 180
        candidate = Candidate(
            first = fix,
            lastAt = fix.observedAt,
            samples = 1,
            x = StrictMath.cos(lat) * StrictMath.cos(lon),
            y = StrictMath.cos(lat) * StrictMath.sin(lon),
            z = StrictMath.sin(lat),
            maxDistance = 0.0,
            maxAccuracy = fix.accuracy,
            maxGap = 0,
            segmentId = segment,
            timeZone = timeZone,
            utcOffset = offset,
        )
    }

    fun snapshot(reason: String = "ongoing"): StaySummary? {
        val c = candidate ?: return null
        if (c.samples < 3 || c.lastAt - c.first.observedAt < SpatialContext.STAY_MIN_MS) return null
        return StaySummary(
            id = c.first.origin + ":stay:" + c.segmentId + ":" + c.first.observedAt,
            version = SpatialContext.STAY_VERSION,
            origin = c.first.origin,
            source = SpatialContext.STAY_SOURCE,
            precision = "precise",
            firstAt = c.first.observedAt,
            lastAt = c.lastAt,
            latitude = StrictMath.atan2(c.z, StrictMath.sqrt(c.x * c.x + c.y * c.y)) * 180 / Math.PI,
            longitude = StrictMath.atan2(c.y, c.x) * 180 / Math.PI,
            radiusM = min(300.0, 2 * c.maxDistance + c.maxAccuracy),
            maxAccuracyM = c.maxAccuracy,
            samples = c.samples,
            maxGapMs = c.maxGap,
            segmentId = c.segmentId,
            timeZone = c.timeZone,
            utcOffset = c.utcOffset,
            endReason = reason,
            continuous = false,
        )
    }

    fun end(reason: String): StaySummary? = snapshot(reason).also { reset() }

    /** Adds a fix; returns the stay in force, the one that just ended, or null while there is not enough evidence. */
    fun observe(fix: LocationFix, segment: String, timeZone: String, offset: Int, now: Long): StaySummary? {
        if (!SourceContext.validFix(fix, now) || !SpatialContext.safe(fix.observedAt) ||
            fix.accuracy > SpatialContext.STAY_MAX_ACCURACY_M || segment.isEmpty() || timeZone.isEmpty() ||
            abs(offset) > SpatialContext.MAX_OFFSET_MINUTES
        ) {
            return end("invalid_fix")
        }
        val c = candidate
        if (c == null) {
            begin(fix, segment, timeZone, offset)
            return null
        }
        // Out-of-order fixes cannot move a stay backwards, and cached ones cannot manufacture independent evidence.
        if (fix.observedAt <= c.lastAt) return null
        val gap = fix.observedAt - c.lastAt
        val distance = SpatialContext.geographicDistance(c.first.latitude, c.first.longitude, fix.latitude, fix.longitude)
        val reason = when {
            fix.origin != c.first.origin || segment != c.segmentId || timeZone != c.timeZone || offset != c.utcOffset ->
                "segment_changed"
            gap > SpatialContext.STAY_MAX_GAP_MS -> "gap"
            fix.observedAt - c.first.observedAt > SpatialContext.MAX_WINDOW_MS -> "bounded_window"
            distance > SpatialContext.STAY_RADIUS_M ->
                if (distance - c.maxAccuracy - fix.accuracy > SpatialContext.STAY_RADIUS_M) "observed_exit" else "uncertain_change"
            else -> ""
        }
        if (reason.isNotEmpty()) {
            val previous = end(reason)
            begin(fix, segment, timeZone, offset)
            return previous
        }
        val lat = fix.latitude * Math.PI / 180
        val lon = fix.longitude * Math.PI / 180
        c.samples++
        c.lastAt = fix.observedAt
        c.x += StrictMath.cos(lat) * StrictMath.cos(lon)
        c.y += StrictMath.cos(lat) * StrictMath.sin(lon)
        c.z += StrictMath.sin(lat)
        c.maxDistance = max(c.maxDistance, distance)
        c.maxAccuracy = max(c.maxAccuracy, fix.accuracy)
        c.maxGap = max(c.maxGap, gap)
        return snapshot()
    }
}
