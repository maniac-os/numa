// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.memory.MemoryEvidence

/**
 * Limits, identifiers and evidence rules for recommendation evaluation. Kotlin implementation of
 * `packages/core/src/recommendation/RecommendationEvaluation.ts`.
 */
object RecommendationEvaluation {
    const val EVALUATION_VERSION: String = "recommendation-evaluation/1"
    const val DECISION_VERSION: String = "recommendation-decision/1"

    /** Five steps leave room for web_search → places_search (locate the venue) → decision. */
    const val EVALUATION_INFERENCES: Int = 5
    const val EVALUATION_TOOLS: Int = 12
    const val EVALUATION_INPUT_BYTES: Int = 140_000

    /** «Planea tu día» researches more (8 inferences, 24 tools) and has its own model input budget. */
    const val DAY_PLAN_INPUT_BYTES: Int = 220_000
    const val EVALUATION_OUTPUT_TOKENS: Int = 4_096
    const val EVALUATION_DURATION_MS: Long = 600_000

    /** How long an idea may stay shown (3 h); a venue still ends at its closing time. */
    const val CANDIDATE_VALIDITY_MS: Long = 10_800_000
    const val CANDIDATE_REASON_CHARS: Int = 400

    /** Same tolerance as requests and external results. */
    const val CLOCK_TOLERANCE_MS: Long = ExternalContext.EXTERNAL_CLOCK_TOLERANCE_MS

    private val ID = Regex("[a-zA-Z0-9_-]{1,80}")
    private val MOMENTARY = listOf("observation", "indicator", "pattern")
    private val TRANSIENT_KINDS = listOf("web", "route")

    /**
     * Momentary sensor evidence informs a decision but does not cap how long its card is shown; location,
     * external results and declarations still do.
     */
    fun momentaryEvidence(item: MemoryEvidence): Boolean = item.kind in MOMENTARY && !item.id.startsWith("location:")

    /** Sources that bound how long an idea stays shown. */
    fun limitsIdea(source: MemoryEvidence): Boolean = !momentaryEvidence(source) && !source.id.startsWith("location:")

    /** Routes and transient web results inform the decision only: the idea keeps showing after them. */
    fun limitsIdeaReference(kind: String, retention: String?): Boolean =
        kind !in TRANSIENT_KINDS && retention != "transient_evaluation"

    fun evaluationId(value: String): Boolean = ID.matches(value)

    /** Not blank and at most [max] code points. */
    fun evaluationText(value: String, max: Int): Boolean =
        JsText.trim(value).isNotEmpty() && JsText.codePointLength(value) <= max

    /** UTF-8 byte length, counting a lone surrogate as three bytes. */
    fun evaluationBytes(value: String): Int {
        var count = 0
        var i = 0
        while (i < value.length) {
            val code = value.codePointAt(i)
            count += when {
                code <= ASCII_MAX -> 1
                code <= TWO_BYTE_MAX -> 2
                code <= BMP_MAX -> 3
                else -> 4
            }
            i += Character.charCount(code)
        }
        return count
    }

    private const val ASCII_MAX = 127
    private const val TWO_BYTE_MAX = 2_047
    private const val BMP_MAX = 65_535
}
