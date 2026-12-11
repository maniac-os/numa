/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.wear.compose.material3.AppScaffold
import kotlinx.coroutines.delay
import net.maniacos.numa.core.designsystem.theme.NumaMotion
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.core.navigation.NumaNavHost
import net.maniacos.numa.core.navigation.NumaRoute
import net.maniacos.numa.core.navigation.PresentationRoute
import net.maniacos.numa.core.navigation.WelcomeRoute
import net.maniacos.numa.feature.onboarding.boot.BootScreen
import net.maniacos.numa.feature.onboarding.presentation.PresentationScreen
import net.maniacos.numa.feature.onboarding.welcome.WelcomeScreen

/**
 * Root composable of the app: hosts the single [AppScaffold] (without top time text) and fades
 * from the boot placeholder to navigation starting at [initialRoute] once local state is ready.
 */
@Composable
fun NumaApp(graph: AppGraph, initialRoute: NumaRoute, onExit: () -> Unit) {
    NumaTheme {
        AppScaffold(timeText = {}) {
            val boot by graph.boot.collectAsState()
            var slow by remember { mutableStateOf(false) }
            LaunchedEffect(boot.ready) {
                if (!boot.ready) {
                    delay(NumaMotion.slowBoot.toLong())
                    slow = true
                }
            }
            Crossfade(targetState = boot.ready, animationSpec = tween(NumaMotion.screen)) { ready ->
                if (ready) {
                    NumaNavigation(initialRoute, onExit)
                } else {
                    BootScreen(slow = slow, error = boot.error)
                }
            }
        }
    }
}

@Composable
private fun NumaNavigation(initialRoute: NumaRoute, onExit: () -> Unit) {
    val backStack = rememberNavBackStack(initialRoute)
    NumaNavHost(backStack = backStack, screenFadeMillis = NumaMotion.screen, onExit = onExit) {
        entry<WelcomeRoute> {
            WelcomeScreen(
                onStart = { backStack.add(PresentationRoute) },
                // Legal notice screen will be wired when the legal feature module is implemented.
                onPrivacy = {},
            )
        }
        entry<PresentationRoute> {
            PresentationScreen(
                onWelcome = { backStack.removeLastOrNull() },
                // Legal acceptance screen will be wired when the legal feature module is implemented.
                onContinue = {},
            )
        }
    }
}
