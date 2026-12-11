// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding.presentation

import android.os.SystemClock
import android.view.accessibility.AccessibilityManager
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.foundation.rememberActiveFocusRequester
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.VerticalPagerScaffold
import androidx.wear.compose.ui.tooling.preview.WearPreviewDevices
import androidx.wear.compose.ui.tooling.preview.WearPreviewFontScales
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sqrt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.maniacos.numa.core.designsystem.component.NumaMascot
import net.maniacos.numa.core.designsystem.component.NumaPrimaryButton
import net.maniacos.numa.core.designsystem.component.NumaQuietButton
import net.maniacos.numa.core.designsystem.component.NumaSecondaryButton
import net.maniacos.numa.core.designsystem.component.NumaVerticalPageIndicator
import net.maniacos.numa.core.designsystem.component.mascotLiftReach
import net.maniacos.numa.core.designsystem.motion.rememberReducedMotion
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaDimens
import net.maniacos.numa.core.designsystem.theme.NumaMotion
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.core.designsystem.theme.NumaTypography
import net.maniacos.numa.core.designsystem.theme.fittedStyle
import net.maniacos.numa.core.designsystem.theme.referenceLines
import net.maniacos.numa.core.designsystem.theme.rememberFittedStyle
import net.maniacos.numa.feature.onboarding.R

/**
 * Presentation and summary screens. Nine scenes advance every 3.09 s with a 125 + 125 ms cross-fade; tapping the
 * sides steps back or forward, holding the center pauses, and rotating the crown steps one scene per notch. With
 * reduced motion or touch exploration enabled, the presentation runs in manual mode and offers «Omitir presentación».
 * The summary has two vertical pages: the message, then «Continuar» and «Volver a ver».
 */
@Composable
fun PresentationScreen(
    onWelcome: () -> Unit,
    onContinue: () -> Unit,
    modifier: Modifier = Modifier,
    onChapter: () -> Unit = {},
    initial: PresentationState? = null,
) {
    val reducedMotion = rememberReducedMotion()
    val screenReader = rememberTouchExploration()
    val holder = remember { mutableStateOf(initial ?: PresentationMachine.start(manual = reducedMotion || screenReader)) }
    if (holder.value.summary) {
        PresentationSummary(
            onContinue = onContinue,
            onReplay = { holder.value = PresentationMachine.replay(holder.value) },
            modifier = modifier,
        )
    } else {
        PresentationScenes(
            holder = holder,
            onWelcome = onWelcome,
            onChapter = onChapter,
            reducedMotion = reducedMotion,
            screenReader = screenReader,
            modifier = modifier,
        )
    }
}

@Composable
private fun PresentationScenes(
    holder: MutableState<PresentationState>,
    onWelcome: () -> Unit,
    onChapter: () -> Unit,
    reducedMotion: Boolean,
    screenReader: Boolean,
    modifier: Modifier,
) {
    val state = holder.value
    val scope = rememberCoroutineScope()
    val alpha = remember { Animatable(1f) }
    val back by rememberUpdatedState(onWelcome)
    val chapter by rememberUpdatedState(onChapter)

    // Events read and write the holder directly so press+tap sequences within one frame stay consistent.
    fun current(): PresentationState = holder.value
    fun set(next: PresentationState) {
        holder.value = next
    }

    fun go(step: PresentationStep) {
        when (step) {
            PresentationStep.Welcome -> back()
            is PresentationStep.Summary -> set(step.state)
            is PresentationStep.Scene -> {
                val target = step.state
                set(target.copy(scene = current().scene, chaptersPlayed = current().chaptersPlayed))
                val enter = {
                    val before = current()
                    val after = before.copy(scene = target.scene, chaptersPlayed = target.chaptersPlayed)
                    set(after)
                    if (PresentationMachine.newChapter(before, after)) chapter()
                }
                if (reducedMotion) {
                    enter()
                } else {
                    scope.launch {
                        alpha.animateTo(0f, tween(NumaMotion.sceneFade))
                        enter()
                        alpha.animateTo(1f, tween(NumaMotion.sceneFade))
                    }
                }
            }
        }
    }

    // Auto-advance timer preserving remaining scene time across pauses.
    var remaining by remember(state.scene) { mutableLongStateOf(NumaMotion.presentationScene.toLong()) }
    LaunchedEffect(state.scene, state.autoAdvance) {
        if (!state.autoAdvance) return@LaunchedEffect
        val started = SystemClock.uptimeMillis()
        try {
            delay(remaining)
            go(PresentationMachine.move(current(), 1))
        } finally {
            remaining = (remaining - (SystemClock.uptimeMillis() - started)).coerceAtLeast(1)
        }
    }
    LaunchedEffect(state.hintVisible) {
        if (state.hintVisible) {
            delay(NumaMotion.presentationHint.toLong())
            set(PresentationMachine.hideHint(current()))
        }
    }

    val focus = rememberActiveFocusRequester()
    var crown by remember { mutableFloatStateOf(0f) }
    ScreenScaffold(modifier = modifier.testTag("screen.presentation")) { _ ->
        BoxWithConstraints(
            Modifier
                .fillMaxSize()
                .onRotaryScrollEvent { event ->
                    crown += event.verticalScrollPixels
                    if (abs(crown) >= CROWN_STEP_PX) {
                        val delta = sign(crown).toInt()
                        crown = 0f
                        go(PresentationMachine.step(current(), delta))
                    }
                    true
                }
                .focusRequester(focus)
                .focusable(),
        ) {
            // Geometry scales with screen ratio relative to 233 dp while text keeps its sp scale.
            val scale = NumaDimens.screenRatio(maxWidth, maxHeight)
            val screen = DpSize(maxWidth, maxHeight)
            SceneContent(
                state = state,
                scale = scale,
                screen = screen,
                hintsTop = rememberHintsTop(screen),
                modifier = Modifier.align(Alignment.TopCenter).graphicsLayer { this.alpha = alpha.value },
            )
            Progress(state.part, Modifier.align(Alignment.TopCenter).padding(top = NumaDimens.progressTop * scale))
            Sides(
                onPrevious = { go(PresentationMachine.step(current(), -1)) },
                onNext = { go(PresentationMachine.step(current(), 1)) },
                onSideDown = { set(PresentationMachine.pressSide(current())) },
                onPress = { set(PresentationMachine.press(current())) },
                onRelease = { set(PresentationMachine.release(current())) },
                captureCenter = !screenReader,
            )
            Hints(
                visible = state.hintVisible && !screenReader,
                reducedMotion = reducedMotion,
                modifier = Modifier.fillMaxSize(),
            )
            if (screenReader) {
                Box(Modifier.fillMaxSize()) {
                    NumaQuietButton(
                        text = stringResource(R.string.presentation_skip),
                        onClick = { set(PresentationMachine.finish(current())) },
                        modifier = Modifier.insideCircle(SKIP_TOP).fillMaxWidth(SKIP_WIDTH),
                    )
                }
            }
        }
    }
}

/**
 * Scene layout: mascot above title. The mascot and its vertical offset scale with `scale^2` so a two-line title
 * and bottom hints fit inside a 192 dp round display. Progress dashes scale linearly with [scale], so on smaller
 * screens the scene starts lower when needed to keep [MASCOT_GAP] between the floating mascot and the dashes.
 * Titles preserve their 233 dp line count and stay clear of side arrows and gesture hints ([hintsTop]).
 */
@Composable
private fun SceneContent(state: PresentationState, scale: Float, screen: DpSize, hintsTop: Dp, modifier: Modifier) {
    val title = stringResource(SCENE_TITLES[state.scene])
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val fit = remember(title, state.scene, scale, screen, hintsTop, density) {
        density.fitScene(measurer, title, state.scene == RECOMMENDS_SCENE, scale, screen, hintsTop)
    }
    Column(
        modifier = modifier.fillMaxWidth(SCENE_WIDTH).padding(top = fit.top),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (fit.mascot > 0.dp) {
            NumaMascot(
                size = fit.mascot,
                artwork = SCENE_ART[state.scene],
                contentDescription = null,
                paused = state.paused || state.holding,
            )
        }
        Text(
            text = title,
            style = fit.style,
            color = NumaColors.text,
            maxLines = SCENE_TITLE_LINES,
            modifier = Modifier.fillMaxWidth().heightIn(min = SCENE_TITLE_HEIGHT),
        )
    }
}

private class SceneFit(val top: Dp, val mascot: Dp, val style: TextStyle)

private fun Density.fitScene(
    measurer: TextMeasurer,
    title: String,
    recommends: Boolean,
    scale: Float,
    screen: DpSize,
    hintsTop: Dp,
): SceneFit {
    val fullMascot = NumaDimens.mascotPresentation * scale * scale
    val dashesBottom = NumaDimens.progressTop * scale + NumaDimens.progressDashHeight
    fun topFor(mascot: Dp): Dp = if (mascot > 0.dp) {
        maxOf(SCENE_TOP * scale * scale, dashesBottom + MASCOT_GAP + mascotLiftReach(mascot) - mascot * SCENE_ART_TOP)
    } else {
        dashesBottom + MASCOT_GAP
    }
    val screenWidth = screen.width.roundToPx()
    val circle = Circle(screenWidth / 2f, screen.height.toPx() / 2f, minOf(screen.width, screen.height).toPx() / 2f)
    val limit = (hintsTop - HINT_GAP).roundToPx()
    val box = (screenWidth * SCENE_WIDTH).roundToInt()
    val reference = (NumaDimens.referenceScreen * SCENE_WIDTH).roundToPx()
    val clear = box - 2 * ARROW_CLEARANCE.roundToPx()
    // Keep «Te recomienda…» on one line, shrinking down to 18/22 of display size scaled by the screen ratio.
    val style = if (recommends) {
        measurer.fittedStyle(title, NumaTypography.display, clear, 1, RECOMMENDS_MIN_SCALE * scale / maxOf(fontScale, 1f), this)
    } else {
        val lines = measurer.referenceLines(title, NumaTypography.display, reference, this)
        measurer.fittedStyle(title, NumaTypography.display, clear, lines, scale, this)
    }
    val lines = measurer.measure(
        title, style, maxLines = SCENE_TITLE_LINES, constraints = Constraints.fixedWidth(box), density = this,
    )
    val left = ((screenWidth - box) / 2f).roundToInt().toFloat()
    fun place(mascot: Dp): Dp? = generateSequence(topFor(mascot)) { it + PLACE_STEP }
        .takeWhile { (it + mascot).roundToPx() + lines.size.height <= limit }
        .firstOrNull { top -> circle.holds(lines, left, (top + mascot).roundToPx().toFloat()) }
    val mascots = generateSequence(fullMascot) { it - MASCOT_STEP }.takeWhile { it >= SCENE_MASCOT_MIN }.toList() + 0.dp
    for (mascot in mascots) place(mascot)?.let { return SceneFit(it, mascot, style) }
    return SceneFit(topFor(0.dp), 0.dp, style)
}

private class Circle(val cx: Float, val cy: Float, val radius: Float) {
    fun holds(text: TextLayoutResult, left: Float, top: Float): Boolean = (0 until text.lineCount).all { line ->
        val l = left + text.getLineLeft(line)
        val r = left + text.getLineRight(line)
        val t = top + text.getLineTop(line)
        val b = top + text.getLineBottom(line)
        listOf(l to t, r to t, l to b, r to b).all { (x, y) -> hypot(x - cx, y - cy) <= radius - 1f }
    }
}

@Composable
private fun rememberHintsTop(screen: DpSize): Dp {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val change = stringResource(R.string.presentation_hint_change)
    val pause = stringResource(R.string.presentation_hint_pause)
    return remember(screen, density, change, pause) {
        with(density) {
            val width = screen.width.roundToPx()
            val first = measurer.measure(change, NumaTypography.hint, constraints = Constraints(maxWidth = width), density = this)
            val second = measurer.measure(pause, NumaTypography.hintStrong, constraints = Constraints(maxWidth = width), density = this)
            val height = first.size.height + HINT_SPACING.roundToPx() + second.size.height
            circleTop(HINT_TOP, width, screen.height.roundToPx(), maxOf(first.size.width, second.size.width), height).toDp()
        }
    }
}

@Composable
private fun Progress(part: Int, modifier: Modifier) {
    val label = "${stringResource(R.string.presentation_progress_prefix).trim()} ${part + 1} ${stringResource(R.string.presentation_progress_suffix).trim()}"
    Row(
        modifier = modifier.clearAndSetSemantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        repeat(PresentationMachine.PARTS) { index ->
            Box(
                Modifier
                    .size(NumaDimens.progressDashWidth, NumaDimens.progressDashHeight)
                    .background(
                        if (index <= part) NumaColors.accent else NumaColors.surface,
                        RoundedCornerShape(NumaDimens.progressDashRadius),
                    ),
            )
        }
    }
}

/** Touch zones: 22 % on each side to change scene, 56 % in the center to hold. */
@Composable
private fun Sides(
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    onSideDown: () -> Unit,
    onPress: () -> Unit,
    onRelease: () -> Unit,
    captureCenter: Boolean,
) {
    val previous = stringResource(R.string.presentation_previous_scene)
    val next = stringResource(R.string.presentation_next_scene)
    val hold = stringResource(R.string.presentation_hold_to_pause)
    Row(Modifier.fillMaxSize()) {
        Side(previous, left = true, onTap = onPrevious, onDown = onSideDown, modifier = Modifier.weight(0.22f))
        Box(
            Modifier
                .weight(0.56f)
                .fillMaxHeight()
                .then(
                    if (captureCenter) {
                        Modifier
                            .semantics { contentDescription = hold }
                            .pointerInput(Unit) {
                                detectTapGestures(onPress = {
                                    onPress()
                                    tryAwaitRelease()
                                    onRelease()
                                })
                            }
                    } else {
                        Modifier
                    },
                ),
        )
        Side(next, left = false, onTap = onNext, onDown = onSideDown, modifier = Modifier.weight(0.22f))
    }
}

@Composable
private fun Side(label: String, left: Boolean, onTap: () -> Unit, onDown: () -> Unit, modifier: Modifier) {
    val tap by rememberUpdatedState(onTap)
    val down by rememberUpdatedState(onDown)
    Box(
        modifier = modifier
            .fillMaxHeight()
            .semantics {
                role = Role.Button
                contentDescription = label
                onClick { tap(); true }
            }
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = { down() },
                    onTap = { tap() },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        // Chevron stroke spans 32 % width by 60 % height of a 16 dp symbol so layout bounds match the drawn stroke.
        val arrow = NumaDimens.arrowSize
        Canvas(
            Modifier
                .offset(x = arrow * if (left) -ARROW_SHIFT else ARROW_SHIFT)
                .size(arrow * ARROW_WIDTH + ARROW_STROKE, arrow * ARROW_HEIGHT + ARROW_STROKE)
                .testTag(ARROW_TAG),
        ) {
            val stroke = ARROW_STROKE.toPx()
            val half = stroke / 2f
            val (tip, end) = if (left) half to size.width - half else size.width - half to half
            val middle = size.height / 2f
            drawLine(NumaColors.accent, Offset(end, half), Offset(tip, middle), stroke, StrokeCap.Round)
            drawLine(NumaColors.accent, Offset(tip, middle), Offset(end, size.height - half), stroke, StrokeCap.Round)
        }
    }
}

@Composable
private fun Hints(visible: Boolean, reducedMotion: Boolean, modifier: Modifier) {
    val opacity by animateFloatAsState(
        targetValue = if (visible) 1f else 0f,
        animationSpec = if (reducedMotion) snap() else tween(NumaMotion.hintFade),
    )
    Box(modifier) {
        Column(
            modifier = Modifier.insideCircle(HINT_TOP).graphicsLayer { alpha = opacity }.testTag(HINTS_TAG).clearAndSetSemantics { },
            verticalArrangement = Arrangement.spacedBy(HINT_SPACING),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(stringResource(R.string.presentation_hint_change), style = NumaTypography.hint, color = NumaColors.muted)
            Text(stringResource(R.string.presentation_hint_pause), style = NumaTypography.hintStrong, color = NumaColors.accent)
        }
    }
}

@Composable
private fun PresentationSummary(onContinue: () -> Unit, onReplay: () -> Unit, modifier: Modifier) {
    val pagerState = rememberPagerState(pageCount = { 2 })
    VerticalPagerScaffold(
        pagerState = pagerState,
        modifier = modifier,
        pageIndicator = { NumaVerticalPageIndicator(pagerState) },
    ) {
        VerticalPager(
            state = pagerState,
            rotaryScrollableBehavior = RotaryScrollableDefaults.snapBehavior(pagerState),
        ) { page ->
            AnimatedPage(pageIndex = page, pagerState = pagerState) {
                ScreenScaffold(modifier = Modifier.testTag("screen.presentation.end")) { _ ->
                    if (page == 0) SummaryMessage() else SummaryActions(onContinue, onReplay)
                }
            }
        }
    }
}

@Composable
private fun SummaryMessage() {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val ratio = NumaDimens.screenRatio(maxWidth, maxHeight)
        val message = stringResource(R.string.presentation_summary_message)
        // Keep text clear of the right-edge page indicator dots.
        val fitWidth = minOf(maxWidth * SUMMARY_WIDTH, maxWidth - INDICATOR_SPACE * 2)
        val style = rememberFittedStyle(
            message, NumaTypography.summary, fitWidth, NumaDimens.referenceScreen * SUMMARY_WIDTH, ratio,
        )
        val measurer = rememberTextMeasurer()
        val density = LocalDensity.current
        val screen = DpSize(maxWidth, maxHeight)
        val mascot = remember(message, style, screen, density) {
            density.fitSummaryMascot(measurer, message, style, screen, NumaDimens.mascotSummary * ratio * ratio)
        }
        Column(
            modifier = Modifier.fillMaxSize().padding(bottom = SUMMARY_LIFT),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (mascot > 0.dp) {
                NumaMascot(size = mascot)
                Spacer(Modifier.height(NumaDimens.spacing))
            }
            Text(
                text = message,
                style = style,
                color = NumaColors.text,
                modifier = Modifier.fillMaxWidth(SUMMARY_WIDTH),
            )
        }
    }
}

private fun Density.fitSummaryMascot(measurer: TextMeasurer, message: String, style: TextStyle, screen: DpSize, full: Dp): Dp {
    val screenWidth = screen.width.roundToPx()
    val box = (screenWidth * SUMMARY_WIDTH).roundToInt()
    val lines = measurer.measure(message, style, constraints = Constraints.fixedWidth(box), density = this)
    val circle = Circle(screenWidth / 2f, screen.height.toPx() / 2f, minOf(screen.width, screen.height).toPx() / 2f)
    val room = screen.height.roundToPx() - SUMMARY_LIFT.roundToPx()
    val left = ((screenWidth - box) / 2f).roundToInt().toFloat()
    fun fits(mascot: Dp): Boolean {
        val above = if (mascot > 0.dp) mascot.roundToPx() + NumaDimens.spacing.roundToPx() else 0
        val top = ((room - above - lines.size.height) / 2f).roundToInt() + above
        return circle.holds(lines, left, top.toFloat())
    }
    return generateSequence(full) { it - MASCOT_STEP }.takeWhile { it >= SCENE_MASCOT_MIN }.firstOrNull(::fits) ?: 0.dp
}

@Composable
private fun SummaryActions(onContinue: () -> Unit, onReplay: () -> Unit) {
    val replayLabel = stringResource(R.string.presentation_replay_content_description)
    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(NumaDimens.spacing, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        NumaPrimaryButton(
            text = stringResource(R.string.presentation_continue),
            onClick = onContinue,
            modifier = Modifier.fillMaxWidth(0.72f),
        )
        NumaSecondaryButton(
            text = stringResource(R.string.presentation_replay),
            onClick = onReplay,
            modifier = Modifier.fillMaxWidth(0.72f).semantics { contentDescription = replayLabel },
        )
    }
}

@Composable
private fun rememberTouchExploration(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        context.getSystemService(AccessibilityManager::class.java)?.isTouchExplorationEnabled == true
    }
}

@DrawableRes
private val SCENE_ART = intArrayOf(
    R.drawable.intro_learns,
    R.drawable.intro_habits,
    R.drawable.intro_wellbeing,
    R.drawable.intro_memory,
    R.drawable.intro_preferences,
    R.drawable.intro_recommends,
    R.drawable.intro_plan,
    R.drawable.intro_task,
    R.drawable.intro_rest,
)

@StringRes
internal val SCENE_TITLES = intArrayOf(
    R.string.presentation_scene_learns,
    R.string.presentation_scene_habits,
    R.string.presentation_scene_wellbeing,
    R.string.presentation_scene_memory,
    R.string.presentation_scene_preferences,
    R.string.presentation_scene_recommends,
    R.string.presentation_scene_plan,
    R.string.presentation_scene_task,
    R.string.presentation_scene_rest,
)

private fun Modifier.insideCircle(top: Float): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints.copy(minWidth = 0, minHeight = 0))
    val width = constraints.maxWidth
    val height = constraints.maxHeight
    val y = circleTop(top, width, height, placeable.width, placeable.height)
    layout(width, height) { placeable.place((width - placeable.width) / 2, y) }
}

private fun circleTop(top: Float, width: Int, height: Int, boxWidth: Int, boxHeight: Int): Int {
    val radius = min(width, height) / 2f
    val halfWidth = boxWidth / 2f + 1f
    val lowestBottom = height / 2f + sqrt((radius * radius - halfWidth * halfWidth).coerceAtLeast(0f))
    return min(top * height, lowestBottom - boxHeight).roundToInt().coerceAtLeast(0)
}

/** Crown travel that counts as one scene step. */
private const val CROWN_STEP_PX = 60f
private const val HINT_TOP = 0.80f

internal const val HINTS_TAG = "presentation-hints"
internal const val ARROW_TAG = "presentation-arrow"
private const val ARROW_WIDTH = 0.32f
private const val ARROW_HEIGHT = 0.60f
private const val ARROW_SHIFT = 0.04f
private val ARROW_STROKE = 1.6.dp
private const val SKIP_TOP = 0.78f
private const val SKIP_WIDTH = 0.60f
private const val SCENE_WIDTH = 0.72f

private val ARROW_CLEARANCE = 4.dp
private val SCENE_TOP = 27.dp
private val SCENE_TITLE_HEIGHT = 60.dp
private const val SCENE_TITLE_LINES = 3

/** «Te recomienda…» stays on a single line, shrinking down to 18/22 of display size. */
private const val RECOMMENDS_SCENE = 5
private const val RECOMMENDS_MIN_SCALE = 18f / 22f

private val MASCOT_GAP = 6.dp
private val SCENE_MASCOT_MIN = 32.dp
private val MASCOT_STEP = 2.dp
private val PLACE_STEP = 1.dp

private val HINT_GAP = 4.dp
private val HINT_SPACING = 1.dp

/** Transparent top margin in the intro_* illustrations (384 px square). */
private const val SCENE_ART_TOP = 0.12f
private const val SUMMARY_WIDTH = 0.88f

/** Page indicator dots and margin occupy the outer 14 dp edge. */
private val INDICATOR_SPACE = 14.dp
private val SUMMARY_LIFT = 12.dp

@WearPreviewDevices
@Composable
private fun PresentationScreenPreview() {
    NumaTheme { PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(paused = true)) }
}

@WearPreviewFontScales
@Composable
private fun PresentationScreenSummaryPreview() {
    NumaTheme {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(scene = 8, summary = true))
    }
}
