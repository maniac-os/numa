// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.isSpecified

/**
 * Style for a short text (a title, a greeting, or one phrase per line) that preserves on this screen the line
 * count it has at the 233 dp reference width instead of splitting a phrase in two («Te / recomienda…»). The text
 * is measured in [maxWidth] against [referenceWidth] using the user's chosen font scale. If it needs more lines,
 * the font scales down in 2 % steps down to [minScale] of [style]. Callers pass the screen ratio as [minScale] so
 * the text scales at most proportionally with the screen while respecting user font scaling. Lines always break
 * balanced ([LineBreak.Heading]) and never inside a word: if a word exceeds the width, the font scales down until
 * it fits, even below [minScale].
 */
@Composable
fun rememberFittedStyle(text: String, style: TextStyle, maxWidth: Dp, referenceWidth: Dp, minScale: Float): TextStyle {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    return remember(text, style, maxWidth, referenceWidth, minScale, density) {
        with(density) {
            val lines = measurer.referenceLines(text, style, referenceWidth.roundToPx(), density)
            measurer.fittedStyle(text, style, maxWidth.roundToPx(), lines, minScale, density)
        }
    }
}

/** Line count of [text] at [referenceWidth] pixels (the 233 dp reference screen width). */
fun TextMeasurer.referenceLines(text: String, style: TextStyle, referenceWidth: Int, density: Density): Int =
    measure(text, style.balanced(), constraints = Constraints(maxWidth = referenceWidth.coerceAtLeast(0)), density = density)
        .lineCount

/** [rememberFittedStyle] for custom layouts: fits within [lines] lines inside [maxWidth] pixels. */
fun TextMeasurer.fittedStyle(
    text: String,
    style: TextStyle,
    maxWidth: Int,
    lines: Int,
    minScale: Float,
    density: Density,
): TextStyle {
    fun at(scale: Float): TextStyle {
        val lineHeight = if (style.lineHeight.isSpecified) style.lineHeight * scale else style.lineHeight
        return style.balanced().copy(fontSize = style.fontSize * scale, lineHeight = lineHeight)
    }
    fun layout(candidate: TextStyle) =
        measure(text, candidate, constraints = Constraints(maxWidth = maxWidth.coerceAtLeast(0)), density = density)
    val steps = ((1f - minScale.coerceIn(FLOOR, 1f)) / STEP).toInt()
    val allowed = (0..steps).asSequence().map { at(1f - it * STEP) }
    return allowed.firstOrNull { layout(it).let { result -> result.lineCount <= lines && result.wholeWords() } }
        ?: allowed.firstOrNull { layout(it).wholeWords() }
        ?: generateSequence(1f - (steps + 1) * STEP) { it - STEP }.takeWhile { it >= FLOOR }.map(::at)
            .firstOrNull { layout(it).wholeWords() }
        ?: at(FLOOR)
}

/** Whether no line ends inside a word («recom / ienda»). */
private fun TextLayoutResult.wholeWords(): Boolean {
    val text = layoutInput.text.text
    return (0 until lineCount - 1).all { line ->
        val end = getLineEnd(line)
        end <= 0 || end >= text.length || text[end - 1].isWhitespace() || text[end - 1] == '-' || text[end].isWhitespace()
    }
}

private fun TextStyle.balanced() = copy(lineBreak = LineBreak.Heading)

private const val STEP = 0.02f

/** Smallest scale a text shrinks to, preserving at least half its size when a long word forces shrinking. */
private const val FLOOR = 0.5f
