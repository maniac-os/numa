// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.platform.alarm

/**
 * Implemented by the Application to rebuild scheduled alarms from local storage after boot, time, time-zone,
 * package update, or exact-alarm permission changes.
 */
interface RescheduleHost {
    fun rescheduleAll()
}
