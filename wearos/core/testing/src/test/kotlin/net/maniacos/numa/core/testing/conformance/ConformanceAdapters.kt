/*
 * SPDX-FileCopyrightText: 2026 The Numa Authors
 * SPDX-License-Identifier: MPL-2.0
 */

package net.maniacos.numa.core.testing.conformance

/**
 * Registry of Kotlin adapters for conformance vectors, grouped by model name and case id.
 * Every model in `contracts/conformance/` must appear either here or in [UNCOVERED_MODELS].
 */
internal object ConformanceAdapters {
    val byModel: Map<String, Map<String, ConformanceAdapter>> = mapOf(
        "JsJson" to JsJsonConformance.cases,
        "MemoryCapacity" to ValidatorsConformance.memoryCapacity,
        "ExternalContext" to ValidatorsConformance.externalContext,
        "RecommendationEvaluation" to ValidatorsConformance.recommendationEvaluation,
        "RecommendationIcons" to ValidatorsConformance.recommendationIcons,
        "RecommendationSession" to SessionConformance.cases,
        "VoiceWav" to ProfileConformance.voiceWav,
        "UserProfile" to ProfileConformance.userProfile,
        "ReminderTopics" to ProfileConformance.reminderTopics,
        "OnboardingProfile" to ProfileConformance.onboardingProfile,
        "Persona" to ProfileConformance.persona,
        "LegalManifests" to LegalConformance.manifests,
        "LegalConsent" to LegalConformance.cases,
        "WidgetRecommendation" to WidgetConformance.cases,
        "SourceContext" to ContextConformance.source,
        "CapturePolicy" to ContextConformance.capture,
        "SpatialContext" to ContextConformance.spatial,
        "ContextPatterns" to ContextConformance.patterns,
        "ContextIndicators" to ContextConformance.indicators,
        "OnboardingFlow" to FlowConformance.onboarding,
        "ReminderFlow" to FlowConformance.reminder,
        "RecommendationIntro" to FlowConformance.intro,
        "DayPlan" to FlowConformance.dayPlan,
        "DayPlanReview" to FlowConformance.dayPlanReview,
        "RoutineSuggestions" to FlowConformance.routine,
    )
}

/**
 * Models that have conformance vectors in `contracts/conformance/` without a Kotlin implementation yet,
 * mapped to a short reason why they are not implemented on Wear OS.
 */
internal val UNCOVERED_MODELS: Map<String, String> = emptyMap()
