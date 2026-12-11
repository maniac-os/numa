/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import net.maniacos.numa.core.model.audio.VoiceWav
import net.maniacos.numa.core.model.audio.WavResult
import net.maniacos.numa.core.model.js.JsMath
import net.maniacos.numa.core.model.json.JsJson
import net.maniacos.numa.core.model.persona.Persona
import net.maniacos.numa.core.model.persona.PersonaFiles
import net.maniacos.numa.core.model.profile.AnswersFingerprint
import net.maniacos.numa.core.model.profile.OnboardingAnswers
import net.maniacos.numa.core.model.profile.OnboardingProfile
import net.maniacos.numa.core.model.profile.PersonalAnswers
import net.maniacos.numa.core.model.profile.ProfileOption
import net.maniacos.numa.core.model.profile.ReminderTopics
import net.maniacos.numa.core.model.profile.UserProfile
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import net.maniacos.numa.core.testing.conformance.ConformanceJson.with
import java.security.MessageDigest

/**
 * Kotlin adapters for `VoiceWav`, `UserProfile`, `ReminderTopics`, `OnboardingProfile`, and `Persona`
 * conformance vectors.
 */
internal object ProfileConformance {
    private fun matrix(vararg rows: Pair<List<Any?>, Any?>): JsonElement =
        of(rows.map { (args, value) -> obj("args" to args, "value" to value) })

    private val UNDEFINED = obj("\$undefined" to true)

    val voiceWav: Map<String, ConformanceAdapter> = mapOf(
        "constants" to ConformanceAdapter { obj("header" to VoiceWav.HEADER_BYTES, "minRms" to VoiceWav.MIN_RMS) },
        "wav.16k.tone" to ConformanceAdapter { wav(16_000, pcm(8_000) { JsMath.round(3000 * StrictMath.sin(it / 7.0)).toInt() }, pcm(4_000) { 500 }) },
        "wav.48k.tone" to ConformanceAdapter { wav(48_000, pcm(24_000) { (it % 64) * 100 - 3200 }) },
        "wav.16k.too-short" to ConformanceAdapter { wav(16_000, pcm(1_000) { 2000 }) },
        "wav.16k.silence" to ConformanceAdapter { wav(16_000, pcm(8_000) { 0 }) },
        "wav.16k.too-quiet" to ConformanceAdapter { wav(16_000, pcm(8_000) { 20 }) },
        "wav.16k.threshold" to ConformanceAdapter { wav(16_000, pcm(8_000) { 32 }) },
        "wav.48k.odd-chunks" to ConformanceAdapter {
            wav(48_000, pcm(4_801) { 900 }, pcm(3) { -900 }, pcm(9_600) { (if (it and 1 == 1) 1 else -1) * 31 })
        },
    )

    private fun pcm(samples: Int, value: (Int) -> Int): ByteArray = ByteArray(samples * 2).also { buf ->
        for (i in 0 until samples) {
            val v = value(i)
            buf[i * 2] = (v and 0xFF).toByte()
            buf[i * 2 + 1] = ((v shr 8) and 0xFF).toByte()
        }
    }

    private fun wav(rate: Int, vararg chunks: ByteArray): JsonElement = when (val result = VoiceWav.encode(rate, chunks.toList())) {
        is WavResult.Audio -> obj(
            "bytes" to result.bytes.size,
            "header" to hex(result.bytes.copyOfRange(0, VoiceWav.HEADER_BYTES)),
            "sha256" to hex(MessageDigest.getInstance("SHA-256").digest(result.bytes)),
        )
        WavResult.TooShort -> obj("error" to "No llegó audio suficiente. Habla un momento antes de terminar.")
        WavResult.Silent -> obj("error" to "No recibí sonido del micrófono. Revisa que el micrófono del reloj esté activo.")
        WavResult.TooQuiet -> obj("error" to "El sonido llegó muy bajo. Revisa el micrófono seleccionado y vuelve a grabar, o escribe.")
    }

    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') }

    private val base = obj(
        "nickname" to "Ana", "context" to "Estudio de noche", "tone" to "calma", "tones" to listOf("calma"), "customTone" to "",
        "reminderTopics" to listOf("study", "work"), "reminderDetails" to "Pagar la luz", "currentNeed" to "Ordenar la semana",
        "difficulties" to listOf("olvidos"), "dayRhythm" to "regular", "suggestionWindows" to listOf("morning", "afternoon"),
        "currentNeedId" to "need-1", "currentNeedAt" to 1_765_000_000_000L,
    )

    val userProfile: Map<String, ConformanceAdapter> = listOf(
        "base" to UserProfile.copyProfile(base),
        "spaces" to UserProfile.copyProfile(base.with("nickname" to "  Ana  ", "customTone" to "  directo  ", "tones" to emptyList<String>())),
        "single-tone" to UserProfile.copyProfile(JsonObject(base - "tones").with("tone" to "directo")),
        "unknown-topics" to UserProfile.copyProfile(base.with("reminderTopics" to listOf("study", "nope", "study", "leisure"))),
        "empty" to UserProfile.copyProfile(UserProfile()),
        "emoji" to UserProfile.copyProfile(base.with("nickname" to "Ána 🙂", "reminderDetails" to "“luz” — 300 \$")),
    ).associate { (id, copy) ->
        "fingerprint.$id" to ConformanceAdapter {
            val text = JsJson.stringify(copy.toJsValue()) ?: ""
            obj("copy" to Json.parseToJsonElement(text), "text" to text, "sha256" to AnswersFingerprint.answersFingerprint(copy))
        }
    }

    val reminderTopics: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            obj("REMINDER_TOPICS" to ReminderTopics.REMINDER_TOPICS.map { obj("id" to it.id, "label" to it.label, "icon" to it.icon) })
        },
        "normalizeTopics.matrix" to ConformanceAdapter {
            val list = listOf("study", "nope", "study", "leisure", "work")
            matrix(listOf(UNDEFINED) to ReminderTopics.normalizeTopics(null), listOf(list) to ReminderTopics.normalizeTopics(list))
        },
        "toggleTopic.matrix" to ConformanceAdapter {
            matrix(
                *listOf(listOf("study") to "study", listOf("study") to "work", emptyList<String>() to "nope")
                    .map { (v, id) -> listOf(v, id) to ReminderTopics.toggleTopic(v, id) }.toTypedArray(),
            )
        },
        "topicCount.matrix" to ConformanceAdapter {
            matrix(
                *listOf(listOf("study") to "", listOf("study") to "Pagar luz", emptyList<String>() to "  ")
                    .map { (v, e) -> listOf(v, e) to ReminderTopics.topicCount(v, e) }.toTypedArray(),
            )
        },
        "topicsContext.matrix" to ConformanceAdapter {
            matrix(
                *listOf(listOf("study", "payments") to "Pagar la luz", emptyList<String>() to "", listOf("leisure") to "")
                    .map { (v, e) -> listOf(v, e) to ReminderTopics.topicsContext(v, e) }.toTypedArray(),
            )
        },
        "validTopics.matrix" to ConformanceAdapter {
            val all = listOf("study", "work", "appointments", "payments", "routines", "projects", "leisure")
            matrix(
                *listOf(emptyList<String>() to "", listOf("study") to "", emptyList<String>() to "x", all to "x".repeat(300))
                    .map { (v, e) -> listOf(v, e) to ReminderTopics.validTopics(v, e) }.toTypedArray(),
            )
        },
    )

    private fun options(list: List<ProfileOption>) = list.map { obj("id" to it.id, "label" to it.label) }

    private fun answers(p: PersonalAnswers) = obj(
        "currentNeed" to p.currentNeed, "difficulties" to p.difficulties, "dayRhythm" to p.dayRhythm,
        "suggestionWindows" to p.suggestionWindows, "currentNeedId" to p.currentNeedId, "currentNeedAt" to p.currentNeedAt,
    )

    val onboardingProfile: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            obj(
                "DIFFICULTIES" to options(OnboardingProfile.DIFFICULTIES),
                "RHYTHMS" to options(OnboardingProfile.RHYTHMS),
                "NEED_EXAMPLES" to options(OnboardingProfile.NEED_EXAMPLES),
                "PersonalAnswers" to obj("\$function" to PersonalAnswers::class.simpleName),
            )
        },
        "personalAnswers.matrix" to ConformanceAdapter {
            val full = OnboardingAnswers(
                currentNeed = " Ordenar ", difficulties = listOf("olvidos", "x", "olvidos"), dayRhythm = "noche",
                suggestionWindows = listOf("evening", "nope", "open"),
            )
            val fullArgs = obj(
                "currentNeed" to " Ordenar ", "difficulties" to listOf("olvidos", "x", "olvidos"), "dayRhythm" to "noche",
                "suggestionWindows" to listOf("evening", "nope", "open"),
            )
            matrix(
                listOf(obj()) to answers(OnboardingProfile.personalAnswers(OnboardingAnswers())),
                listOf(fullArgs) to answers(OnboardingProfile.personalAnswers(full)),
            )
        },
        "toggleWindow.matrix" to ConformanceAdapter {
            matrix(
                *listOf(listOf("morning") to "morning", listOf("morning") to "open", listOf("open") to "evening", emptyList<String>() to "nope")
                    .map { (v, id) -> listOf(v, id) to OnboardingProfile.toggleWindow(v, id) }.toTypedArray(),
            )
        },
        "personalLines.matrix" to ConformanceAdapter {
            val value = OnboardingAnswers(currentNeed = "Ordenar", difficulties = listOf("olvidos"), dayRhythm = "regular", suggestionWindows = listOf("morning"))
            val args = obj("currentNeed" to "Ordenar", "difficulties" to listOf("olvidos"), "dayRhythm" to "regular", "suggestionWindows" to listOf("morning"))
            matrix(
                listOf(args) to OnboardingProfile.personalLines(value),
                listOf(obj()) to OnboardingProfile.personalLines(OnboardingAnswers()),
            )
        },
        "withoutCurrentContext.matrix" to ConformanceAdapter {
            matrix(
                *listOf("# Usuario\n\n## Contexto actual\nalgo\n\n## Otra\nx", "sin secciones")
                    .map { listOf(it) to OnboardingProfile.withoutCurrentContext(it) }.toTypedArray(),
            )
        },
        "catalogs" to ConformanceAdapter {
            obj(
                "examples" to OnboardingProfile.examplesFor(),
                "ideas" to OnboardingProfile.ideasFor().map { obj("title" to it.title, "text" to it.text) },
                "windows" to OnboardingProfile.SUGGESTION_WINDOWS.map {
                    obj("id" to it.id, "label" to it.label, "startHour" to it.startHour, "endHour" to it.endHour)
                },
                "options" to options(OnboardingProfile.WINDOWS),
            )
        },
    )

    private val TONES = listOf("calma", "directo", "animo", "humor", "custom", "", "CALMA", "nope")

    private fun files(f: PersonaFiles) = obj("soulMd" to f.soulMd, "userMd" to f.userMd, "memoryMd" to f.memoryMd)

    private fun pairs(vararg rows: Pair<List<String>, String>, fn: (List<String>, String) -> Any?): JsonElement =
        matrix(*rows.map { (t, c) -> listOf(t, c) to fn(t, c) }.toTypedArray())

    val persona: Map<String, ConformanceAdapter> = mapOf(
        "catalog" to ConformanceAdapter {
            obj(
                "MAX_PERSONA_STYLES" to Persona.MAX_PERSONA_STYLES,
                "PERSONA_STYLES" to Persona.PERSONA_STYLES.map {
                    obj("id" to it.id, "label" to it.label, "description" to it.description, "instruction" to it.instruction)
                },
            )
        },
        "normalizePersonaTone.matrix" to ConformanceAdapter { matrix(*TONES.map { listOf(it) to Persona.normalizePersonaTone(it) }.toTypedArray()) },
        "personaToneLabel.matrix" to ConformanceAdapter { matrix(*TONES.map { listOf(it) to Persona.personaToneLabel(it) }.toTypedArray()) },
        "normalizePersonaTones.matrix" to ConformanceAdapter {
            matrix(
                listOf(UNDEFINED) to Persona.normalizePersonaTones(null),
                listOf(emptyList<String>(), "directo") to Persona.normalizePersonaTones(emptyList(), "directo"),
                *listOf(listOf("calma", "calma", "nope", "humor"), listOf("custom"), listOf("calma", "directo", "animo", "humor"))
                    .map { listOf(it) to Persona.normalizePersonaTones(it) }.toTypedArray(),
            )
        },
        "primaryPersonaTone.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "", emptyList<String>() to "Hablame claro", listOf("calma", "humor") to "", emptyList<String>() to "", fn = Persona::primaryPersonaTone)
        },
        "isPersonaToneSelected.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "", emptyList<String>() to " ", emptyList<String>() to "x", fn = Persona::isPersonaToneSelected)
        },
        "togglePersonaStyle.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "calma", listOf("calma") to "humor", emptyList<String>() to "nope", fn = Persona::togglePersonaStyle)
        },
        "personaSelectionLabel.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "", listOf("calma", "humor") to "", emptyList<String>() to "Mi estilo", emptyList<String>() to "", fn = Persona::personaSelectionLabel)
        },
        "personaCombinationSummary.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "", listOf("calma", "humor") to "x", emptyList<String>() to "Mi estilo", emptyList<String>() to "", fn = Persona::personaCombinationSummary)
        },
        "localConfirmationPhrase.matrix" to ConformanceAdapter { matrix(*TONES.map { listOf(it) to Persona.localConfirmationPhrase(it) }.toTypedArray()) },
        "personaConfirmationPhrase.matrix" to ConformanceAdapter {
            pairs(listOf("calma") to "", listOf("directo", "humor") to "", emptyList<String>() to "Mi estilo", fn = Persona::personaConfirmationPhrase)
        },
        "files" to ConformanceAdapter {
            val f = Persona.localPersonaFiles("Ana", "Estudio de noche", listOf("calma", "humor"), "")
            obj(
                "empty" to files(Persona.emptyPersonaFiles()),
                "files" to files(f),
                // The fourth check omits non-document keys, which validPersonaFiles ignores.
                "valid" to listOf(
                    Persona.validPersonaFiles(f), Persona.validPersonaFiles(Persona.emptyPersonaFiles()),
                    Persona.validStoredPersonaFiles(f), Persona.validPersonaFiles(f),
                ),
            )
        },
    )
}
