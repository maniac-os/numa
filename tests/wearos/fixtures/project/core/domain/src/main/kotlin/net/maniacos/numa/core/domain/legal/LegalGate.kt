package net.maniacos.numa.core.domain.legal

/** Enforces active legal acceptance before network or sensor access. Clock is injected. */
class LegalGate(private val accepted: () -> Boolean, private val now: () -> Long) {
    fun allows(): Boolean = accepted() && now() > 0

    fun require() {
        check(allows()) { "legal_acceptance_required" }
    }
}
