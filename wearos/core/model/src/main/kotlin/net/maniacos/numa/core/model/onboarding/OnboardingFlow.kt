// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.onboarding

import kotlinx.serialization.json.JsonElement
import net.maniacos.numa.core.model.json.JsonChecks

/** One visited interview question and its answer. */
data class InterviewVisit(val question: Int, val answer: String)

/** Order, prompts, resumption and review of the onboarding interview. Kotlin implementation of `packages/core/src/onboarding/OnboardingFlow.ts`. */
object OnboardingFlow {
    private const val SUMMARY = 7
    private const val LAST_QUESTION = 6
    private const val MAX_ANSWER = 1200
    private const val MAX_VISITS = 7

    val INTERVIEW_STEPS: List<String> = listOf("name", "areas", "current_context", "difficulties", "rhythm", "availability", "style")

    fun nextInterviewQuestion(current: Int, editingSummary: Boolean = false): Int =
        if (editingSummary) SUMMARY else minOf(current + 1, SUMMARY)

    /** The question to resume with for a saved interview state. */
    fun resumeQuestion(question: Int, version: Int?, step: String = ""): Int {
        if (version != 2) return if (question == 2) LAST_QUESTION else if (question >= 3) SUMMARY else maxOf(0, question)
        val index = INTERVIEW_STEPS.indexOf(step)
        if (index >= 0) return index
        return maxOf(0, minOf(SUMMARY, question))
    }

    @Suppress("MagicNumber")
    fun interviewPrompt(question: Int): String = when (question) {
        0 -> "¿Cómo te llamo?"
        1 -> "¿En qué te gustaría que te acompañe?"
        2 -> "¿Qué debería tener presente estos días?"
        3 -> "¿Qué suele complicarte el día?"
        4 -> "¿Cómo suelen ser tus días?"
        5 -> "¿Cuándo te vienen bien las sugerencias?"
        else -> "¿Cómo quieres que sea Numa?"
    }

    /** The stored visit history, keeping only well-formed visits and the last seven. */
    fun sanitizedHistory(value: JsonElement?): List<InterviewVisit> {
        val items = JsonChecks.array(value) ?: return emptyList()
        return items.mapNotNull { item ->
            val entry = JsonChecks.obj(item) ?: return@mapNotNull null
            val question = entry["question"]
            val answer = JsonChecks.string(entry["answer"])
            val number = JsonChecks.number(question)
            if (!JsonChecks.isInteger(question) || number == null || number < 0 || number > LAST_QUESTION ||
                answer == null || answer.length > MAX_ANSWER
            ) {
                null
            } else {
                InterviewVisit(number.toInt(), answer)
            }
        }.takeLast(MAX_VISITS)
    }

    /** The review follows these steps even when the state has no visit history. */
    fun previousReviewQuestion(question: Int): Int = maxOf(-1, minOf(LAST_QUESTION, question - 1))

    fun reviewOrigin(value: String?, completed: Boolean): String =
        if (value == "onboarding" || value == "settings") value else if (completed) "settings" else "onboarding"
}
