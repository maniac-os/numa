// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.profile

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.json.JsValue
import net.maniacos.numa.core.model.json.JsonChecks
import net.maniacos.numa.core.model.persona.Persona

/** Interview answers approved in the onboarding summary. Kotlin implementation of `packages/core/src/profile/UserProfile.ts`. */
data class UserProfile(
    val nickname: String = "",
    val context: String = "",
    val tone: String = "",
    val tones: List<String> = emptyList(),
    val customTone: String = "",
    val reminderTopics: List<String> = emptyList(),
    val reminderDetails: String = "",
    val currentNeed: String = "",
    val difficulties: List<String> = emptyList(),
    val dayRhythm: String = "",
    val suggestionWindows: List<String> = emptyList(),
    val currentNeedId: String = "",
    val currentNeedAt: Long = 0,
) {
    /** Representation serialized by `JSON.stringify`, with fields in declaration order. */
    fun toJsValue(): JsValue.Obj = JsValue.obj(
        "nickname" to JsValue.str(nickname),
        "context" to JsValue.str(context),
        "tone" to JsValue.str(tone),
        "tones" to jsStrings(tones),
        "customTone" to JsValue.str(customTone),
        "reminderTopics" to jsStrings(reminderTopics),
        "reminderDetails" to JsValue.str(reminderDetails),
        "currentNeed" to JsValue.str(currentNeed),
        "difficulties" to jsStrings(difficulties),
        "dayRhythm" to JsValue.str(dayRhythm),
        "suggestionWindows" to jsStrings(suggestionWindows),
        "currentNeedId" to JsValue.str(currentNeedId),
        "currentNeedAt" to JsValue.num(currentNeedAt),
    )

    companion object {
        private const val MAX_CUSTOM_TONE = 240

        /** copyProfile: the normalized copy that is shown, sent and fingerprinted. */
        fun copyProfile(value: UserProfile): UserProfile = copy(
            nickname = value.nickname,
            context = value.context,
            tones = value.tones,
            tone = value.tone,
            customTone = value.customTone,
            reminderTopics = value.reminderTopics,
            reminderDetails = value.reminderDetails,
            answers = OnboardingAnswers(
                value.currentNeed, value.difficulties, value.dayRhythm, value.suggestionWindows,
                value.currentNeedId, value.currentNeedAt,
            ),
        )

        /**
         * copyProfile over a stored profile. A profile without `tones` keeps its
         * single `tone`. A missing or non-text nickname or context becomes "" instead of being omitted.
         */
        fun copyProfile(raw: JsonObject): UserProfile = copy(
            nickname = JsonChecks.string(raw["nickname"]) ?: "",
            context = JsonChecks.string(raw["context"]) ?: "",
            tones = strings(raw["tones"]),
            tone = JsonChecks.string(raw["tone"]) ?: "",
            customTone = JsonChecks.string(raw["customTone"]),
            reminderTopics = strings(raw["reminderTopics"]),
            reminderDetails = JsonChecks.string(raw["reminderDetails"]),
            answers = OnboardingAnswers(
                currentNeed = JsonChecks.string(raw["currentNeed"]),
                difficulties = strings(raw["difficulties"]),
                dayRhythm = JsonChecks.string(raw["dayRhythm"]),
                suggestionWindows = strings(raw["suggestionWindows"]),
                currentNeedId = JsonChecks.string(raw["currentNeedId"]),
                currentNeedAt = JsonChecks.number(raw["currentNeedAt"])?.takeIf(JsonChecks::isSafeInteger)?.toLong(),
            ),
        )

        @Suppress("LongParameterList")
        private fun copy(
            nickname: String,
            context: String,
            tones: List<String>?,
            tone: String,
            customTone: String?,
            reminderTopics: List<String>?,
            reminderDetails: String?,
            answers: OnboardingAnswers,
        ): UserProfile {
            val normalizedTones = Persona.normalizePersonaTones(tones, tone)
            val custom = customTone?.let { JsText.trim(it).take(MAX_CUSTOM_TONE) } ?: ""
            val p = OnboardingProfile.personalAnswers(answers)
            return UserProfile(
                nickname = nickname,
                context = context,
                tone = Persona.primaryPersonaTone(normalizedTones, custom),
                tones = normalizedTones,
                customTone = custom,
                reminderTopics = ReminderTopics.normalizeTopics(reminderTopics),
                reminderDetails = reminderDetails ?: "",
                currentNeed = p.currentNeed,
                difficulties = p.difficulties,
                dayRhythm = p.dayRhythm,
                suggestionWindows = p.suggestionWindows,
                currentNeedId = p.currentNeedId,
                currentNeedAt = p.currentNeedAt,
            )
        }

        /** The text items of a JSON array (others never match a known id), or null when it is not an array. */
        private fun strings(value: JsonElement?): List<String>? =
            JsonChecks.array(value)?.mapNotNull(JsonChecks::string)

        private fun jsStrings(values: List<String>): JsValue.Arr = JsValue.Arr(values.map(JsValue::str))
    }
}
