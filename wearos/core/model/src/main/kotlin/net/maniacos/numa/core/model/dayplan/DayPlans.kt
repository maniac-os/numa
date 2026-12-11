// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.dayplan

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.json.JsJsonParse
import net.maniacos.numa.core.model.json.JsonChecks
import net.maniacos.numa.core.model.recommendation.RecommendationFeed
import net.maniacos.numa.core.model.recommendation.RecommendationIcons
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * Clock, state and validators for «Planea tu día». Days and hours are evaluated in the plan's own time zone,
 * independent of the watch's zone. Kotlin implementation of `packages/core/src/dayplan/DayPlan.ts`.
 */
@Suppress("TooManyFunctions", "MagicNumber")
object DayPlans {
    const val DAY_DISCARDED_LIMIT: Int = 24

    private const val MINUTE_MS = 60_000L
    private const val HOUR_MS = 3_600_000.0
    private val DATE = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
    private val UNSAFE_HOURS = Regex("[\r\n<>]")
    private val SOURCES = setOf("agent", "local", "personal_local")
    private val OPENINGS = setOf("open", "closed", "unknown")
    private val MODES = setOf("walk", "drive", "bicycle", "transit")
    private val ZONES: Map<String, String> by lazy { ZoneId.getAvailableZoneIds().associateBy { it.lowercase() } }

    /** The zone as Intl resolves a time zone name, ignoring case; an unknown name throws, like Intl's RangeError. */
    fun zoneOf(name: String): ZoneId = ZONES[name.lowercase()]?.let(ZoneId::of) ?: ZoneId.of(name)

    private fun local(at: Long, zone: String): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(at), zoneOf(zone))

    fun dayKey(at: Long, timeZone: String): String = local(at, timeZone).toLocalDate().toString()

    fun dayHour(at: Long, timeZone: String): Int = local(at, timeZone).hour

    fun dayDateOffset(date: String, days: Int): String = LocalDate.parse(date).plusDays(days.toLong()).toString()

    /** Converts a wall-clock time in the plan's zone, independent of the device zone. */
    fun dayAt(date: String, zone: String, hour: Int = 0, minute: Int = 0): Long {
        val desired = LocalDate.parse(date).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() + (hour * 60L + minute) * MINUTE_MS
        var at = desired
        repeat(4) {
            val wall = local(at, zone).withSecond(0).withNano(0)
            val correction = desired - wall.toInstant(ZoneOffset.UTC).toEpochMilli()
            at += correction
            if (correction == 0L) return at
        }
        return at
    }

    fun dayPlanHeading(plan: DayPlan?, now: Long): String {
        if (plan == null) return "¿Qué te gustaría hacer hoy?"
        val today = dayKey(now, plan.timeZone)
        if (plan.date == dayDateOffset(today, 1)) return "¿Planeamos para mañana?"
        if (plan.date != today) return "¿Planeamos para el " + plan.date + "?"
        return if (plan.activities.any { it.startAt <= now }) "¿Planeamos lo que queda del día?" else "¿Qué te gustaría hacer hoy?"
    }

    fun dayCount(at: Long, timeZone: String): Int = dayHour(at, timeZone).let { if (it < 14) 3 else if (it < 19) 2 else 1 }

    /**
     * Fewest activities a useful plan has for the hours left until 21:00 on that date (from 09:00 on a later
     * date). The request's maxActivities remains the ceiling.
     */
    fun dayActivityFloor(now: Long, date: String, timeZone: String, max: Int = 4): Int {
        val start = if (date == dayKey(now, timeZone)) now + 15 * MINUTE_MS else dayAt(date, timeZone, 9)
        val hours = (dayAt(date, timeZone, 21) - start) / HOUR_MS
        return maxOf(1, minOf(max, if (hours >= 8) 3 else if (hours >= 4) 2 else 1))
    }

    fun dayTime(at: Long, zone: String): String = local(at, zone).let { "%02d:%02d".format(it.hour, it.minute) }

    fun emptyDayState(): DayPlanState = DayPlanState(1, 0, null, emptyList(), emptyList(), null, "", 0)

    fun newDayPlan(id: String, now: Long, timeZone: String): DayPlan =
        DayPlan(id, 0, dayKey(now, timeZone), timeZone, now, emptyList(), notify = true, confirmed = false, correction = "", correctionId = "")

    // Validators over JSON: an absent key behaves as undefined.

    private fun falsy(value: JsonElement?): Boolean = when (value) {
        null, JsonNull -> true
        is JsonPrimitive -> if (value.isString) value.content.isEmpty() else value.content == "false" || JsonChecks.number(value).let { it == 0.0 || it?.isNaN() == true }
        else -> false
    }

    private fun text(value: JsonElement?, max: Int): Boolean = JsonChecks.string(value)?.let { it.length <= max } == true

    private fun filled(value: JsonElement?, max: Int): Boolean = JsonChecks.string(value)?.let { it.length <= max && JsText.trim(it).isNotEmpty() } == true

    private fun positive(value: JsonElement?): Boolean = JsonChecks.isSafeInteger(value) && (JsonChecks.number(value) ?: 0.0) > 0

    private fun count(value: JsonElement?): Boolean = JsonChecks.isSafeInteger(value) && (JsonChecks.number(value) ?: -1.0) >= 0

    private fun JsonObject?.at(key: String): JsonElement? = this?.get(key)

    private fun JsonObject?.has(key: String): Boolean = this?.containsKey(key) == true

    private fun num(value: JsonElement?): Double = JsonChecks.number(value) ?: Double.NaN

    /** Which rule an activity breaks ("" when valid), naming the field so a corrective step can fix exactly that. */
    @Suppress("CyclomaticComplexMethod", "ReturnCount", "LongMethod")
    fun dayActivityProblem(item: JsonElement?, date: String, zone: String): String {
        if (falsy(item)) return "falta la actividad"
        val o = item as? JsonObject
        if (!text(o.at("id"), 160) || falsy(o.at("id"))) return "id inválido"
        if (!filled(o.at("title"), 80)) return "título vacío o de más de 80 caracteres"
        if (!filled(o.at("action"), 240)) return "acción vacía o de más de 240 caracteres"
        if (!text(o.at("reason"), 400)) return "motivo de más de 400 caracteres"
        if (JsonChecks.string(o.at("icon")) !in RecommendationIcons.RECOMMENDATION_ICONS) return "icono no permitido"
        if (!positive(o.at("startAt")) || !positive(o.at("endAt")) || num(o.at("endAt")) <= num(o.at("startAt"))) {
            return "startAt/endAt inválidos (endAt debe ser posterior)"
        }
        if (JsonChecks.string(o.at("source")) !in SOURCES) return "origen inválido"
        val evidence = JsonChecks.array(o.at("evidenceIds"))
        if (evidence == null || evidence.size > 6 || !evidence.all { text(it, 200) }) return "más de 6 evidenceIds"
        if (JsonChecks.string(o.at("opening")) !in OPENINGS || !count(o.at("checkedAt"))) return "estado de apertura inválido"
        if (!text(o.at("attribution"), 240)) return "atribución de más de 240 caracteres"
        if (o.has("place") && !RecommendationFeed.validPlace(o.at("place"))) return "lugar inválido"
        val stay = num(o.at("minStayMin"))
        if (o.has("minStayMin") && (!JsonChecks.isInteger(o.at("minStayMin")) || stay < 1 || stay > 1440)) return "estancia mínima inválida"
        if (o.has("fixedTime") && JsonChecks.boolean(o.at("fixedTime")) == null) return "fixedTime inválido"
        val hours = JsonChecks.string(o.at("openingHours"))
        if (o.has("openingHours") && (!filled(o.at("openingHours"), 160) || hours == null || UNSAFE_HOURS.containsMatchIn(hours))) {
            return "openingHours inválido"
        }
        if (o.has("travel") && !validTravel(o.at("travel"))) return "traslado inválido"
        val start = num(o.at("startAt")).toLong()
        val end = num(o.at("endAt")).toLong()
        if (dayKey(start, zone) != date || dayKey(end - 1, zone) != date) return "empieza o termina fuera de $date"
        return ""
    }

    private fun validTravel(value: JsonElement?): Boolean {
        if (falsy(value)) return false
        val t = value as? JsonObject
        val minutes = num(t.at("minutes"))
        val allowance = num(t.at("allowanceMin"))
        return text(t.at("from"), 160) && JsonChecks.string(t.at("mode")) in MODES && minutes.isFinite() && minutes >= 0 &&
            JsonChecks.isInteger(t.at("allowanceMin")) && allowance >= 0 && allowance <= 1440 &&
            JsonChecks.boolean(t.at("approximateOrigin")) != null && positive(t.at("checkedAt"))
    }

    fun validDayActivity(item: JsonElement?, date: String, zone: String): Boolean = dayActivityProblem(item, date, zone).isEmpty()

    fun dayActivityProblem(item: DayActivity, date: String, zone: String): String = dayActivityProblem(DayPlanJson.activity(item), date, zone)

    @Suppress("CyclomaticComplexMethod", "TooGenericExceptionCaught")
    fun validDayPlan(plan: JsonElement?): Boolean = try {
        val o = plan as? JsonObject
        val date = JsonChecks.string(o.at("date"))
        val zone = JsonChecks.string(o.at("timeZone"))
        val activities = JsonChecks.array(o.at("activities"))
        !falsy(plan) && text(o.at("id"), 100) && !falsy(o.at("id")) && count(o.at("revision")) &&
            date != null && DATE.matches(date) && text(o.at("timeZone"), 80) && zone != null && zone.isNotEmpty() &&
            positive(o.at("createdAt")) && JsonChecks.boolean(o.at("notify")) != null && JsonChecks.boolean(o.at("confirmed")) != null &&
            text(o.at("correction"), 1200) && text(o.at("correctionId"), 160) && activities != null && activities.size <= 4 &&
            activities.all { validDayActivity(it, date, zone) } &&
            activities.map { JsonChecks.string(it.jsonField("id")) }.toSet().size == activities.size &&
            activities.zipWithNext().all { (before, after) -> num(after.jsonField("startAt")) >= num(before.jsonField("endAt")) }
    } catch (_: Exception) {
        false
    }

    private fun JsonElement.jsonField(key: String): JsonElement? = (this as? JsonObject)?.get(key)

    fun validDayPlan(plan: DayPlan): Boolean = validDayPlan(DayPlanJson.plan(plan))

    private fun validBinding(binding: JsonElement?): Boolean {
        val o = binding as? JsonObject
        return !falsy(binding) && text(o.at("key"), 220) && !falsy(o.at("key")) && text(o.at("activityId"), 160) &&
            count(o.at("reminderId")) && text(o.at("title"), 120) && !falsy(o.at("title")) && positive(o.at("dueAt"))
    }

    private fun validDiscardedList(list: JsonElement?): Boolean {
        val items = JsonChecks.array(list) ?: return false
        return items.size <= DAY_DISCARDED_LIMIT && items.all { item ->
            val o = item as? JsonObject
            o != null && o.size == 4 && filled(o.at("title"), 80) && text(o.at("place"), 120) &&
                positive(o.at("startAt")) && positive(o.at("endAt")) && num(o.at("endAt")) > num(o.at("startAt"))
        }
    }

    /**
     * Parses the stored state: throws [net.maniacos.numa.core.model.json.JsSyntaxError] for broken JSON or
     * [DayPlanReadException] for an invalid state or operation. A damaged list of discarded ideas only loses that
     * list, and a proposal that no longer applies to the draft is dropped.
     */
    @Suppress("CyclomaticComplexMethod", "LongMethod")
    fun parseDayState(raw: String): DayPlanState {
        val value = JsJsonParse.parse(raw)
        val o = value as? JsonObject
        val plans = JsonChecks.array(o.at("plans"))
        val bindings = JsonChecks.array(o.at("bindings"))
        val valid = !falsy(value) && JsonChecks.number(o.at("version")) == 1.0 && count(o.at("revision")) &&
            (o.at("draft") == JsonNull || validDayPlan(o.at("draft"))) &&
            plans != null && plans.size <= 367 && plans.all(::validDayPlan) &&
            plans.map { JsonChecks.string(it.jsonField("date")) }.toSet().size == plans.size &&
            bindings != null && bindings.size <= 1500 && bindings.all(::validBinding) && text(o.at("attemptedDay"), 10) &&
            count(o.at("attemptedAt"))
        if (!valid || o == null) throw DayPlanReadException("No pude leer tus planes del día.")
        val op = o.at("operation")
        if (op != JsonNull && !validOperation(op)) throw DayPlanReadException("No pude recuperar la programación del plan.")
        val repaired = o.toMutableMap()
        if (o.has("discarded") && !validDiscardedList(o.at("discarded"))) repaired["discarded"] = JsonArray(emptyList())
        val proposal = o.at("proposal")
        if (!falsy(proposal) && !validProposal(proposal, o.at("draft"))) {
            // An interrupted or older writer must never make an obsolete proposal applicable.
            repaired["proposal"] = JsonNull
        }
        return DayPlanJson.stateOf(JsonObject(repaired))
    }

    private fun validOperation(op: JsonElement?): Boolean {
        if (falsy(op)) return false
        val o = op as? JsonObject
        val bindings = JsonChecks.array(o.at("bindings"))
        val cancel = JsonChecks.array(o.at("cancelIds"))
        val replaced = JsonChecks.array(o.at("replacedIds"))
        return text(o.at("id"), 100) && !falsy(o.at("id")) && validDayPlan(o.at("plan")) &&
            (o.at("previous") == JsonNull || validDayPlan(o.at("previous"))) &&
            bindings != null && bindings.size <= 4 && bindings.all(::validBinding) &&
            cancel != null && cancel.size <= 8 && cancel.all(::count) &&
            (!o.has("replacedIds") || (replaced != null && replaced.size <= 2 && replaced.all { text(it, 100) })) &&
            JsonChecks.boolean(o.at("completed")) != null
    }

    private fun validProposal(proposal: JsonElement?, draft: JsonElement?): Boolean {
        val p = proposal as? JsonObject
        val plan = p.at("plan") as? JsonObject
        val d = draft as? JsonObject
        val operation = JsonChecks.string(p.at("operation"))
        return validDayPlan(plan) && !falsy(draft) && plan.at("id") == d.at("id") && p.at("baseRevision")?.let { num(it) } == num(d.at("revision")) &&
            text(p.at("activityId"), 160) && (operation == "replace" || operation == "correct") && text(p.at("contextKey"), 100) &&
            count(p.at("memoryRevision"))
    }

    fun currentDayState(value: DayPlanState, now: Long, zone: String): DayPlanState {
        val date = dayKey(now, zone)
        val plans = value.plans.filter { it.date >= date }
        // Keep bindings while a batch needs recovery, even when the date rolled over.
        val keep = plans.flatMap { plan -> plan.activities.map { it.id } }.toSet()
        val pending = value.operation?.takeIf { !it.completed }
        val draft = value.draft?.takeIf { it.date >= date }
        return value.copy(
            plans = plans,
            operation = pending,
            bindings = if (pending != null) value.bindings else value.bindings.filter { it.activityId in keep },
            draft = draft,
            proposal = if (draft != null) value.proposal else null,
            discarded = value.discarded.orEmpty().filter { dayKey(it.startAt, zone) >= date },
        )
    }

    fun dayNeedsPreparation(state: DayPlanState, now: Long, zone: String): Boolean {
        val date = dayKey(now, zone)
        val operation = state.operation
        if (operation != null && !operation.completed) return false
        return state.plans.none { it.date == date } && (state.draft == null || state.draft.date < date) && state.attemptedDay != date
    }

    fun visibleDayPlans(state: DayPlanState): List<DayPlan> {
        val op = state.operation?.takeIf { !it.completed } ?: return state.plans
        return (state.plans.filter { it.date != op.plan.date && it.id != op.plan.id } + op.plan)
            .sortedWith { a, b -> JsText.localeCompare(a.date, b.date) }
    }
}
