package net.maniacos.numa.core.domain.feedback

/** Stores notification reactions while closed for upload during the next foreground session. */
interface FeedbackOutbox {
    fun store(recommendationId: String, action: String, at: Long)
}
