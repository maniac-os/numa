package net.maniacos.numa.core.platform.notification

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import net.maniacos.numa.core.designsystem.R

/** Suggestion notification with three reaction actions; accept and dismiss run without opening the app. */
class SuggestionNotification(private val context: Context) {
    fun show(recommendationId: String, question: String, launch: Intent) {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val code = recommendationId.hashCode()
        val accept = PendingIntent.getBroadcast(context, code + 1, action(recommendationId, "approved_notification"), PendingIntent.FLAG_IMMUTABLE)
        val reject = PendingIntent.getBroadcast(context, code + 2, action(recommendationId, "rejected_notification"), PendingIntent.FLAG_IMMUTABLE)
        val curious = PendingIntent.getActivity(context, code + 3, launch, PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, NotificationChannels.SUGGESTIONS)
            .setContentTitle(question)
            .setSubText(context.getString(R.string.ai_short_label))
            .addAction(0, "✓", accept)
            .addAction(0, "X", reject)
            .addAction(0, "?", curious)
            .build()
        manager.notify(NOTIFICATION_ID, notification)
    }

    private fun action(id: String, action: String) = Intent(context, SuggestionActionReceiver::class.java).setAction(action).setPackage(context.packageName)

    companion object {
        const val NOTIFICATION_ID = 202604
    }
}
