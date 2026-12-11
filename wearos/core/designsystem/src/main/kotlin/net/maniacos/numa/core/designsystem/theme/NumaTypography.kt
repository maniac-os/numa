// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp

/**
 * Type scale in sp using the system font. Essential text stays at 12 sp or above; only non-essential hints and
 * decorative labels use 10 sp.
 *
 * Text is centered with balanced line breaking ([LineBreak.Heading]) to avoid a full line followed by a short orphan
 * on round screens. Long-form copy aligned to the start (such as legal documents) should use [LineBreak.Paragraph].
 */
object NumaTypography {
    private val base = TextStyle(fontFamily = FontFamily.Default, textAlign = TextAlign.Center, lineBreak = LineBreak.Heading)

    /** Presentation scene titles (22/27 sp, Medium). */
    val display = base.copy(fontSize = 22.sp, lineHeight = 27.sp, fontWeight = FontWeight.Medium)

    /** Presentation summary (18/24 sp, Regular). */
    val summary = base.copy(fontSize = 18.sp, lineHeight = 24.sp)

    /** Screen titles («Hola, soy Numa.», 20/24 sp, Medium). */
    val heading = base.copy(fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium)

    /** Body text and primary buttons. */
    val body = base.copy(fontSize = 16.sp, lineHeight = 21.sp)

    /** Labels of primary actions («Empezar», «Continuar»). */
    val action = body.copy(fontWeight = FontWeight.Medium)

    /** Secondary buttons and lists. */
    val label = base.copy(fontSize = 14.sp, lineHeight = 18.sp)

    /** Inline errors and notices. */
    val small = base.copy(fontSize = 13.sp, lineHeight = 17.sp)

    /** Essential captions (12 sp minimum). */
    val caption = base.copy(fontSize = 12.sp, lineHeight = 15.sp)

    /** Emphasized caption. */
    val captionStrong = caption.copy(fontWeight = FontWeight.Medium)

    /**
     * Non-essential gesture hint for the presentation: shown once for 4.2 s while the chevrons remain visible
     * and every touch zone provides its own accessibility label.
     */
    val hint = base.copy(fontSize = 10.sp, lineHeight = 12.sp)

    /** Emphasized line of the gesture hint («Mantén el centro para pausar»). */
    val hintStrong = base.copy(fontSize = 10.sp, lineHeight = 13.sp, fontWeight = FontWeight.Medium)

    /** Non-essential decorative tagline on the welcome screen. */
    val decorative = base.copy(fontSize = 10.sp, lineHeight = 13.sp, letterSpacing = 0.3.sp, fontWeight = FontWeight.Medium)
}
