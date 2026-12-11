// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.json.JsonChecks
import kotlin.math.abs

/** Place cited by a model idea, derived by the server from the provider receipt (never model text). */
data class CandidatePlace(
    val name: String,
    val address: String,
    val latitude: Double,
    val longitude: Double,
    val closesAt: String? = null,
    val opensAt: String? = null,
    val fit: String? = null,
) {
    fun toJson(): JsonObject = JsonObject(
        buildMap {
            put("name", JsonPrimitive(name))
            put("address", JsonPrimitive(address))
            put("latitude", JsonPrimitive(latitude))
            put("longitude", JsonPrimitive(longitude))
            closesAt?.let { put("closesAt", JsonPrimitive(it)) }
            opensAt?.let { put("opensAt", JsonPrimitive(it)) }
            fit?.let { put("fit", JsonPrimitive(it)) }
        },
    )

    companion object {
        /** The place of a JSON value that [RecommendationFeed.validPlace] accepted. */
        fun fromJson(value: JsonObject): CandidatePlace = CandidatePlace(
            name = checkNotNull(JsonChecks.string(value["name"])),
            address = checkNotNull(JsonChecks.string(value["address"])),
            latitude = checkNotNull(JsonChecks.number(value["latitude"])),
            longitude = checkNotNull(JsonChecks.number(value["longitude"])),
            closesAt = JsonChecks.string(value["closesAt"]),
            opensAt = JsonChecks.string(value["opensAt"]),
            fit = JsonChecks.string(value["fit"]),
        )
    }
}

/** Place validation shared between recommendations and the day plan. Kotlin implementation of `packages/core/src/recommendation/RecommendationFeed.ts`. */
object RecommendationFeed {
    private const val MAX_NAME = 120
    private const val MAX_ADDRESS = 240
    private const val MAX_LATITUDE = 90.0
    private const val MAX_LONGITUDE = 180.0
    private val CLOCK = Regex("[0-9]{2}:[0-9]{2}")
    private val FITS = setOf("ok", "tight", "opens_later", "unknown")

    /** Validates a stored or received place JSON object (an absent key behaves as undefined). */
    fun validPlace(value: JsonElement?): Boolean {
        val place = JsonChecks.obj(value) ?: return false
        val name = JsonChecks.string(place["name"])
        val address = JsonChecks.string(place["address"])
        val latitude = JsonChecks.number(place["latitude"])
        val longitude = JsonChecks.number(place["longitude"])
        return name != null && JsText.trim(name).isNotEmpty() && name.length <= MAX_NAME &&
            address != null && address.length <= MAX_ADDRESS &&
            latitude != null && latitude.isFinite() && abs(latitude) <= MAX_LATITUDE &&
            longitude != null && longitude.isFinite() && abs(longitude) <= MAX_LONGITUDE &&
            clock(place, "closesAt") && clock(place, "opensAt") &&
            (!place.containsKey("fit") || JsonChecks.string(place["fit"]) in FITS)
    }

    fun validPlace(value: CandidatePlace): Boolean = validPlace(value.toJson())

    private fun clock(place: JsonObject, key: String): Boolean =
        !place.containsKey(key) || JsonChecks.string(place[key])?.let(CLOCK::matches) == true
}
