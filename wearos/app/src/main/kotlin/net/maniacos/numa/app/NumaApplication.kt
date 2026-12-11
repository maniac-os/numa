/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import android.app.Application
import net.maniacos.numa.core.platform.alarm.RescheduleHost

/** Process entry point: installs flavor tools and owns the alarm rescheduling hook. */
class NumaApplication : Application(), RescheduleHost {
    val graph: AppGraph by lazy { AppGraph() }

    override fun onCreate() {
        super.onCreate()
        FlavorTools.install()
    }

    override fun rescheduleAll() {
        // Reminder and suggestion alarms will register here when scheduling features land.
    }
}
