// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.platform.log

/**
 * Development trace sink. It is a no-op in `prod` builds; only the `dev` flavor installs an active sink at
 * application startup so release builds never write trace logs.
 */
interface DevLog {
    fun d(tag: String, message: String)

    companion object : DevLog {
        @Volatile
        private var sink: DevLog? = null

        fun install(impl: DevLog) {
            sink = impl
        }

        override fun d(tag: String, message: String) {
            sink?.d(tag, message)
        }
    }
}
