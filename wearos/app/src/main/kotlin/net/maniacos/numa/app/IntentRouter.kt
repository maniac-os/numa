/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import android.content.Intent
import net.maniacos.numa.core.navigation.NumaRoute
import net.maniacos.numa.core.navigation.WelcomeRoute

/**
 * Single entry point that inspects launch intents and extras. Notifications, tiles, and complications
 * add their destination routes here as those features land; for now every launch opens [WelcomeRoute].
 */
object IntentRouter {
    @Suppress("UNUSED_PARAMETER")
    fun initialRoute(intent: Intent?): NumaRoute = WelcomeRoute
}
