// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.reminder

import net.maniacos.numa.core.model.js.JsRegex
import net.maniacos.numa.core.model.js.JsText

/**
 * Return destinations for each step of the reminder flow (dictation -> date and time -> confirmation -> success).
 * Kotlin implementation of `packages/core/src/reminder/ReminderFlow.ts`.
 */
object ReminderFlow {
    private const val MAX_TITLE = 120
    private val ORIGINS = setOf("recommendation", "reminders", "suggestions")

    /** «home», «recommendation», «reminders» or «suggestions». */
    fun reminderOrigin(value: String): String = if (value in ORIGINS) value else "home"

    /** Leaving the flow returns to the screen that started it. */
    fun exitStop(origin: String): String = reminderOrigin(origin)

    /**
     * Date and time comes after dictation for the person's own reminders. Suggestions and recommendations arrive
     * already understood, so going back returns to where they were offered.
     */
    fun scheduleBackStop(origin: String, source: String, dictated: Boolean): String {
        val from = reminderOrigin(origin)
        if (from == "recommendation" || source == "suggestion" || !dictated) return from
        return "dictation"
    }

    /**
     * After scheduling, reminders created inside the feature land on its list; an idea scheduled from
     * Recomendaciones returns there, where it now appears in Tus planes.
     */
    fun successStop(origin: String): String = when (reminderOrigin(origin)) {
        "reminders", "suggestions" -> "reminders"
        "recommendation" -> "recommendation"
        else -> "home"
    }

    /** Dictation must name what to remember before Numa asks for the date and time. */
    fun understoodTitle(title: String): String = JsText.trim(JsRegex.collapseWhitespace(title)).take(MAX_TITLE)
}
