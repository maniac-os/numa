package net.maniacos.numa.core.navigation

import androidx.compose.runtime.Composable
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.navigation3.ui.NavDisplay
import androidx.wear.compose.navigation3.rememberSwipeDismissableSceneStrategy

@Composable
fun NumaNavHost(start: NumaRoute) {
    val backStack = rememberNavBackStack(start)
    NavDisplay(
        backStack = backStack,
        sceneStrategy = rememberSwipeDismissableSceneStrategy(),
        onBack = { backStack.removeLastOrNull() },
        entryProvider = { key -> NumaEntries.entry(key) }
    )
}
