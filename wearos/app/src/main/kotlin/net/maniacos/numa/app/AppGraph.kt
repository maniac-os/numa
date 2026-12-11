/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.app

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Manual dependency graph: one instance per process, created by [NumaApplication]. Local stores,
 * repositories, API clients, and schedulers are wired here as each feature lands.
 */
class AppGraph {
    private val bootState = MutableStateFlow(BootState())

    /** Observed during startup until local state finishes loading; currently ready immediately. */
    val boot: StateFlow<BootState> = bootState.asStateFlow()
}

data class BootState(val ready: Boolean = true, val error: String? = null)
