package net.maniacos.numa.core.platform.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** Schedules reminders with exact alarms when allowed, falling back to a 10-minute window. */
class ReminderScheduler(private val context: Context, private val alarms: AlarmManager) {
    fun schedule(reminderId: Long, dueAt: Long) {
        val intent = Intent(context, ReminderReceiver::class.java).putExtra("reminderId", reminderId)
        val pending = PendingIntent.getBroadcast(context, reminderId.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        if (alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, dueAt, pending)
        } else {
            alarms.setWindow(AlarmManager.RTC_WAKEUP, dueAt, WINDOW_MS, pending)
        }
    }

    companion object {
        const val WINDOW_MS = 600_000L
    }
}
