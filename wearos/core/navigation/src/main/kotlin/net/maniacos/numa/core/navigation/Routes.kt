// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.navigation

import androidx.navigation3.runtime.NavKey
import kotlinx.serialization.Serializable

/** Destinations of the navigation back stack. */
sealed interface NumaRoute : NavKey

@Serializable
data object WelcomeRoute : NumaRoute

@Serializable
data object PresentationRoute : NumaRoute
