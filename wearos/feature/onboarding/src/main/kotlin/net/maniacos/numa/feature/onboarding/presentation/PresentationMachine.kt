// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding.presentation

/**
 * Pure state machine for the onboarding presentation (nine scenes across three parts, followed by a summary),
 * decoupled from timers and UI.
 *
 * - Scenes advance automatically unless paused (manual mode for reduced motion or screen readers), held in the
 *   center, or while the first-time gesture hint is visible.
 * - Moving back from the first scene returns to the welcome screen; advancing past the last opens the summary.
 */
data class PresentationState(
    val scene: Int = 0,
    val summary: Boolean = false,
    val paused: Boolean = false,
    val manual: Boolean = false,
    val holding: Boolean = false,
    val hintVisible: Boolean = false,
    val pauseHintSeen: Boolean = false,
    val sideFeedbackSeen: Boolean = false,
    val chaptersPlayed: Set<Int> = emptySet(),
) {
    /** Progress dash index: 0 for scenes 0–2, 1 for 3–4, 2 for 5–8. */
    val part: Int get() = when {
        scene < 3 -> 0
        scene < 5 -> 1
        else -> 2
    }

    val autoAdvance: Boolean get() = !summary && !paused && !manual && !holding && !hintVisible
}

/** Result of moving one scene back or forward. */
sealed interface PresentationStep {
    data class Scene(val state: PresentationState) : PresentationStep
    data class Summary(val state: PresentationState) : PresentationStep
    data object Welcome : PresentationStep
}

object PresentationMachine {
    const val LAST_SCENE = 8
    const val SCENES = LAST_SCENE + 1
    const val PARTS = 3

    /** Scenes that open a chapter; the first visit to each plays the chapter cue. */
    val CHAPTERS: Set<Int> = setOf(0, 3, 5)

    /** A manual presentation defers the first chapter cue until the user steps manually. */
    fun start(manual: Boolean, pauseHintSeen: Boolean = false, sideFeedbackSeen: Boolean = false): PresentationState {
        val state = PresentationState(
            paused = manual,
            manual = manual,
            pauseHintSeen = pauseHintSeen,
            sideFeedbackSeen = sideFeedbackSeen,
        )
        return if (manual) state else played(state)
    }

    fun move(state: PresentationState, delta: Int): PresentationStep = when {
        state.scene == 0 && delta < 0 -> PresentationStep.Welcome
        state.scene + delta > LAST_SCENE -> PresentationStep.Summary(finish(state))
        else -> PresentationStep.Scene(played(state.copy(scene = (state.scene + delta).coerceAtLeast(0))))
    }

    /** Side tap or crown step: user takes control, cancelling any hold and keeping manual pause state. */
    fun step(state: PresentationState, delta: Int): PresentationStep =
        move(state.copy(sideFeedbackSeen = true, holding = false, paused = state.manual), delta)

    /** Center press: holds the scene and reveals the gesture hint on first press. */
    fun press(state: PresentationState): PresentationState =
        if (state.summary || state.holding) state else reveal(state).copy(holding = true)

    /** Side press: reveals the first-time gesture hint without holding. */
    fun pressSide(state: PresentationState): PresentationState = if (state.summary) state else reveal(state)

    /** Center release: resumes unless the presentation is in manual mode. */
    fun release(state: PresentationState): PresentationState =
        if (!state.holding) state else state.copy(holding = false, paused = state.manual)

    fun hideHint(state: PresentationState): PresentationState = state.copy(hintVisible = false)

    fun finish(state: PresentationState): PresentationState = state.copy(summary = true, holding = false)

    /** «Volver a ver»: returns to the first scene while preserving already-played chapter cues. */
    fun replay(state: PresentationState): PresentationState =
        state.copy(summary = false, scene = 0, paused = state.manual, holding = false)

    /** True when transitioning from [before] to [after] opens a chapter for the first time. */
    fun newChapter(before: PresentationState, after: PresentationState): Boolean =
        after.chaptersPlayed.size > before.chaptersPlayed.size

    private fun reveal(state: PresentationState): PresentationState =
        if (state.pauseHintSeen) state else state.copy(pauseHintSeen = true, hintVisible = true)

    private fun played(state: PresentationState): PresentationState =
        if (state.scene in CHAPTERS && !state.summary) state.copy(chaptersPlayed = state.chaptersPlayed + state.scene) else state
}
