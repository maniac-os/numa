/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** Single launcher activity: displays the SplashScreen over black, then mounts Compose UI. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        val graph = (application as NumaApplication).graph
        val route = IntentRouter.initialRoute(intent)
        setContent { NumaApp(graph = graph, initialRoute = route, onExit = ::finish) }
    }
}
