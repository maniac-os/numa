package net.maniacos.numa.core.network

import net.maniacos.numa.core.domain.legal.LegalGate

class NumaApi(private val http: NumaHttpClient, private val gate: LegalGate) {
    fun session(): String {
        gate.require()
        return http.call("/v1/session")
    }

    fun recommendationStep(): String = http.call("/v2/recommendations/step")
}
