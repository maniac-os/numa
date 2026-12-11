package net.maniacos.numa.core.platform.notification

import android.content.Context
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationManagerCompat

object NotificationChannels {
    const val REMINDERS = "reminders"
    const val SUGGESTIONS = "suggestions"

    fun create(context: Context, remindersName: String, suggestionsName: String) {
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannelsCompat(
            listOf(
                NotificationChannelCompat.Builder(REMINDERS, NotificationManagerCompat.IMPORTANCE_HIGH).setName(remindersName).build(),
                NotificationChannelCompat.Builder(SUGGESTIONS, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName(suggestionsName).build()
            )
        )
    }
}
