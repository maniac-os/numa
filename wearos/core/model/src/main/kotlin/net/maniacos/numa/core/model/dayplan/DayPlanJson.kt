// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.dayplan

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.json.JsonChecks
import net.maniacos.numa.core.model.recommendation.CandidatePlace

/**
 * JSON encoding and decoding for the day plan state. Decoders read values that [DayPlans] has already validated,
 * so a missing field indicates a programming error. Kotlin implementation of `packages/core/src/dayplan/DayPlan.ts`.
 */
@Suppress("TooManyFunctions")
object DayPlanJson {
    private fun JsonObject.str(key: String): String = checkNotNull(JsonChecks.string(this[key])) { key }
    private fun JsonObject.num(key: String): Double = checkNotNull(JsonChecks.number(this[key])) { key }
    private fun JsonObject.long(key: String): Long = num(key).toLong()
    private fun JsonObject.bool(key: String): Boolean = checkNotNull(JsonChecks.boolean(this[key])) { key }
    private fun JsonObject.child(key: String): JsonObject = checkNotNull(JsonChecks.obj(this[key])) { key }
    private fun JsonObject.list(key: String): List<JsonElement> = checkNotNull(JsonChecks.array(this[key])) { key }
    private fun JsonElement.o(): JsonObject = checkNotNull(JsonChecks.obj(this))

    private fun obj(vararg entries: Pair<String, Any?>): JsonObject = JsonObject(
        entries.filter { it.second !is Absent }.associate { (key, value) -> key to json(value) },
    )

    /** A key left out of the object, as JSON.stringify leaves out undefined. */
    private data object Absent

    private fun <T> optional(value: T?): Any = value ?: Absent

    private fun json(value: Any?): JsonElement = when (value) {
        null -> JsonNull
        is JsonElement -> value
        is String -> JsonPrimitive(value)
        is Boolean -> JsonPrimitive(value)
        is Number -> JsonPrimitive(value)
        is List<*> -> JsonArray(value.map(::json))
        else -> error("Unsupported JSON value: ${value::class}")
    }

    fun travel(t: DayTravel): JsonObject = obj(
        "from" to t.from, "mode" to t.mode, "minutes" to t.minutes, "allowanceMin" to t.allowanceMin,
        "approximateOrigin" to t.approximateOrigin, "checkedAt" to t.checkedAt,
    )

    fun activity(a: DayActivity): JsonObject = obj(
        "id" to a.id, "title" to a.title, "action" to a.action, "reason" to a.reason, "icon" to a.icon,
        "startAt" to a.startAt, "endAt" to a.endAt, "source" to a.source, "evidenceIds" to a.evidenceIds,
        "place" to optional(a.place?.toJson()), "opening" to a.opening, "checkedAt" to a.checkedAt,
        "attribution" to a.attribution, "travel" to optional(a.travel?.let(::travel)), "minStayMin" to optional(a.minStayMin),
        "openingHours" to optional(a.openingHours), "fixedTime" to optional(a.fixedTime),
    )

    fun plan(p: DayPlan): JsonObject = obj(
        "id" to p.id, "revision" to p.revision, "date" to p.date, "timeZone" to p.timeZone, "createdAt" to p.createdAt,
        "activities" to p.activities.map(::activity), "notify" to p.notify, "confirmed" to p.confirmed,
        "correction" to p.correction, "correctionId" to p.correctionId,
    )

    fun binding(b: DayBinding): JsonObject =
        obj("key" to b.key, "activityId" to b.activityId, "reminderId" to b.reminderId, "title" to b.title, "dueAt" to b.dueAt)

    fun operation(op: DayOperation): JsonObject = obj(
        "id" to op.id, "plan" to plan(op.plan), "previous" to op.previous?.let(::plan), "bindings" to op.bindings.map(::binding),
        "cancelIds" to op.cancelIds, "completed" to op.completed, "replacedIds" to optional(op.replacedIds),
    )

    fun proposal(p: DayProposal): JsonObject = obj(
        "plan" to plan(p.plan), "baseRevision" to p.baseRevision, "activityId" to p.activityId, "operation" to p.operation,
        "contextKey" to p.contextKey, "memoryRevision" to p.memoryRevision,
    )

    fun discarded(d: DayDiscarded): JsonObject = obj("title" to d.title, "place" to d.place, "startAt" to d.startAt, "endAt" to d.endAt)

    fun state(s: DayPlanState): JsonObject = obj(
        "version" to s.version, "revision" to s.revision, "draft" to s.draft?.let(::plan), "plans" to s.plans.map(::plan),
        "bindings" to s.bindings.map(::binding), "operation" to s.operation?.let(::operation), "attemptedDay" to s.attemptedDay,
        "attemptedAt" to s.attemptedAt, "proposal" to optional(s.proposal?.let(::proposal)),
        "discarded" to optional(s.discarded?.map(::discarded)),
    )

    fun travelOf(o: JsonObject): DayTravel = DayTravel(
        o.str("from"), o.str("mode"), o.num("minutes"), o.num("allowanceMin").toInt(), o.bool("approximateOrigin"), o.long("checkedAt"),
    )

    fun activityOf(o: JsonObject): DayActivity = DayActivity(
        id = o.str("id"), title = o.str("title"), action = o.str("action"), reason = o.str("reason"), icon = o.str("icon"),
        startAt = o.long("startAt"), endAt = o.long("endAt"), source = o.str("source"),
        evidenceIds = o.list("evidenceIds").map { checkNotNull(JsonChecks.string(it)) },
        place = if (o.containsKey("place")) CandidatePlace.fromJson(o.child("place")) else null,
        opening = o.str("opening"), checkedAt = o.long("checkedAt"), attribution = o.str("attribution"),
        travel = if (o.containsKey("travel")) travelOf(o.child("travel")) else null,
        minStayMin = if (o.containsKey("minStayMin")) o.num("minStayMin").toInt() else null,
        openingHours = if (o.containsKey("openingHours")) o.str("openingHours") else null,
        fixedTime = if (o.containsKey("fixedTime")) o.bool("fixedTime") else null,
    )

    fun planOf(o: JsonObject): DayPlan = DayPlan(
        id = o.str("id"), revision = o.long("revision"), date = o.str("date"), timeZone = o.str("timeZone"),
        createdAt = o.long("createdAt"), activities = o.list("activities").map { activityOf(it.o()) },
        notify = o.bool("notify"), confirmed = o.bool("confirmed"), correction = o.str("correction"), correctionId = o.str("correctionId"),
    )

    fun bindingOf(o: JsonObject): DayBinding =
        DayBinding(o.str("key"), o.str("activityId"), o.long("reminderId"), o.str("title"), o.long("dueAt"))

    fun operationOf(o: JsonObject): DayOperation = DayOperation(
        id = o.str("id"), plan = planOf(o.child("plan")), previous = JsonChecks.obj(o["previous"])?.let(::planOf),
        bindings = o.list("bindings").map { bindingOf(it.o()) },
        cancelIds = o.list("cancelIds").map { checkNotNull(JsonChecks.number(it)).toLong() }, completed = o.bool("completed"),
        replacedIds = if (o.containsKey("replacedIds")) o.list("replacedIds").map { checkNotNull(JsonChecks.string(it)) } else null,
    )

    fun proposalOf(o: JsonObject): DayProposal = DayProposal(
        planOf(o.child("plan")), o.long("baseRevision"), o.str("activityId"), o.str("operation"), o.str("contextKey"), o.long("memoryRevision"),
    )

    fun discardedOf(o: JsonObject): DayDiscarded = DayDiscarded(o.str("title"), o.str("place"), o.long("startAt"), o.long("endAt"))

    fun stateOf(o: JsonObject): DayPlanState = DayPlanState(
        version = o.num("version").toInt(), revision = o.long("revision"), draft = JsonChecks.obj(o["draft"])?.let(::planOf),
        plans = o.list("plans").map { planOf(it.o()) }, bindings = o.list("bindings").map { bindingOf(it.o()) },
        operation = JsonChecks.obj(o["operation"])?.let(::operationOf), attemptedDay = o.str("attemptedDay"),
        attemptedAt = o.long("attemptedAt"), proposal = JsonChecks.obj(o["proposal"])?.let(::proposalOf),
        discarded = if (o.containsKey("discarded")) o.list("discarded").map { discardedOf(it.o()) } else null,
    )
}
