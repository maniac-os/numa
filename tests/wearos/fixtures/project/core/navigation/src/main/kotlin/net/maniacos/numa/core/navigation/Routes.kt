package net.maniacos.numa.core.navigation

import androidx.navigation3.runtime.NavKey
import kotlinx.serialization.Serializable

sealed interface NumaRoute : NavKey {
    @Serializable
    data object Home : NumaRoute

    @Serializable
    data class Recommendations(val channel: String) : NumaRoute

    @Serializable
    data object Memories : NumaRoute
}
