package net.maniacos.numa.core.platform.sensor

import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.Priority
import net.maniacos.numa.core.domain.legal.LegalGate

/** Foreground-only location capture; blocked until legal acceptance is active. */
class LocationSource(private val client: FusedLocationProviderClient, private val gate: LegalGate) {
    fun current() = if (gate.allows()) client.getCurrentLocation(Priority.PRIORITY_BALANCED_POWER_ACCURACY, null) else null
}
