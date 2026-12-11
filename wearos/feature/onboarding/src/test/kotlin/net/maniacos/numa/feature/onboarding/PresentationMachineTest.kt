// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding

import net.maniacos.numa.feature.onboarding.presentation.PresentationMachine
import net.maniacos.numa.feature.onboarding.presentation.PresentationState
import net.maniacos.numa.feature.onboarding.presentation.PresentationStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** State transition tests for [PresentationMachine]. */
class PresentationMachineTest {
    private fun scene(step: PresentationStep) = assertInstanceOf(PresentationStep.Scene::class.java, step).state

    @Test
    fun `it starts on scene 0 advancing on its own and plays the first chapter`() {
        val s = PresentationMachine.start(manual = false)
        assertEquals(0, s.scene)
        assertTrue(s.autoAdvance)
        assertEquals(setOf(0), s.chaptersPlayed)
    }

    @Test
    fun `reduced motion or a screen reader make it manual`() {
        val s = PresentationMachine.start(manual = true)
        assertFalse(s.autoAdvance)
        val next = scene(PresentationMachine.step(s, 1))
        assertFalse(next.autoAdvance)
    }

    @Test
    fun `before the first scene it goes back to the welcome`() {
        assertEquals(PresentationStep.Welcome, PresentationMachine.step(PresentationMachine.start(false), -1))
    }

    @Test
    fun `after the last scene it opens the summary`() {
        var s = PresentationMachine.start(false)
        repeat(PresentationMachine.LAST_SCENE) { s = scene(PresentationMachine.move(s, 1)) }
        assertEquals(8, s.scene)
        val end = assertInstanceOf(PresentationStep.Summary::class.java, PresentationMachine.move(s, 1)).state
        assertTrue(end.summary)
        assertFalse(end.autoAdvance)
    }

    @Test
    fun `the three progress parts cover scenes 0-2, 3-4 and 5-8`() {
        val parts = (0..8).map { PresentationState(scene = it).part }
        assertEquals(listOf(0, 0, 0, 1, 1, 2, 2, 2, 2), parts)
    }

    @Test
    fun `chapters 0, 3 and 5 play once`() {
        var s = PresentationMachine.start(false)
        val opened = mutableListOf<Int>()
        repeat(8) {
            val next = scene(PresentationMachine.move(s, 1))
            if (PresentationMachine.newChapter(s, next)) opened += next.scene
            s = next
        }
        repeat(3) { s = scene(PresentationMachine.move(s, -1)) }
        assertEquals(listOf(3, 5), opened)
        assertEquals(setOf(0, 3, 5), s.chaptersPlayed)
    }

    @Test
    fun `holding the centre pauses and shows the hint the first time only`() {
        val s = PresentationMachine.start(false)
        val held = PresentationMachine.press(s)
        assertTrue(held.holding)
        assertTrue(held.hintVisible)
        assertFalse(held.autoAdvance)
        val released = PresentationMachine.release(PresentationMachine.hideHint(held))
        assertTrue(released.autoAdvance)
        val again = PresentationMachine.press(released)
        assertFalse(again.hintVisible)
    }

    @Test
    fun `a side tap cancels a hold and marks the side feedback as seen`() {
        val held = PresentationMachine.press(PresentationMachine.start(false))
        val next = scene(PresentationMachine.step(held, 1))
        assertEquals(1, next.scene)
        assertFalse(next.holding)
        assertTrue(next.sideFeedbackSeen)
    }

    @Test
    fun `replay returns to the first scene from the summary`() {
        val end = PresentationMachine.finish(PresentationMachine.start(false).copy(scene = 8))
        val again = PresentationMachine.replay(end)
        assertEquals(0, again.scene)
        assertFalse(again.summary)
        assertTrue(again.autoAdvance)
    }
}
