/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import net.maniacos.numa.core.platform.log.DevLog

/** dev flavor: installs development diagnostics only. */
internal object FlavorTools {
    fun install() {
        DevLog.install(DevLogImpl)
    }
}
