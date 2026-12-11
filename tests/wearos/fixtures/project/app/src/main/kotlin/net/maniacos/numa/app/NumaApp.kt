package net.maniacos.numa.app

import androidx.compose.runtime.Composable
import androidx.wear.compose.material3.AppScaffold
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.core.navigation.NumaNavHost
import net.maniacos.numa.core.navigation.NumaRoute

@Composable
fun NumaApp(start: NumaRoute) {
    NumaTheme {
        AppScaffold {
            NumaNavHost(start = start)
        }
    }
}
