/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import net.maniacos.numa.core.model.context.AreaObservation
import net.maniacos.numa.core.model.context.CapturePolicy
import net.maniacos.numa.core.model.context.ContextClock
import net.maniacos.numa.core.model.context.ContextIndicator
import net.maniacos.numa.core.model.context.ContextIndicators
import net.maniacos.numa.core.model.context.ContextPatterns
import net.maniacos.numa.core.model.context.DeclaredCommitment
import net.maniacos.numa.core.model.context.IndicatorCoverage
import net.maniacos.numa.core.model.context.LocationFix
import net.maniacos.numa.core.model.context.PatternResult
import net.maniacos.numa.core.model.context.SourceContext
import net.maniacos.numa.core.model.context.SourceReading
import net.maniacos.numa.core.model.context.SpatialContext
import net.maniacos.numa.core.model.context.StayAccumulator
import net.maniacos.numa.core.model.context.StaySummary
import net.maniacos.numa.core.model.context.TemporalContext
import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import net.maniacos.numa.core.testing.context.IndicatorScenarios
import net.maniacos.numa.core.testing.context.PatternScenarios
import java.time.Instant

/**
 * Kotlin adapters for `SourceContext`, `CapturePolicy`, `SpatialContext`, `ContextPatterns`, and
 * `ContextIndicators` conformance vectors.
 */
internal object ContextConformance {
    private const val DAY = 86_400_000L

    /**
     * `Intl.DateTimeFormat().resolvedOptions().timeZone` returns ICU's canonical zone id, which still maps
     * `Asia/Kolkata` to `Asia/Calcutta`. The zone label is opaque to the domain models.
     */
    fun intlZone(ctx: ConformanceContext): String = ICU_CANONICAL[ctx.zone.id] ?: ctx.zone.id

    private val ICU_CANONICAL = mapOf("Asia/Kolkata" to "Asia/Calcutta")

    private fun fix(t: Long, latitude: Double = 19.4326, longitude: Double = -99.1332, accuracy: Double = 20.0, origin: String = "device") =
        LocationFix(latitude, longitude, accuracy, t, origin)

    @Suppress("LongParameterList")
    private fun reading(
        now: Long,
        id: String = "r1",
        kind: String = "steps_total",
        origin: String = "device",
        observedAt: Long = now - 60_000,
        value: Double = 1200.0,
        unit: String = "steps_since_boot",
        quality: String = "measured",
        segmentId: String = "boot-1",
        startTime: Long? = null,
        endTime: Long? = null,
        localDay: String? = null,
        utcOffset: Int? = null,
    ) = SourceReading(
        id = id, kind = kind, source = "sensor.pedometer", origin = origin, observedAt = observedAt, receivedAt = observedAt,
        value = value, unit = unit, quality = quality, segmentId = segmentId, startTime = startTime, endTime = endTime,
        localDay = localDay, utcOffset = utcOffset,
    )

    fun stay(s: StaySummary?): JsonElement = s?.let {
        obj(
            "id" to it.id, "version" to it.version, "origin" to it.origin, "source" to it.source, "precision" to it.precision,
            "firstAt" to it.firstAt, "lastAt" to it.lastAt, "latitude" to it.latitude, "longitude" to it.longitude,
            "radiusM" to it.radiusM, "maxAccuracyM" to it.maxAccuracyM, "samples" to it.samples, "maxGapMs" to it.maxGapMs,
            "segmentId" to it.segmentId, "timeZone" to it.timeZone, "utcOffset" to it.utcOffset, "endReason" to it.endReason,
            "continuous" to it.continuous,
        )
    } ?: JsonNull

    private fun area(a: AreaObservation) = obj(
        "id" to a.id, "origin" to a.origin, "observedAt" to a.observedAt, "south" to a.south, "north" to a.north,
        "west" to a.west, "east" to a.east, "accuracy" to a.accuracy,
    )

    val source: Map<String, ConformanceAdapter> = mapOf(
        "valid-reading.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            of(
                listOf(
                    reading(now), reading(now, value = 1.5), reading(now, value = -1.0), reading(now, observedAt = now + 1),
                    reading(now, quality = "invalid"), reading(now, id = ""),
                    reading(now, kind = "wear", value = 1.0, unit = "boolean"), reading(now, kind = "wear", value = 2.0),
                    reading(now, kind = "heart_rate", value = 72.0, unit = "bpm"), reading(now, kind = "heart_rate", value = 72.0, unit = "hz"),
                    reading(now, kind = "linear_acceleration_window", value = 0.4, unit = "m/s2"),
                    reading(now, kind = "sleep", value = 1.0, startTime = now - 7_200_000, endTime = now - 60_000),
                    reading(now, kind = "sleep", value = 1.0, startTime = now, endTime = now - 1),
                    reading(now, kind = "mystery", value = 1.0),
                ).map { SourceContext.validReading(it, now) },
            )
        },
        "step-delta.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            of(
                listOf(
                    reading(now) to reading(now, value = 1500.0, observedAt = now),
                    reading(now) to reading(now, value = 1100.0, observedAt = now),
                    reading(now) to reading(now, value = 1500.0, segmentId = "boot-2"),
                    reading(now, segmentId = "") to reading(now, value = 1500.0),
                    reading(now) to reading(now, value = 1.5),
                ).map { (a, b) -> SourceContext.stepDelta(a, b) },
            )
        },
        "valid-fix.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            of(
                listOf(
                    fix(now), fix(now + 1), fix(now, latitude = 91.0), fix(now, longitude = -181.0), fix(now, accuracy = 0.0),
                    fix(now, accuracy = Double.NaN), fix(now - 400_000), fix(now, origin = "emulator"),
                ).map { SourceContext.validFix(it, now) },
            )
        },
        "retention" to ConformanceAdapter { ctx ->
            val now = ctx.now
            val items = listOf(
                reading(now), reading(now, id = "old", observedAt = now - 15 * DAY), reading(now, id = "emu", origin = "emulator"),
                reading(
                    now, id = "sleep", kind = "sleep", value = 1.0, startTime = now - 20 * DAY, endTime = now - 20 * DAY + 3_600_000,
                    observedAt = now - 20 * DAY,
                ),
            )
            obj(
                "kinds" to listOf("steps_total", "sleep", "workout", "wear").map(SourceContext::retentionMs),
                "kept" to SourceContext.retainedReadings(items, now, "device").map { it.id },
            )
        },
        "steps-today" to ConformanceAdapter { ctx ->
            val now = ctx.now
            val start = Instant.ofEpochMilli(now).atZone(ctx.zone).toLocalDate().atTime(0, 5).atZone(ctx.zone).toInstant().toEpochMilli()
            val series = listOf(
                Triple(start - 600_000, 900.0, "b1"), Triple(start + 60_000, 1000.0, "b1"), Triple(start + 3_600_000, 1600.0, "b1"),
                Triple(start + 7_200_000, 50.0, "b2"), Triple(start + 7_300_000, 400.0, "b2"), Triple(start + 7_400_000, 380.0, "b2"),
            ).filter { it.first <= now }.mapIndexed { i, (t, v, s) ->
                reading(
                    now, id = "s$i", observedAt = t, value = v, segmentId = s, localDay = JsDate.toDateString(t, ctx.zone),
                    utcOffset = JsDate.timezoneOffset(t, ctx.zone),
                )
            }
            obj("n" to series.size, "steps" to SourceContext.observedStepsToday(series, now, ctx.zone))
        },
        "steps-today.absolute" to ConformanceAdapter { ctx ->
            val now = ctx.now
            val series = (0..20).map { i ->
                val t = now - (20 - i) * 3_600_000L
                reading(
                    now, id = "a$i", observedAt = t, value = 100.0 * i * i, localDay = JsDate.toDateString(t, ctx.zone),
                    utcOffset = JsDate.timezoneOffset(t, ctx.zone),
                )
            }
            of(SourceContext.observedStepsToday(series, now, ctx.zone))
        },
    )

    val capture: Map<String, ConformanceAdapter> = mapOf(
        "coarse-area.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            of(
                listOf(
                    fix(now), fix(now, accuracy = 1500.0), fix(now, latitude = 0.0, longitude = 0.0), fix(now, latitude = 89.999, longitude = 10.0),
                    fix(now, latitude = -33.8688, longitude = 151.2093, accuracy = 65.0), fix(now, latitude = 64.1, longitude = 179.999, accuracy = 300.0),
                    fix(now, latitude = 19.42, longitude = -99.12, accuracy = 5.0),
                ).map { area(CapturePolicy.coarseArea(it)) },
            )
        },
    )

    private class Step(
        val t: Long,
        val latitude: Double = 19.4326,
        val accuracy: Double = 20.0,
        val segment: String? = null,
        val zone: String? = null,
        val offset: Int? = null,
    )

    private fun scenario(ctx: ConformanceContext, vararg steps: Step): JsonElement {
        val accumulator = StayAccumulator()
        val offset = JsDate.timezoneOffset(ctx.now, ctx.zone)
        val observed = steps.map {
            accumulator.observe(
                fix(it.t, latitude = it.latitude, accuracy = it.accuracy), it.segment ?: "boot", it.zone ?: intlZone(ctx),
                it.offset ?: offset, maxOf(it.t, ctx.now - 3_600_000),
            )
        }
        val snapshot = accumulator.snapshot()
        return obj("observed" to observed.map(::stay), "snapshot" to stay(snapshot), "ended" to stay(accumulator.end("suspended")))
    }

    private fun threeFixes(ctx: ConformanceContext): StaySummary? {
        val t0 = ctx.now - 1_800_000
        val accumulator = StayAccumulator()
        val offset = JsDate.timezoneOffset(ctx.now, ctx.zone)
        listOf(t0, t0 + 300_000, t0 + 600_000).forEach { accumulator.observe(fix(it), "boot", intlZone(ctx), offset, maxOf(it, ctx.now - 3_600_000)) }
        return accumulator.snapshot()
    }

    val spatial: Map<String, ConformanceAdapter> = mapOf(
        "constants" to ConformanceAdapter {
            obj(
                "v" to SpatialContext.STAY_VERSION, "min" to SpatialContext.STAY_MIN_MS, "gap" to SpatialContext.STAY_MAX_GAP_MS,
                "acc" to SpatialContext.STAY_MAX_ACCURACY_M, "radius" to SpatialContext.STAY_RADIUS_M, "retention" to SpatialContext.STAY_RETENTION_MS,
            )
        },
        "distance.matrix" to ConformanceAdapter {
            of(
                listOf(
                    listOf(19.4326, -99.1332, 19.4326, -99.1332), listOf(19.4326, -99.1332, 19.4336, -99.1332), listOf(0.0, 0.0, 0.0, 1.0),
                    listOf(0.0, 179.9, 0.0, -179.9), listOf(89.9, 0.0, 89.9, 180.0),
                ).map { (a, b, c, d) -> SpatialContext.geographicDistance(a, b, c, d) },
            )
        },
        "stay.three-fixes" to ConformanceAdapter { ctx -> val t0 = ctx.now - 1_800_000; scenario(ctx, Step(t0), Step(t0 + 300_000), Step(t0 + 600_000)) },
        "stay.too-short" to ConformanceAdapter { ctx -> val t0 = ctx.now - 1_800_000; scenario(ctx, Step(t0), Step(t0 + 300_000), Step(t0 + 590_000)) },
        "stay.gap" to ConformanceAdapter { ctx ->
            val t0 = ctx.now - 1_800_000
            scenario(ctx, Step(t0), Step(t0 + 300_000), Step(t0 + 700_000), Step(t0 + 1_000_000))
        },
        "stay.poor-accuracy" to ConformanceAdapter { ctx ->
            val t0 = ctx.now - 1_800_000
            scenario(ctx, Step(t0), Step(t0 + 300_000, accuracy = 101.0), Step(t0 + 600_000))
        },
        "stay.exit-uncertain-vs-observed" to ConformanceAdapter { ctx ->
            val t0 = ctx.now - 1_800_000
            of(listOf(0.001, 0.01).map { d -> scenario(ctx, Step(t0), Step(t0 + 300_000), Step(t0 + 600_000), Step(t0 + 900_000, latitude = 19.4326 + d)) })
        },
        "stay.segment-zone-offset" to ConformanceAdapter { ctx ->
            val t0 = ctx.now - 1_800_000
            of(
                listOf(
                    Step(t0 + 600_000, segment = "new"), Step(t0 + 600_000, segment = "boot", zone = "UTC"),
                    Step(t0 + 600_000, segment = "boot", zone = intlZone(ctx), offset = 7),
                ).map { last -> scenario(ctx, Step(t0), Step(t0 + 300_000), last) },
            )
        },
        "stay.duplicates" to ConformanceAdapter { ctx ->
            val t0 = ctx.now - 1_800_000
            scenario(ctx, Step(t0), Step(t0), Step(t0), Step(t0 - 1), Step(t0 + 300_000), Step(t0 + 600_000))
        },
        "valid-stay.matrix" to ConformanceAdapter { ctx ->
            val s = threeFixes(ctx) ?: return@ConformanceAdapter JsonNull
            of(
                listOf(s, s.copy(lastAt = ctx.now + 1), s.copy(firstAt = s.lastAt), s.copy(version = "x")).map { SpatialContext.validStay(it, ctx.now) } +
                    SpatialContext.validStay(s, ctx.now + SpatialContext.STAY_RETENTION_MS + 1),
            )
        },
    )

    private fun clock(ctx: ConformanceContext) = ContextClock(ctx.now, intlZone(ctx), JsDate.timezoneOffset(ctx.now, ctx.zone))

    private fun patterns(r: PatternResult) = obj(
        "version" to r.version, "origin" to r.origin, "computedAt" to r.computedAt, "validUntil" to r.validUntil,
        "activityValidUntil" to r.activityValidUntil, "zoneValidUntil" to r.zoneValidUntil, "timeZone" to r.timeZone,
        "utcOffset" to r.utcOffset, "activityStatus" to r.activityStatus, "zoneStatus" to r.zoneStatus,
        "windows" to r.windows.map {
            obj("hour" to it.hour, "days" to it.days, "activeDays" to it.activeDays, "minimumCoverage" to it.minimumCoverage, "evidenceIds" to it.evidenceIds)
        },
        "zones" to r.zones.map {
            obj(
                "latitude" to it.latitude, "longitude" to it.longitude, "radiusM" to it.radiusM, "days" to it.days, "stays" to it.stays,
                "lastAt" to it.lastAt, "evidenceIds" to it.evidenceIds,
            )
        },
        "stayCount" to r.stayCount, "latestStay" to stay(r.latestStay),
    )

    private fun temporal(t: TemporalContext) = obj(
        "version" to t.version, "computedAt" to t.computedAt, "timeZone" to t.timeZone, "utcOffset" to t.utcOffset, "hour" to t.hour,
        "preferredSuggestionTime" to t.preferredSuggestionTime, "preferenceSource" to t.preferenceSource,
        "commitments" to t.commitments.map { obj("id" to it.id, "title" to it.title, "dueAt" to it.dueAt) },
        "availability" to t.availability, "responseStatus" to t.responseStatus,
        "responseTrends" to t.responseTrends.map {
            obj(
                "window" to it.window, "days" to it.days, "responses" to it.responses, "accepted" to it.accepted, "dismissed" to it.dismissed,
                "snoozed" to it.snoozed, "corrected" to it.corrected, "completed" to it.completed, "evidenceIds" to it.evidenceIds,
            )
        },
    )

    val patterns: Map<String, ConformanceAdapter> = mapOf(
        "version" to ConformanceAdapter { of(ContextPatterns.PATTERN_VERSION) },
        "derive.complete" to ConformanceAdapter { ctx -> patterns(ContextPatterns.derivePatterns(PatternScenarios.patternScenario(clock(ctx), true))) },
        "derive.sparse" to ConformanceAdapter { ctx -> patterns(ContextPatterns.derivePatterns(PatternScenarios.patternScenario(clock(ctx), false))) },
        "derive.truncated" to ConformanceAdapter { ctx ->
            val input = PatternScenarios.patternScenario(clock(ctx), true)
            patterns(ContextPatterns.derivePatterns(input.copy(steps = input.steps.take(360))))
        },
        "temporal.matrix" to ConformanceAdapter { ctx ->
            val c = clock(ctx)
            of(
                listOf(
                    Triple(listOf("morning"), emptyList(), true),
                    Triple(listOf("open"), listOf(DeclaredCommitment(1, "Pagar luz", ctx.now + 3_600_000)), true),
                    Triple(emptyList(), emptyList(), false),
                    Triple(listOf("afternoon", "evening"), listOf(DeclaredCommitment(2, "Cita", ctx.now + 1_800_000)), false),
                ).map { (windows, commitments, complete) ->
                    temporal(ContextPatterns.deriveTemporal(c, windows, commitments, PatternScenarios.patternResponses(c, complete)))
                },
            )
        },
    )

    private fun coverage(c: IndicatorCoverage?): JsonElement = c?.let {
        obj("mode" to it.mode, "observedMs" to it.observedMs, "expectedMs" to it.expectedMs, "ratio" to it.ratio, "gaps" to it.gaps)
    } ?: JsonNull

    private fun indicator(i: ContextIndicator) = obj(
        "name" to i.name, "version" to i.version, "origin" to i.origin, "status" to i.status, "reason" to i.reason, "value" to i.value,
        "previousValue" to i.previousValue, "unit" to i.unit, "interpretation" to i.interpretation, "from" to i.from, "to" to i.to,
        "computedAt" to i.computedAt, "observedAt" to i.observedAt, "validUntil" to i.validUntil, "coverage" to coverage(i.coverage),
        "previousCoverage" to coverage(i.previousCoverage), "confidence" to i.confidence, "quality" to i.quality,
        "evidenceIds" to i.evidenceIds,
        "reference" to (
            i.reference?.let {
                obj(
                    "status" to it.status, "reason" to it.reason, "medianBpm" to it.medianBpm, "madBpm" to it.madBpm,
                    "currentMeanBpm" to it.currentMeanBpm, "differenceBpm" to it.differenceBpm, "windows" to it.windows, "days" to it.days,
                    "evidenceIds" to it.evidenceIds, "from" to it.from, "to" to it.to, "validUntil" to it.validUntil,
                )
            } ?: JsonNull
            ),
    )

    val indicators: Map<String, ConformanceAdapter> = mapOf(
        "constants" to ConformanceAdapter {
            obj(
                "v" to ContextIndicators.INDICATOR_VERSION, "recent" to ContextIndicators.RECENT_MS, "reference" to ContextIndicators.REFERENCE_MS,
                "windows" to ContextIndicators.REFERENCE_MIN_WINDOWS, "days" to ContextIndicators.REFERENCE_MIN_DAYS,
            )
        },
        "reasons" to ConformanceAdapter {
            of(listOf("insufficient_data", "stale", "not_worn", "permission_denied", "unsupported", "available", "x").map(ContextIndicators::indicatorReason))
        },
    ) + IndicatorScenarios.INDICATOR_SCENARIOS.associate { scenario ->
        "derive.$scenario" to ConformanceAdapter { ctx ->
            val input = IndicatorScenarios.indicatorScenarioInput(scenario, ctx.now)
            obj(
                "all" to ContextIndicators.deriveIndicators(input).map(::indicator),
                "recent" to indicator(ContextIndicators.recentActivity(input)),
                "trend" to indicator(ContextIndicators.movementTrend(input)),
                "wear" to indicator(ContextIndicators.wearStatus(input)),
                "heart" to indicator(ContextIndicators.heartRateContext(input)),
                "reference" to ContextIndicators.referenceCandidates(emptyList(), ctx.now).size,
            )
        }
    }
}
