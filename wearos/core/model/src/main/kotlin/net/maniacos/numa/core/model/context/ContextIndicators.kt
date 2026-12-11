// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.context

import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.js.JsText
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

data class IndicatorSeries(val kind: String, val status: String, val complete: Boolean, val items: List<SourceReading>)

data class IndicatorCoverage(val mode: String, val observedMs: Double, val expectedMs: Long, val ratio: Double, val gaps: Int)

data class PulseReference(
    val status: String,
    val reason: String,
    val medianBpm: Double?,
    val madBpm: Double?,
    val currentMeanBpm: Double?,
    val differenceBpm: Double?,
    val windows: Int,
    val days: Int,
    val evidenceIds: List<String>,
    val from: Long,
    val to: Long,
    val validUntil: Long,
)

data class ContextIndicator(
    val name: String,
    val version: String,
    val origin: String,
    val status: String,
    val reason: String,
    val value: Double?,
    val previousValue: Double?,
    val unit: String,
    val interpretation: String,
    val from: Long,
    val to: Long,
    val computedAt: Long,
    val observedAt: Long,
    val validUntil: Long,
    val coverage: IndicatorCoverage,
    val previousCoverage: IndicatorCoverage?,
    val confidence: String,
    val quality: List<String>,
    val evidenceIds: List<String>,
    val reference: PulseReference?,
)

data class IndicatorInput(val now: Long, val origin: String, val series: List<IndicatorSeries>)

/**
 * Descriptive indicators of recent activity, movement, wear and pulse with a personal reference. They describe
 * observations; none is a medical or activity classification.
 * Kotlin implementation of `packages/core/src/context/ContextIndicators.ts`.
 */
@Suppress("TooManyFunctions")
object ContextIndicators {
    const val INDICATOR_VERSION: String = "context-indicators/1"
    const val RECENT_MS: Long = 15 * 60_000L
    const val REFERENCE_MS: Long = 14 * 86_400_000L
    const val REFERENCE_MIN_WINDOWS: Int = 12
    const val REFERENCE_MIN_DAYS: Int = 3

    private const val MINUTE_MS = 60_000L
    private const val FRESH_MS = 300_000L
    private const val WEAR_MS = 120_000L
    private const val MIN_COVERAGE = 0.8
    private const val MAX_REFERENCE_WINDOWS = 56
    private const val MAX_WINDOWS_PER_DAY = 4

    private class CleanSeries(val status: String, val reason: String, val items: List<SourceReading>)

    private class MotionSummary(val value: Double?, val covered: Double, val gaps: Int, val ids: List<String>)

    private fun empty(name: String, input: IndicatorInput, duration: Long) = ContextIndicator(
        name = name, version = INDICATOR_VERSION, origin = input.origin, status = "insufficient_data", reason = "missing_samples",
        value = null, previousValue = null, unit = "", interpretation = "unknown", from = input.now - duration, to = input.now,
        computedAt = input.now, observedAt = 0, validUntil = 0, coverage = coverage(0.0, duration, "unknown", 0),
        previousCoverage = null, confidence = "unknown", quality = emptyList(), evidenceIds = emptyList(), reference = null,
    )

    private fun coverage(observed: Double, expected: Long, mode: String, gaps: Int) =
        IndicatorCoverage(mode, observed, expected, if (expected > 0) min(1.0, observed / expected) else 0.0, gaps)

    private fun unitOf(kind: String) = when (kind) {
        "steps_total" -> "steps_since_boot"
        "heart_rate" -> "bpm"
        "wear" -> "boolean"
        else -> "m/s2"
    }

    private val byTimeThenId = Comparator<SourceReading> { a, b -> a.observedAt.compareTo(b.observedAt) }
        .then { a, b -> JsText.localeCompare(a.id, b.id) }

    private fun conflicting(values: List<SourceReading>) =
        values.zipWithNext().any { (a, b) -> b.observedAt == a.observedAt && b.value != a.value }

    /** The valid readings of [kind] in the last 14 days, or why the series cannot be used. */
    private fun clean(input: IndicatorInput, kind: String): CleanSeries {
        val source = input.series.find { it.kind == kind } ?: return CleanSeries("insufficient_data", "missing_samples", emptyList())
        if (source.status != "available") {
            return CleanSeries(if (source.status == "invalid_query") "unavailable" else source.status, source.status, emptyList())
        }
        if (!source.complete) return CleanSeries("insufficient_data", "history_limit", emptyList())
        val unit = unitOf(kind)
        val seen = HashMap<String, SourceReading>()
        val values = mutableListOf<SourceReading>()
        for (item in source.items) {
            if (item.origin != input.origin || item.observedAt < input.now - REFERENCE_MS) continue
            if (item.kind != kind || item.unit != unit || !SourceContext.validReading(item, input.now) ||
                !SpatialContext.safe(item.receivedAt) || item.receivedAt < item.observedAt || item.receivedAt > input.now ||
                item.quality.isEmpty()
            ) {
                return CleanSeries("insufficient_data", "invalid_evidence", emptyList())
            }
            val duplicate = seen[item.id]
            if (duplicate == null) {
                seen[item.id] = item
                values += item
            } else if (duplicate != item) {
                return CleanSeries("insufficient_data", "conflicting_evidence", emptyList())
            }
        }
        val sorted = values.sortedWith(byTimeThenId)
        if (conflicting(sorted)) return CleanSeries("insufficient_data", "conflicting_evidence", emptyList())
        return CleanSeries("available", "", sorted)
    }

    private fun fail(result: ContextIndicator, source: CleanSeries) = result.copy(status = source.status, reason = source.reason)

    private fun finish(result: ContextIndicator, items: List<SourceReading>, ttl: Long): ContextIndicator {
        val observedAt = items.maxOf { it.observedAt }
        val qualities = items.map { it.quality }.distinct()
        val stamped = result.copy(
            observedAt = observedAt,
            validUntil = observedAt + ttl,
            quality = if ("receipt_time_only" in qualities) qualities else qualities + "receipt_time_only",
            evidenceIds = items.map { it.id },
        )
        return if (stamped.validUntil <= stamped.computedAt) {
            stamped.copy(status = "stale", reason = "expired", value = null, interpretation = "unknown", confidence = "unknown")
        } else {
            stamped.copy(status = "available", reason = "", confidence = "limited")
        }
    }

    /** Steps counted between snapshots of the same boot in the last 15 minutes. */
    fun recentActivity(input: IndicatorInput): ContextIndicator {
        val result = empty("recentActivity", input, RECENT_MS).copy(unit = "steps")
        val source = clean(input, "steps_total")
        if (source.status != "available") return fail(result, source)
        val values = source.items.filter { it.observedAt >= result.from }
        if (conflicting(values)) return result.copy(reason = "conflicting_evidence")
        var total = 0L
        var span = 0L
        var gaps = 0
        val evidence = LinkedHashMap<String, SourceReading>()
        for ((before, after) in values.zipWithNext()) {
            if (after.observedAt == before.observedAt) continue
            val delta = SourceContext.stepDelta(before, after)
            if (delta == null || before.utcOffset != after.utcOffset) {
                gaps++
                continue
            }
            total += delta
            span += after.observedAt - before.observedAt
            evidence.putIfAbsent(before.id, before)
            evidence.putIfAbsent(after.id, after)
        }
        val covered = result.copy(coverage = coverage(span.toDouble(), RECENT_MS, "counter_interval", gaps))
        if (evidence.isEmpty()) return covered.copy(reason = if (values.size >= 2) "incompatible_segments" else "need_two_snapshots")
        return finish(covered.copy(value = total.toDouble(), interpretation = "observed_delta"), evidence.values.toList(), FRESH_MS)
    }

    private fun validMotion(item: SourceReading): Boolean {
        val start = item.startTime ?: return false
        val end = item.endTime ?: return false
        val coverage = item.coverageMs ?: return false
        val gaps = item.gapCount ?: return false
        val samples = item.sampleCount ?: return false
        return item.kind == "linear_acceleration_window" && item.quality == "window_aggregate" &&
            SpatialContext.safe(start) && SpatialContext.safe(end) && start >= 0 && end > start && end == item.observedAt &&
            !item.segmentId.isNullOrEmpty() && coverage.isFinite() && coverage > 0 && coverage <= end - start &&
            SpatialContext.safe(gaps) && gaps >= 0 && SpatialContext.safe(samples) && samples >= 2
    }

    private fun summarizeMotion(items: List<SourceReading>, from: Long, to: Long): MotionSummary {
        var sum = 0.0
        var covered = 0.0
        var end = from
        var gaps = 0
        val ids = mutableListOf<String>()
        for (item in items) {
            if (!validMotion(item)) continue
            val start = item.startTime ?: continue
            val stop = item.endTime ?: continue
            val coverage = item.coverageMs ?: continue
            // Do not split an aggregate across a boundary: the location of gaps within it is unknown.
            if (start < from || stop > to || start < end) continue
            if (start > end) gaps++
            sum += item.value * coverage
            covered += coverage
            gaps += (item.gapCount ?: 0).toInt()
            end = stop
            ids += item.id
        }
        if (end < to) gaps++
        return MotionSummary(if (covered > 0) sum / covered else null, covered, gaps, ids)
    }

    /** Linear-motion RMS of the last 15 minutes against the 15 before them, with a descriptive dead band. */
    fun movementTrend(input: IndicatorInput): ContextIndicator {
        val result = empty("movementTrend", input, 2 * RECENT_MS).copy(unit = "m/s2")
        val source = clean(input, "linear_acceleration_window")
        if (source.status != "available") return fail(result, source)
        val values = source.items.filter { it.observedAt >= result.from }
        val first = values.firstOrNull() ?: return result.copy(reason = "linear_motion_required")
        if (values.any { !validMotion(it) }) return result.copy(reason = "missing_motion_coverage")
        if (values.any { it.segmentId != first.segmentId || it.source != first.source || it.utcOffset != first.utcOffset }) {
            return result.copy(reason = "incompatible_segments")
        }
        val before = summarizeMotion(values, result.from, input.now - RECENT_MS)
        val after = summarizeMotion(values, input.now - RECENT_MS, input.now)
        val covered = result.copy(
            coverage = coverage(after.covered, RECENT_MS, "receipt_intervals", after.gaps),
            previousCoverage = coverage(before.covered, RECENT_MS, "receipt_intervals", before.gaps),
        )
        val previous = before.value
        val current = after.value
        if (covered.coverage.ratio < MIN_COVERAGE || (covered.previousCoverage?.ratio ?: 0.0) < MIN_COVERAGE ||
            previous == null || current == null
        ) {
            return covered.copy(reason = "need_motion_coverage")
        }
        // Engineering dead band; descriptive change in linear RMS, not an activity/medical threshold.
        val tolerance = max(0.02, previous * 0.1)
        val interpretation = when {
            abs(current - previous) <= tolerance -> "stable"
            current > previous -> "increase"
            else -> "decrease"
        }
        val evidence = values.filter { it.id in before.ids || it.id in after.ids }
        return finish(covered.copy(value = current, previousValue = previous, interpretation = interpretation), evidence, FRESH_MS)
    }

    /** The last wear observation: worn or not worn, valid for two minutes. */
    fun wearStatus(input: IndicatorInput): ContextIndicator {
        val result = empty("wearStatus", input, WEAR_MS).copy(unit = "boolean")
        val source = clean(input, "wear")
        if (source.status != "available") return fail(result, source)
        val item = source.items.lastOrNull() ?: return result
        val observed = result.copy(
            value = item.value,
            interpretation = if (item.value == 1.0) "worn" else "not_worn",
            coverage = coverage(0.0, WEAR_MS, "point_observation", 0),
        )
        return finish(observed, listOf(item), WEAR_MS)
    }

    private fun windowPulse(item: SourceReading): Boolean {
        val start = item.startTime ?: return false
        val end = item.endTime ?: return false
        val samples = item.sampleCount ?: return false
        val mean = item.meanValue ?: return false
        val offset = item.utcOffset ?: return false
        return item.kind == "heart_rate" && item.quality == "receipt_time_only" && !item.segmentId.isNullOrEmpty() &&
            SpatialContext.safe(start) && SpatialContext.safe(end) && start >= 0 && end == item.observedAt &&
            end - start in PULSE_MIN_MS..PULSE_MAX_MS && SpatialContext.safe(samples) && samples >= 3 &&
            mean.isFinite() && mean > 0 && abs(offset) <= SpatialContext.MAX_OFFSET_MINUTES
    }

    private const val PULSE_MIN_MS = 10_000L
    private const val PULSE_MAX_MS = 30_000L

    private fun localDay(item: SourceReading) = JsDate.isoDay(item.observedAt - (item.utcOffset ?: 0) * MINUTE_MS)

    /** Deterministic bounded reference sample: at most four nonoverlapping windows per local day, 56 in all. */
    fun referenceCandidates(items: List<SourceReading>, now: Long): List<SourceReading> {
        val result = mutableListOf<SourceReading>()
        val days = mutableListOf<String>()
        val candidates = items
            .filter { windowPulse(it) && it.observedAt <= now - FRESH_MS && it.observedAt >= now - REFERENCE_MS }
            .sortedWith(Comparator<SourceReading> { a, b -> b.observedAt.compareTo(a.observedAt) }.then { a, b -> JsText.localeCompare(a.id, b.id) })
        for (item in candidates) {
            val day = localDay(item)
            if (days.count { it == day } >= MAX_WINDOWS_PER_DAY || result.any { abs(it.observedAt - item.observedAt) < FRESH_MS }) continue
            result += item
            days += day
            if (result.size == MAX_REFERENCE_WINDOWS) break
        }
        return result
    }

    private fun motionForPulse(pulse: SourceReading, motion: List<SourceReading>, wear: List<SourceReading>): SourceReading? {
        val pulseStart = pulse.startTime ?: return null
        val pulseEnd = pulse.endTime ?: return null
        val worn = wear
            .filter {
                it.observedAt <= pulseEnd && it.observedAt >= pulseStart - WEAR_MS && it.segmentId == pulse.segmentId &&
                    it.utcOffset == pulse.utcOffset
            }
            .sortedByDescending { it.observedAt }
            .firstOrNull()
        if (worn == null || worn.value != 1.0) return null
        return motion.find {
            val start = it.startTime ?: return@find false
            val end = it.endTime ?: return@find false
            val coverage = it.coverageMs ?: return@find false
            validMotion(it) && it.segmentId == pulse.segmentId && it.utcOffset == pulse.utcOffset && end - start <= 90_000 &&
                it.gapCount == 0L && coverage / (end - start) >= MIN_COVERAGE &&
                max(0L, min(end, pulseEnd) - max(start, pulseStart)) >= MIN_COVERAGE * (pulseEnd - pulseStart)
        }
    }

    private fun median(values: List<Double>): Double {
        val sorted = values.sorted()
        val middle = sorted.size / 2
        return if (sorted.size % 2 != 0) sorted[middle] else (sorted[middle - 1] + sorted[middle]) / 2
    }

    /**
     * The latest pulse and, with twelve comparable windows on three days (worn, similar linear motion), its
     * difference from the personal median. The reference expires with the current pulse.
     */
    @Suppress("CyclomaticComplexMethod", "LongMethod", "ReturnCount")
    fun heartRateContext(input: IndicatorInput): ContextIndicator {
        val pending = PulseReference(
            "insufficient_data", "need_comparable_windows", null, null, null, null, 0, 0, emptyList(),
            input.now - REFERENCE_MS, input.now, 0,
        )
        val start = empty("heartRateContext", input, FRESH_MS).copy(unit = "bpm", reference = pending)
        val pulse = clean(input, "heart_rate")
        if (pulse.status != "available") return fail(start, pulse).copy(reference = pending.copy(reason = pulse.reason))
        val latest = pulse.items.lastOrNull() ?: return start.copy(reference = pending.copy(reason = "need_recent_pulse"))
        val result = finish(
            start.copy(value = latest.value, interpretation = "recent_reading", coverage = coverage(0.0, FRESH_MS, "point_observation", 0)),
            listOf(latest),
            FRESH_MS,
        )
        if (result.status != "available") return result.copy(reference = pending.copy(reason = "expired"))
        val motion = clean(input, "linear_acceleration_window")
        val wear = clean(input, "wear")
        val missing = result.copy(reference = pending.copy(reason = "need_wear_and_linear_motion"))
        if (motion.status != "available" || wear.status != "available") return missing
        val current = (if (windowPulse(latest)) motionForPulse(latest, motion.items, wear.items) else null) ?: return missing
        val latestStart = latest.startTime ?: return missing
        val comparable = mutableListOf<SourceReading>()
        val support = mutableListOf<SourceReading>()
        for (candidate in referenceCandidates(pulse.items, latestStart)) {
            if (candidate.id == latest.id || candidate.source != latest.source || candidate.utcOffset != latest.utcOffset) continue
            val activity = motionForPulse(candidate, motion.items, wear.items) ?: continue
            if (activity.source != current.source || abs(activity.value - current.value) > max(0.05, current.value * 0.2)) continue
            comparable += candidate
            support += activity
        }
        val days = comparable.map(::localDay).distinct()
        val counted = pending.copy(windows = comparable.size, days = days.size)
        if (comparable.size < REFERENCE_MIN_WINDOWS || days.size < REFERENCE_MIN_DAYS) return result.copy(reference = counted)
        val means = comparable.map { it.meanValue ?: 0.0 }
        val center = median(means)
        val latestMean = latest.meanValue ?: 0.0
        val windows = listOf(latest) + comparable
        val associatedWear = wear.items.filter { item ->
            windows.any { value ->
                item.segmentId == value.segmentId && item.observedAt <= (value.endTime ?: 0) &&
                    item.observedAt >= (value.startTime ?: 0) - WEAR_MS
            }
        }
        val reference = counted.copy(
            status = "available",
            reason = "",
            medianBpm = center,
            currentMeanBpm = latestMean,
            madBpm = median(means.map { abs(it - center) }),
            differenceBpm = latestMean - center,
            from = comparable.minOf { it.startTime ?: 0 },
            to = comparable.maxOf { it.endTime ?: 0 },
            validUntil = result.validUntil,
            evidenceIds = (comparable + support + listOf(latest, current) + associatedWear).map { it.id }.distinct(),
        )
        return result.copy(reference = reference)
    }

    fun deriveIndicators(input: IndicatorInput): List<ContextIndicator> =
        listOf(recentActivity(input), movementTrend(input), wearStatus(input), heartRateContext(input))

    /** The explanation the diagnostic shows for each reason. */
    @Suppress("CyclomaticComplexMethod")
    fun indicatorReason(reason: String): String = when (reason) {
        "need_recent_pulse" -> "Primero falta una lectura válida reciente. Los tres días se requieren sólo para la referencia personal."
        "permission_denied" -> "Fuente sin activar o permiso no concedido."
        "unsupported" -> "El dispositivo no ofrece esta fuente."
        "unavailable", "invalid_query" -> "No se pudo consultar el historial."
        "history_limit" -> "Consulta incompleta: se alcanzó el límite de registros."
        "invalid_evidence", "conflicting_evidence" -> "Registros inválidos o contradictorios; cálculo descartado."
        "expired", "stale" -> "La última evidencia ya caducó."
        "need_two_snapshots" -> "Faltan dos lecturas comparables en los últimos 15 min."
        "incompatible_segments" -> "Reinicio, cambio de fuente o zona: no se unen esos intervalos."
        "linear_motion_required" -> "Se necesita aceleración lineal; la aceleración con gravedad no equivale a actividad."
        "missing_motion_coverage" -> "Los agregados no incluyen cobertura temporal verificable."
        "need_motion_coverage" -> "Cada ventana de 15 min necesita al menos 80% de cobertura."
        "need_wear_and_linear_motion" -> "Referencia pendiente: faltan uso confirmado y movimiento lineal comparables."
        "need_comparable_windows" -> "Referencia pendiente: mínimo 12 ventanas comparables en 3 días."
        else -> "Todavía no hay observaciones suficientes."
    }
}
