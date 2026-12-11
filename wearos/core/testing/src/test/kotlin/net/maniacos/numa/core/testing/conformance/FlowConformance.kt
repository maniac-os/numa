/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.dayplan.DayActivity
import net.maniacos.numa.core.model.dayplan.DayPlan
import net.maniacos.numa.core.model.dayplan.DayPlanJson
import net.maniacos.numa.core.model.dayplan.DayPlanReadException
import net.maniacos.numa.core.model.dayplan.DayPlanReview
import net.maniacos.numa.core.model.dayplan.DayPlanState
import net.maniacos.numa.core.model.dayplan.DayPlans
import net.maniacos.numa.core.model.js.JsDate
import net.maniacos.numa.core.model.json.JsSyntaxError
import net.maniacos.numa.core.model.onboarding.OnboardingFlow
import net.maniacos.numa.core.model.recommendation.CandidatePlace
import net.maniacos.numa.core.model.recommendation.RecommendationAccess
import net.maniacos.numa.core.model.recommendation.RecommendationIntro
import net.maniacos.numa.core.model.recommendation.RecommendationIntroMove
import net.maniacos.numa.core.model.reminder.ReminderFlow
import net.maniacos.numa.core.model.routine.RoutineSuggestion
import net.maniacos.numa.core.model.routine.RoutineSuggestions
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import net.maniacos.numa.core.testing.routine.RoutineSample
import java.time.Instant
import java.time.LocalDateTime

/**
 * Kotlin adapters for `OnboardingFlow`, `ReminderFlow`, `RecommendationIntro`, `DayPlan`, `DayPlanReview`,
 * and `RoutineSuggestions` conformance vectors.
 */
internal object FlowConformance {
    private fun matrix(vararg rows: Pair<List<Any?>, Any?>): JsonElement = of(rows.map { (args, value) -> obj("args" to args, "value" to value) })

    private val UNDEFINED = obj("\$undefined" to true)

    /** Local date of `ctx.now` shifted by [dayOffset] days at [h]:[min] in `ctx.zone`. */
    private fun local(ctx: ConformanceContext, dayOffset: Int, h: Int, min: Int = 0): Long =
        LocalDateTime.ofInstant(Instant.ofEpochMilli(ctx.now), ctx.zone).toLocalDate().plusDays(dayOffset.toLong())
            .atTime(h, min).atZone(ctx.zone).toInstant().toEpochMilli()

    val onboarding: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter { obj("INTERVIEW_STEPS" to OnboardingFlow.INTERVIEW_STEPS) },
        "nextInterviewQuestion.matrix" to ConformanceAdapter {
            matrix(*(0..6).map { listOf<Any?>(it) to OnboardingFlow.nextInterviewQuestion(it) }.toTypedArray(), listOf(3, true) to OnboardingFlow.nextInterviewQuestion(3, true))
        },
        "resumeQuestion.matrix" to ConformanceAdapter {
            matrix(
                listOf(0, UNDEFINED) to OnboardingFlow.resumeQuestion(0, null),
                listOf(3, 1) to OnboardingFlow.resumeQuestion(3, 1),
                listOf(4, 2) to OnboardingFlow.resumeQuestion(4, 2),
                listOf(5, 3, "summary") to OnboardingFlow.resumeQuestion(5, 3, "summary"),
                listOf(2, 4, "custom") to OnboardingFlow.resumeQuestion(2, 4, "custom"),
            )
        },
        "interviewPrompt.matrix" to ConformanceAdapter {
            matrix(*listOf(0, 1, 2, 3, 4, 5, 9).map { listOf<Any?>(it) to OnboardingFlow.interviewPrompt(it) }.toTypedArray())
        },
        "sanitizedHistory.matrix" to ConformanceAdapter {
            val broken = of(listOf(obj("question" to 1, "at" to 1), obj("question" to "x"), null))
            val visits = { value: JsonElement? -> OnboardingFlow.sanitizedHistory(value).map { obj("question" to it.question, "answer" to it.answer) } }
            matrix(listOf(UNDEFINED) to visits(null), listOf(JsonArray(emptyList())) to visits(JsonArray(emptyList())), listOf(broken) to visits(broken))
        },
        "previousReviewQuestion.matrix" to ConformanceAdapter {
            matrix(*(0..5).map { listOf<Any?>(it) to OnboardingFlow.previousReviewQuestion(it) }.toTypedArray())
        },
        "reviewOrigin.matrix" to ConformanceAdapter {
            matrix(
                listOf("settings", true) to OnboardingFlow.reviewOrigin("settings", true),
                listOf("settings", false) to OnboardingFlow.reviewOrigin("settings", false),
                listOf(UNDEFINED, true) to OnboardingFlow.reviewOrigin(null, true),
                listOf("onboarding", true) to OnboardingFlow.reviewOrigin("onboarding", true),
            )
        },
    )

    private val ORIGINS = listOf("home", "recommendation", "reminders", "suggestions", "x", "")

    val reminder: Map<String, ConformanceAdapter> = mapOf(
        "reminderOrigin.matrix" to ConformanceAdapter { matrix(*ORIGINS.map { listOf<Any?>(it) to ReminderFlow.reminderOrigin(it) }.toTypedArray()) },
        "exitStop.matrix" to ConformanceAdapter { matrix(*ORIGINS.map { listOf<Any?>(it) to ReminderFlow.exitStop(it) }.toTypedArray()) },
        "successStop.matrix" to ConformanceAdapter { matrix(*ORIGINS.map { listOf<Any?>(it) to ReminderFlow.successStop(it) }.toTypedArray()) },
        "scheduleBackStop.matrix" to ConformanceAdapter {
            matrix(
                *listOf(
                    Triple("home", "voice", true), Triple("home", "voice", false), Triple("recommendation", "voice", true),
                    Triple("reminders", "suggestion", true), Triple("suggestions", "voice", true),
                ).map { (o, s, d) -> listOf<Any?>(o, s, d) to ReminderFlow.scheduleBackStop(o, s, d) }.toTypedArray(),
            )
        },
        "understoodTitle.matrix" to ConformanceAdapter {
            matrix(*listOf("pagar la luz", "  Pagar la luz.  ", "", "x".repeat(200)).map { listOf<Any?>(it) to ReminderFlow.understoodTitle(it) }.toTypedArray())
        },
    )

    private fun access(source: String, granted: Boolean = false, support: String = "supported") =
        RecommendationAccess(source, support, granted, activated = false, requested = false)

    private fun accessJson(a: RecommendationAccess): JsonObject = JsonObject(
        buildMap {
            put("source", JsonPrimitive(a.source))
            put("support", JsonPrimitive(a.support))
            put("granted", JsonPrimitive(a.granted))
            put("activated", JsonPrimitive(a.activated))
            put("requested", JsonPrimitive(a.requested))
            a.decision?.let { put("decision", JsonPrimitive(it)) }
        },
    )

    private fun move(m: RecommendationIntroMove) = obj("scene" to m.scene, "destination" to m.destination, "completed" to m.completed)

    val intro: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            obj(
                "RECOMMENDATION_INTRO_VERSION" to RecommendationIntro.RECOMMENDATION_INTRO_VERSION,
                "PULSE_CONSENT_SUMMARY" to RecommendationIntro.PULSE_CONSENT_SUMMARY,
                "PULSE_CONSENT_DETAIL" to RecommendationIntro.PULSE_CONSENT_DETAIL,
            )
        },
        "scenes" to ConformanceAdapter {
            val r = RecommendationIntro
            val all = listOf(access("activity"), access("location"), access("pulse"))
            val granted = all.map { it.copy(granted = true, activated = true, requested = true, decision = "granted") }
            val lapsed = granted.map { if (it.source == "location") it.copy(granted = false) else it }
            val scenes = r.introScenes(all)
            val settings = r.introScenes(all, true)
            obj(
                "scenes" to scenes, "settings" to settings,
                "moves" to scenes.flatMap { s -> listOf(r.introMove(s, scenes), r.introMove(s, scenes, true), r.introMove(s, settings, false, true)).map(::move) },
                "lapsed" to listOf(granted, lapsed).map { r.lapsedSources(it) }, "lapsedOff" to r.lapsedSources(lapsed, "off"),
                "help" to listOf("unknown", "on", "off").map { state -> r.reaskLocationHelp(lapsed, r.lapsedSources(lapsed, state), state) },
                "reask" to r.reaskScenes(r.lapsedSources(lapsed)),
                "isReask" to listOf(r.isReask(scenes), r.isReask(r.reaskScenes(listOf("location"))), r.isReask(emptyList())),
            )
        },
        "introPhrase.matrix" to ConformanceAdapter {
            matrix(*listOf("opening", "activity", "location", "location-help", "pulse", "closing", "x").map { listOf<Any?>(it) to RecommendationIntro.introPhrase(it) }.toTypedArray())
        },
        "introAction.matrix" to ConformanceAdapter {
            of(
                listOf("opening", "activity", "location", "pulse", "closing").flatMap { s ->
                    listOf(null, access(s), access(s, granted = true), access(s, support = "unsupported")).map { a ->
                        obj(
                            "s" to s, "a" to (a?.let(::accessJson) ?: UNDEFINED),
                            "consent" to listOf(RecommendationIntro.introAction(s, a), RecommendationIntro.introAction(s, a, false)),
                        )
                    }
                },
            )
        },
        "locationHelpAction.matrix" to ConformanceAdapter {
            matrix(*listOf(true to "on", false to "off", false to "unknown", true to "off").map { (g, s) -> listOf<Any?>(g, s) to RecommendationIntro.locationHelpAction(g, s) }.toTypedArray())
        },
        "locationSettingsHint.matrix" to ConformanceAdapter {
            matrix(*listOf("es", "es-MX", "en", "").map { listOf<Any?>(it) to RecommendationIntro.locationSettingsHint(it) }.toTypedArray())
        },
    )

    private val ZONES = listOf("UTC", "America/Mexico_City", "America/New_York", "Asia/Kolkata")

    private fun utc(y: Int, mo: Int, d: Int, h: Int, mi: Int) = LocalDateTime.of(y, mo + 1, d, h, mi).toInstant(java.time.ZoneOffset.UTC).toEpochMilli()

    private fun state(s: DayPlanState, explicit: Boolean = false): JsonObject {
        val json = DayPlanJson.state(s)
        if (!explicit) return json
        return JsonObject(json + mapOf("proposal" to (json["proposal"] ?: JsonNull), "discarded" to (json["discarded"] ?: JsonArray(emptyList()))))
    }

    val dayPlan: Map<String, ConformanceAdapter> = mapOf(
        "clock.matrix" to ConformanceAdapter { ctx ->
            val d = DayPlans
            val instants = listOf(ctx.now, utc(2026, 2, 8, 6, 59), utc(2026, 2, 8, 7, 1), utc(2026, 10, 1, 5, 30), utc(2026, 11, 31, 23, 59), utc(2027, 0, 1, 0, 0))
            obj(
                "limit" to DayPlans.DAY_DISCARDED_LIMIT,
                "keys" to ZONES.flatMap { z ->
                    instants.map { t ->
                        obj(
                            "z" to z, "t" to t, "key" to d.dayKey(t, z), "hour" to d.dayHour(t, z), "count" to d.dayCount(t, z),
                            "time" to d.dayTime(t, z), "floor" to d.dayActivityFloor(t, d.dayKey(t, z), z),
                        )
                    }
                },
                "offsets" to listOf("2026-12-31" to 1, "2026-03-07" to 1, "2026-02-28" to 1, "2028-02-28" to 1, "2026-01-01" to -1).map { (date, n) -> d.dayDateOffset(date, n) },
                "at" to ZONES.flatMap { z ->
                    listOf(Triple("2026-12-06", 0, 0), Triple("2026-12-06", 9, 30), Triple("2026-03-08", 2, 30), Triple("2026-11-01", 1, 30), Triple("2026-12-06", 23, 59))
                        .map { (date, h, mi) -> obj("z" to z, "d" to date, "h" to h, "mi" to mi, "at" to d.dayAt(date, z, h, mi)) }
                },
            )
        },
        "state" to ConformanceAdapter { ctx ->
            val d = DayPlans
            val z = ContextConformance.intlZone(ctx)
            val plan = d.newDayPlan("plan-1", ctx.now, z)
            val draft = d.emptyDayState().copy(draft = plan)
            val raw = DayPlanJson.state(draft).toString()
            obj(
                "empty" to state(d.emptyDayState()), "plan" to DayPlanJson.plan(plan),
                "heading" to d.dayPlanHeading(plan, ctx.now), "headingNull" to d.dayPlanHeading(null, ctx.now),
                "parsed" to listOf("", "{", "[]", raw).map { text ->
                    try {
                        state(d.parseDayState(text))
                    } catch (e: JsSyntaxError) {
                        obj("error" to e.message)
                    } catch (e: DayPlanReadException) {
                        obj("error" to e.message)
                    }
                },
                "current" to state(d.currentDayState(draft, ctx.now + 2 * 86_400_000L, z), explicit = true),
                "needs" to listOf(d.dayNeedsPreparation(d.emptyDayState(), ctx.now, z), d.dayNeedsPreparation(draft, ctx.now, z)),
                "visible" to d.visibleDayPlans(draft).map(DayPlanJson::plan),
            )
        },
    )

    val dayPlanReview: Map<String, ConformanceAdapter> = mapOf(
        "review" to ConformanceAdapter { ctx ->
            val start = local(ctx, 0, 10)
            val end = local(ctx, 0, 11)
            val item = DayActivity(
                id = "a1", title = "Café", action = "", reason = "", icon = "", startAt = start, endAt = end, source = "", evidenceIds = emptyList(),
                place = CandidatePlace("Café Centro", "", 19.43, -99.13), opening = "", checkedAt = 0, attribution = "",
            )
            val written = mapOf(
                "a1" to obj("id" to "a1", "title" to "Café", "startAt" to start, "endAt" to end, "place" to obj("name" to "Café Centro", "latitude" to 19.43, "longitude" to -99.13)),
                "a2" to obj("id" to "a2", "title" to "Café", "startAt" to start, "endAt" to end, "place" to UNDEFINED),
            )
            val plan = DayPlan("p1", 0, JsDate.isoDay(local(ctx, 0, 12)), "", 0, listOf(item, item.copy(id = "a2", place = null)), true, false, "", "")
            val places = { p: DayPlan? -> DayPlanReview.dayReviewPlaces(p).map { written.getValue(it.id) } }
            obj(
                "places" to listOf(places(plan), places(null)), "hours" to DayPlanReview.dayReviewHours(item),
                "date" to listOf(DayPlanReview.dayReviewDate(plan), DayPlanReview.dayReviewDate(null)),
                "replacement" to listOf(
                    DayPlanReview.dayReviewReplacement(plan, emptyList()), DayPlanReview.dayReviewReplacement(plan, listOf(plan)),
                    DayPlanReview.dayReviewReplacement(null, emptyList()),
                ),
            )
        },
    )

    private fun suggestion(s: RoutineSuggestion) = obj(
        "key" to s.key, "title" to s.title, "dueAt" to s.dueAt, "windowStart" to s.windowStart, "windowEnd" to s.windowEnd,
        "weekday" to s.weekday, "minute" to s.minute, "occurrences" to s.occurrences, "score" to s.score,
    )

    val routine: Map<String, ConformanceAdapter> = mapOf(
        "routineKey.matrix" to ConformanceAdapter {
            matrix(*listOf("Pagar la luz", "Tomar la Medicina", "Ir al gimnasio 🙂", "Árbol, Ñandú y más", "").map { listOf<Any?>(it) to RoutineSuggestions.routineKey(it) }.toTypedArray())
        },
        "moments" to ConformanceAdapter { ctx ->
            of(
                listOf(listOf(0, 8, 9), listOf(0, 11, 13), listOf(1, 19, 20), listOf(2, 0, 1), listOf(6, 23, 23)).map { (d, a, b) ->
                    val start = local(ctx, d, a)
                    val end = local(ctx, d, b, 30)
                    val moment = RoutineSuggestion("", "", start, start, end, 0, 0, 0, 0.0)
                    obj(
                        "d" to d, "a" to a, "b" to b, "window" to RoutineSuggestions.formatWindow(start, end),
                        "day" to RoutineSuggestions.suggestionDay(start, ctx.now, ctx.zone),
                        "moment" to RoutineSuggestions.suggestionMoment(moment, ctx.now, ctx.zone),
                    )
                },
            )
        },
        "suggest.sample" to ConformanceAdapter { ctx ->
            val log = RoutineSample.sampleRoutine(ctx.now, ctx.zone)
            obj(
                "log" to RoutineSuggestions.sanitizedRoutineLog(log, ctx.now).size,
                "suggestions" to RoutineSuggestions.suggestRoutineReminders(log, emptyList(), emptyList(), ctx.now, ctx.zone).map(::suggestion),
            )
        },
    )
}
