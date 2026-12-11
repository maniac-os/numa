package net.maniacos.numa.core.platform.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Boot, time, zone, update and exact-alarm permission changes: reschedule from local storage. */
class RescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == null) return
        AlarmGraph.from(context).rescheduleAll()
    }
}
