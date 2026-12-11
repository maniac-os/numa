/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

/** prod flavor: public builds disable development tools and diagnostics logging. */
internal object FlavorTools {
    fun install() = Unit
}
