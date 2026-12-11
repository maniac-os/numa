/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.context

import net.maniacos.numa.core.model.context.ContextOrigins
import net.maniacos.numa.core.model.context.SourceReading

/**
 * Synthetic readings for diagnostic preview; kept in test sources so they are never persisted,
 * transmitted, or compiled into release builds.
 */
object ContextScenario {
    fun readings(now: Long): List<SourceReading> = listOf(
        SourceReading("fixture:wear", "wear", "fixture.not-worn", ContextOrigins.FIXTURE, now, now, 0.0, "boolean", "synthetic"),
        SourceReading("fixture:heart", "heart_rate", "fixture.heart", ContextOrigins.FIXTURE, now, now, 80.0, "bpm", "synthetic"),
        SourceReading(
            "fixture:steps", "steps_total", "fixture.steps", ContextOrigins.FIXTURE, now, now, 42.0, "steps_since_boot", "synthetic",
        ),
    )
}
