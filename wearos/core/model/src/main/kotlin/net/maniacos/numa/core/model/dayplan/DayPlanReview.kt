// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.dayplan

import java.time.LocalDate

/** Review helpers for a day plan before saving. Kotlin implementation of `packages/core/src/dayplan/DayPlanReview.ts`. */
object DayPlanReview {
    private val WEEKDAYS = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
    private val MONTHS = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    private fun rank(value: DayActivity): Int = when {
        value.opening == "closed" -> 2
        value.opening == "unknown" || value.checkedAt == 0L -> 1
        else -> 0
    }

    /** A venue appears once, with the least certain check if several visits use it. */
    fun dayReviewPlaces(plan: DayPlan?): List<DayActivity> {
        val places = mutableListOf<DayActivity>()
        for (item in plan?.activities.orEmpty()) {
            val place = item.place ?: continue
            val index = places.indexOfFirst {
                val old = it.place
                old != null && old.name == place.name && old.latitude == place.latitude && old.longitude == place.longitude
            }
            if (index < 0) places += item else if (rank(item) > rank(places[index])) places[index] = item
        }
        return places
    }

    fun dayReviewHours(item: DayActivity): String = item.openingHours?.takeIf { it.isNotEmpty() }
        ?: item.place?.closesAt?.takeIf { it.isNotEmpty() }?.let { "Hasta las $it" }
        ?: "Horario no disponible"

    /** «domingo, 6 de diciembre», as Intl writes the plan's date in es-MX. */
    fun dayReviewDate(plan: DayPlan?): String {
        if (plan == null) return ""
        val date = LocalDate.parse(plan.date)
        return WEEKDAYS[date.dayOfWeek.value - 1] + ", " + date.dayOfMonth + " de " + MONTHS[date.monthValue - 1]
    }

    fun dayReviewReplacement(plan: DayPlan?, saved: List<DayPlan>): String {
        if (plan == null) return ""
        val dates = saved.filter { it.id == plan.id || it.date == plan.date }.map { it.date }
        if (dates.isEmpty()) return ""
        return "Reemplazará " + (if (dates.size == 1) "el plan del " else "los planes del ") + dates.joinToString(" y ") +
            " y actualizará sus avisos."
    }
}
