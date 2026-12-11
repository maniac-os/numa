// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.routine

import net.maniacos.numa.core.model.js.JsMath
import net.maniacos.numa.core.model.js.JsRegex
import net.maniacos.numa.core.model.js.JsText
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sqrt

data class RoutineReminder(val title: String, val dueAt: Long)

/** A reminder the person scheduled; source «user» or «suggestion». */
data class RoutineEvent(val key: String, val title: String, val dueAt: Long, val createdAt: Long, val source: String)

/** An answer to a suggestion; outcome «accepted» or «dismissed». */
data class SuggestionFeedback(val key: String, val weekday: Int, val minute: Int, val dueAt: Long, val outcome: String, val at: Long)

data class RoutineSuggestion(
    val key: String,
    val title: String,
    val dueAt: Long,
    val windowStart: Long,
    val windowEnd: Long,
    val weekday: Int,
    val minute: Int,
    val occurrences: Int,
    val score: Double,
)

data class RoutineRules(
    val lookbackDays: Int,
    val retentionDays: Int,
    val maxEvents: Int,
    val maxFeedback: Int,
    val minOccurrences: Int,
    val clusterSpanMinutes: Int,
    val horizonHours: Int,
    val leadMinutes: Int,
    val scheduledToleranceHours: Int,
    val slotToleranceMinutes: Int,
    val muteDays: Int,
    val halfLifeDays: Int,
    val priorHits: Double,
    val priorMisses: Double,
    val acceptedEvidence: Double,
    val minScore: Double,
    val maxSuggestions: Int,
)

/**
 * Local routine learning on the watch with no network, AI or inferred categories. Habits are detected with fixed
 * rules; whether to suggest one is a Beta-Bernoulli estimate over the person's own history and answers, with older
 * evidence decaying. Local days and times use the injected [ZoneId]. Kotlin implementation of
 * `packages/core/src/routine/RoutineSuggestions.ts`.
 */
@Suppress("TooManyFunctions", "MagicNumber")
object RoutineSuggestions {
    private const val MINUTE = 60_000L
    private const val HOUR = 60 * MINUTE
    private const val DAY = 24 * HOUR
    private const val DAY_MINUTES = 24 * 60
    private const val MAX_TITLE = 120

    val ROUTINE_RULES: RoutineRules = RoutineRules(
        lookbackDays = 42, retentionDays = 90, maxEvents = 200, maxFeedback = 100, minOccurrences = 3,
        clusterSpanMinutes = 120, horizonHours = 36, leadMinutes = 15, scheduledToleranceHours = 2,
        slotToleranceMinutes = 60, muteDays = 14, halfLifeDays = 21, priorHits = 1.0, priorMisses = 1.0,
        acceptedEvidence = 0.5, minScore = 0.3, maxSuggestions = 3,
    )

    private val STOPWORDS = setOf(
        "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "para", "por",
        "en", "con", "mi", "mis", "tu", "tus", "que", "se", "lo", "le", "les", "y",
    )
    private val WEEKDAYS = listOf("Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado")
    private val DIACRITICS = Regex("[̀-ͯ]")
    private val NOT_LETTER = JsRegex.compile("[^a-z\\s]")
    private val SPACES = JsRegex.compile("\\s+")

    fun routineKey(title: String): String {
        val plain = DIACRITICS.replace(Normalizer.normalize(JsText.toLowerCase(title), Normalizer.Form.NFD), "")
        return NOT_LETTER.replace(plain, " ").split(SPACES).filter { it.length > 1 && it !in STOPWORDS }.joinToString(" ")
    }

    private fun local(time: Long, zone: ZoneId): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(time), zone)

    private fun minuteOfDay(time: Long, zone: ZoneId): Int = local(time, zone).let { it.hour * 60 + it.minute }

    private fun dayStart(time: Long, zone: ZoneId): Long = local(time, zone).toLocalDate().atStartOfDay(zone).toInstant().toEpochMilli()

    /** Calendar arithmetic keeps local times stable across DST changes; minutes beyond 24 h roll into the next day. */
    private fun atMinute(day: Long, offsetDays: Int, minute: Int, zone: ZoneId): Long =
        local(day, zone).toLocalDate().atStartOfDay().plusDays(offsetDays.toLong())
            .plusHours(Math.floorDiv(minute, 60).toLong()).plusMinutes(Math.floorMod(minute, 60).toLong())
            .atZone(zone).toInstant().toEpochMilli()

    private fun weekdayOf(day: Long, zone: ZoneId): Int = local(day, zone).dayOfWeek.value % 7

    fun sanitizedRoutineLog(value: List<RoutineEvent>?, now: Long): List<RoutineEvent> {
        if (value == null) return emptyList()
        val oldest = now - ROUTINE_RULES.retentionDays * DAY
        return value.mapNotNull { entry ->
            val title = JsText.trim(entry.title).take(MAX_TITLE)
            val key = routineKey(title)
            if (key.isEmpty() || entry.dueAt < oldest) {
                null
            } else {
                RoutineEvent(key, title, entry.dueAt, entry.createdAt, if (entry.source == "suggestion") "suggestion" else "user")
            }
        }.takeLast(ROUTINE_RULES.maxEvents)
    }

    fun sanitizedSuggestionFeedback(value: List<SuggestionFeedback>?, now: Long): List<SuggestionFeedback> {
        if (value == null) return emptyList()
        val oldest = now - ROUTINE_RULES.retentionDays * DAY
        return value.filter {
            it.key.isNotEmpty() && it.key.length <= MAX_TITLE && it.weekday in 0..6 && it.minute in 0 until DAY_MINUTES &&
                (it.outcome == "accepted" || it.outcome == "dismissed") && it.at >= oldest
        }.takeLast(ROUTINE_RULES.maxFeedback)
    }

    /** Idempotent: a retried program() must not count the same reminder twice. */
    fun appendRoutineEvent(log: List<RoutineEvent>, title: String, dueAt: Long, source: String, now: Long): List<RoutineEvent> {
        val key = routineKey(title)
        if (key.isEmpty() || log.any { it.key == key && abs(it.dueAt - dueAt) < 1000 }) return sanitizedRoutineLog(log, now)
        return sanitizedRoutineLog(log + RoutineEvent(key, JsText.trim(title), dueAt, now, source), now)
    }

    /** Installations before this feature only know the reminders still scheduled. */
    fun seedRoutineLog(reminders: List<RoutineReminder>?, now: Long): List<RoutineEvent> =
        reminders.orEmpty().fold(emptyList()) { log, item -> appendRoutineEvent(log, item.title, item.dueAt, "user", now) }

    fun recordSuggestionFeedback(
        feedback: List<SuggestionFeedback>,
        suggestion: RoutineSuggestion,
        outcome: String,
        now: Long,
    ): List<SuggestionFeedback> = sanitizedSuggestionFeedback(
        feedback + SuggestionFeedback(suggestion.key, suggestion.weekday, suggestion.minute, suggestion.dueAt, outcome, now),
        now,
    )

    /** Suggested times use five-minute steps, like a person would choose. */
    private fun median(values: List<Int>): Int {
        val sorted = values.sorted()
        val middle = sorted.size / 2
        val value = if (sorted.size % 2 != 0) sorted[middle].toDouble() else (sorted[middle - 1] + sorted[middle]) / 2.0
        return (JsMath.round(value / 5) * 5).toInt()
    }

    /** Distance between two times of day on a 24-hour circle: 11:50 pm and 12:10 am are 20 minutes apart. */
    private fun circularDistance(a: Int, b: Int): Int {
        val difference = abs(a - b) % DAY_MINUTES
        return minOf(difference, DAY_MINUTES - difference)
    }

    /**
     * One past occurrence placed on its routine day. A habit that crosses midnight keeps its after-midnight
     * occurrences on the previous day, with minutes beyond 24 h, so «Monday night» stays a Monday habit.
     */
    private class Occurrence(val event: RoutineEvent, val day: Long, val minute: Int)

    /** Groups one task's past occurrences by time of day on a 24-hour circle; each group spans at most two hours. */
    private fun clusters(events: List<RoutineEvent>, zone: ZoneId): List<List<Occurrence>> {
        val minutes = events.map { minuteOfDay(it.dueAt, zone) }.sorted()
        // The circle is cut at its widest quiet gap, so no habit is split at midnight.
        var start = minutes[0]
        var widest = -1
        minutes.forEachIndexed { index, minute ->
            val gap = Math.floorMod(minute - minutes[(index + minutes.size - 1) % minutes.size] + DAY_MINUTES, DAY_MINUTES)
            if (gap > widest) {
                widest = gap
                start = minute
            }
        }
        val rotated = events.map { event ->
            val minute = minuteOfDay(event.dueAt, zone)
            val shifted = minute < start
            Occurrence(
                event,
                if (shifted) atMinute(event.dueAt, -1, 0, zone) else dayStart(event.dueAt, zone),
                if (shifted) minute + DAY_MINUTES else minute,
            )
        }.sortedWith(compareBy<Occurrence> { it.minute }.thenBy { it.event.dueAt })
        val groups = mutableListOf<MutableList<Occurrence>>()
        for (occurrence in rotated) {
            val current = groups.lastOrNull()
            if (current != null && occurrence.minute - current[0].minute <= ROUTINE_RULES.clusterSpanMinutes) {
                current += occurrence
            } else {
                groups += mutableListOf(occurrence)
            }
        }
        // Only a group that actually crosses midnight keeps the shifted days; the rest return to calendar days.
        return groups.map { group ->
            if (group[0].minute < DAY_MINUTES) {
                group
            } else {
                group.map { Occurrence(it.event, dayStart(it.event.dueAt, zone), it.minute - DAY_MINUTES) }
            }
        }
    }

    /** One occurrence per routine day, so repeated edits of the same day do not inflate the habit. */
    private fun distinctDays(occurrences: List<Occurrence>): List<Occurrence> = occurrences.distinctBy { it.day }

    private fun expectedWeekdays(occurrences: List<Occurrence>, zone: ZoneId): List<Int> {
        val counts = IntArray(7)
        occurrences.forEach { counts[weekdayOf(it.day, zone)] += 1 }
        val present = (0..6).filter { counts[it] > 0 }
        // Three different weekdays at a similar hour read as a daily habit. Within a single week every day is
        // expected; with more history, only the weekdays actually used. Otherwise require a weekly repetition.
        if (present.size >= ROUTINE_RULES.minOccurrences) {
            val days = occurrences.map { it.day }
            return if (days.max() - days.min() < 7 * DAY) (0..6).toList() else present
        }
        return present.filter { counts[it] >= ROUTINE_RULES.minOccurrences }
    }

    /** Evidence loses half its weight every `halfLifeDays`, so a routine that changed fades out gradually. */
    private fun decay(age: Long): Double = StrictMath.pow(0.5, maxOf(0L, age) / (ROUTINE_RULES.halfLifeDays * DAY).toDouble())

    private fun sameSlot(entry: SuggestionFeedback, key: String, weekday: Int, minute: Int): Boolean =
        entry.key == key && entry.weekday == weekday && circularDistance(entry.minute, minute) <= ROUTINE_RULES.slotToleranceMinutes

    /** Beta-Bernoulli evidence for «the person wants this reminder on this day»: hits and misses, both decayed. */
    private class Evidence(var hits: Double, var misses: Double)

    private class FeedbackEffect(val evidence: Evidence, val blocked: Boolean)

    @Suppress("LongParameterList")
    private fun feedbackEffect(
        feedback: List<SuggestionFeedback>,
        log: List<RoutineEvent>,
        base: Evidence,
        key: String,
        slot: Pair<Int, Int>,
        dueAt: Long,
        now: Long,
    ): FeedbackEffect {
        val (weekday, minute) = slot
        val entries = feedback.filter { sameSlot(it, key, weekday, minute) }.sortedBy { it.at }
        val dismissedOccurrence = entries.any {
            it.outcome == "dismissed" && abs(it.dueAt - dueAt) < ROUTINE_RULES.scheduledToleranceHours * HOUR
        }
        val last = if (entries.size >= 2) entries.takeLast(2) else emptyList()
        var muted = last.size == 2 && last[0].outcome == "dismissed" && last[1].outcome == "dismissed" &&
            now - last[1].at < ROUTINE_RULES.muteDays * DAY
        // Creating the task again by hand shows the need is back: the mute is lifted and those rejections weigh half.
        val revived = last.size == 2 && log.any { it.key == key && it.source == "user" && it.createdAt > last[1].at }
        if (muted && revived) muted = false
        val evidence = Evidence(base.hits, base.misses)
        for (entry in entries) {
            val weight = decay(now - entry.at)
            if (entry.outcome == "accepted") {
                evidence.hits += ROUTINE_RULES.acceptedEvidence * weight
            } else {
                evidence.misses += weight * if (revived && entry.at <= last[1].at) 0.5 else 1.0
            }
        }
        return FeedbackEffect(evidence, dismissedOccurrence || muted)
    }

    /**
     * A cautious estimate: the posterior mean minus one standard deviation. Three of three days scores lower than
     * six of six, and old or scarce evidence counts for less than recent, abundant evidence.
     */
    private fun confidence(evidence: Evidence): Double {
        val total = evidence.hits + evidence.misses
        val mean = evidence.hits / total
        val deviation = sqrt(evidence.hits * evidence.misses / (total * total * (total + 1)))
        return JsMath.round(maxOf(0.0, mean - deviation) * 1000) / 1000
    }

    private fun alreadyPlanned(log: List<RoutineEvent>, scheduled: List<RoutineReminder>, key: String, dueAt: Long): Boolean {
        val tolerance = ROUTINE_RULES.scheduledToleranceHours * HOUR
        return scheduled.any { routineKey(it.title) == key && abs(it.dueAt - dueAt) <= tolerance } ||
            log.any { it.key == key && abs(it.dueAt - dueAt) <= tolerance }
    }

    @Suppress("LongParameterList", "ReturnCount", "CyclomaticComplexMethod")
    private fun bestCandidate(
        log: List<RoutineEvent>,
        feedback: List<SuggestionFeedback>,
        scheduled: List<RoutineReminder>,
        key: String,
        title: String,
        group: List<Occurrence>,
        now: Long,
        zone: ZoneId,
    ): RoutineSuggestion? {
        val days = distinctDays(group)
        if (days.size < ROUTINE_RULES.minOccurrences) return null
        val weekdays = expectedWeekdays(days, zone)
        if (weekdays.isEmpty()) return null
        val minutes = days.map { it.minute }
        val minute = median(minutes)
        val windowStart = floor(minutes.min() / 60.0).toInt() * 60
        val windowEnd = maxOf(windowStart + 60, ceil(minutes.max() / 60.0).toInt() * 60)
        val matching = days.filter { weekdayOf(it.day, zone) in weekdays }
        val matchingDays = matching.map { it.day }
        val first = matchingDays.min()
        val today = dayStart(now, zone)
        val tolerance = ROUTINE_RULES.scheduledToleranceHours * HOUR
        // Every expected day since the habit appeared is a trial: a hit if the task was there, a miss if not.
        // A day the person already answered a suggestion for counts only through that answer.
        val base = Evidence(ROUTINE_RULES.priorHits, ROUTINE_RULES.priorMisses)
        var offset = 0
        while (atMinute(first, offset, 0, zone) <= today) {
            val day = atMinute(first, offset, 0, zone)
            offset++
            if (weekdayOf(day, zone) !in weekdays) continue
            val weight = decay(today - day)
            if (day in matchingDays) {
                base.hits += weight
            } else if (day < today && feedback.none { it.key == key && abs(it.dueAt - atMinute(day, 0, minute, zone)) < tolerance }) {
                base.misses += weight
            }
        }
        // Only the next expected occurrence is considered; a planned or dismissed one is not replaced by a later day.
        for (next in -1..2) {
            val day = atMinute(today, next, 0, zone)
            val dueAt = atMinute(day, 0, minute, zone)
            val weekday = weekdayOf(day, zone)
            if (weekday !in weekdays || dueAt < now + ROUTINE_RULES.leadMinutes * MINUTE) continue
            if (dueAt > now + ROUTINE_RULES.horizonHours * HOUR || alreadyPlanned(log, scheduled, key, dueAt)) return null
            val slotMinute = minute % DAY_MINUTES
            val effect = feedbackEffect(feedback, log, base, key, weekday to slotMinute, dueAt, now)
            val score = confidence(effect.evidence)
            if (effect.blocked || score < ROUTINE_RULES.minScore) return null
            return RoutineSuggestion(
                key, title, dueAt, windowStart.toLong(), windowEnd.toLong(), weekday, slotMinute, matching.size, score,
            )
        }
        return null
    }

    fun suggestRoutineReminders(
        log: List<RoutineEvent>,
        feedback: List<SuggestionFeedback>,
        scheduled: List<RoutineReminder>,
        now: Long,
        zone: ZoneId,
    ): List<RoutineSuggestion> {
        val since = now - ROUTINE_RULES.lookbackDays * DAY
        val past = log.filter { it.dueAt in since until now }
        val result = mutableListOf<RoutineSuggestion>()
        for (key in past.map { it.key }.distinct()) {
            val occurrences = past.filter { it.key == key }
            val title = occurrences.sortedByDescending { it.createdAt }[0].title
            // A task can have several habitual moments; suggest only its strongest one.
            var best: RoutineSuggestion? = null
            for (group in clusters(occurrences, zone)) {
                val candidate = bestCandidate(log, feedback, scheduled, key, title, group, now, zone)
                if (candidate != null && (best == null || candidate.score > best.score)) best = candidate
            }
            best?.let { result += it }
        }
        return result.sortedWith(
            compareByDescending<RoutineSuggestion> { it.score }.thenBy { it.dueAt }.thenComparator { a, b -> if (a.key < b.key) -1 else 1 },
        ).take(ROUTINE_RULES.maxSuggestions)
    }

    private fun hourLabel(minute: Long): String = (Math.floorMod(Math.floorDiv(minute, 60L), 24L) % 12).let { if (it == 0L) 12 else it }.toString()

    private fun period(minute: Long): String = if (Math.floorMod(Math.floorDiv(minute, 60L), 24L) < 12) "am" else "pm"

    /** «12 – 1 pm», «11 am – 12 pm»: hour windows in the watch's 12-hour style. */
    fun formatWindow(start: Long, end: Long): String =
        if (period(start) == period(end)) {
            hourLabel(start) + " – " + hourLabel(end) + " " + period(end)
        } else {
            hourLabel(start) + " " + period(start) + " – " + hourLabel(end) + " " + period(end)
        }

    fun suggestionDay(dueAt: Long, now: Long, zone: ZoneId): String =
        when (JsMath.round((dayStart(dueAt, zone) - dayStart(now, zone)) / DAY.toDouble())) {
            0.0 -> "Hoy"
            1.0 -> "Mañana"
            else -> WEEKDAYS[weekdayOf(dueAt, zone)]
        }

    fun suggestionMoment(suggestion: RoutineSuggestion, now: Long, zone: ZoneId): String =
        suggestionDay(suggestion.dueAt, now, zone) + " · " + formatWindow(suggestion.windowStart, suggestion.windowEnd)
}
