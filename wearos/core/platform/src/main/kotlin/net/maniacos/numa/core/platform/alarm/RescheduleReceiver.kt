// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.platform.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Rebuilds local alarms on boot, time, time-zone, app update, and exact-alarm permission changes. Not exported;
 * only the system delivers these broadcasts, and it never performs network requests.
 */
class RescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in ACTIONS) return
        (context.applicationContext as? RescheduleHost)?.rescheduleAll()
    }

    private companion object {
        val ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
        )
    }
}
