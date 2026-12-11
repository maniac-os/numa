package net.maniacos.numa.app

import android.util.Log
import net.maniacos.numa.core.platform.log.DevLog

/** Development builds only: never part of prodRelease. */
object DevLogImpl : DevLog {
    override fun d(tag: String, message: String) {
        Log.d(tag, message)
    }
}
