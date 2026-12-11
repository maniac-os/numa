// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

import androidx.compose.ui.graphics.Color

/**
 * Color palette of Numa on Wear OS. The background is pure black for OLED watch displays; the lowest
 * foreground-on-surface contrast pair is danger on surface (8.40:1).
 */
object NumaColors {
    val background = Color(0xFF000000)
    val accent = Color(0xFF72DFC0)
    val danger = Color(0xFFFFAA98)
    val iconSurface = Color(0xFF2A4037)
    val muted = Color(0xFFBDC9C2)
    val selectedSurface = Color(0xFF203A32)
    val surface = Color(0xFF1C2723)
    val surfaceBorder = Color(0xFF34483E)
    val text = Color(0xFFF5F3EB)
    val scrollTrack = Color(0xFF24453B)
    val scrollHighlight = Color(0xFF9DEFD7)
    val scrollAccentEnd = Color(0xFF4DC9A6)
    val textSelection = Color(0x3372DFC0)

    /** Background of the launcher icon; the app screens themselves use pure black. */
    val launcherBackground = Color(0xFF101715)

    /** Optional notice color on the welcome screen. */
    val notice = Color(0xFFF2CA79)

    /** Fully transparent color for containerless buttons. */
    val transparent = Color(0x00000000)
}
