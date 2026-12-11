// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.legal

import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.cancellation.CancellationException

/** A legal receipt recording the person's choice under a given set of documents. */
data class LegalEvent(
    val id: String,
    val installationId: String,
    val sequence: Int,
    val kind: String,
    val acceptedAt: Long,
    val appVersion: String,
    val bundleId: String,
    val materialVersion: Int,
    val termsVersion: String,
    val termsHash: String,
    val privacyVersion: String,
    val privacyHash: String,
    val adultConfirmed: Boolean,
    val termsAccepted: Boolean,
    val ai: Boolean,
    val learning: Boolean,
    /** Pulse (health data) authorization in force; null in receipts written before it existed, read as false. */
    val health: Boolean? = null,
)

/** The local ledger of legal receipts and the ones still to confirm with the server. */
data class LegalState(
    val installationId: String = "",
    val writeKey: String = "",
    val sequence: Int = 0,
    val current: LegalEvent? = null,
    val pending: List<LegalEvent> = emptyList(),
    val confirmedId: String = "",
    val receivedAt: Long = 0,
)

/** Why a receipt could not be recorded; screens map each reason to its user-facing message. */
class LegalReceiptException(val reason: Reason) : Exception(reason.name) {
    enum class Reason {
        /** «Confirma tu mayoría de edad y las condiciones para continuar.» */
        CONFIRMATION_REQUIRED,

        /** «No pude preparar el comprobante de aceptación.» */
        RECEIPT_UNAVAILABLE,

        /** «No pude preparar el comprobante del pulso.» */
        HEALTH_RECEIPT_UNAVAILABLE,
    }
}

/** The server's answer to a receipt. */
data class ReceiptConfirmation(val id: String, val confirmed: Boolean, val receivedAt: Long)

/** How [LegalOutbox] reads, sends and stores the ledger. */
interface LegalOutboxPort {
    fun read(): LegalState

    suspend fun send(event: LegalEvent, writeKey: String): ReceiptConfirmation

    fun commit(state: LegalState)
}

/** Legal acceptance, preferences and pulse authorization ledger. Kotlin implementation of `packages/core/src/legal/LegalConsent.ts`. */
object LegalConsent {
    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L

    private val manifest get() = LegalManifests.LEGAL_MANIFEST

    private fun safeTime(value: Long) = value in 1..MAX_SAFE_INTEGER

    fun hasLegalAcceptance(state: LegalState): Boolean {
        val event = state.current ?: return false
        val known = LegalManifests.LEGAL_KNOWN_MANIFESTS.find {
            it.bundleId == event.bundleId && it.termsHash == event.termsHash && it.privacyHash == event.privacyHash &&
                it.termsVersion == event.termsVersion && it.privacyVersion == event.privacyVersion &&
                it.materialVersion == event.materialVersion
        } ?: return false
        return event.termsAccepted && event.adultConfirmed &&
            (known.memoryPolicy != "automatic" || (event.ai && event.learning)) &&
            event.materialVersion == manifest.materialVersion && event.acceptedAt > 0
    }

    fun automaticMemoryPolicy(): Boolean = manifest.memoryPolicy == "automatic"

    fun legalAllowsAutomaticMemory(state: LegalState): Boolean = automaticMemoryPolicy() && hasLegalAcceptance(state)

    fun legalAllowsAi(state: LegalState): Boolean =
        legalAllowsAutomaticMemory(state) || (hasLegalAcceptance(state) && state.current?.ai == true)

    fun legalAllowsLearning(state: LegalState): Boolean =
        legalAllowsAutomaticMemory(state) || (hasLegalAcceptance(state) && state.current?.learning == true)

    fun legalAllowsHealth(state: LegalState): Boolean = hasLegalAcceptance(state) && state.current?.health == true

    /**
     * Records an acceptance, a change of preferences or, with [withdrawal], the end of the acceptance.
     * @throws LegalReceiptException when the confirmation, the time or the identifiers are missing.
     */
    @Suppress("LongParameterList")
    fun recordLegalChoice(
        state: LegalState,
        required: Boolean,
        ai: Boolean,
        learning: Boolean,
        eventId: String,
        installationId: String,
        writeKey: String,
        now: Long,
        withdrawal: Boolean = false,
    ): LegalState {
        if ((!required && !withdrawal) || !safeTime(now)) {
            throw LegalReceiptException(LegalReceiptException.Reason.CONFIRMATION_REQUIRED)
        }
        val ids = if (state.installationId.isEmpty()) state.copy(installationId = installationId, writeKey = writeKey) else state
        if (ids.installationId.isEmpty() || ids.writeKey.isEmpty() || eventId.isEmpty()) {
            throw LegalReceiptException(LegalReceiptException.Reason.RECEIPT_UNAVAILABLE)
        }
        val sequence = ids.sequence + 1
        val automatic = automaticMemoryPolicy()
        val event = event(
            id = eventId,
            installationId = ids.installationId,
            sequence = sequence,
            kind = when {
                withdrawal -> "withdrawal"
                hasLegalAcceptance(state) -> "preferences"
                else -> "acceptance"
            },
            acceptedAt = now,
            adultConfirmed = if (withdrawal) state.current?.adultConfirmed == true else required,
            termsAccepted = !withdrawal && required,
            ai = !withdrawal && (ai || automatic),
            learning = !withdrawal && (learning || automatic),
            health = !withdrawal && state.current?.health == true,
        )
        return ids.copy(sequence = sequence, current = event, pending = ids.pending + event)
    }

    /**
     * The native health permission dialog is the express act; this receipt proves when and under which documents
     * it was given or ended. Without a valid acceptance, or with no change, nothing is recorded.
     * @throws LegalReceiptException when the identifier or the time is missing.
     */
    fun recordHealthConsent(state: LegalState, granted: Boolean, eventId: String, now: Long): LegalState {
        val current = state.current
        if (current == null || !hasLegalAcceptance(state) || (current.health == true) == granted) return state
        if (eventId.isEmpty() || !safeTime(now)) {
            throw LegalReceiptException(LegalReceiptException.Reason.HEALTH_RECEIPT_UNAVAILABLE)
        }
        val sequence = state.sequence + 1
        val event = event(
            id = eventId,
            installationId = state.installationId,
            sequence = sequence,
            kind = "preferences",
            acceptedAt = now,
            adultConfirmed = current.adultConfirmed,
            termsAccepted = current.termsAccepted,
            ai = current.ai,
            learning = current.learning,
            health = granted,
        )
        return state.copy(sequence = sequence, current = event, pending = state.pending + event)
    }

    /** Removes a confirmed receipt from the pending ones; the current one also records the confirmation. */
    fun confirmLegalEvent(state: LegalState, id: String, receivedAt: Long): LegalState {
        if (!safeTime(receivedAt) || state.pending.none { it.id == id }) return state
        val next = state.copy(pending = state.pending.filter { it.id != id })
        return if (next.current?.id == id) next.copy(confirmedId = id, receivedAt = receivedAt) else next
    }

    @Suppress("LongParameterList")
    private fun event(
        id: String,
        installationId: String,
        sequence: Int,
        kind: String,
        acceptedAt: Long,
        adultConfirmed: Boolean,
        termsAccepted: Boolean,
        ai: Boolean,
        learning: Boolean,
        health: Boolean,
    ) = LegalEvent(
        id = id,
        installationId = installationId,
        sequence = sequence,
        kind = kind,
        acceptedAt = acceptedAt,
        appVersion = manifest.appVersion,
        bundleId = manifest.bundleId,
        materialVersion = manifest.materialVersion,
        termsVersion = manifest.termsVersion,
        termsHash = manifest.termsHash,
        privacyVersion = manifest.privacyVersion,
        privacyHash = manifest.privacyHash,
        adultConfirmed = adultConfirmed,
        termsAccepted = termsAccepted,
        ai = ai,
        learning = learning,
        health = health,
    )
}

/** Sends the pending receipts in order, at most eight per pass, and keeps the uncertain ones for later. */
class LegalOutbox {
    private val sending = AtomicBoolean(false)

    suspend fun flush(outbox: LegalOutboxPort) {
        if (!sending.compareAndSet(false, true)) return
        try {
            repeat(MAX_PER_PASS) {
                val current = outbox.read()
                val event = current.pending.firstOrNull() ?: return
                val receipt = outbox.send(event, current.writeKey)
                if (!receipt.confirmed || receipt.id != event.id || receipt.receivedAt !in 1..MAX_SAFE_INTEGER) return
                // Read again after the request so a new local choice cannot be overwritten by an old acknowledgement.
                outbox.commit(LegalConsent.confirmLegalEvent(outbox.read(), event.id, receipt.receivedAt))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Keep uncertain receipts and continue local use; retry on the next foreground.
        } finally {
            sending.set(false)
        }
    }

    private companion object {
        const val MAX_PER_PASS = 8
        const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
    }
}
