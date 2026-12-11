// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Dp
import kotlin.math.hypot
import kotlin.math.min

/**
 * Column for a Numa screen that scrolls on a round display (place it inside `verticalScroll`). Children are placed
 * vertically, centered horizontally, [spacing] apart, starting from [top]; with [centredWhenFits] they are centered
 * vertically when all fit in [viewportHeight]. The initial viewport never shows a child clipped by the round edge:
 * a child starting in the first view that the circle would clip there begins instead below the first view, whole,
 * together with the children that follow it, and is reached by scrolling.
 *
 * By default a child is checked by the corners of its box. Mark a capsule button with [roundCapsule] to check its
 * round ends, and a text with [roundText] to check it line by line so narrow lines are not pushed down needlessly;
 * for text, only lines starting in the initial viewport count, as the rest are reached by scrolling.
 */
@Composable
fun NumaRoundColumn(
    viewportWidth: Dp,
    viewportHeight: Dp,
    top: Dp,
    spacing: Dp,
    bottom: Dp,
    modifier: Modifier = Modifier,
    centredWhenFits: Boolean = false,
    content: @Composable () -> Unit,
) {
    Layout(content = content, modifier = modifier) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val children = measurables.map { it.measure(loose) to (it.layoutId as? RoundShape ?: RoundShape.Box) }
        val width = constraints.maxWidth
        val view = viewportHeight.roundToPx()
        val gap = spacing.roundToPx()
        val centre = viewportHeight.toPx() / 2f
        val radius = min(viewportWidth.toPx(), viewportHeight.toPx()) / 2f

        fun inside(x: Float, y: Float, margin: Float = 0f) = hypot(x - width / 2f, y - centre) + margin <= radius - 1f
        // Whether the part of the child that starts in the first view is inside the circle.
        fun fits(child: Placeable, shape: RoundShape, y: Int): Boolean {
            val left = (width - child.width) / 2f
            return when (shape) {
                RoundShape.Box -> listOf(left, left + child.width).all { x -> inside(x, y.toFloat()) && inside(x, y + child.height.toFloat()) }
                RoundShape.Capsule -> {
                    val end = min(child.width, child.height) / 2f
                    listOf(left + end, left + child.width - end).all { x -> inside(x, y + child.height / 2f, end) }
                }
                is RoundShape.Text -> {
                    val lines = shape.lines.layout ?: return true
                    (0 until lines.lineCount).filter { y + lines.getLineTop(it) < view }.all { line ->
                        val l = left + lines.getLineLeft(line)
                        val r = left + lines.getLineRight(line)
                        val t = y + lines.getLineTop(line)
                        val b = y + lines.getLineBottom(line)
                        inside(l, t) && inside(r, t) && inside(l, b) && inside(r, b)
                    }
                }
            }
        }

        val total = children.sumOf { it.first.height } + gap * (children.size - 1).coerceAtLeast(0)
        val topPx = top.roundToPx()
        val bottomPx = bottom.roundToPx()
        val room = view - topPx - bottomPx
        val centred = topPx + (room - total) / 2
        // Centered between paddings when it fits and nothing is clipped; otherwise top-aligned, pushing clipped items down.
        val positions = if (centredWhenFits && total <= room && run {
                var y = centred
                children.all { (child, shape) -> fits(child, shape, y).also { y += child.height + gap } }
            }
        ) {
            var y = centred
            children.map { (child, _) -> y.also { y += child.height + gap } }
        } else {
            var y = topPx
            children.map { (child, shape) ->
                if (y < view && !fits(child, shape, y)) y = view
                y.also { y += child.height + gap }
            }
        }
        val end = positions.lastOrNull()?.let { it + children.last().first.height } ?: topPx
        val height = maxOf(view, end + bottomPx)
        layout(width, height) {
            children.forEachIndexed { index, (child, _) -> child.place((width - child.width) / 2, positions[index]) }
        }
    }
}

/** Lines of a text in a [NumaRoundColumn]: pass [update] to `onTextLayout` and [roundText] to its modifier. */
@Stable
class NumaTextLines {
    internal var layout: TextLayoutResult? = null

    fun update(result: TextLayoutResult) {
        layout = result
    }
}

@Composable
fun rememberTextLines(): NumaTextLines = remember { NumaTextLines() }

/** A capsule button in a [NumaRoundColumn], checked by its round ends. */
fun Modifier.roundCapsule(): Modifier = layoutId(RoundShape.Capsule)

/** A text in a [NumaRoundColumn], checked line by line. */
fun Modifier.roundText(lines: NumaTextLines): Modifier = layoutId(RoundShape.Text(lines))

private sealed interface RoundShape {
    data object Box : RoundShape
    data object Capsule : RoundShape
    class Text(val lines: NumaTextLines) : RoundShape
}
