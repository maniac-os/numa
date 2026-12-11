/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import net.maniacos.numa.core.model.json.JsJson
import net.maniacos.numa.core.model.json.JsValue
import net.maniacos.numa.core.model.recommendation.DataPrint
import net.maniacos.numa.core.model.recommendation.RecommendationSession
import net.maniacos.numa.core.model.recommendation.StoredPacing
import net.maniacos.numa.core.model.recommendation.TriggerInput
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import java.time.Instant

/** Kotlin adapter for the `RecommendationSession` conformance vectors. */
internal object SessionConformance {
    private const val M = 60_000L
    private const val H = 3_600_000L

    val cases: Map<String, ConformanceAdapter> = mapOf(
        "constants" to ConformanceAdapter {
            with(RecommendationSession) {
                obj(
                    "renew" to RENEW_MIN_GAP_MS, "cache" to CACHE_LIMIT_MS, "perHour" to AUTOMATIC_PER_HOUR,
                    "gap" to AUTOMATIC_MIN_GAP_MS, "cold" to COLD_START_AFTER_MS, "backoff" to FAILURE_BACKOFF_MS,
                )
            }
        },
        "session.script" to ConformanceAdapter { ctx -> script(ctx.now) },
        "session.restore" to ConformanceAdapter { ctx ->
            val now = ctx.now
            of(
                listOf(
                    obj(
                        "attemptedAt" to now - M, "cachedKey" to "k", "cachedUntil" to now + 7_200_000,
                        "automatic" to listOf(now - 2 * M, now + M, 0, now - 90_000_000, now - 3 * M),
                        "print" to obj("day" to "d", "cell" to "null", "permissions" to "[]"),
                    ),
                    obj(
                        "attemptedAt" to now + M, "cachedKey" to "x".repeat(401), "cachedUntil" to now + M,
                        "automatic" to "no", "print" to obj("day" to 1),
                    ),
                    JsonNull,
                ).map { saved -> RecommendationSession().also { it.restore(saved, now) }.pacing().toJson() },
            )
        },
        "trigger.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            val p = DataPrint("d1", "[1,2]", "[true,false]")
            val input = TriggerInput(coldStart = false, usefulCards = 2, lastAutomaticAt = now - 2 * H, now = now)
            of(
                listOf(
                    Triple(null, p, input), Triple(p, p.copy(day = "d2"), input), Triple(p, p.copy(cell = "[1,3]"), input),
                    Triple(p, p.copy(cell = "null"), input), Triple(p, p.copy(permissions = "[true,true]"), input),
                    Triple(p, p.copy(permissions = "[false,false]"), input), Triple(p, p, input.copy(usefulCards = 0)),
                    Triple(p, p, input.copy(coldStart = true)), Triple(p, p, input.copy(coldStart = true, lastAutomaticAt = now - M)),
                    Triple(p, p, input),
                ).map { (a, b, i) -> RecommendationSession.automaticTrigger(a, b, i) },
            )
        },
        "stored-pacing.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            fun json(vararg entries: Pair<String, JsValue>) = JsJson.stringify(JsValue.obj(*entries)) ?: ""
            val session = "session" to JsValue.obj()
            of(
                listOf(
                    "", "x", "{}",
                    json(session, "widgetAt" to JsValue.num(now - 1), "limitUntil" to JsValue.num(now + 600_000), "limitMessage" to JsValue.str("Espera")),
                    json(session, "widgetAt" to JsValue.num(now + 1), "limitUntil" to JsValue.num(now + 90_000_000), "limitMessage" to JsValue.str("x")),
                    json(session, "limitUntil" to JsValue.num(now + 1000), "limitMessage" to JsValue.str("m".repeat(200))),
                    "y".repeat(2001),
                ).map { RecommendationSession.parseStoredPacing(it, now)?.toJson() },
            )
        },
        "period.matrix" to ConformanceAdapter { ctx ->
            val day = Instant.ofEpochMilli(ctx.now).atZone(ctx.zone)
            obj(
                "local" to listOf(0, 5, 6, 11, 12, 17, 18, 21, 22, 23).map { h ->
                    val at = day.withHour(h).withMinute(30).withSecond(0).withNano(0).toInstant().toEpochMilli()
                    RecommendationSession.suggestionPeriod(at, ctx.zone)
                },
                "instants" to (0 until 12).map { i -> RecommendationSession.suggestionPeriod(ctx.now + i * 2 * H, ctx.zone) },
            )
        },
        "location-cell.matrix" to ConformanceAdapter {
            of(
                listOf(
                    19.4326 to -99.1332, 0.0 to 0.0, -0.0024 to 0.0025, 0.0025 to -0.0025, 40.7128 to -74.006,
                    28.6139 to 77.209, 89.99 to 179.99,
                ).map { (a, b) -> RecommendationSession.locationCell(a, b) },
            )
        },
    )

    private fun script(now: Long): JsonElement {
        val s = RecommendationSession()
        val log = mutableListOf<JsonElement>()
        fun step(name: String, fn: () -> Any?) {
            val value = fn()
            log += obj("name" to name, "value" to ((value as? DataPrint)?.toJson() ?: value), "pacing" to s.pacing().toJson())
        }
        step("auto@0") { s.begin("k", now, false) }
        step("auto-busy") { s.begin("k", now + M, false) }
        step("finish") {
            s.finish(1, "k", now + 2 * M, now + 5 * H)
            s.current(1)
        }
        step("auto-gap<1m") { s.begin("k", now + 150_000, false) }
        step("auto@10m") { s.begin("k", now + 10 * M, false) }
        step("cancel") {
            s.cancel()
            s.current(2)
        }
        step("auto@25m") { s.begin("k", now + 25 * M, false) }
        step("cancel2") {
            s.cancel()
            0
        }
        step("auto@50m-budget") { s.begin("k", now + 50 * M, false) }
        step("explicit@50m") { s.begin("k", now + 3_030_000, true) }
        step("cancel3") {
            s.cancel()
            0
        }
        step("allowImmediate") {
            s.allowImmediate()
            s.begin("k", now + 51 * M, true)
        }
        step("cancel4") {
            s.cancel()
            0
        }
        step("force") { s.begin("k", now + 3_072_000, false, true) }
        step("remember") {
            s.remember(DataPrint("Sun Dec 06 2026", "[3887,-19827]", "[true,false]"))
            s.dataPrint()
        }
        step("lastAutomaticAt") { s.lastAutomaticAt() }
        step("allowed@2h") { s.automaticAllowed(now + 120 * M) }
        step("noteAutomatic") {
            s.noteAutomatic(now + 121 * M)
            s.automaticAllowed(now + 125 * M, 3)
        }
        return of(log)
    }

    private fun StoredPacing.toJson() =
        obj("session" to session, "widgetAt" to widgetAt, "limitUntil" to limitUntil, "limitMessage" to limitMessage)
}
