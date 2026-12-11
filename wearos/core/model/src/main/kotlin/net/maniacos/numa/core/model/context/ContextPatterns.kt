// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.context

import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.js.JsText
import kotlin.math.abs

/** The frozen clock of a calculation: instant, zone label and getTimezoneOffset minutes. */
data class ContextClock(val now: Long, val timeZone: String, val utcOffset: Int)

/** A commitment the person declared (a reminder with a due time). */
data class DeclaredCommitment(val id: Long, val title: String, val dueAt: Long)

data class TimedResponse(
    val id: String,
    val action: String,
    val occurredAt: Long,
    val timeZone: String?,
    val utcOffset: Int?,
)

data class ResponseSeries(val status: String, val complete: Boolean, val items: List<TimedResponse>)

data class ResponseTrend(
    val window: String,
    val days: Int,
    val responses: Int,
    val accepted: Int,
    val dismissed: Int,
    val snoozed: Int,
    val corrected: Int,
    val completed: Int,
    val evidenceIds: List<String>,
)

data class TemporalContext(
    val version: String,
    val computedAt: Long,
    val timeZone: String,
    val utcOffset: Int,
    val hour: Int,
    val preferredSuggestionTime: List<String>,
    val preferenceSource: String,
    val commitments: List<DeclaredCommitment>,
    val availability: String,
    val responseStatus: String,
    val responseTrends: List<ResponseTrend>,
)

data class ActivityWindow(
    val hour: Int,
    val days: Int,
    val activeDays: Int,
    val minimumCoverage: Double,
    val evidenceIds: List<String>,
)

data class FrequentZone(
    val latitude: Double,
    val longitude: Double,
    val radiusM: Double,
    val days: Int,
    val stays: Int,
    val lastAt: Long,
    val evidenceIds: List<String>,
)

data class PatternResult(
    val version: String,
    val origin: String,
    val computedAt: Long,
    val validUntil: Long,
    val activityValidUntil: Long,
    val zoneValidUntil: Long,
    val timeZone: String,
    val utcOffset: Int,
    val activityStatus: String,
    val zoneStatus: String,
    val windows: List<ActivityWindow>,
    val zones: List<FrequentZone>,
    val stayCount: Int,
    val latestStay: StaySummary?,
)

data class PatternInput(
    val clock: ContextClock,
    val origin: String,
    val steps: List<SourceReading>,
    val stays: List<StaySummary>,
    val stepsStatus: String,
    val staysStatus: String,
    val stepsComplete: Boolean,
    val staysComplete: Boolean,
)

/** Time context and descriptive activity and place patterns over 14 days. Kotlin implementation of `packages/core/src/context/ContextPatterns.ts`. */
object ContextPatterns {
    const val PATTERN_VERSION: String = "context-patterns/1"

    private const val MINUTE_MS = 60_000L
    private const val HOUR_MS = 3_600_000L
    private const val DAY_MS = 86_400_000L
    private const val MAX_STEP_GAP_MS = 120_000L
    private const val MIN_HOUR_COVERAGE_MS = 2_880_000L
    private const val MIN_ACTIVITY_DAYS = 7
    private const val ACTIVE_RATIO = 0.7
    private const val ZONE_RADIUS_M = 500.0
    private const val MIN_ZONE_DAYS = 3
    private const val MIN_TREND_RESPONSES = 5
    private const val MIN_TREND_DAYS = 3
    private const val MAX_COMMITMENTS = 20
    private val APPROVED_WINDOWS = listOf("morning", "afternoon", "evening", "open")
    private val RESPONSE_ACTIONS = setOf("accepted", "dismissed", "snoozed", "corrected", "completed")

    private fun validClock(clock: ContextClock) = clock.now in 1..MAX_SAFE_INTEGER && clock.timeZone.isNotEmpty() &&
        abs(clock.utcOffset) <= SpatialContext.MAX_OFFSET_MINUTES

    private fun local(at: Long, offset: Int) = at - offset * MINUTE_MS

    private fun hour(at: Long, offset: Int) = JsDate.utcHours(local(at, offset))

    private fun day(at: Long, offset: Int) = JsDate.isoDay(local(at, offset))

    private fun comparable(zone: String?, offset: Int?, clock: ContextClock) = zone == clock.timeZone && offset == clock.utcOffset

    private fun windowOf(hour: Int) = when (hour) {
        in 8..11 -> "morning"
        in 12..17 -> "afternoon"
        in 18..21 -> "evening"
        else -> "other"
    }

    /** The hour, the approved windows, the next 24 h of commitments and the response trends per window. */
    fun deriveTemporal(
        clock: ContextClock,
        approvedWindows: List<String>,
        commitments: List<DeclaredCommitment>,
        responses: ResponseSeries = ResponseSeries("available", true, emptyList()),
    ): TemporalContext {
        val valid = validClock(clock)
        val windows = approvedWindows.filter { it in APPROVED_WINDOWS }.distinct().let { if ("open" in it) listOf("open") else it }
        val seen = HashSet<String>()
        val items = responses.items.filter {
            it.id.isNotEmpty() && it.id !in seen && SpatialContext.safe(it.occurredAt) && it.occurredAt <= clock.now &&
                it.occurredAt >= clock.now - SpatialContext.STAY_RETENTION_MS && it.action in RESPONSE_ACTIONS &&
                comparable(it.timeZone, it.utcOffset, clock) && seen.add(it.id)
        }
        val trends = mutableListOf<ResponseTrend>()
        if (valid && responses.status == "available" && responses.complete) {
            for (window in listOf("morning", "afternoon", "evening", "other")) {
                val group = items.filter { windowOf(hour(it.occurredAt, clock.utcOffset)) == window }
                val days = group.map { day(it.occurredAt, clock.utcOffset) }.toSet().size
                if (group.size < MIN_TREND_RESPONSES || days < MIN_TREND_DAYS) continue
                fun count(action: String) = group.count { it.action == action }
                trends += ResponseTrend(
                    window, days, group.size, count("accepted"), count("dismissed"), count("snoozed"), count("corrected"),
                    count("completed"), group.map { it.id },
                )
            }
        }
        val responseStatus = when {
            !valid -> "insufficient_data"
            responses.status != "available" -> responses.status
            !responses.complete -> "history_limit"
            trends.isNotEmpty() -> "available"
            else -> "insufficient_data"
        }
        return TemporalContext(
            version = PATTERN_VERSION,
            computedAt = clock.now,
            timeZone = clock.timeZone,
            utcOffset = clock.utcOffset,
            hour = if (valid) hour(clock.now, clock.utcOffset) else -1,
            preferredSuggestionTime = if (valid) windows else emptyList(),
            preferenceSource = if (valid && windows.isNotEmpty()) "approved_declaration" else "unknown",
            commitments = if (valid) {
                commitments
                    .filter {
                        SpatialContext.safe(it.id) && it.title.isNotEmpty() && SpatialContext.safe(it.dueAt) &&
                            it.dueAt >= clock.now && it.dueAt <= clock.now + DAY_MS
                    }
                    .sortedBy { it.dueAt }
                    .take(MAX_COMMITMENTS)
            } else {
                emptyList()
            },
            availability = "unknown",
            responseStatus = responseStatus,
            responseTrends = trends,
        )
    }

    private class DayHour(val key: String, val hour: Int, var coverage: Long = 0, var steps: Long = 0, val ids: MutableList<String> = mutableListOf())

    private class ActivityOutcome(val status: String, val validUntil: Long, val windows: List<ActivityWindow>)

    private class ZoneOutcome(
        val status: String,
        val validUntil: Long,
        val zones: List<FrequentZone>,
        val stayCount: Int,
        val latestStay: StaySummary?,
    )

    /** Hourly activity windows seen on seven covered local days, and places with stays on three days. */
    fun derivePatterns(input: PatternInput): PatternResult {
        val c = input.clock
        val base = PatternResult(
            PATTERN_VERSION, input.origin, c.now, 0, 0, 0, c.timeZone, c.utcOffset, "insufficient_data", "insufficient_data",
            emptyList(), emptyList(), 0, null,
        )
        if (!validClock(c)) return base
        var activity = activity(input)
        var zones = zones(input)
        if (activity.validUntil <= c.now && activity.status == "available") activity = ActivityOutcome("stale", activity.validUntil, emptyList())
        if (zones.validUntil <= c.now && zones.status == "available") {
            zones = ZoneOutcome("stale", zones.validUntil, emptyList(), zones.stayCount, zones.latestStay)
        }
        val expiries = listOf(activity.validUntil, zones.validUntil).filter { it > c.now }
        return base.copy(
            validUntil = expiries.minOrNull() ?: 0,
            activityValidUntil = activity.validUntil,
            zoneValidUntil = zones.validUntil,
            activityStatus = activity.status,
            zoneStatus = zones.status,
            windows = activity.windows,
            zones = zones.zones,
            stayCount = zones.stayCount,
            latestStay = zones.latestStay,
        )
    }

    private val byTimeThenId = Comparator<SourceReading> { a, b -> a.observedAt.compareTo(b.observedAt) }
        .then { a, b -> JsText.localeCompare(a.id, b.id) }

    @Suppress("CyclomaticComplexMethod", "LongMethod")
    private fun activity(input: PatternInput): ActivityOutcome {
        val c = input.clock
        if (input.stepsStatus != "available") return ActivityOutcome(input.stepsStatus, 0, emptyList())
        if (!input.stepsComplete) return ActivityOutcome("history_limit", 0, emptyList())
        val ids = HashSet<String>()
        val steps = input.steps.filter {
            it.origin == input.origin && it.kind == "steps_total" && it.unit == "steps_since_boot" &&
                SourceContext.validReading(it, c.now) && it.observedAt >= c.now - SpatialContext.STAY_RETENTION_MS &&
                comparable(it.timeZone, it.utcOffset, c) && ids.add(it.id)
        }.sortedWith(byTimeThenId)
        val bins = LinkedHashMap<String, DayHour>()
        for (i in 1 until steps.size) {
            val a = steps[i - 1]
            val b = steps[i]
            val elapsed = b.observedAt - a.observedAt
            val delta = SourceContext.stepDelta(a, b)
            val hour = hour(a.observedAt, c.utcOffset)
            val dayA = day(a.observedAt, c.utcOffset)
            if (delta == null || elapsed > MAX_STEP_GAP_MS || hour != hour(b.observedAt, c.utcOffset) || dayA != day(b.observedAt, c.utcOffset)) {
                continue
            }
            val key = "$dayA:$hour"
            val bin = bins.getOrPut(key) { DayHour(key, hour) }
            bin.coverage += elapsed
            bin.steps += delta
            bin.ids += listOf(a.id, b.id)
        }
        val qualified = bins.values.filter { it.coverage >= MIN_HOUR_COVERAGE_MS }
        var status = "insufficient_data"
        var validUntil = 0L
        val windows = mutableListOf<ActivityWindow>()
        // Seven independently covered local days for each hourly window, not merely seven days since install.
        for (hour in 0 until 24) {
            val days = qualified.filter { it.hour == hour }
            if (days.size < MIN_ACTIVITY_DAYS) continue
            val active = days.filter { it.steps > 0 }
            val evidence = days.flatMap { it.ids }.toSet()
            val expiry = steps.filter { it.id in evidence }.maxOf { it.observedAt + DAY_MS }
            if (expiry <= c.now) {
                if (status != "available") status = "stale"
                continue
            }
            status = "available"
            validUntil = if (validUntil != 0L) minOf(validUntil, expiry) else expiry
            if (active.size.toDouble() / days.size >= ACTIVE_RATIO) {
                windows += ActivityWindow(
                    hour = hour,
                    days = days.size,
                    activeDays = active.size,
                    minimumCoverage = days.minOf { it.coverage }.toDouble() / HOUR_MS,
                    evidenceIds = days.flatMap { it.ids }.distinct(),
                )
            }
        }
        return ActivityOutcome(status, validUntil, windows)
    }

    private fun zones(input: PatternInput): ZoneOutcome {
        val c = input.clock
        if (input.staysStatus != "available") return ZoneOutcome(input.staysStatus, 0, emptyList(), 0, null)
        if (!input.staysComplete) return ZoneOutcome("history_limit", 0, emptyList(), 0, null)
        val stays = mutableListOf<StaySummary>()
        for (value in input.stays) {
            if (value.origin != input.origin || !SpatialContext.validStay(value, c.now) || !comparable(value.timeZone, value.utcOffset, c)) continue
            val previous = stays.indexOfFirst { it.id == value.id }
            if (previous < 0) stays += value else if (stays[previous].lastAt < value.lastAt) stays[previous] = value
        }
        val latestStay = stays.sortedByDescending { it.lastAt }.firstOrNull()
        val clusters = mutableListOf<Pair<StaySummary, MutableList<StaySummary>>>()
        val ordered = stays.sortedWith(compareBy<StaySummary> { it.firstAt }.then { a, b -> JsText.localeCompare(a.id, b.id) })
        for (value in ordered) {
            val cluster = clusters.find { (first, _) ->
                SpatialContext.geographicDistance(first.latitude, first.longitude, value.latitude, value.longitude) <= ZONE_RADIUS_M
            } ?: (value to mutableListOf<StaySummary>()).also { clusters += it }
            cluster.second += value
        }
        var status = "insufficient_data"
        val zones = mutableListOf<FrequentZone>()
        for ((first, values) in clusters) {
            val days = values.map { day(it.firstAt, it.utcOffset) }.toSet().size
            if (days < MIN_ZONE_DAYS) continue
            val lastAt = values.maxOf { it.lastAt }
            if (lastAt + DAY_MS <= c.now) {
                if (status != "available") status = "stale"
                continue
            }
            status = "available"
            zones += FrequentZone(
                latitude = first.latitude,
                longitude = first.longitude,
                radiusM = values.maxOf {
                    SpatialContext.geographicDistance(first.latitude, first.longitude, it.latitude, it.longitude) + it.radiusM
                },
                days = days,
                stays = values.size,
                lastAt = lastAt,
                evidenceIds = values.map { it.id },
            )
        }
        val validUntil = zones.minOfOrNull { it.lastAt + DAY_MS } ?: 0
        return ZoneOutcome(status, validUntil, zones, stays.size, latestStay)
    }

    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
}
