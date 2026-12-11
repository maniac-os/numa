// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.profile

import net.maniacos.numa.core.model.js.JsText

data class ReminderTopic(val id: String, val label: String, val icon: String)

/** Reminder topics chosen during onboarding. Kotlin implementation of `packages/core/src/profile/ReminderTopics.ts`. */
object ReminderTopics {
    val REMINDER_TOPICS: List<ReminderTopic> = listOf(
        ReminderTopic("study", "Estudio y aprendizaje", "topic_study"),
        ReminderTopic("work", "Trabajo", "topic_work"),
        ReminderTopic("appointments", "Citas y compromisos", "topic_calendar"),
        ReminderTopic("payments", "Pagos y vencimientos", "topic_payment"),
        ReminderTopic("routines", "Rutinas personales", "topic_routine"),
        ReminderTopic("projects", "Proyectos personales", "topic_projects"),
        ReminderTopic("leisure", "Tiempo libre", "topic_leisure"),
    )

    private const val MAX_CONTEXT = 600

    /** Known topics in catalog order, without repetitions; null (not a list) gives none. */
    fun normalizeTopics(value: List<String>?): List<String> {
        if (value == null) return emptyList()
        return REMINDER_TOPICS.filter { it.id in value }.map { it.id }
    }

    fun toggleTopic(value: List<String>, id: String): List<String> {
        val current = normalizeTopics(value)
        return normalizeTopics(if (id in current) current.filter { it != id } else current + id)
    }

    fun topicCount(value: List<String>, extra: String): Int =
        normalizeTopics(value).size + if (JsText.trim(extra).isNotEmpty()) 1 else 0

    /** The sentence the server receives as the person's topics. */
    fun topicsContext(value: List<String>, extra: String): String {
        val labels = REMINDER_TOPICS.filter { it.id in value }.map { it.label }
        val other = JsText.trim(extra)
        val parts = buildList {
            if (labels.isNotEmpty()) add("Quiero ayuda con: " + labels.joinToString(", ") + ".")
            if (other.isNotEmpty()) add("Otra necesidad: $other")
        }
        return parts.joinToString(" ")
    }

    fun validTopics(value: List<String>, extra: String): Boolean =
        topicCount(value, extra) > 0 && topicsContext(value, extra).length <= MAX_CONTEXT
}
