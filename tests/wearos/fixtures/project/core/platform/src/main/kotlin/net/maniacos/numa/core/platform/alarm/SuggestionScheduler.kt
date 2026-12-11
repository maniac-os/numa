package net.maniacos.numa.core.platform.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** Schedules prepared suggestions with inexact alarms inside the user's preferred windows. */
class SuggestionScheduler(private val context: Context, private val alarms: AlarmManager) {
    fun schedule(slotIndex: Int, at: Long) {
        val intent = Intent(context, SuggestionDeliveryReceiver::class.java)
        val pending = PendingIntent.getBroadcast(context, REQUEST_BASE + slotIndex, intent, PendingIntent.FLAG_IMMUTABLE)
        alarms.setWindow(AlarmManager.RTC_WAKEUP, at, WINDOW_MS, pending)
    }

    companion object {
        const val REQUEST_BASE = 202604
        const val WINDOW_MS = 900_000L
    }
}
