// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.navigation

import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation3.runtime.EntryProviderScope
import androidx.navigation3.runtime.NavBackStack
import androidx.navigation3.runtime.NavKey
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.ui.NavDisplay
import androidx.wear.compose.navigation3.rememberSwipeDismissableSceneStrategy

/**
 * Root navigation host built on Navigation3 with swipe-to-dismiss, so swiping right or pressing system back
 * returns one screen, and backing out of the root destination exits via [onExit]. Screen transitions fade over
 * [screenFadeMillis].
 */
@Composable
fun NumaNavHost(
    backStack: NavBackStack<NavKey>,
    screenFadeMillis: Int,
    onExit: () -> Unit,
    modifier: Modifier = Modifier,
    entries: EntryProviderScope<NavKey>.() -> Unit,
) {
    val fade = { fadeIn(tween(screenFadeMillis)) togetherWith fadeOut(tween(screenFadeMillis)) }
    NavDisplay(
        backStack = backStack,
        modifier = modifier,
        onBack = { if (backStack.size > 1) backStack.removeAt(backStack.lastIndex) else onExit() },
        sceneStrategy = rememberSwipeDismissableSceneStrategy(),
        transitionSpec = { fade() },
        popTransitionSpec = { fade() },
        entryProvider = entryProvider { entries() },
    )
}
