// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.context

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** A coarse area around a fix; the precise point is never kept. */
data class AreaObservation(
    val id: String,
    val origin: String,
    val observedAt: Long,
    val south: Double,
    val north: Double,
    val west: Double,
    val east: Double,
    val accuracy: Double,
)

/** Coarse areas for capture. Kotlin implementation of `packages/core/src/context/CapturePolicy.ts`. */
object CapturePolicy {
    private const val LAT_STEP = 0.02
    private const val METERS_PER_DEGREE = 110_000.0

    /**
     * A grid cell of 0.02° of latitude (and the matching longitude) whose bounds grow outwards to include the
     * measurement uncertainty. Near the poles or the antimeridian it spans every longitude. Trigonometry uses
     * [StrictMath] (fdlibm), so the bounds are the same on every device.
     */
    fun coarseArea(fix: LocationFix): AreaObservation {
        val cosine = StrictMath.cos(fix.latitude * Math.PI / 180)
        val lonStep = if (cosine < 0.01) 360.0 else min(360.0, LAT_STEP / cosine)
        val uncertainty = fix.accuracy / METERS_PER_DEGREE
        val spread = uncertainty / max(cosine, 0.001)
        val wraps = abs(fix.longitude) + spread >= 180 || cosine < 0.01
        return AreaObservation(
            id = fix.origin + ":area:" + fix.observedAt,
            origin = fix.origin,
            observedAt = fix.observedAt,
            south = max(-90.0, floor((fix.latitude - uncertainty) / LAT_STEP) * LAT_STEP),
            north = min(90.0, (floor((fix.latitude + uncertainty) / LAT_STEP) + 1) * LAT_STEP),
            west = if (wraps) -180.0 else max(-180.0, floor((fix.longitude - spread) / lonStep) * lonStep),
            east = if (wraps) 180.0 else min(180.0, (floor((fix.longitude + spread) / lonStep) + 1) * lonStep),
            accuracy = fix.accuracy,
        )
    }
}
