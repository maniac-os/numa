// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.js.JsMath
import net.maniacos.numa.core.model.json.JsonChecks
import java.time.Instant
import java.time.ZoneId

/**
 * What the last automatic pass knew: date, ~500 m cell and granted sources. Coarse on purpose: the time of
 * day, responses, reminders or memory maintenance are not new data for new ideas.
 */
data class DataPrint(val day: String, val cell: String, val permissions: String) {
    fun toJson(): JsonObject =
        JsonObject(mapOf("day" to JsonPrimitive(day), "cell" to JsonPrimitive(cell), "permissions" to JsonPrimitive(permissions)))
}

data class TriggerInput(val coldStart: Boolean, val usefulCards: Int, val lastAutomaticAt: Long, val now: Long)

/** The pacing a process exports so the next one does not start over. */
data class SessionPacing(
    val attemptedAt: Long,
    val cachedKey: String,
    val cachedUntil: Long,
    val automatic: List<Long>,
    val print: DataPrint? = null,
) {
    /** Includes `print` only when present. */
    fun toJson(): JsonObject = JsonObject(
        buildMap {
            put("attemptedAt", JsonPrimitive(attemptedAt))
            put("cachedKey", JsonPrimitive(cachedKey))
            put("cachedUntil", JsonPrimitive(cachedUntil))
            put("automatic", JsonArray(automatic.map(::JsonPrimitive)))
            print?.let { put("print", it.toJson()) }
        },
    )
}

/**
 * What the app keeps on disk: the session pacing (as JSON, checked again by [RecommendationSession.restore]),
 * the last widget suggestion request and a server limit in force.
 */
data class StoredPacing(val session: JsonElement, val widgetAt: Long, val limitUntil: Long, val limitMessage: String)

/**
 * Foreground coordination of recommendation passes without capture, timers or model calls; evaluations follow
 * meaningful context changes rather than sensor noise. Kotlin implementation of
 * `packages/core/src/recommendation/RecommendationSession.ts`.
 */
class RecommendationSession {
    private var epoch = 0
    private var active = 0
    private var attemptedAt = 0L
    private var cachedKey = ""
    private var cachedUntil = 0L
    private var automatic: List<Long> = emptyList()
    private var print: DataPrint? = null

    /**
     * Starts a pass and returns its id, or 0 when it may not run. [explicit]: the person asked to renew.
     * [force]: guided first entry (bypasses the renewal gap and the hourly budget, never a running pass).
     */
    fun begin(
        @Suppress("UNUSED_PARAMETER") key: String, // Kept to match the `packages/core` signature.
        now: Long,
        explicit: Boolean,
        force: Boolean = false,
        automaticPerHour: Int = AUTOMATIC_PER_HOUR,
    ): Int {
        if (active != 0) return 0
        if (!force && now >= attemptedAt && now - attemptedAt < RENEW_MIN_GAP_MS) return 0
        if (!force && !explicit && !automaticAllowed(now, automaticPerHour)) return 0
        if (!force && !explicit) automatic = automatic + now
        epoch += 1
        active = epoch
        attemptedAt = now
        return active
    }

    /** Automatic budget shared by Recomendaciones and the widget: a minimum gap and an hourly cap. */
    fun automaticAllowed(now: Long, perHour: Int = AUTOMATIC_PER_HOUR): Boolean {
        automatic = automatic.filter { it <= now && now - it < HOUR_MS }
        val last = automatic.lastOrNull() ?: 0L
        return automatic.size < perHour && (last == 0L || now - last >= AUTOMATIC_MIN_GAP_MS)
    }

    fun noteAutomatic(now: Long) {
        automatic = automatic + now
    }

    /** «¿Qué le cambio?» asks for new ideas right away: the next search skips the one-minute gap. */
    fun allowImmediate() {
        attemptedAt = 0
    }

    fun lastAutomaticAt(): Long = automatic.lastOrNull() ?: 0L

    fun dataPrint(): DataPrint? = print

    /** The data a pass (automatic or «Nuevas») used: later entries renew only when it changes. */
    fun remember(print: DataPrint) {
        this.print = print
    }

    fun current(id: Int): Boolean = id > 0 && id == active && id == epoch

    fun finish(id: Int, key: String, now: Long, until: Long) {
        if (!current(id)) return
        cachedKey = key
        cachedUntil = minOf(now + CACHE_LIMIT_MS, until)
        active = 0
    }

    fun cancel() {
        epoch += 1
        active = 0
    }

    fun pacing(): SessionPacing = SessionPacing(attemptedAt, cachedKey, cachedUntil, automatic.toList(), print)

    /**
     * Restores what a previous process recorded. Anything malformed or dated in the future is dropped, and the
     * cache is never trusted beyond its normal limit.
     */
    fun restore(saved: JsonElement?, now: Long) {
        val s = JsonChecks.obj(saved) ?: return
        if (active != 0) return
        fun time(value: Double) = JsonChecks.isSafeInteger(value) && value > 0 && value <= now
        JsonChecks.number(s["attemptedAt"])?.takeIf(::time)?.let { attemptedAt = it.toLong() }
        val key = JsonChecks.string(s["cachedKey"])
        val until = JsonChecks.number(s["cachedUntil"])
        if (key != null && key.length <= MAX_CACHE_KEY && until != null && JsonChecks.isSafeInteger(until) && until > now) {
            cachedKey = key
            cachedUntil = minOf(until.toLong(), now + CACHE_LIMIT_MS)
        }
        // The last pass is kept even beyond the hourly window: a cold start compares against it.
        JsonChecks.array(s["automatic"])?.let { list ->
            automatic = list.mapNotNull { JsonChecks.number(it)?.takeIf { at -> time(at) && now - at < DAY_MS }?.toLong() }
                .takeLast(MAX_RESTORED_AUTOMATIC)
        }
        validPrint(s["print"])?.let { print = it }
    }

    companion object {
        const val RENEW_MIN_GAP_MS: Long = 60_000

        /** Same as the longest card life: without a relevant change, nothing is re-evaluated before expiry. */
        const val CACHE_LIMIT_MS: Long = 3_600_000

        /** Maximum automatic recommendation passes per hour when new relevant data arrives. */
        const val AUTOMATIC_PER_HOUR: Int = 2
        const val AUTOMATIC_MIN_GAP_MS: Long = 1_200_000

        /** A reopening from a dead process renews only when the last automatic pass is at least this old. */
        const val COLD_START_AFTER_MS: Long = 3_600_000

        /** After a failed evaluation, automatic retries wait this long; «Nuevas» can still renew earlier. */
        const val FAILURE_BACKOFF_MS: Long = 600_000

        private const val HOUR_MS = 3_600_000L
        private const val DAY_MS = 86_400_000L
        private const val MAX_CACHE_KEY = 400
        private const val MAX_RESTORED_AUTOMATIC = 6
        private const val MAX_STORED = 2_000
        private const val MAX_LIMIT_MESSAGE = 120
        private const val MAX_DAY = 40
        private const val MAX_CELL = 60
        private const val MAX_PERMISSIONS = 200
        private const val CELL_PER_DEGREE = 200

        /** Why an automatic pass may run now, or "" when nothing relevant changed. */
        fun automaticTrigger(previous: DataPrint?, current: DataPrint, input: TriggerInput): String {
            if (previous == null) return "first"
            if (current.day != previous.day) return "day"
            if (current.cell != "null" && current.cell != previous.cell) return "location"
            val before = granted(previous.permissions)
            if (granted(current.permissions).withIndex().any { (i, value) -> value && before.getOrNull(i) != true }) {
                return "permissions"
            }
            if (input.usefulCards == 0) return "no_cards"
            if (input.coldStart && input.now - input.lastAutomaticAt >= COLD_START_AFTER_MS) return "cold_start"
            return ""
        }

        fun parseStoredPacing(raw: String, now: Long): StoredPacing? {
            if (raw.isEmpty() || raw.length > MAX_STORED) return null
            val value = try {
                Json.parseToJsonElement(raw)
            } catch (_: SerializationException) {
                return null
            }
            val o = JsonChecks.obj(value) ?: return null
            val session = o["session"]?.takeIf { it is JsonObject || it is JsonArray } ?: return null
            val widgetAt = JsonChecks.number(o["widgetAt"])?.takeIf { JsonChecks.isSafeInteger(it) && it > 0 && it <= now }
            val limitUntil = JsonChecks.number(o["limitUntil"])
            val message = JsonChecks.string(o["limitMessage"])
            val limited = limitUntil != null && JsonChecks.isSafeInteger(limitUntil) && limitUntil > now &&
                limitUntil <= now + DAY_MS && message != null
            return StoredPacing(
                session = session,
                widgetAt = widgetAt?.toLong() ?: 0,
                limitUntil = if (limited) limitUntil.toLong() else 0,
                limitMessage = if (limited) message.take(MAX_LIMIT_MESSAGE) else "",
            )
        }

        /** Coarse context for the cache key: preference periods instead of clock hours. */
        fun suggestionPeriod(epochMillis: Long, zone: ZoneId): String {
            val hour = Instant.ofEpochMilli(epochMillis).atZone(zone).hour
            val period = when {
                hour < 6 -> "night"
                hour < 12 -> "morning"
                hour < 18 -> "afternoon"
                hour < 22 -> "evening"
                else -> "night"
            }
            return JsDate.toDateString(epochMillis, zone) + ":" + period
        }

        /** A ~500 m cell instead of raw coordinates that jitter between fixes (may hold -0). */
        fun locationCell(latitude: Double, longitude: Double): List<Double> =
            listOf(JsMath.round(latitude * CELL_PER_DEGREE), JsMath.round(longitude * CELL_PER_DEGREE))

        private fun granted(value: String): List<Boolean> {
            val list = try {
                Json.parseToJsonElement(value) as? JsonArray
            } catch (_: SerializationException) {
                null
            } ?: return emptyList()
            return list.map { JsonChecks.boolean(it) == true }
        }

        private fun validPrint(value: JsonElement?): DataPrint? {
            val o = JsonChecks.obj(value) ?: return null
            val day = JsonChecks.string(o["day"])?.takeIf { it.length <= MAX_DAY } ?: return null
            val cell = JsonChecks.string(o["cell"])?.takeIf { it.length <= MAX_CELL } ?: return null
            val permissions = JsonChecks.string(o["permissions"])?.takeIf { it.length <= MAX_PERMISSIONS } ?: return null
            return DataPrint(day, cell, permissions)
        }
    }
}
