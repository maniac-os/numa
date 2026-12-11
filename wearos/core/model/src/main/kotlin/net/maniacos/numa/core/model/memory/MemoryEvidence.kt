// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.memory

import kotlinx.serialization.Serializable

/** A piece of evidence that memory and recommendations may cite. Kotlin implementation of `packages/core/src/memory/EvolvingMemory.ts`. */
@Serializable
data class MemoryEvidence(
    val id: String,
    val kind: String,
    val origin: String = "",
    val observedAt: Long = 0,
    val validUntil: Long = 0,
    val text: String = "",
)
