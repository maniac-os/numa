// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.json.JsonChecks

/**
 * Validation of external tool arguments and results (weather, places, web, routes) called through the server.
 * Kotlin implementation of `packages/core/src/recommendation/ExternalContext.ts`.
 */
object ExternalContext {
    const val EXTERNAL_RESULT_VERSION: String = "external-result/1"

    /** The device and the provider server have separate clocks: same tolerance as requests. */
    const val EXTERNAL_CLOCK_TOLERANCE_MS: Long = 300_000

    private const val MAX_REFERENCE_AGE_MS = 86_400_000L
    private const val MAX_REFERENCES = 10
    private const val MAX_CONTENT = 24_000
    private const val MAX_QUERY = 300
    private const val MAX_LOCATION_ID = 200
    private const val MAX_CATEGORY = 160
    private const val MAX_NAME = 80
    private const val MAX_URL = 1_000
    private const val MAX_ATTRIBUTION = 160
    private const val MIN_RADIUS_M = 100
    private const val DISCOVERY_RADIUS_M = 5_000
    private const val NAMED_RADIUS_M = 20_000
    private const val MAX_LIMIT = 10

    private val TOOLS = listOf("weather_current", "places_search", "place_details", "web_search", "route_estimate")
    private val RECENCY = listOf("any", "day", "week", "month")
    private val ROUTE_MODES = listOf("walk", "drive", "bicycle", "transit")
    private val PROVIDERS = listOf("weatherapi", "geoapify", "brave", "tavily")
    private val KINDS = listOf("weather", "place", "web", "route")
    private val RETENTION = listOf("transient_evaluation", "context_cache")
    private val FAILURES = listOf(
        "empty", "not_configured", "permission_denied", "not_available", "invalid_input", "rate_limited",
        "quota_exhausted", "provider_rejected", "timeout", "invalid_provider_response", "limit_reached",
        "unavailable", "stale",
    )
    private val PLACE_ID = Regex("external:[a-zA-Z0-9_-]{1,80}:\\d+")
    private val CALL_ID = Regex("[a-zA-Z0-9_-]{1,80}")
    private val CATEGORY = Regex("[a-z_]+(?:\\.[a-z_]+){0,5}(?:,[a-z_]+(?:\\.[a-z_]+){0,5}){0,2}")

    fun externalTool(name: String): Boolean = name in TOOLS

    fun validExternalArguments(name: String, args: JsonElement?): Boolean {
        val a = JsonChecks.obj(args) ?: return false
        val allowed = when (name) {
            "weather_current" -> listOf("locationEvidenceId", "targetAt")
            "places_search" -> listOf("locationEvidenceId", "targetAt", "category", "name", "radiusM", "limit")
            "place_details" -> listOf("placeId", "targetAt")
            "route_estimate" -> listOf("locationEvidenceId", "placeIds", "mode", "targetAt")
            else -> listOf("query", "recency")
        }
        if (!a.keys.all { it in allowed }) return false
        if (name == "web_search") return validSearch(a)
        val targetAt = JsonChecks.number(a["targetAt"])
        if (targetAt == null || !JsonChecks.isSafeInteger(targetAt) || targetAt < 0) return false
        return when (name) {
            "route_estimate" -> validRoute(a)
            "place_details" -> JsonChecks.string(a["placeId"])?.let(PLACE_ID::matches) == true
            else -> {
                val location = JsonChecks.string(a["locationEvidenceId"])
                if (location == null || !location.startsWith("location:") || location.length > MAX_LOCATION_ID) {
                    false
                } else {
                    name == "weather_current" || (name == "places_search" && validPlaceSearch(a))
                }
            }
        }
    }

    private fun validSearch(a: JsonObject): Boolean {
        val query = JsonChecks.string(a["query"]) ?: return false
        val recency = a["recency"]
        return JsText.trim(query).isNotEmpty() && query.length <= MAX_QUERY &&
            (!a.containsKey("recency") || JsonChecks.string(recency) in RECENCY)
    }

    private fun validRoute(a: JsonObject): Boolean {
        val location = JsonChecks.string(a["locationEvidenceId"]) ?: return false
        val validLocation = location.isEmpty() || (location.startsWith("location:") && location.length <= MAX_LOCATION_ID)
        if (!validLocation) return false
        if (JsonChecks.string(a["mode"]) !in ROUTE_MODES) return false
        val places = JsonChecks.array(a["placeIds"]) ?: return false
        val min = if (location.isNotEmpty()) 1 else 2
        val max = if (location.isNotEmpty()) 4 else 5
        if (places.size !in min..max) return false
        val ids = places.map { JsonChecks.string(it)?.takeIf(PLACE_ID::matches) ?: return false }
        return ids.toSet().size == ids.size
    }

    private fun validPlaceSearch(a: JsonObject): Boolean {
        val category = JsonChecks.string(a["category"]) ?: return false
        val name = JsonChecks.string(a["name"]) ?: return false
        val radius = JsonChecks.number(a["radiusM"])?.takeIf(JsonChecks::isInteger) ?: return false
        val limit = JsonChecks.number(a["limit"])?.takeIf(JsonChecks::isInteger) ?: return false
        // Discovery stays within 5 km; locating a named venue (e.g. from a web event) may reach 20 km.
        val maxRadius = if (JsText.trim(name).isNotEmpty()) NAMED_RADIUS_M else DISCOVERY_RADIUS_M
        return CATEGORY.matches(category) && category.length <= MAX_CATEGORY && name.length <= MAX_NAME &&
            radius >= MIN_RADIUS_M && radius <= maxRadius && limit >= 1 && limit <= MAX_LIMIT
    }

    fun validExternalReference(value: JsonElement?, now: Long): Boolean {
        val r = JsonChecks.obj(value) ?: return false
        val callId = JsonChecks.string(r["callId"])?.takeIf(CALL_ID::matches) ?: return false
        val id = JsonChecks.string(r["id"]) ?: return false
        val url = JsonChecks.string(r["url"]) ?: return false
        val attribution = JsonChecks.string(r["attribution"]) ?: return false
        val attributionUrl = JsonChecks.string(r["attributionUrl"]) ?: return false
        val fetchedAt = safeInteger(r["fetchedAt"]) ?: return false
        val validUntil = safeInteger(r["validUntil"]) ?: return false
        val targetAt = safeInteger(r["targetAt"]) ?: return false
        return Regex("external:$callId:\\d+").matches(id) &&
            JsonChecks.string(r["provider"]) in PROVIDERS && JsonChecks.string(r["kind"]) in KINDS &&
            url.startsWith("https://") && url.length <= MAX_URL &&
            attribution.isNotEmpty() && attribution.length <= MAX_ATTRIBUTION &&
            attributionUrl.startsWith("https://") && attributionUrl.length <= MAX_URL &&
            fetchedAt > 0 && fetchedAt <= now + EXTERNAL_CLOCK_TOLERANCE_MS &&
            validUntil > now && validUntil <= fetchedAt + MAX_REFERENCE_AGE_MS &&
            targetAt > 0 && JsonChecks.string(r["retention"]) in RETENTION
    }

    fun validExternalResult(value: JsonElement?, callId: String, now: Long): Boolean {
        val r = JsonChecks.obj(value) ?: return false
        val status = JsonChecks.string(r["status"])
        val references = JsonChecks.array(r["references"])
        val content = JsonChecks.string(r["content"])
        if (JsonChecks.string(r["version"]) != EXTERNAL_RESULT_VERSION || JsonChecks.string(r["callId"]) != callId ||
            status == null || references == null || references.size > MAX_REFERENCES ||
            content == null || content.length > MAX_CONTENT
        ) {
            return false
        }
        if (status == "available") {
            // A null reference entry is invalid.
            return references.isNotEmpty() && references.all {
                JsonChecks.string(JsonChecks.obj(it)?.get("callId")) == callId && validExternalReference(it, now)
            }
        }
        return status in FAILURES && references.isEmpty()
    }

    private fun safeInteger(value: JsonElement?): Long? =
        JsonChecks.number(value)?.takeIf(JsonChecks::isSafeInteger)?.toLong()
}
