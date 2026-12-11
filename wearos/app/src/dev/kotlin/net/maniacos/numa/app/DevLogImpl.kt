/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import android.util.Log
import net.maniacos.numa.core.platform.log.DevLog

/** Development builds only: excluded from prodRelease. */
internal object DevLogImpl : DevLog {
    override fun d(tag: String, message: String) {
        Log.d(tag, message)
    }
}
