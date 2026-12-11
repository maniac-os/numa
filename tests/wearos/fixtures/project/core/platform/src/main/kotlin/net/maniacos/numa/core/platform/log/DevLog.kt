package net.maniacos.numa.core.platform.log

/** Development trace. In main it does nothing; the dev flavor installs DevLogImpl. */
interface DevLog {
    fun d(tag: String, message: String)

    companion object None : DevLog {
        override fun d(tag: String, message: String) = Unit
    }
}
