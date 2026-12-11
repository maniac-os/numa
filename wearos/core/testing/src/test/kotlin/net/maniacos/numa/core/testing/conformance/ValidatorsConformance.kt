/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.encodeToJsonElement
import net.maniacos.numa.core.model.json.JsJson
import net.maniacos.numa.core.model.json.JsValue
import net.maniacos.numa.core.model.memory.MemoryCapacity
import net.maniacos.numa.core.model.memory.MemoryEvidence
import net.maniacos.numa.core.model.recommendation.ExternalContext
import net.maniacos.numa.core.model.recommendation.RecommendationEvaluation
import net.maniacos.numa.core.model.recommendation.RecommendationIcons
import net.maniacos.numa.core.testing.conformance.ConformanceJson.arr
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import net.maniacos.numa.core.testing.conformance.ConformanceJson.with

/** Kotlin adapters for `MemoryCapacity`, `ExternalContext`, `RecommendationEvaluation`, and `RecommendationIcons`. */
internal object ValidatorsConformance {
    val memoryCapacity: Map<String, ConformanceAdapter> = mapOf(
        "limits" to ConformanceAdapter {
            val docs = listOf("SOUL.md", "USER.md", "MEMORY.md", "OTHER.md", "").map {
                obj("d" to it, "limit" to MemoryCapacity.documentLimit(it), "stored" to MemoryCapacity.storedDocumentLimit(it))
            }
            val limits = obj(
                "soul" to MemoryCapacity.SOUL_CHAR_LIMIT,
                "user" to MemoryCapacity.USER_CHAR_LIMIT,
                "memory" to MemoryCapacity.MEMORY_CHAR_LIMIT,
            )
            of(docs + limits)
        },
        "count.matrix" to ConformanceAdapter {
            of(
                listOf("", "abc", "ñandú", SMILE + SMILE, TECHNOLOGIST, "é", "\uD83D")
                    .map(MemoryCapacity::characterCount),
            )
        },
        "capacity.matrix" to ConformanceAdapter {
            of(
                listOf(
                    "USER.md" to "a".repeat(1375), "USER.md" to "a".repeat(1376), "USER.md" to SMILE.repeat(1375),
                    "MEMORY.md" to "x".repeat(2200), "MEMORY.md" to "x".repeat(2201), "SOUL.md" to "", "OTHER.md" to "x",
                ).map { (d, t) ->
                    obj(
                        "d" to d,
                        "n" to t.length,
                        "capacity" to Json.encodeToJsonElement(MemoryCapacity.documentCapacity(d, t)),
                        "valid" to MemoryCapacity.validDocumentText(d, t),
                        "stored" to MemoryCapacity.validDocumentText(d, t, stored = true),
                    )
                },
            )
        },
    )

    val externalContext: Map<String, ConformanceAdapter> = mapOf(
        "tools" to ConformanceAdapter {
            obj(
                "version" to ExternalContext.EXTERNAL_RESULT_VERSION,
                "tolerance" to ExternalContext.EXTERNAL_CLOCK_TOLERANCE_MS,
                "tools" to listOf("weather_current", "places_search", "place_details", "web_search", "route_estimate", "memory_read", "")
                    .map { it to ExternalContext.externalTool(it) },
            )
        },
        "arguments.matrix" to ConformanceAdapter { ctx ->
            val loc = "location:area:1"
            val t = ctx.now + 3_600_000
            val ok = obj("locationEvidenceId" to loc, "targetAt" to t, "category" to "catering.cafe", "name" to "", "radiusM" to 800, "limit" to 5)
            val route = obj("locationEvidenceId" to loc, "placeIds" to listOf("external:c1:0"), "mode" to "walk", "targetAt" to t)
            of(
                listOf(
                    "weather_current" to obj("locationEvidenceId" to loc, "targetAt" to t),
                    "weather_current" to obj("locationEvidenceId" to loc),
                    "weather_current" to obj("locationEvidenceId" to "area:1", "targetAt" to t),
                    "weather_current" to obj("locationEvidenceId" to loc, "targetAt" to t, "extra" to 1),
                    "places_search" to ok,
                    "places_search" to ok.with("radiusM" to 5001),
                    "places_search" to ok.with("name" to "Museo", "radiusM" to 20000),
                    "places_search" to ok.with("name" to "Museo", "radiusM" to 20001),
                    "places_search" to ok.with("radiusM" to 99),
                    "places_search" to ok.with("limit" to 11),
                    "places_search" to ok.with("category" to "catering.cafe,leisure.park,sport,tourism"),
                    "places_search" to ok.with("category" to "Café"),
                    "place_details" to obj("placeId" to "external:call_1:0", "targetAt" to t),
                    "place_details" to obj("placeId" to "external:call 1:0", "targetAt" to t),
                    "web_search" to obj("query" to "horario museo", "recency" to "week"),
                    "web_search" to obj("query" to "  "),
                    "web_search" to obj("query" to "x".repeat(301)),
                    "web_search" to obj("query" to "x", "recency" to "year"),
                    "route_estimate" to route,
                    "route_estimate" to route.with("locationEvidenceId" to ""),
                    "route_estimate" to route.with(
                        "locationEvidenceId" to "",
                        "placeIds" to listOf("external:c1:0", "external:c1:1"),
                        "mode" to "transit",
                    ),
                    "route_estimate" to route.with("placeIds" to listOf("external:c1:0", "external:c1:0")),
                    "route_estimate" to route.with("mode" to "fly"),
                    "nope" to obj(),
                    "web_search" to arr(),
                    "web_search" to JsonNull,
                ).map { (n, a) -> obj("n" to n, "a" to a, "valid" to ExternalContext.validExternalArguments(n, a)) },
            )
        },
        "reference.matrix" to ConformanceAdapter { ctx ->
            val now = ctx.now
            val ref = obj(
                "id" to "external:c1:0", "callId" to "c1", "provider" to "geoapify", "kind" to "place",
                "url" to "https://maps.example/p", "attribution" to "© OpenStreetMap",
                "attributionUrl" to "https://www.openstreetmap.org/copyright", "fetchedAt" to now - 1000,
                "validUntil" to now + 600_000, "targetAt" to now + 3_600_000, "retention" to "context_cache",
            )
            val refs = listOf(
                ref, ref.with("id" to "external:c2:0"), ref.with("provider" to "google"), ref.with("url" to "http://x"),
                ref.with("fetchedAt" to now + 300_001), ref.with("fetchedAt" to now + 300_000), ref.with("validUntil" to now),
                ref.with("validUntil" to now - 1000 + 86_400_001), ref.with("retention" to "session"), ref.with("attribution" to ""),
            )
            val result = obj(
                "version" to "external-result/1", "callId" to "c1", "status" to "available", "provider" to "geoapify",
                "fetchedAt" to now, "validUntil" to now + 600_000, "references" to listOf(ref), "content" to "[]",
            )
            val results = listOf(
                result, result.with("references" to arr()), result.with("status" to "empty", "references" to arr()),
                result.with("status" to "timeout"), result.with("status" to "weird", "references" to arr()),
                result.with("callId" to "c2"), result.with("version" to "external-result/0"),
                result.with("content" to "x".repeat(24001)),
            )
            obj(
                "refs" to refs.map { ExternalContext.validExternalReference(it, now) },
                "results" to results.map { ExternalContext.validExternalResult(it, "c1", now) },
            )
        },
    )

    val recommendationEvaluation: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            with(RecommendationEvaluation) {
                obj(
                    "DECISION_VERSION" to DECISION_VERSION,
                    "EVALUATION_INFERENCES" to EVALUATION_INFERENCES,
                    "EVALUATION_TOOLS" to EVALUATION_TOOLS,
                    "EVALUATION_INPUT_BYTES" to EVALUATION_INPUT_BYTES,
                    "DAY_PLAN_INPUT_BYTES" to DAY_PLAN_INPUT_BYTES,
                    "EVALUATION_OUTPUT_TOKENS" to EVALUATION_OUTPUT_TOKENS,
                    "EVALUATION_DURATION_MS" to EVALUATION_DURATION_MS,
                    "CANDIDATE_VALIDITY_MS" to CANDIDATE_VALIDITY_MS,
                    "CANDIDATE_REASON_CHARS" to CANDIDATE_REASON_CHARS,
                    "CLOCK_TOLERANCE_MS" to CLOCK_TOLERANCE_MS,
                )
            }
        },
        "ids-text-bytes" to ConformanceAdapter {
            obj(
                "version" to RecommendationEvaluation.EVALUATION_VERSION,
                "ids" to listOf("a", "a-b_C9", "", "x".repeat(80), "x".repeat(81), "á", "a b").map(RecommendationEvaluation::evaluationId),
                "text" to listOf("hola" to 4, "  " to 4, SMILE + SMILE to 2, SMILE + SMILE + SMILE to 2)
                    .map { (v, n) -> RecommendationEvaluation.evaluationText(v, n) },
                "bytes" to listOf("", "a", "ñ", SMILE, JsJson.stringify(JsValue.obj("a" to JsValue.str("ñ"))) ?: "")
                    .map(RecommendationEvaluation::evaluationBytes),
            )
        },
        "evidence" to ConformanceAdapter {
            val evidence = listOf("context:steps" to "context", "location:area" to "location", "memory:1" to "memory", "reminder:1" to "reminder")
                .map { (id, kind) -> MemoryEvidence(id = id, kind = kind, text = "x") }
            obj(
                "evidence" to evidence.map {
                    obj("e" to it.id, "momentary" to RecommendationEvaluation.momentaryEvidence(it), "limits" to RecommendationEvaluation.limitsIdea(it))
                },
                "refs" to listOf("web" to null, "route" to null, "place" to "session", "place" to "transient_evaluation")
                    .map { (kind, retention) -> RecommendationEvaluation.limitsIdeaReference(kind, retention) },
            )
        },
    )

    val recommendationIcons: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            val icons = RecommendationIcons.RECOMMENDATION_ICONS
            obj(
                "icons" to icons,
                "guide" to RecommendationIcons.RECOMMENDATION_ICON_GUIDE,
                "map" to (icons + listOf("BOOK", "", null, "rocket", "coffee ")).map { it to RecommendationIcons.recommendationIcon(it) },
            )
        },
    )

    private const val SMILE = "🙂"
    private const val TECHNOLOGIST = "👩🏽‍💻"
}
