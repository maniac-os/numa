// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Layout dimensions in dp. Interactive touch targets are at least 48 dp. */
object NumaDimens {
    val touchTarget = 48.dp
    val spacing = 8.dp
    val pillRadius = 10.dp
    val arrowSize = 16.dp
    val voiceDiameter = 56.dp
    val voiceRing = 64.dp
    val keyboardWidth = 46.dp
    val keyboardHeight = 38.dp
    val suggestionActionSize = 36.dp

    /** Mascot on the welcome screen. */
    val mascotWelcome = 64.dp

    /** Mascot on the presentation scenes. */
    val mascotPresentation = 92.dp

    /** Mascot on the presentation summary. */
    val mascotSummary = 76.dp

    /** Launcher icon on the boot screen. */
    val bootIcon = 76.dp

    /** Presentation progress dashes. */
    val progressDashWidth = 12.dp
    val progressDashHeight = 3.dp
    val progressDashRadius = 2.dp
    val progressTop = 22.dp

    /**
     * Reference screen size (233 dp). Fixed layout offsets scale down by screen / reference so they fit a
     * 192 dp round display while text preserves its sp size.
     */
    val referenceScreen = 233.dp

    /** Ratio of a screen to [referenceScreen], clamped to at most 1 so sizes never grow beyond the baseline. */
    fun screenRatio(width: Dp, height: Dp): Float = (minOf(width, height) / referenceScreen).coerceAtMost(1f)

    /** Fractions of the screen width (contentWidth 76 %, actionWidth 92 %). */
    const val contentWidth = 0.76f
    const val actionWidth = 0.92f
    const val companionCenterRatio = 0.55f
}
