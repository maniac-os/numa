/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.recommendation.AutoNotificationRecord
import net.maniacos.numa.core.model.recommendation.CandidateLookup
import net.maniacos.numa.core.model.recommendation.ChannelFeedbackDescriptor
import net.maniacos.numa.core.model.recommendation.ChannelFeedbackEntry
import net.maniacos.numa.core.model.recommendation.FeedCandidate
import net.maniacos.numa.core.model.recommendation.IncomingRecommendationFields
import net.maniacos.numa.core.model.recommendation.LlmFeedbackDigestWire
import net.maniacos.numa.core.model.recommendation.NotificationReactionSpec
import net.maniacos.numa.core.model.recommendation.PreparedRecommendationQueue
import net.maniacos.numa.core.model.recommendation.RecommendationSignals
import net.maniacos.numa.core.model.recommendation.StoreFeedbackItem
import net.maniacos.numa.core.model.recommendation.WidgetBindingPayload
import net.maniacos.numa.core.model.recommendation.WidgetRecommendation
import net.maniacos.numa.core.model.recommendation.WidgetRecommendationDraft
import net.maniacos.numa.core.model.recommendation.WidgetRecommendations as W
import net.maniacos.numa.core.model.recommendation.WidgetSizeMode
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import java.time.Instant
import kotlin.math.roundToLong

/** Kotlin adapter for the `WidgetRecommendation` conformance vectors. */
internal object WidgetConformance {
    private const val H = 3_600_000L
    private val UNDEFINED = JsonObject(mapOf("\$undefined" to JsonPrimitive(true)))

    /** Helper environment providing `at(h, m)`, `rec(...)`, and `history(...)` matching the vector script. */
    private class Env(context: ConformanceContext) {
        val zone = context.zone
        val now = context.now
        private val dayStart = Instant.ofEpochMilli(now).atZone(zone).toLocalDate().atStartOfDay(zone).toInstant().toEpochMilli()

        fun at(h: Double, m: Int = 0): Long = dayStart + (h * H).roundToLong() + m * 60_000L

        @Suppress("LongParameterList")
        fun rec(
            question: String = "¿Tomas un vaso de agua?",
            emotion: String = "calm",
            icon: String = "water",
            actionTitle: String = "Tomar agua",
            reason: String? = "Llevas un rato sin pausa.",
            shouldNotify: Boolean = true,
            id: String = "rec-1",
            plan: List<WidgetRecommendation>? = null,
        ) = WidgetRecommendation(question, emotion, icon, actionTitle, at(9.0), id, reason, shouldNotify, plan = plan)

        val queue: PreparedRecommendationQueue by lazy {
            W.buildPreparedRecommendationBatch(rec(), at(8.0, 30), zone, listOf("study", "routines"), emptyList())
        }

        fun history(vararg hs: Double) =
            hs.mapIndexed { i, h -> AutoNotificationRecord("r$i", if (i == 0) rec().question else "Otra $i", at(h)) }
    }

    private fun adapter(block: Env.() -> Any?) = ConformanceAdapter { of(Env(it).block()) }

    private fun rec(r: WidgetRecommendation): JsonElement = of(
        buildMap<String, Any?> {
            r.id?.let { put("id", it) }
            put("question", r.question)
            put("emotion", r.emotion)
            put("icon", r.icon)
            put("actionTitle", r.actionTitle)
            r.reason?.let { put("reason", it) }
            r.shouldNotify?.let { put("shouldNotify", it) }
            r.entryChannel?.let { put("entryChannel", it) }
            put("generatedAt", r.generatedAt)
            r.plan?.let { put("plan", it.map(::rec)) }
        },
    )

    private fun queue(q: PreparedRecommendationQueue?): JsonElement = q?.let {
        obj(
            "version" to it.version, "preparedAt" to it.preparedAt, "intervalMs" to it.intervalMs,
            "slots" to it.slots.map { s ->
                obj(
                    "slotIndex" to s.slotIndex, "scheduledAt" to s.scheduledAt, "expiresAt" to s.expiresAt,
                    "deliveredNotification" to s.deliveredNotification, "recommendation" to rec(s.recommendation),
                )
            },
        )
    } ?: JsonNull

    private fun button(b: NotificationReactionSpec) =
        obj("action" to b.action, "label" to b.label, "opensApp" to b.opensApp, "requestCodeOffset" to b.requestCodeOffset)

    private fun descriptor(d: ChannelFeedbackDescriptor) = obj("channel" to d.channel, "outcome" to d.outcome, "weight" to d.weight, "note" to d.note)

    private fun payload(p: WidgetBindingPayload) = obj(
        "recommendationId" to p.recommendationId, "sizeMode" to p.sizeMode.id, "question" to p.question, "emotion" to p.emotion,
        "icon" to p.icon, "actionTitle" to p.actionTitle, "reason" to p.reason, "generatedAt" to p.generatedAt,
    )

    private fun entry(e: ChannelFeedbackEntry): JsonElement = of(
        buildMap<String, Any?> {
            put("id", e.id)
            put("recommendationId", e.recommendationId)
            put("question", e.question)
            put("actionTitle", e.actionTitle)
            put("category", e.category)
            put("channel", e.channel)
            put("action", e.action)
            put("outcome", e.outcome)
            put("weight", e.weight)
            put("note", e.note)
            put("occurredAt", e.occurredAt)
            put("syncedToStore", e.syncedToStore)
            e.reason?.let { put("reason", it) }
        },
    )

    private fun digest(d: LlmFeedbackDigestWire?): JsonElement = d?.let {
        obj(
            "summary" to it.summary,
            "recent" to it.recent.map { w -> obj("channel" to w.channel, "outcome" to w.outcome, "weight" to w.weight, "item" to w.item, "note" to w.note) },
        )
    } ?: JsonNull

    private fun spec(r: WidgetRecommendation, now: Long): JsonElement {
        val s = W.buildRecommendationNotificationSpec(r, now)
        return obj(
            "notificationId" to s.notificationId, "recommendationId" to s.recommendationId, "title" to s.title, "text" to s.text,
            "question" to s.question, "emotion" to s.emotion, "icon" to s.icon, "actionTitle" to s.actionTitle, "reason" to s.reason,
            "generatedAt" to s.generatedAt, "expiresAt" to s.expiresAt, "reactions" to s.reactions.map(::button),
        )
    }

    private fun draft(question: String, emotion: String? = null, icon: String? = null, plan: List<WidgetRecommendationDraft>? = null) =
        WidgetRecommendationDraft(question = question, emotion = emotion, icon = icon, plan = plan)

    val cases: Map<String, ConformanceAdapter> = mapOf(
        "constants" to adapter {
            obj(
                "id" to W.RECOMMENDATION_NOTIFICATION_ID, "validity" to W.RECOMMENDATION_VALIDITY_MS,
                "mildIgnore" to W.WIDGET_MILD_IGNORE_MIN_AGE_MS, "cooldown" to W.AUTO_NOTIFICATION_COOLDOWN_MS,
                "perDay" to W.AUTO_NOTIFICATION_MAX_PER_DAY, "repeat" to W.AUTO_NOTIFICATION_REPEAT_QUESTION_MS,
                "buttons" to W.NOTIFICATION_REACTION_BUTTONS.map(::button), "interval" to W.PREPARED_BATCH_SLOT_INTERVAL_MS,
                "batch" to W.PREPARED_BATCH_SIZE, "emotions" to W.NUMA_EMOTIONS, "icons" to W.RECOMMENDATION_ICONS,
                "emotionOptions" to W.EMOTION_OPTIONS.map { obj("id" to it.id, "label" to it.label) },
                "channelActions" to W.CHANNEL_FEEDBACK_ACTIONS,
                "presets" to W.PRESET_RECOMMENDATIONS.map {
                    obj(
                        "id" to it.id, "label" to it.label, "recommendation" to rec(it.recommendation),
                        "signals" to obj(
                            "candidate" to it.signals.candidate, "category" to it.signals.category,
                            "weatherCondition" to it.signals.weatherCondition, "temperatureC" to it.signals.temperatureC,
                        ),
                    )
                },
            )
        },
        "windows.matrix" to adapter {
            listOf(listOf("morning"), listOf("afternoon"), listOf("evening"), listOf("morning", "evening"), listOf("open"), emptyList(), listOf("night"))
                .flatMap { windows ->
                    listOf(0, 7, 8, 11, 12, 17, 18, 21, 22, 23).map { h ->
                        obj("windows" to windows, "h" to h, "inside" to W.isWithinSuggestionWindows(windows, at(h.toDouble(), 30), zone))
                    }
                }
        },
        "deliver.matrix" to adapter {
            val all = listOf("morning", "afternoon", "evening")
            listOf(
                listOf("ok", all, true, emptyList<AutoNotificationRecord>(), 9.0),
                listOf("denied", listOf("morning"), false, emptyList<AutoNotificationRecord>(), 9.0),
                listOf("outside", listOf("morning"), true, emptyList<AutoNotificationRecord>(), 13.0),
                listOf("cooldown", listOf("morning", "afternoon"), true, history(11.5), 12.25),
                listOf("same-window", listOf("morning"), true, history(8.0), 10.0),
                listOf("repeat-question", all, true, history(8.0), 19.0),
                listOf("third-of-day", all, true, history(8.0, 12.0) + AutoNotificationRecord("x", "X", at(13.5)), 19.0),
                listOf("yesterday", listOf("morning"), true, listOf(AutoNotificationRecord("y", rec().question, at(-14.0))), 9.0),
                listOf("open", listOf("open"), true, emptyList<AutoNotificationRecord>(), 9.0),
                listOf("not-notify", listOf("morning"), true, emptyList<AutoNotificationRecord>(), 9.0),
            ).map { row ->
                val name = row[0] as String
                val h = row[4] as Double
                @Suppress("UNCHECKED_CAST")
                val result = W.shouldDeliverAutoNotification(
                    if (name == "not-notify") rec(shouldNotify = false) else rec(),
                    row[1] as List<String>, row[2] as Boolean, row[3] as List<AutoNotificationRecord>, at(h), zone,
                )
                obj("name" to name, "h" to h, "result" to result)
            }
        },
        "batch" to adapter { queue(W.buildPreparedRecommendationBatch(rec(), at(8.0, 30), zone, listOf("study", "routines"), emptyList())) },
        "batch.avoid" to adapter { queue(W.buildPreparedRecommendationBatch(rec(), at(19.0), zone, emptyList(), listOf("water", "walk"))) },
        "next-at.matrix" to adapter {
            listOf(emptyList(), history(8.0), history(8.0, 12.0)).flatMap { hist ->
                listOf(listOf("morning"), listOf("afternoon", "evening"), listOf("open")).flatMap { windows ->
                    listOf(7, 9, 13, 21, 23).map { h ->
                        obj(
                            "windows" to windows, "sent" to hist.size, "h" to h,
                            "at" to queue.slots.map { W.nextAutoNotificationAt(queue, it, windows, hist, at(h.toDouble()), zone) },
                        )
                    }
                }
            }
        },
        "active-slot.matrix" to adapter {
            listOf(8.0, 8.5, 9.0, 9.75, 10.6, 12.0, 30.0).map { h -> obj("h" to h, "slot" to W.resolveActivePreparedSlot(queue, at(h))?.slotIndex) }
        },
        "advance-after-reject" to adapter { queue(W.advancePreparedQueueAfterReject(queue, queue.slots[0].recommendation.id.orEmpty(), at(9.0))) },
        "notification-spec" to adapter { spec(rec(), now) },
        "notification-spec.long" to adapter { spec(rec(question = "x".repeat(300), reason = "y".repeat(400), actionTitle = ""), now) },
        "parse-incoming.ok" to adapter {
            // generatedAt arrives as a non-numeric value in the case, so the parser falls back to `now`.
            val fields = IncomingRecommendationFields(
                numaRoute = "recommendation", question = "¿Caminas?", emotion = "happy", icon = "walk", actionTitle = "Caminar",
                reason = "Hace buen clima", generatedAt = null, recommendationId = "r9", entryChannel = "notification_curious",
            )
            W.parseIncomingRecommendation(fields, at(10.0))?.let(::rec)
        },
        "parse-incoming.other-route" to adapter { W.parseIncomingRecommendation(IncomingRecommendationFields(numaRoute = "home"), at(10.0))?.let(::rec) },
        "parse-incoming.garbage" to adapter {
            val fields = IncomingRecommendationFields(numaRoute = "recommendation", question = "   ", emotion = "angry", icon = "rocket", generatedAt = null)
            W.parseIncomingRecommendation(fields, at(10.0))?.let(::rec)
        },
        "normalize.null" to adapter { rec(W.normalizeWidgetRecommendation(null, at(10.0))) },
        "normalize.draft" to adapter {
            val value = draft("  ¿Respiras   un momento ", "CALM", "breathe", listOf(draft("¿Agua?"), draft("")))
            rec(W.normalizeWidgetRecommendation(value, at(10.0)))
        },
        "normalize.no-plan" to adapter { rec(W.normalizeWidgetRecommendation(draft("¿Agua?", plan = listOf(draft("¿Más?"))), at(10.0), false)) },
        "default" to adapter { rec(W.defaultWidgetRecommendation(at(10.0))) },
        "valid.matrix" to adapter {
            // One case passes NaN generatedAt in JS; Kotlin's Long cannot hold NaN and validation does not read generatedAt.
            listOf(rec(), rec(question = ""), rec(emotion = "x"), rec(icon = "x"), rec(), null, null).map(W::validWidgetRecommendation)
        },
        "binding-payload" to adapter {
            WidgetSizeMode.entries.map { payload(W.buildWidgetBindingPayload(rec(plan = listOf(rec(id = "p2", question = "¿Caminas?"))), it, now)) }
        },
        "local-fallback.matrix" to adapter {
            listOf(6, 9, 13, 16, 20, 23).map { h -> rec(W.localFallbackRecommendation(at(h.toDouble()), zone, listOf("study"), null, emptyList())) }
        },
        "local-fallback.avoid" to adapter {
            val signals = RecommendationSignals("coat", "coat", "rain", 9.0)
            rec(W.localFallbackRecommendation(at(13.0), zone, listOf("work", "leisure"), signals, listOf("water", "coffee")))
        },
        "text.matrix" to adapter {
            listOf("", "  ¿Agua?  ", "agua", "Toma agua.", "¿Sales a caminar un rato por el parque cerca de tu casa antes de comer algo ligero hoy?", "\n¿Pausa?\n").map { q ->
                obj(
                    "q" to q, "question" to W.formatWidgetQuestion(q), "action" to W.deriveActionTitle(q), "actionFallback" to W.deriveActionTitle(q, "Otra"),
                    "reason" to W.normalizeRecommendationReason(q), "reasonFallback" to W.normalizeRecommendationReason(null, "Base"),
                )
            }
        },
        "recommendation-id" to adapter {
            listOf(
                W.recommendationIdFor("¿Agua?", "Tomar agua", at(9.0), at(9.0)),
                W.recommendationIdFor("¿Agua?", "Tomar agua", at(9.0), at(10.0)),
                W.recommendationIdFor("", "", 0, at(9.0)),
            )
        },
        "emotion-icon.matrix" to adapter {
            val values = listOf(
                "neutral", "cold", "happy", "calm", "curious", "sleepy", "warm", "coffee", "water", "walk", "rest", "food", "coat", "study",
                "work", "breathe", "general", "CALM", "", "x", "place", "weather", "reminder", "movement",
            )
            values.map { v ->
                obj(
                    "v" to v, "validEmotion" to W.isValidEmotion(v), "emotion" to W.normalizeEmotion(v), "validIcon" to W.isValidIcon(v),
                    "icon" to W.normalizeIcon(v), "agentIcon" to W.mapAgentIconToWidgetIcon(v),
                    "inferred" to W.inferWidgetEmotion(W.normalizeIcon(v), "¿Hace frío? $v", "cansancio"),
                )
            } + W.NUMA_EMOTIONS.map { obj("e" to it, "label" to W.emotionLabel(it)) }
        },
        "channels.matrix" to adapter {
            listOf("widget", "notification_body", "notification_curious", "app", "x", null).map { c ->
                val entry = W.normalizeEntryChannel(c)
                obj("c" to (c ?: UNDEFINED), "entry" to (entry ?: UNDEFINED), "action" to W.channelFeedbackActionForEntry(entry))
            } + (W.CHANNEL_FEEDBACK_ACTIONS + "nope").map { a ->
                val known = W.isChannelFeedbackAction(a)
                obj("a" to a, "is" to known, "describe" to if (known) descriptor(W.describeChannelFeedback(a)) else null)
            }
        },
        "feedback-entry" to adapter {
            val entries = W.CHANNEL_FEEDBACK_ACTIONS.mapIndexed { i, a ->
                W.buildChannelFeedbackEntry(
                    a, "r$i", "¿Pregunta $i?", "Acción $i", W.RECOMMENDATION_ICONS[i % W.RECOMMENDATION_ICONS.size], at(9.0) + i * 60_000L,
                    if (i % 2 != 0) "motivo" else "",
                )
            }
            val store = listOf(StoreFeedbackItem("s1", "r1", "dismissed", at(10.0), "No hoy"))
            val candidates = listOf(CandidateLookup("r1", "¿Pregunta 1?"))
            obj(
                "entries" to entries.map(::entry), "rejected" to W.recentRejectedCategories(entries, at(12.0)),
                "digest" to digest(W.buildLlmFeedbackDigest(entries, store, candidates)), "empty" to digest(W.buildLlmFeedbackDigest(emptyList())),
            )
        },
        "feed-candidates-batch" to adapter {
            val candidates = listOf(
                FeedCandidate("c1", "¿Agua?", "Tomar agua", "Calor", "water", at(8.0), at(14.0)),
                FeedCandidate("c2", "¿Caminas?", "Caminar", "Sol", "walk", at(8.0), at(14.0)),
            )
            queue(W.buildPreparedBatchFromFeedCandidates(candidates, at(8.0, 30), zone, listOf("study"), emptyList()))
        },
    )
}
