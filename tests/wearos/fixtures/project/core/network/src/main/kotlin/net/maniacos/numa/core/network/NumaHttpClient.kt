package net.maniacos.numa.core.network

import java.util.concurrent.TimeUnit
import net.maniacos.numa.core.domain.legal.LegalGate
import okhttp3.OkHttpClient

class NumaHttpClient(private val gate: LegalGate) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(160, TimeUnit.SECONDS)
        .build()

    fun call(path: String): String {
        gate.require()
        return path
    }
}
