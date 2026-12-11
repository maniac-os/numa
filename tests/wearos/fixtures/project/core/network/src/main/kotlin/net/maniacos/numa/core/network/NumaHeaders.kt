package net.maniacos.numa.core.network

/** The only place where Numa's headers are set. Origin is never sent. */
object NumaHeaders {
    fun build(token: String, installation: String): Map<String, String> = mapOf(
        "Authorization" to "Bearer $token",
        "X-Numa-Installation" to installation
    )
}
