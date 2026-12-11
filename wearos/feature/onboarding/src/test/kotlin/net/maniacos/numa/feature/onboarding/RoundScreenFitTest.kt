// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.wear.compose.material3.AppScaffold
import kotlin.math.hypot
import kotlin.math.min
import net.maniacos.numa.core.designsystem.component.PAGE_INDICATOR_TAG
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.feature.onboarding.boot.BootScreen
import net.maniacos.numa.feature.onboarding.presentation.ARROW_TAG
import net.maniacos.numa.feature.onboarding.presentation.HINTS_TAG
import net.maniacos.numa.feature.onboarding.presentation.PresentationScreen
import net.maniacos.numa.feature.onboarding.presentation.PresentationState
import net.maniacos.numa.feature.onboarding.presentation.SCENE_TITLES
import net.maniacos.numa.feature.onboarding.welcome.WelcomeScreen
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Verifies that text and controls fit inside round displays without overlapping across all Wear OS font scales.
 * For each screen this test checks:
 * - each laid-out line of text by its four corners, and each labelled button as a capsule (both round ends inside
 *   the circle);
 * - initial viewport: every line above the bottom edge and every button starting in the first viewport lies inside
 *   the circle so nothing is clipped at first glance;
 * - scrollable items below the fold: scrolling brings them completely inside the circle;
 * - no ellipsis or visual overflow on any text or button label;
 * - no overlap between text lines, buttons, gesture hints, side arrows, or page dots in the initial viewport;
 * - no mid-word line breaks;
 * - at default or smaller font scales, short texts keep their 233 dp reference line count.
 *
 * Subclasses in RoundScreenFitScreens.kt select the display sizes (192 dp, 227 dp, 233 dp).
 */
abstract class RoundScreenFitTest(private val fontScale: Float) {
    @get:Rule
    val compose = createComposeRule()

    private fun text(id: Int): String = RuntimeEnvironment.getApplication().getString(id)

    @Test
    fun boot() = assertFits { BootScreen(slow = true, error = null) }

    @Test
    fun welcome() = assertFits(
        lines = mapOf(text(R.string.welcome_greeting) to 1, text(R.string.welcome_subtitle) to 1),
    ) { WelcomeScreen({}, {}) }

    /** The nine scenes, each with the gesture hints shown as on initial side touch. */
    @Test
    fun presentationScenes() {
        var scene by mutableIntStateOf(0)
        show {
            key(scene) {
                PresentationScreen(
                    onWelcome = {},
                    onContinue = {},
                    initial = PresentationState(scene = scene, paused = true, hintVisible = true, pauseHintSeen = true),
                )
            }
        }
        val problems = mutableListOf<String>()
        for (index in SCENE_TITLES.indices) {
            scene = index
            compose.mainClock.advanceTimeBy(FRAME_SETTLE_MS)
            val title = text(SCENE_TITLES[index])
            problems += check(lines = mapOf(title to SCENE_TITLE_LINES_233[index])).map { "scene $index: $it" }
        }
        report(problems)
    }

    @Test
    fun presentationSummary() = assertFits(lines = mapOf(text(R.string.presentation_summary_message) to 3)) {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(scene = 8, summary = true))
    }

    private fun assertFits(lines: Map<String, Int> = emptyMap(), content: @Composable () -> Unit) {
        show(content)
        compose.mainClock.advanceTimeBy(FRAME_SETTLE_MS)
        report(check(lines))
    }

    private fun show(content: @Composable () -> Unit) {
        RuntimeEnvironment.setFontScale(fontScale)
        compose.setContent { NumaTheme { AppScaffold(timeText = {}) { content() } } }
    }

    private fun report(problems: List<String>) {
        val size = compose.onRoot().fetchSemanticsNode().size
        assertTrue(
            "On ${size.width} px screen at font scale $fontScale:\n" + problems.joinToString("\n"),
            problems.isEmpty(),
        )
    }

    private fun check(lines: Map<String, Int>): List<String> {
        val root = compose.onRoot().fetchSemanticsNode().size
        val cx = root.width / 2f
        val cy = root.height / 2f
        val radius = min(root.width, root.height) / 2f
        val problems = mutableListOf<String>()
        val shapes = mutableListOf<Shape>()
        val scrollRange = compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
            .fetchSemanticsNodes()
            .maxOfOrNull { it.config[SemanticsProperties.VerticalScrollAxisRange].maxValue() } ?: 0f

        fun placed(box: Rect): Rect? {
            if (box.bottom <= root.height) return box
            if (scrollRange <= 0f) return null
            return box.translate(0f, -(box.center.y - cy).coerceIn(0f, scrollRange))
        }
        fun outside(box: Rect) = listOf(box.topLeft, box.topRight, box.bottomLeft, box.bottomRight)
            .any { hypot(it.x - cx, it.y - cy) > radius }
        fun firstView(box: Rect) = box.top < root.height

        val buttons = compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick)).fetchSemanticsNodes()
            .filter { it.config.getOrNull(SemanticsProperties.Text) != null }
        val texts = compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text), useUnmergedTree = true)
        for (node in texts.fetchSemanticsNodes()) {
            val layout = node.textLayout() ?: continue
            val text = layout.layoutInput.text.text
            if (layout.hasVisualOverflow || (0 until layout.lineCount).any(layout::isLineEllipsized)) {
                problems += "\"${text.oneLine()}\" overflows or is ellipsized"
            }
            val expected = lines[text]
            if (expected != null && fontScale <= 1f && layout.lineCount > expected) {
                problems += "\"${text.oneLine()}\" takes ${layout.lineCount} lines; expected at most $expected at 233 dp"
            }
            for (line in 0 until layout.lineCount - 1) {
                val end = layout.getLineEnd(line)
                if (!text[end - 1].isWhitespace() && text[end - 1] != '-' && !text[end].isWhitespace()) {
                    problems += "\"${text.oneLine()}\" breaks inside a word: \"${text.substring(layout.getLineStart(line), end)}\""
                }
            }
            if (buttons.any { it.contains(node) }) continue
            val origin = node.positionInRoot
            for (line in 0 until layout.lineCount) {
                val box = Rect(
                    left = origin.x + layout.getLineLeft(line),
                    top = origin.y + layout.getLineTop(line),
                    right = origin.x + layout.getLineRight(line),
                    bottom = origin.y + layout.getLineBottom(line),
                )
                val label = "\"${text.substring(layout.getLineStart(line), layout.getLineEnd(line, visibleEnd = true))}\""
                val seen = placed(box)
                if (seen == null || outside(seen)) problems += "$label outside circle ${box.text()}"
                if (firstView(box)) shapes += Shape(label, box, node)
            }
        }

        for (node in buttons) {
            val label = node.config.getOrNull(SemanticsProperties.Text)?.joinToString()?.oneLine() ?: continue
            val box = node.layoutInfo.coordinates.let { Rect(it.positionInRoot(), it.size.toSize()) }
            if (box.isEmpty) continue
            val seen = if (box.top < root.height) box else placed(box)
            val end = min(box.width, box.height) / 2f
            val fits = seen != null && listOf(seen.left + end, seen.right - end)
                .maxOf { x -> hypot(x - cx, seen.center.y - cy) } + end <= radius
            if (!fits) problems += "button \"$label\" outside circle ${box.text()}"
            if (firstView(box)) shapes += Shape("button \"$label\"", box, node)
        }

        val arrowMargin = with(compose.density) { ARROW_MARGIN.toPx() }
        val marks = listOf(HINTS_TAG to "gesture hints", ARROW_TAG to "side arrow", PAGE_INDICATOR_TAG to "page indicator")
        for ((tag, label) in marks) {
            for (node in compose.onAllNodes(hasTestTag(tag), useUnmergedTree = true).fetchSemanticsNodes()) {
                val bounds = node.layoutInfo.coordinates.let { Rect(it.positionInRoot(), it.size.toSize()) }
                val box = if (tag == ARROW_TAG) bounds.inflate(arrowMargin) else bounds
                val seen = placed(bounds)
                if (tag != PAGE_INDICATOR_TAG && (seen == null || outside(seen))) problems += "$label outside circle ${bounds.text()}"
                if (firstView(box)) shapes += Shape(label, box, node)
            }
        }

        for (i in shapes.indices) {
            for (j in i + 1 until shapes.size) {
                val a = shapes[i]
                val b = shapes[j]
                if (a.node.id == b.node.id || a.node.contains(b.node) || b.node.contains(a.node)) continue
                val overlap = a.box.intersect(b.box)
                if (overlap.width > OVERLAP_PX && overlap.height > OVERLAP_PX) problems += "${a.label} overlaps ${b.label}"
            }
        }
        return problems
    }

    private class Shape(val label: String, val box: Rect, val node: SemanticsNode)

    private fun SemanticsNode.textLayout(): TextLayoutResult? {
        val layouts = mutableListOf<TextLayoutResult>()
        config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(layouts)
        return layouts.firstOrNull()
    }

    private fun SemanticsNode.contains(other: SemanticsNode): Boolean =
        generateSequence(other) { it.parent }.any { it.id == id }

    private fun String.oneLine() = replace('\n', ' ')

    private fun Rect.text() = "[${left.toInt()}, ${top.toInt()}, ${right.toInt()}, ${bottom.toInt()}]"

    companion object {
        private const val FRAME_SETTLE_MS = 500L

        /** Expected line count per scene title on the 233 dp display at default font scale. */
        private val SCENE_TITLE_LINES_233 = intArrayOf(2, 1, 1, 2, 2, 1, 1, 2, 1)

        private val ARROW_MARGIN = 4.dp
        private const val OVERLAP_PX = 1f
        private val WEAR_FONT_SCALES = listOf(0.94f, 1f, 1.06f, 1.12f, 1.18f, 1.24f)

        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "scale {0}")
        fun fontScales(): List<Array<Any>> = WEAR_FONT_SCALES.map { arrayOf(it) }
    }
}
