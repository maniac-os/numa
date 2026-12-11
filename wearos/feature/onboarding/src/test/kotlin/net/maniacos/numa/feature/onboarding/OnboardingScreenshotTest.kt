// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.wear.compose.material3.AppScaffold
import com.github.takahirom.roborazzi.captureRoboImage
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.feature.onboarding.boot.BootScreen
import net.maniacos.numa.feature.onboarding.presentation.PresentationScreen
import net.maniacos.numa.feature.onboarding.presentation.PresentationState
import net.maniacos.numa.feature.onboarding.welcome.WelcomeScreen
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Screenshot rendering checks for onboarding screens at 233 dp, 192 dp, 227 dp and largest Wear OS font scale.
 * Running `./gradlew :feature:onboarding:recordRoborazziDebug` writes PNG captures under `build/outputs/roborazzi`.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w233dp-h233dp-round-watch-xhdpi")
class OnboardingScreenshotTest {
    @get:Rule
    val compose = createComposeRule()

    private fun capture(name: String, content: @Composable () -> Unit) {
        compose.setContent { NumaTheme { AppScaffold(timeText = {}) { content() } } }
        compose.mainClock.advanceTimeBy(FRAME_SETTLE_MS)
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/$name.png")
    }

    @Test
    fun boot() = capture("screen.boot_233") { BootScreen(slow = true, error = null) }

    @Test
    fun welcome() = capture("screen.welcome_233") { WelcomeScreen({}, {}) }

    @Test
    @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun welcomeSmall() = capture("screen.welcome_192") { WelcomeScreen({}, {}) }

    @Test
    @Config(qualifiers = "w227dp-h227dp-round-watch-xhdpi")
    fun welcomeMedium() = capture("screen.welcome_227") { WelcomeScreen({}, {}) }

    @Test
    fun welcomeLargestFont() {
        RuntimeEnvironment.setFontScale(LARGEST_FONT_SCALE)
        capture("screen.welcome_233_font124") { WelcomeScreen({}, {}) }
    }

    @Test
    fun presentationFirstScene() = capture("screen.presentation_scene0_233") {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(paused = true))
    }

    @Test
    fun presentationHint() = capture("screen.presentation_hint_233") {
        PresentationScreen(
            onWelcome = {},
            onContinue = {},
            initial = PresentationState(scene = 3, paused = true, hintVisible = true, pauseHintSeen = true),
        )
    }

    @Test
    fun presentationRecommends() = capture("screen.presentation_scene5_233") {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(scene = 5, paused = true))
    }

    @Test
    @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun presentationSmall() = capture("screen.presentation_scene0_192") {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(paused = true))
    }

    @Test
    @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun presentationHintSmall() = capture("screen.presentation_hint_192") {
        PresentationScreen(
            onWelcome = {},
            onContinue = {},
            initial = PresentationState(scene = 3, paused = true, hintVisible = true, pauseHintSeen = true),
        )
    }

    @Test
    @Config(qualifiers = "w192dp-h192dp-round-watch-xhdpi")
    fun presentationEndSmall() = capture("screen.presentation.end_192") {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(scene = 8, summary = true))
    }

    @Test
    fun presentationEnd() = capture("screen.presentation.end_233") {
        PresentationScreen(onWelcome = {}, onContinue = {}, initial = PresentationState(scene = 8, summary = true))
    }

    private companion object {
        const val FRAME_SETTLE_MS = 500L
        const val LARGEST_FONT_SCALE = 1.24f
    }
}
