// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.profile

data class ProfileOption(val id: String, val label: String)

data class ContextIdea(val title: String, val text: String)

data class SuggestionWindow(val id: String, val label: String, val startHour: Int, val endHour: Int)

/**
 * Personal answers as they arrive from storage or the interview, before [OnboardingProfile.personalAnswers]
 * keeps the known options. A null field is absent.
 */
data class OnboardingAnswers(
    val currentNeed: String? = null,
    val difficulties: List<String>? = null,
    val dayRhythm: String? = null,
    val suggestionWindows: List<String>? = null,
    val currentNeedId: String? = null,
    val currentNeedAt: Long? = null,
)

/** The personal answers kept after normalization. */
data class PersonalAnswers(
    val currentNeed: String = "",
    val difficulties: List<String> = emptyList(),
    val dayRhythm: String = "",
    val suggestionWindows: List<String> = emptyList(),
    val currentNeedId: String = "",
    val currentNeedAt: Long = 0,
)

/**
 * Catalogs and normalization for the personal onboarding questions. Kotlin implementation of
 * `packages/core/src/profile/OnboardingProfile.ts`.
 */
object OnboardingProfile {
    val DIFFICULTIES: List<ProfileOption> = listOf(
        ProfileOption("time", "Organizar mi tiempo"),
        ProfileOption("start", "Empezar lo pendiente"),
        ProfileOption("remember", "Recordar a tiempo"),
        ProfileOption("changes", "Adaptarme a cambios"),
    )

    val RHYTHMS: List<ProfileOption> = listOf(
        ProfileOption("regular", "Bastante parecidos"),
        ProfileOption("variable", "Cambian según el día"),
    )

    val SUGGESTION_WINDOWS: List<SuggestionWindow> = listOf(
        SuggestionWindow("morning", "Mañana · 08–12", 8, 12),
        SuggestionWindow("afternoon", "Tarde · 12–18", 12, 18),
        SuggestionWindow("evening", "Noche · 18–22", 18, 22),
    )

    val WINDOWS: List<ProfileOption> =
        SUGGESTION_WINDOWS.map { ProfileOption(it.id, it.label) } + ProfileOption("open", "Solo cuando abra Numa")

    val NEED_EXAMPLES: List<ProfileOption> = listOf(
        ProfileOption("pending", "Avanzar un pendiente importante"),
        ProfileOption("places", "Descubrir lugares nuevos"),
        ProfileOption("movement", "Moverme un poco más"),
        ProfileOption("rest", "Encontrar momentos de descanso"),
    )

    private const val CONTEXT_START = "\n<!-- numa-current-context -->\n"
    private const val CONTEXT_END = "\n<!-- /numa-current-context -->"

    private fun choices(value: List<String>?, options: List<ProfileOption>): List<String> =
        if (value == null) emptyList() else options.filter { it.id in value }.map { it.id }

    fun personalAnswers(value: OnboardingAnswers): PersonalAnswers {
        val windows = choices(value.suggestionWindows, WINDOWS)
        return PersonalAnswers(
            currentNeed = value.currentNeed ?: "",
            difficulties = choices(value.difficulties, DIFFICULTIES),
            dayRhythm = value.dayRhythm?.takeIf { rhythm -> RHYTHMS.any { it.id == rhythm } } ?: "",
            suggestionWindows = if ("open" in windows) listOf("open") else windows,
            currentNeedId = value.currentNeedId ?: "",
            currentNeedAt = value.currentNeedAt?.takeIf { it > 0 && it <= MAX_SAFE_INTEGER } ?: 0,
        )
    }

    fun examplesFor(): List<String> = NEED_EXAMPLES.map { it.label }

    fun ideasFor(): List<ContextIdea> = examplesFor().map { ContextIdea(it, it) }

    /** «Solo cuando abra Numa» excludes the timed windows. */
    fun toggleWindow(values: List<String>, id: String): List<String> {
        if (id == "open") return if ("open" in values) emptyList() else listOf("open")
        val current = values.filter { it != "open" }
        return if (id in current) current.filter { it != id } else current + id
    }

    /** The declared answers as lines of the persona context. */
    fun personalLines(value: OnboardingAnswers): List<String> {
        val p = personalAnswers(value)
        return buildList {
            if (p.difficulties.isNotEmpty()) {
                add("Dificultades declaradas: " + DIFFICULTIES.filter { it.id in p.difficulties }.joinToString(", ") { it.label } + ".")
            }
            RHYTHMS.find { it.id == p.dayRhythm }?.let { add("Ritmo declarado: " + it.label + ".") }
            if (p.suggestionWindows.isNotEmpty()) {
                add(
                    "Disponibilidad declarada (hora local del reloj): " +
                        WINDOWS.filter { it.id in p.suggestionWindows }.joinToString(", ") { it.label } +
                        ". Preferencia; no concede permisos.",
                )
            }
        }
    }

    /** MEMORY.md without the block that renders the declared current context. */
    fun withoutCurrentContext(markdown: String): String {
        val start = markdown.indexOf(CONTEXT_START)
        val end = if (start >= 0) markdown.indexOf(CONTEXT_END, start) else -1
        return if (start >= 0 && end >= start) {
            markdown.substring(0, start) + markdown.substring(end + CONTEXT_END.length)
        } else {
            markdown
        }
    }

    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
}
