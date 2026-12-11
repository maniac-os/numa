package net.maniacos.numa.core.platform.notification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import net.maniacos.numa.core.domain.feedback.FeedbackOutbox

/** Stores notification reactions locally while the app is closed; never performs network calls. */
class SuggestionActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("recommendationId") ?: return
        val outbox: FeedbackOutbox = PlatformGraph.outbox(context)
        outbox.store(id, intent.action ?: return, System.currentTimeMillis())
    }
}
