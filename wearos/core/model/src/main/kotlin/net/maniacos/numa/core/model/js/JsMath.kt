// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import kotlin.math.floor

/** Reproduces the JavaScript `Math` behavior `packages/core` relies on where it differs from `kotlin.math`. */
object JsMath {
    /**
     * Math.round: halves go towards +∞ (Math.round(-2.5) is -2, kotlin.math.round gives -2.0 too but rounds
     * 2.5 to 2.0), and results in [-0.5, 0) are -0.
     */
    fun round(x: Double): Double {
        if (!x.isFinite() || x == floor(x)) return x
        if (x < 0 && x >= -HALF) return -0.0
        val down = floor(x)
        return if (x - down >= HALF) down + 1 else down
    }

    private const val HALF = 0.5
}
