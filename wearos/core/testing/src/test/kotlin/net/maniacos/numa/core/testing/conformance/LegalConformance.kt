/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import net.maniacos.numa.core.model.legal.LegalConsent
import net.maniacos.numa.core.model.legal.LegalEvent
import net.maniacos.numa.core.model.legal.LegalManifest
import net.maniacos.numa.core.model.legal.LegalManifests
import net.maniacos.numa.core.model.legal.LegalOutbox
import net.maniacos.numa.core.model.legal.LegalOutboxPort
import net.maniacos.numa.core.model.legal.LegalReceiptException
import net.maniacos.numa.core.model.legal.LegalState
import net.maniacos.numa.core.model.legal.ReceiptConfirmation
import net.maniacos.numa.core.testing.conformance.ConformanceJson.obj
import net.maniacos.numa.core.testing.conformance.ConformanceJson.of
import java.time.LocalDateTime
import java.time.ZoneOffset
import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine

/** Kotlin adapters for the `LegalManifests` and `LegalConsent` conformance vectors. */
internal object LegalConformance {
    private val T = LocalDateTime.of(2026, 12, 6, 15, 0).toInstant(ZoneOffset.UTC).toEpochMilli()
    private val empty = LegalState()
    private val accepted = LegalConsent.recordLegalChoice(empty, true, false, false, "evt-1", "inst-1", "key-1", T)
    private val withHealth = LegalConsent.recordHealthConsent(accepted, true, "evt-2", T + 1000)

    /** Maps typed failure reasons to the Spanish messages recorded in the vectors. */
    private fun attempt(fn: () -> LegalState): JsonElement = try {
        state(fn())
    } catch (e: LegalReceiptException) {
        errorResult(
            when (e.reason) {
                LegalReceiptException.Reason.CONFIRMATION_REQUIRED -> "Confirma tu mayoría de edad y las condiciones para continuar."
                LegalReceiptException.Reason.RECEIPT_UNAVAILABLE -> "No pude preparar el comprobante de aceptación."
                LegalReceiptException.Reason.HEALTH_RECEIPT_UNAVAILABLE -> "No pude preparar el comprobante del pulso."
            },
        )
    }

    private fun event(e: LegalEvent) = obj(
        "id" to e.id, "installationId" to e.installationId, "sequence" to e.sequence, "kind" to e.kind,
        "acceptedAt" to e.acceptedAt, "appVersion" to e.appVersion, "bundleId" to e.bundleId,
        "materialVersion" to e.materialVersion, "termsVersion" to e.termsVersion, "termsHash" to e.termsHash,
        "privacyVersion" to e.privacyVersion, "privacyHash" to e.privacyHash, "adultConfirmed" to e.adultConfirmed,
        "termsAccepted" to e.termsAccepted, "ai" to e.ai, "learning" to e.learning, "health" to e.health,
    )

    private fun state(s: LegalState) = obj(
        "installationId" to s.installationId, "writeKey" to s.writeKey, "sequence" to s.sequence,
        "current" to (s.current?.let(::event) ?: JsonNull), "pending" to s.pending.map(::event),
        "confirmedId" to s.confirmedId, "receivedAt" to s.receivedAt,
    )

    private fun manifest(m: LegalManifest) = of(
        buildMap<String, Any?> {
            put("materialVersion", m.materialVersion)
            put("effectiveDate", m.effectiveDate)
            put("locale", m.locale)
            m.memoryPolicy?.let { put("memoryPolicy", it) }
            m.externalPolicy?.let { put("externalPolicy", it) }
            put("appVersion", m.appVersion)
            put("draft", m.draft)
            put("receiptRetentionDays", m.receiptRetentionDays)
            put("termsVersion", m.termsVersion)
            put("termsHash", m.termsHash)
            put("privacyVersion", m.privacyVersion)
            put("privacyHash", m.privacyHash)
            put("bundleId", m.bundleId)
        },
    )

    private fun <T> runSuspend(block: suspend () -> T): T {
        var outcome: Result<T>? = null
        block.startCoroutine(Continuation(EmptyCoroutineContext) { outcome = it })
        return checkNotNull(outcome) { "Coroutine suspended unexpectedly with a synchronous outbox implementation." }.getOrThrow()
    }

    val manifests: Map<String, ConformanceAdapter> = mapOf(
        "manifest" to ConformanceAdapter { manifest(LegalManifests.LEGAL_MANIFEST) },
        "known-manifests" to ConformanceAdapter {
            of(
                LegalManifests.LEGAL_KNOWN_MANIFESTS.map {
                    obj(
                        "bundleId" to it.bundleId,
                        "materialVersion" to it.materialVersion,
                        "termsHash" to it.termsHash,
                        "privacyHash" to it.privacyHash,
                        "draft" to it.draft,
                    )
                },
            )
        },
    )

    val cases: Map<String, ConformanceAdapter> = with(LegalConsent) {
        mapOf(
            "empty.allows" to ConformanceAdapter {
                obj(
                    "acceptance" to hasLegalAcceptance(empty), "ai" to legalAllowsAi(empty), "learning" to legalAllowsLearning(empty),
                    "memory" to legalAllowsAutomaticMemory(empty), "health" to legalAllowsHealth(empty), "policy" to automaticMemoryPolicy(),
                )
            },
            "accept" to ConformanceAdapter { attempt { recordLegalChoice(empty, true, false, false, "evt-1", "inst-1", "key-1", T) } },
            "accept.requires-confirmation" to ConformanceAdapter {
                attempt { recordLegalChoice(empty, false, true, true, "evt-1", "inst-1", "key-1", T) }
            },
            "accept.bad-time" to ConformanceAdapter { attempt { recordLegalChoice(empty, true, true, true, "evt-1", "inst-1", "key-1", 0) } },
            "accept.missing-ids" to ConformanceAdapter { attempt { recordLegalChoice(empty, true, true, true, "", "inst-1", "key-1", T) } },
            "accepted.allows" to ConformanceAdapter {
                obj(
                    "acceptance" to hasLegalAcceptance(accepted), "ai" to legalAllowsAi(accepted),
                    "learning" to legalAllowsLearning(accepted), "health" to legalAllowsHealth(accepted),
                )
            },
            "preferences" to ConformanceAdapter { attempt { recordLegalChoice(accepted, true, true, false, "evt-3", "other", "other", T + 5000) } },
            "withdrawal" to ConformanceAdapter {
                attempt { recordLegalChoice(withHealth, false, false, false, "evt-4", "inst-1", "key-1", T + 9000, withdrawal = true) }
            },
            "withdrawn.allows" to ConformanceAdapter {
                val w = recordLegalChoice(withHealth, false, false, false, "evt-4", "inst-1", "key-1", T + 9000, withdrawal = true)
                obj("acceptance" to hasLegalAcceptance(w), "ai" to legalAllowsAi(w), "health" to legalAllowsHealth(w))
            },
            "health.grant" to ConformanceAdapter { attempt { recordHealthConsent(accepted, true, "evt-2", T + 1000) } },
            "health.same-state" to ConformanceAdapter { attempt { recordHealthConsent(withHealth, true, "evt-5", T + 2000) } },
            "health.revoke" to ConformanceAdapter { attempt { recordHealthConsent(withHealth, false, "evt-6", T + 3000) } },
            "health.without-acceptance" to ConformanceAdapter { attempt { recordHealthConsent(empty, true, "evt-7", T) } },
            "health.bad-id" to ConformanceAdapter { attempt { recordHealthConsent(accepted, true, "", T) } },
            "confirm.current" to ConformanceAdapter { state(confirmLegalEvent(withHealth, "evt-2", T + 4000)) },
            "confirm.older" to ConformanceAdapter { state(confirmLegalEvent(withHealth, "evt-1", T + 4000)) },
            "confirm.unknown" to ConformanceAdapter { state(confirmLegalEvent(withHealth, "nope", T + 4000)) },
            "confirm.bad-time" to ConformanceAdapter { state(confirmLegalEvent(withHealth, "evt-2", -1)) },
            "outbox.flush" to ConformanceAdapter {
                var stored = withHealth
                val sent = mutableListOf<List<String>>()
                val outbox = object : LegalOutboxPort {
                    override fun read() = stored

                    override suspend fun send(event: LegalEvent, writeKey: String): ReceiptConfirmation {
                        sent += listOf(event.id, writeKey)
                        return ReceiptConfirmation(event.id, event.id != "evt-2", T + 7000)
                    }

                    override fun commit(state: LegalState) {
                        stored = state
                    }
                }
                runSuspend { LegalOutbox().flush(outbox) }
                obj("sent" to sent, "state" to state(stored))
            },
        )
    }
}
