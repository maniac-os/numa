package net.maniacos.numa.app

import android.content.Intent
import net.maniacos.numa.core.navigation.NumaRoute

/** Single boundary that parses launch intents and entry extras. */
object IntentRouter {
    const val EXTRA_ROUTE = "numaRoute"
    const val EXTRA_CHANNEL = "entryChannel"

    fun route(intent: Intent?): NumaRoute = when (intent?.getStringExtra(EXTRA_ROUTE)) {
        "recommendation" -> NumaRoute.Recommendations(channel = intent.getStringExtra(EXTRA_CHANNEL) ?: "app")
        else -> NumaRoute.Home
    }
}
