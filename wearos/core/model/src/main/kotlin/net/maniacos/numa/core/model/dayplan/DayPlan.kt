// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.dayplan

import net.maniacos.numa.core.model.recommendation.CandidatePlace

/** Travel to an activity, checked with a route provider. Mode «walk», «drive», «bicycle» or «transit». */
data class DayTravel(
    val from: String,
    val mode: String,
    val minutes: Double,
    val allowanceMin: Int,
    val approximateOrigin: Boolean,
    val checkedAt: Long,
)

/**
 * One activity of «Planea tu día». Source «agent», «local» or «personal_local»; opening «open», «closed» or
 * «unknown». A [fixedTime] activity is a dated event with a published start (concert, show): never retimed.
 */
data class DayActivity(
    val id: String,
    val title: String,
    val action: String,
    val reason: String,
    val icon: String,
    val startAt: Long,
    val endAt: Long,
    val source: String,
    val evidenceIds: List<String>,
    val place: CandidatePlace? = null,
    val opening: String,
    val checkedAt: Long,
    val attribution: String,
    val travel: DayTravel? = null,
    val minStayMin: Int? = null,
    val openingHours: String? = null,
    val fixedTime: Boolean? = null,
)

/** A day plan; [date] is the local YYYY-MM-DD in [timeZone]. */
data class DayPlan(
    val id: String,
    val revision: Long,
    val date: String,
    val timeZone: String,
    val createdAt: Long,
    val activities: List<DayActivity>,
    val notify: Boolean,
    val confirmed: Boolean,
    val correction: String,
    val correctionId: String,
)

/** A reminder scheduled for an activity. */
data class DayBinding(val key: String, val activityId: String, val reminderId: Long, val title: String, val dueAt: Long)

/** A batch of reminder changes being applied; kept until it completes so it can be recovered. */
data class DayOperation(
    val id: String,
    val plan: DayPlan,
    val previous: DayPlan?,
    val bindings: List<DayBinding>,
    val cancelIds: List<Long>,
    val completed: Boolean,
    val replacedIds: List<String>? = null,
)

/** A proposed replacement or correction of one activity; operation «replace» or «correct». */
data class DayProposal(
    val plan: DayPlan,
    val baseRevision: Long,
    val activityId: String,
    val operation: String,
    val contextKey: String,
    val memoryRevision: Long,
)

/** An activity discarded with «regenerar» for today or later. */
data class DayDiscarded(val title: String, val place: String, val startAt: Long, val endAt: Long)

/**
 * The stored state of «Planea tu día». A null [proposal] or [discarded] represents an absent key; [DayPlans.currentDayState]
 * always sets both. Kotlin implementation of `packages/core/src/dayplan/DayPlan.ts`.
 */
data class DayPlanState(
    val version: Int,
    val revision: Long,
    val draft: DayPlan?,
    val plans: List<DayPlan>,
    val bindings: List<DayBinding>,
    val operation: DayOperation?,
    val attemptedDay: String,
    val attemptedAt: Long,
    val proposal: DayProposal? = null,
    val discarded: List<DayDiscarded>? = null,
)

/** The stored day plans cannot be read: «No pude leer tus planes del día.» or the operation's message. */
class DayPlanReadException(message: String) : Exception(message)
