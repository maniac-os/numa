// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding.welcome

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.rememberActiveFocusRequester
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import androidx.wear.compose.foundation.rotary.rotaryScrollable
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.ui.tooling.preview.WearPreviewDevices
import androidx.wear.compose.ui.tooling.preview.WearPreviewFontScales
import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.sqrt
import net.maniacos.numa.core.designsystem.component.NumaMascot
import net.maniacos.numa.core.designsystem.component.NumaPrimaryButton
import net.maniacos.numa.core.designsystem.component.NumaQuietButton
import net.maniacos.numa.core.designsystem.component.NumaScrollIndicator
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaDimens
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.core.designsystem.theme.NumaTypography
import net.maniacos.numa.core.designsystem.theme.rememberFittedStyle
import net.maniacos.numa.feature.onboarding.R

/**
 * Welcome screen: the hero fills the first viewport (mascot, greeting, «Empezar» and tagline), followed below
 * the fold by «Privacidad». The watch crown scrolls the page.
 */
@Composable
fun WelcomeScreen(
    onStart: () -> Unit,
    onPrivacy: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scroll = rememberScrollState()
    ScreenScaffold(
        scrollState = scroll,
        modifier = modifier.testTag("screen.welcome"),
        scrollIndicator = { NumaScrollIndicator(scroll) },
    ) { _ ->
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val viewportWidth = maxWidth
            val viewportHeight = maxHeight
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .rotaryScrollable(RotaryScrollableDefaults.behavior(scroll), rememberActiveFocusRequester())
                    .verticalScroll(scroll),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                WelcomeHero(viewportWidth, viewportHeight, onStart)
                // Minimum width 100 dp; expands automatically at larger system font scales so «Privacidad» stays whole.
                NumaQuietButton(
                    text = stringResource(R.string.welcome_privacy),
                    onClick = onPrivacy,
                    modifier = Modifier.widthIn(min = 100.dp).width(IntrinsicSize.Max),
                )
                Spacer(Modifier.height(40.dp))
            }
        }
    }
}

/**
 * Hero of the welcome screen: mascot, greeting, subtitle, «Empezar» and tagline in a centered column that fills
 * the first viewport. On a round screen its bottom sits where the circle narrows, so the layout checks the
 * «Empezar» capsule and the bottom corners of each tagline line against the circle at the user's chosen font scale.
 * The mascot yields only the height they need down to [MASCOT_MIN]; if the tagline still does not fit, it moves
 * whole below the first viewport and is reached by scrolling. Only if «Empezar» does not fit with [MASCOT_MIN]
 * (e.g. 192 dp at the largest font scales) is the mascot omitted so the primary action and enlarged text remain
 * visible. At the 233 dp reference width with default font scale everything fits in the initial viewport.
 */
@Composable
private fun WelcomeHero(viewportWidth: Dp, viewportHeight: Dp, onStart: () -> Unit) {
    // On screens smaller than 233 dp, the mascot and vertical gaps scale down proportionally.
    val ratio = NumaDimens.screenRatio(viewportWidth, viewportHeight)
    val fit = ratio * ratio
    val textScale = LocalDensity.current.fontScale
    val largerFont = textScale > 1f
    val twoLineTagline = viewportWidth < TAGLINE_TWO_LINES_BELOW || largerFont
    val taglineModifier = if (twoLineTagline) {
        Modifier.width(minOf(TAGLINE_TWO_LINE_WIDTH * textScale, viewportWidth * TAGLINE_WIDTH))
    } else {
        Modifier.fillMaxWidth(TAGLINE_WIDTH)
    }
    val taglineLines = if (twoLineTagline) 3 else 1
    val greeting = stringResource(R.string.welcome_greeting)
    val subtitle = stringResource(R.string.welcome_subtitle)
    val tagline = stringResource(R.string.welcome_tagline)
    // Greeting and subtitle keep their 233 dp line count, scaling down at most with the screen ratio.
    val greetingStyle = rememberFittedStyle(
        greeting, NumaTypography.heading, viewportWidth * GREETING_WIDTH, NumaDimens.referenceScreen * GREETING_WIDTH, ratio,
    )
    val subtitleWidth = if (largerFont) SUBTITLE_WIDTH_LARGE_FONT else SUBTITLE_WIDTH
    val subtitleStyle = rememberFittedStyle(
        subtitle, NumaTypography.body, viewportWidth * subtitleWidth, NumaDimens.referenceScreen * subtitleWidth, ratio,
    )
    val measurer = rememberTextMeasurer()
    Layout(
        // Children in order: mascot, greeting, subtitle, «Empezar» and tagline.
        content = {
            NumaMascot(size = NumaDimens.mascotWelcome * fit)
            Text(
                text = greeting,
                style = greetingStyle,
                color = NumaColors.text,
                modifier = Modifier.fillMaxWidth(GREETING_WIDTH),
            )
            Text(
                text = subtitle,
                style = subtitleStyle,
                color = NumaColors.muted,
                modifier = Modifier.fillMaxWidth(subtitleWidth),
            )
            NumaPrimaryButton(
                text = stringResource(R.string.welcome_start),
                onClick = onStart,
                modifier = Modifier.fillMaxWidth(0.70f),
            )
            Text(
                text = tagline,
                style = NumaTypography.decorative,
                color = NumaColors.accent,
                maxLines = taglineLines,
                overflow = TextOverflow.Ellipsis,
                modifier = taglineModifier,
            )
        },
        modifier = Modifier.fillMaxWidth(),
    ) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val heading = measurables[1].measure(loose)
        val subtitleBox = measurables[2].measure(loose)
        val button = measurables[3].measure(loose)
        val taglineBox = measurables[4].measure(loose)
        val top = (HERO_TOP * fit).roundToPx()
        val gap = (TEXT_GAP * fit).roundToPx()
        val spacing = (NumaDimens.spacing * fit).roundToPx()
        val view = viewportHeight.roundToPx()
        val centre = viewportHeight.toPx() / 2f
        val radius = min(viewportWidth.toPx(), viewportHeight.toPx()) / 2f
        // Half-height of the circle at a centered segment of this half-width. Adding 1 px covers odd-width rounding.
        fun reach(halfWidth: Float): Float {
            val half = halfWidth + 1f
            return sqrt((radius * radius - half * half).coerceAtLeast(0f))
        }
        fun TextLayoutResult.halfWidth(line: Int) = (getLineRight(line) - getLineLeft(line)) / 2f
        fun lowest(halfWidth: Float) = centre + reach(halfWidth)

        // Offsets below the mascot.
        val buttonBottom = gap + heading.height + gap + subtitleBox.height + spacing + button.height
        val taglineTop = buttonBottom + spacing
        // Capsule fits in the circle when both round ends do.
        val end = button.height / 2f
        val endOffset = (button.width - button.height) / 2f + 1f
        val buttonLowest = centre + sqrt(((radius - end) * (radius - end) - endOffset * endOffset).coerceAtLeast(0f)) + end
        val roomForButton = buttonLowest - top - buttonBottom
        val lines = measurer.measure(
            text = tagline,
            style = NumaTypography.decorative,
            overflow = TextOverflow.Ellipsis,
            maxLines = taglineLines,
            constraints = Constraints(maxWidth = taglineBox.width),
        )
        val roomForTagline = (0 until lines.lineCount).minOf { line ->
            lowest(lines.halfWidth(line)) - top - taglineTop - lines.getLineBottom(line)
        }
        // Without the mascot, the greeting moves up to where the circle narrows and reserves space for its first line.
        val greetingLines = measurer.measure(greeting, greetingStyle, constraints = Constraints(maxWidth = heading.width))
        val greetingSpace = ceil(centre - reach(greetingLines.halfWidth(0)) - top - gap).toInt().coerceAtLeast(0)
        val mascotFull = (NumaDimens.mascotWelcome * fit).roundToPx()
        val mascotMin = MASCOT_MIN.roundToPx().coerceAtMost(mascotFull)
        val withoutMascot = roomForButton < mascotMin
        val taglineFits = roomForTagline >= if (withoutMascot) greetingSpace else mascotMin
        val mascotSlot = when {
            withoutMascot -> greetingSpace
            taglineFits -> min(roomForButton, roomForTagline).toInt().coerceIn(mascotMin, mascotFull)
            else -> roomForButton.toInt().coerceIn(mascotMin, mascotFull)
        }
        // Left unmeasured and unplaced when omitted so it is neither drawn nor announced by TalkBack.
        val mascot = if (withoutMascot) null else measurables[0].measure(Constraints.fixed(mascotSlot, mascotSlot))

        val taglineY = (top + mascotSlot + taglineTop).let { if (taglineFits) it else maxOf(it, view) }
        val height = maxOf(view, taglineY + taglineBox.height + HERO_BOTTOM.roundToPx())
        layout(constraints.maxWidth, height) {
            fun Placeable.centred(y: Int) = place((constraints.maxWidth - width) / 2, y)
            var y = top
            mascot?.centred(y)
            y += mascotSlot + gap
            heading.centred(y)
            y += heading.height + gap
            subtitleBox.centred(y)
            y += subtitleBox.height + spacing
            button.centred(y)
            taglineBox.centred(taglineY)
        }
    }
}

private val HERO_TOP = 14.dp
private val HERO_BOTTOM = 12.dp
private val TEXT_GAP = 4.dp

/** Minimum mascot size before omitting it on small screens with large system fonts. */
private val MASCOT_MIN = 28.dp

private const val GREETING_WIDTH = 0.80f

/**
 * Width of «¡Vamos a conocernos!». At larger font scales the subtitle uses [NumaDimens.actionWidth] so it does
 * not wrap early and push the tagline onto the circular edge.
 */
private const val SUBTITLE_WIDTH = 0.84f
private val SUBTITLE_WIDTH_LARGE_FONT = NumaDimens.actionWidth

private const val TAGLINE_WIDTH = 0.78f

/**
 * Below this width, or at larger font scales, the one-line tagline sits where the circle narrows and wraps
 * after «UN POCO», leaving the narrower second line («MÁS LIGERO») closer to the edge. The two-line width scales
 * with the font so the line break stays consistent across screens.
 */
private val TAGLINE_TWO_LINES_BELOW = 210.dp
private val TAGLINE_TWO_LINE_WIDTH = 96.dp

@WearPreviewDevices
@Composable
private fun WelcomeScreenPreview() {
    NumaTheme { WelcomeScreen(onStart = {}, onPrivacy = {}) }
}

@WearPreviewFontScales
@Composable
private fun WelcomeScreenFontScalePreview() {
    NumaTheme { WelcomeScreen(onStart = {}, onPrivacy = {}) }
}
