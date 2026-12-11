// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import net.maniacos.numa.core.model.js.JsRegex
import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.profile.OnboardingProfile
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** A recommendation item shown by the widget, notifications and detail screen. Kotlin implementation of `packages/core/src/recommendation/WidgetRecommendation.ts`. */
data class WidgetRecommendation(
    val question: String,
    val emotion: String,
    val icon: String,
    val actionTitle: String,
    val generatedAt: Long,
    val id: String? = null,
    val reason: String? = null,
    val shouldNotify: Boolean? = null,
    val entryChannel: String? = null,
    val plan: List<WidgetRecommendation>? = null,
) {
    fun toDraft(): WidgetRecommendationDraft = WidgetRecommendationDraft(
        id = id,
        question = question,
        emotion = emotion,
        icon = icon,
        actionTitle = actionTitle,
        reason = reason,
        shouldNotify = shouldNotify,
        entryChannel = entryChannel,
        generatedAt = generatedAt.toDouble(),
        plan = plan?.map { it.toDraft() },
    )
}

/**
 * An unchecked recommendation from the server, storage or another screen;
 * [WidgetRecommendations.normalizeWidgetRecommendation] cleans it.
 */
data class WidgetRecommendationDraft(
    val id: String? = null,
    val question: String? = null,
    val emotion: String? = null,
    val icon: String? = null,
    val actionTitle: String? = null,
    val reason: String? = null,
    val shouldNotify: Boolean? = null,
    val entryChannel: String? = null,
    val generatedAt: Double? = null,
    val plan: List<WidgetRecommendationDraft>? = null,
)

/** Supported widget layout sizes. */
enum class WidgetSizeMode(val id: String) { SMALL("small"), MEDIUM("medium"), LARGE("large") }

data class NotificationReactionSpec(
    val action: String,
    val label: String,
    val opensApp: Boolean,
    val requestCodeOffset: Int,
)

data class EmotionOption(val id: String, val label: String)

data class LlmFeedbackItemWire(
    val channel: String,
    val outcome: String,
    val weight: String,
    val item: String,
    val note: String,
)

data class LlmFeedbackDigestWire(val summary: String, val recent: List<LlmFeedbackItemWire>)

data class RecommendationSignals(
    val candidate: String,
    val category: String,
    val weatherCondition: String,
    val temperatureC: Double?,
    val feedback: LlmFeedbackDigestWire? = null,
)

data class RecommendationPreset(
    val id: String,
    val label: String,
    val recommendation: WidgetRecommendation,
    val signals: RecommendationSignals,
)

data class WidgetBindingPayload(
    val recommendationId: String,
    val sizeMode: WidgetSizeMode,
    val question: String,
    val emotion: String,
    val icon: String,
    val actionTitle: String,
    val reason: String,
    val generatedAt: Long,
)

data class NotificationSpec(
    val notificationId: Int,
    val recommendationId: String,
    val title: String,
    val text: String,
    val question: String,
    val emotion: String,
    val icon: String,
    val actionTitle: String,
    val reason: String,
    val generatedAt: Long,
    val expiresAt: Long,
    val reactions: List<NotificationReactionSpec>,
)

data class PreparedRecommendationSlot(
    val slotIndex: Int,
    val scheduledAt: Long,
    val expiresAt: Long,
    val deliveredNotification: Boolean,
    val recommendation: WidgetRecommendation,
)

data class PreparedRecommendationQueue(
    val version: Int,
    val preparedAt: Long,
    val intervalMs: Long,
    val slots: List<PreparedRecommendationSlot>,
)

data class AutomaticNotificationPolicy(val allowed: Boolean, val suggestionWindows: List<String>)

data class ChannelFeedbackEntry(
    val id: String,
    val recommendationId: String,
    val question: String,
    val actionTitle: String,
    val category: String,
    val channel: String,
    val action: String,
    val outcome: String,
    val weight: String,
    val note: String,
    val occurredAt: Long,
    val syncedToStore: Boolean,
    val reason: String? = null,
)

data class ActiveNotificationRecord(
    val notificationId: Int,
    val recommendationId: String,
    val question: String,
    val actionTitle: String,
    val category: String,
    val publishedAt: Long,
    val expiresAt: Long,
    val resolved: Boolean,
    val resolvedAction: String,
    val reason: String? = null,
)

data class WidgetImpressionRecord(
    val recommendationId: String,
    val question: String,
    val actionTitle: String,
    val category: String,
    val createdAt: Long,
    val expiresAt: Long,
    val seenCount: Int,
    val firstSeenAt: Long,
    val lastSeenAt: Long,
    val interacted: Boolean,
    val resolvedIgnore: Boolean,
    val reason: String? = null,
)

data class AutoNotificationRecord(val recommendationId: String, val question: String, val sentAt: Long)

/** A feedback item of the suggestion store. */
data class StoreFeedbackItem(
    val id: String,
    val recommendationId: String,
    val action: String,
    val occurredAt: Long,
    val text: String,
)

/** A candidate looked up by id to label feedback. */
data class CandidateLookup(val id: String, val question: String, val actionTitle: String = "")

/** How a reaction counts for the agent: channel, outcome, weight and a short note. */
data class ChannelFeedbackDescriptor(val channel: String, val outcome: String, val weight: String, val note: String)

/** Fields of an intent that opens a recommendation. */
data class IncomingRecommendationFields(
    val numaRoute: String? = null,
    val recommendationId: String? = null,
    val question: String? = null,
    val emotion: String? = null,
    val icon: String? = null,
    val actionTitle: String? = null,
    val reason: String? = null,
    val entryChannel: String? = null,
    val generatedAt: Double? = null,
)

/** A suggestion-feed candidate turned into a prepared slot. */
data class FeedCandidate(
    val id: String,
    val question: String,
    val actionTitle: String,
    val reason: String? = null,
    val icon: String? = null,
    val createdAt: Long? = null,
    val expiresAt: Long? = null,
)

/**
 * Widget and notification recommendations: text cleanup, local fallback, prepared queue, automatic notification
 * pacing and feedback digest. Local hours use the injected [ZoneId]. Kotlin implementation of
 * `packages/core/src/recommendation/WidgetRecommendation.ts`.
 */
@Suppress("TooManyFunctions")
object WidgetRecommendations {
    val NUMA_EMOTIONS: List<String> = listOf("neutral", "cold", "happy", "calm", "curious", "sleepy", "warm")
    val RECOMMENDATION_ICONS: List<String> =
        listOf("coffee", "water", "walk", "rest", "food", "coat", "study", "work", "breathe", "general")

    const val RECOMMENDATION_NOTIFICATION_ID: Int = 202604
    const val RECOMMENDATION_VALIDITY_MS: Long = 7_200_000
    const val WIDGET_MILD_IGNORE_MIN_AGE_MS: Long = 900_000
    const val AUTO_NOTIFICATION_COOLDOWN_MS: Long = 3_600_000
    const val AUTO_NOTIFICATION_MAX_PER_DAY: Int = 3
    const val AUTO_NOTIFICATION_REPEAT_QUESTION_MS: Long = 43_200_000
    const val PREPARED_BATCH_SLOT_INTERVAL_MS: Long = 3_600_000
    const val PREPARED_BATCH_SIZE: Int = 3

    val NOTIFICATION_REACTION_BUTTONS: List<NotificationReactionSpec> = listOf(
        NotificationReactionSpec("approved_notification", "✓", false, 1),
        NotificationReactionSpec("rejected_notification", "X", false, 2),
        NotificationReactionSpec("curious_notification", "?", true, 3),
    )

    val EMOTION_OPTIONS: List<EmotionOption> = listOf(
        EmotionOption("cold", "Numa con frío"),
        EmotionOption("calm", "En calma"),
        EmotionOption("happy", "Alegre"),
        EmotionOption("curious", "Curiosa"),
        EmotionOption("sleepy", "Con sueño"),
        EmotionOption("warm", "Abrigada"),
        EmotionOption("neutral", "Serena"),
    )

    val CHANNEL_FEEDBACK_ACTIONS: List<String> = listOf(
        "approved_notification",
        "rejected_notification",
        "curious_notification",
        "opened_notification",
        "ignored_notification",
        "opened_widget",
        "ignored_widget",
    )

    val PRESET_RECOMMENDATIONS: List<RecommendationPreset> = listOf(
        RecommendationPreset(
            "cold-coffee",
            "Con frío · Café",
            WidgetRecommendation(
                question = "¿Vamos por un café?",
                emotion = "cold",
                icon = "coffee",
                actionTitle = "Ir por un café",
                reason = "Hace frío ahora y una bebida caliente puede reconfortarte.",
                shouldNotify = true,
                generatedAt = 0,
            ),
            RecommendationSignals("Ir por un café caliente", "coffee", "frío", 8.0),
        ),
        RecommendationPreset(
            "calm-water",
            "En calma · Agua",
            WidgetRecommendation(
                question = "¿Tomamos un vaso de agua?",
                emotion = "calm",
                icon = "water",
                actionTitle = "Tomar agua",
                reason = "Un momento tranquilo para hidratarte sin interrumpir tu ritmo.",
                shouldNotify = false,
                generatedAt = 0,
            ),
            RecommendationSignals("Hidratarse con un vaso de agua", "water", "templado", 21.0),
        ),
        RecommendationPreset(
            "happy-walk",
            "Alegre · Paseo",
            WidgetRecommendation(
                question = "¿Damos unos pasos?",
                emotion = "happy",
                icon = "walk",
                actionTitle = "Dar una caminata breve",
                reason = "El clima acompaña para estirar las piernas unos minutos.",
                shouldNotify = false,
                generatedAt = 0,
            ),
            RecommendationSignals("Estirar las piernas un momento", "walk", "despejado", 22.0),
        ),
        RecommendationPreset(
            "curious-study",
            "Curiosa · Tarea",
            WidgetRecommendation(
                question = "¿Avanzamos un pendiente?",
                emotion = "curious",
                icon = "study",
                actionTitle = "Avanzar un pendiente",
                reason = "Un paso corto en tus pendientes puede darte claridad hoy.",
                shouldNotify = true,
                generatedAt = 0,
            ),
            RecommendationSignals("Revisar el siguiente pendiente", "study", "", null),
        ),
        RecommendationPreset(
            "sleepy-rest",
            "Sueño · Pausa",
            WidgetRecommendation(
                question = "¿Hacemos una pausa breve?",
                emotion = "sleepy",
                icon = "rest",
                actionTitle = "Hacer una pausa breve",
                reason = "Ya es tarde; bajar el ritmo unos minutos te ayudará a descansar.",
                shouldNotify = false,
                generatedAt = 0,
            ),
            RecommendationSignals("Descansar unos minutos", "rest", "noche fresca", 14.0),
        ),
    )

    private val ENTRY_CHANNELS = listOf("widget", "notification_body", "notification_curious", "app")
    private val EXECUTION_CLAIM = JsRegex.compile(
        "\\b(?:programad[oa]s?|guardad[oa]s?|agendad[oa]s?|ya quedó|ya está listo)\\b",
        ignoreCase = true,
    )
    private val QUESTION_EDGES = JsRegex.compile("^[«\"'¿¡\\s]+|[»\"'?!.\\s]+$")
    private val COLD_WEATHER = JsRegex.compile("fr[ií]o|helad|invierno", ignoreCase = true)
    private val COLD_WORDS = JsRegex.compile("fr[ií]o|helad|abriga|caliente")
    private val REST_WORDS = JsRegex.compile("descans|pausa|dormir|noche|sueño")
    private val QUOTED = JsRegex.compile("«([^»]+)»")

    private const val DEFAULT_ACTION = "Revisar sugerencia de Numa"
    private const val DEFAULT_REASON = "Sugerencia pensada para este momento según tu contexto y preferencias."
    private const val HOUR_MS = 3_600_000L
    private const val CLOCK_SKEW_MS = 60_000L
    private const val REJECTION_MEMORY_MS = 43_200_000L
    private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
    private const val FNV_OFFSET = 2166136261L
    private const val FNV_PRIME = 16777619
    private const val MAX_PLAN = 3

    fun isChannelFeedbackAction(value: String?): Boolean = value in CHANNEL_FEEDBACK_ACTIONS

    fun isValidEmotion(value: String?): Boolean = value in NUMA_EMOTIONS

    fun normalizeEmotion(value: String?): String {
        val clean = value?.let { JsText.toLowerCase(JsText.trim(it)) }
        return if (clean != null && isValidEmotion(clean)) clean else "neutral"
    }

    fun emotionLabel(emotion: String): String = EMOTION_OPTIONS.find { it.id == emotion }?.label ?: "Serena"

    fun isValidIcon(value: String?): Boolean = value in RECOMMENDATION_ICONS

    fun normalizeIcon(value: String?): String {
        val clean = value?.let { JsText.toLowerCase(JsText.trim(it)) }
        return if (clean != null && isValidIcon(clean)) clean else "general"
    }

    /** «¿Question?» with 3 to 46 characters inside, or "" when it does not fit or claims something was done. */
    fun formatWidgetQuestion(raw: String?): String {
        if (raw == null) return ""
        val core = JsText.trim(QUESTION_EDGES.replace(JsText.trim(JsRegex.collapseWhitespace(raw)), ""))
        if (core.length < 3 || core.length > 46 || EXECUTION_CLAIM.containsMatchIn(core)) return ""
        return "¿" + JsText.toUpperCase(core.substring(0, 1)) + core.substring(1) + "?"
    }

    fun deriveActionTitle(question: String?, fallback: String? = DEFAULT_ACTION): String {
        val cleanFallback = fallback?.let { JsText.trim(it).take(80) }.orEmpty()
        if (cleanFallback.isNotEmpty() && !EXECUTION_CLAIM.containsMatchIn(cleanFallback)) return cleanFallback
        val cleanQuestion = question?.let { JsText.trim(QUESTION_EDGES.replace(it, "")).take(80) }.orEmpty()
        return cleanQuestion.ifEmpty { DEFAULT_ACTION }
    }

    fun normalizeRecommendationReason(raw: String?, fallback: String? = ""): String {
        val clean = raw?.let { JsText.trim(JsRegex.collapseWhitespace(it)).take(240) }.orEmpty()
        if (clean.isNotEmpty() && !EXECUTION_CLAIM.containsMatchIn(clean)) return clean
        val cleanFallback = fallback?.let { JsText.trim(JsRegex.collapseWhitespace(it)).take(240) }.orEmpty()
        if (cleanFallback.isNotEmpty() && !EXECUTION_CLAIM.containsMatchIn(cleanFallback)) return cleanFallback
        return DEFAULT_REASON
    }

    /** «received-<FNV-1a of the text>-<time>», with [now] when [generatedAt] is missing or in the future. */
    fun recommendationIdFor(question: String, actionTitle: String, generatedAt: Long?, now: Long): String {
        val at = if (generatedAt != null && generatedAt in 1..MAX_SAFE_INTEGER && generatedAt <= now + CLOCK_SKEW_MS) {
            generatedAt
        } else {
            now
        }
        var hash = FNV_OFFSET.toInt()
        for (c in question.take(160) + actionTitle.take(120)) hash = (hash xor c.code) * FNV_PRIME
        return "received-" + (hash.toLong() and 0xFFFF_FFFFL) + "-" + at
    }

    fun defaultWidgetRecommendation(now: Long): WidgetRecommendation {
        val question = "¿Vamos por un café?"
        val actionTitle = "Ir por un café"
        return WidgetRecommendation(
            id = recommendationIdFor(question, actionTitle, now, now),
            question = question,
            emotion = "cold",
            icon = "coffee",
            actionTitle = actionTitle,
            reason = "Una pausa breve para recargar energía a tu ritmo.",
            shouldNotify = false,
            generatedAt = now,
        )
    }

    fun validWidgetRecommendation(value: WidgetRecommendation?): Boolean {
        if (value == null) return false
        val reason = value.reason
        return isValidEmotion(value.emotion) &&
            isValidIcon(value.icon) &&
            formatWidgetQuestion(value.question).length >= 5 &&
            JsText.trim(value.actionTitle).isNotEmpty() &&
            value.actionTitle.length <= 80 &&
            !EXECUTION_CLAIM.containsMatchIn(value.actionTitle) &&
            (reason == null || (reason.length <= 240 && !EXECUTION_CLAIM.containsMatchIn(reason)))
    }

    fun normalizeEntryChannel(raw: String?): String? = raw?.takeIf { it in ENTRY_CHANNELS }

    /** A clean recommendation, or the default one when the question is missing; up to three plan items. */
    fun normalizeWidgetRecommendation(
        value: WidgetRecommendationDraft?,
        now: Long,
        includePlan: Boolean = true,
    ): WidgetRecommendation {
        if (value == null) return defaultWidgetRecommendation(now)
        val question = formatWidgetQuestion(value.question)
        if (question.isEmpty()) return defaultWidgetRecommendation(now)
        val actionTitle = deriveActionTitle(question, value.actionTitle.orEmpty())
        val generatedAt = value.generatedAt?.takeIf { it.isFinite() && it > 0 }?.toLong() ?: now
        val trimmedId = value.id?.let(JsText::trim)
        val id = if (trimmedId != null && trimmedId.length in 1..120) {
            trimmedId
        } else {
            recommendationIdFor(question, actionTitle, generatedAt, maxOf(now, generatedAt))
        }
        val plan = mutableListOf<WidgetRecommendation>()
        if (includePlan) {
            for ((i, item) in value.plan.orEmpty().withIndex()) {
                if (plan.size >= MAX_PLAN) break
                if (formatWidgetQuestion(item.question).isEmpty()) continue
                plan += normalizeWidgetRecommendation(item, generatedAt + i * HOUR_MS, false)
            }
        }
        return WidgetRecommendation(
            id = id,
            question = question,
            emotion = normalizeEmotion(value.emotion.orEmpty()),
            icon = normalizeIcon(value.icon.orEmpty()),
            actionTitle = actionTitle,
            reason = normalizeRecommendationReason(value.reason),
            shouldNotify = value.shouldNotify == true,
            entryChannel = normalizeEntryChannel(value.entryChannel),
            generatedAt = generatedAt,
            plan = plan.ifEmpty { null },
        )
    }

    /** The local idea when the server has none: weather signals first, then the hour and the chosen topics. */
    @Suppress("CyclomaticComplexMethod", "LongMethod")
    fun localFallbackRecommendation(
        now: Long,
        zone: ZoneId,
        reminderTopics: List<String> = emptyList(),
        signals: RecommendationSignals? = null,
        avoidCategories: List<String> = emptyList(),
    ): WidgetRecommendation {
        fun make(
            question: String,
            emotion: String,
            icon: String,
            actionTitle: String,
            reason: String,
            notify: Boolean = false,
        ) = WidgetRecommendation(
                id = recommendationIdFor(question, actionTitle, now, now),
                question = question,
                emotion = emotion,
                icon = icon,
                actionTitle = actionTitle,
                reason = reason,
                shouldNotify = notify,
                generatedAt = now,
            )

        fun avoided(category: String) = category in avoidCategories

        if (signals != null) {
            val temperature = signals.temperatureC
            val isCold = (temperature != null && temperature <= 12) ||
                COLD_WEATHER.containsMatchIn(signals.weatherCondition)
            if ((isCold || signals.category == "coffee") && !avoided("coffee")) {
                val question = formatWidgetQuestion(signals.candidate).ifEmpty { "¿Vamos por un café?" }
                return make(
                    question,
                    "cold",
                    "coffee",
                    deriveActionTitle("¿Vamos por un café?", signals.candidate.ifEmpty { "Ir por un café" }),
                    "Hace frío en este momento; una bebida caliente puede venirte bien.",
                    isCold,
                )
            }
            if (signals.category.isNotEmpty() && isValidIcon(signals.category) && signals.candidate.isNotEmpty() &&
                !avoided(signals.category)
            ) {
                val icon = normalizeIcon(signals.category)
                val emotion = when (icon) {
                    "rest" -> "sleepy"
                    "water", "breathe" -> "calm"
                    else -> "happy"
                }
                val question = formatWidgetQuestion(signals.candidate).ifEmpty { "¿Damos el siguiente paso?" }
                return make(
                    question,
                    emotion,
                    icon,
                    deriveActionTitle(question, signals.candidate),
                    "Idea preparada con tu contexto local disponible.",
                )
            }
        }
        val hour = hourOf(now, zone)
        return when {
            hour in 6..10 && !avoided("coffee") -> make(
                "¿Vamos por un café?", "cold", "coffee", "Ir por un café",
                "Una idea matutina local para empezar el día a tu ritmo.",
            )
            (hour >= 21 || hour < 6) && !avoided("rest") -> make(
                "¿Hacemos una pausa breve?", "sleepy", "rest", "Hacer una pausa breve",
                "Por la hora local, bajar el ritmo puede ayudarte a cerrar el día.",
            )
            ("health" in reminderTopics || "selfcare" in reminderTopics) && !avoided("water") -> make(
                "¿Tomamos un vaso de agua?", "calm", "water", "Tomar un vaso de agua",
                "Elegiste bienestar en tu perfil; hidratarte es un paso ligero.",
            )
            "study" in reminderTopics && !avoided("study") -> make(
                "¿Avanzamos un pendiente?", "curious", "study", "Avanzar un pendiente",
                "Elegiste estudio en tu perfil; un paso corto mantiene el ritmo.",
            )
            "work" in reminderTopics && !avoided("work") -> make(
                "¿Revisamos tus pendientes?", "curious", "work", "Revisar pendientes",
                "Elegiste trabajo en tu perfil; revisar un pendiente aclara tu tarde.",
            )
            !avoided("walk") -> make(
                "¿Damos unos pasos?", "happy", "walk", "Dar una caminata breve",
                "Estirar las piernas unos minutos despeja la mente sin prisa.",
            )
            else -> make(
                "¿Respiramos un momento?", "calm", "breathe", "Tomar un respiro breve",
                "Un respiro tranquilo sin interrumpir lo que estás haciendo.",
            )
        }
    }

    fun buildWidgetBindingPayload(
        recommendation: WidgetRecommendation,
        sizeMode: WidgetSizeMode,
        now: Long,
    ): WidgetBindingPayload {
        val clean = clean(recommendation, now)
        return WidgetBindingPayload(
            recommendationId = clean.id
                ?: recommendationIdFor(clean.question, clean.actionTitle, clean.generatedAt, clean.generatedAt),
            sizeMode = sizeMode,
            question = clean.question,
            emotion = clean.emotion,
            icon = clean.icon,
            actionTitle = clean.actionTitle,
            reason = clean.reason.orEmpty().ifEmpty { "Sugerencia pensada para este momento." },
            generatedAt = clean.generatedAt,
        )
    }

    fun buildRecommendationNotificationSpec(recommendation: WidgetRecommendation, now: Long): NotificationSpec {
        val clean = clean(recommendation, now)
        return NotificationSpec(
            notificationId = RECOMMENDATION_NOTIFICATION_ID,
            recommendationId = clean.id
                ?: recommendationIdFor(
                    clean.question, clean.actionTitle, clean.generatedAt, maxOf(now, clean.generatedAt),
                ),
            title = clean.question,
            text = clean.actionTitle,
            question = clean.question,
            emotion = clean.emotion,
            icon = clean.icon,
            actionTitle = clean.actionTitle,
            reason = clean.reason.orEmpty().ifEmpty { "Sugerencia recibida desde un aviso de Numa." },
            generatedAt = clean.generatedAt,
            expiresAt = maxOf(now + CLOCK_SKEW_MS, clean.generatedAt + RECOMMENDATION_VALIDITY_MS),
            reactions = NOTIFICATION_REACTION_BUTTONS,
        )
    }

    /** The recommendation an intent opens, or null when the route is not «recommendation». */
    fun parseIncomingRecommendation(fields: IncomingRecommendationFields?, now: Long): WidgetRecommendation? {
        if (fields == null || fields.numaRoute != "recommendation") return null
        val question = formatWidgetQuestion(fields.question.orEmpty())
        if (question.isEmpty()) return defaultWidgetRecommendation(now)
        val actionTitle = deriveActionTitle(question, fields.actionTitle.orEmpty())
        val generatedAt = fields.generatedAt?.takeIf { it.isFinite() && it > 0 }?.toLong() ?: now
        val trimmedId = fields.recommendationId?.let(JsText::trim)
        return WidgetRecommendation(
            id = if (trimmedId != null && trimmedId.length in 1..120) {
                trimmedId
            } else {
                recommendationIdFor(question, actionTitle, generatedAt, maxOf(now, generatedAt))
            },
            question = question,
            emotion = normalizeEmotion(fields.emotion ?: "cold"),
            icon = normalizeIcon(fields.icon ?: "coffee"),
            actionTitle = actionTitle,
            reason = normalizeRecommendationReason(
                fields.reason,
                "Sugerencia abierta desde un widget o aviso de Numa.",
            ),
            shouldNotify = false,
            entryChannel = normalizeEntryChannel(fields.entryChannel),
            generatedAt = generatedAt,
        )
    }

    fun channelFeedbackActionForEntry(entryChannel: String?): String? = when (entryChannel) {
        "notification_curious" -> "curious_notification"
        "notification_body" -> "opened_notification"
        "widget" -> "opened_widget"
        else -> null
    }

    fun describeChannelFeedback(action: String): ChannelFeedbackDescriptor = when (action) {
        "approved_notification" -> ChannelFeedbackDescriptor(
            "notification", "approved", "strong_positive", "✓ Aprobó aviso: la realizará; avisos así aportan valor",
        )
        "rejected_notification" -> ChannelFeedbackDescriptor(
            "notification", "rejected", "strong_negative", "✕ Rechazó aviso: evitar tema/horario y no notificar igual",
        )
        "curious_notification" -> ChannelFeedbackDescriptor(
            "notification", "curious", "positive_interest", "? Quiso saber más del aviso: tema que despierta interés",
        )
        "opened_notification" -> ChannelFeedbackDescriptor(
            "notification", "opened", "positive_interest", "Abrió el aviso: la sugerencia captó su interés",
        )
        "ignored_notification" -> ChannelFeedbackDescriptor(
            "notification", "ignored", "moderate_negative", "Ignoró aviso: moderar interrupciones aquí sin vetar tema",
        )
        "opened_widget" -> ChannelFeedbackDescriptor(
            "widget", "opened", "positive_interest", "Abrió widget: sugerencia atractiva en vistazo rápido",
        )
        else -> ChannelFeedbackDescriptor(
            "widget", "ignored", "mild_negative", "Vio widget sin abrir (leve): variar idea sin penalizar tema",
        )
    }

    @Suppress("LongParameterList")
    fun buildChannelFeedbackEntry(
        action: String,
        recommendationId: String,
        question: String,
        actionTitle: String,
        category: String,
        occurredAt: Long,
        reason: String = "",
    ): ChannelFeedbackEntry {
        val cleanQuestion = formatWidgetQuestion(question).ifEmpty { JsText.trim(question).take(60) }
            .ifEmpty { "¿Sugerencia de Numa?" }
        val cleanTitle = deriveActionTitle(cleanQuestion, actionTitle)
        val meta = describeChannelFeedback(action)
        val cleanRecId = JsText.trim(recommendationId).take(120)
            .ifEmpty { recommendationIdFor(cleanQuestion, cleanTitle, occurredAt, occurredAt) }
        return ChannelFeedbackEntry(
            id = "cf-" + action + "-" + cleanRecId.take(64),
            recommendationId = cleanRecId,
            question = cleanQuestion,
            actionTitle = cleanTitle,
            category = normalizeIcon(category),
            channel = meta.channel,
            action = action,
            outcome = meta.outcome,
            weight = meta.weight,
            note = (meta.note + " («" + cleanQuestion.take(34) + "»)").take(118),
            occurredAt = occurredAt,
            syncedToStore = false,
            reason = if (JsText.trim(reason).isNotEmpty()) normalizeRecommendationReason(reason) else null,
        )
    }

    private fun describeAppStoreAction(action: String, text: String): ChannelFeedbackDescriptor = when (action) {
        "completed" -> ChannelFeedbackDescriptor(
            "app", "completed", "strong_positive", "Confirmó en la app que realizó la sugerencia",
        )
        "accepted" -> ChannelFeedbackDescriptor(
            "app", "approved", "strong_positive", "Marcó «Me interesa» en el detalle de la sugerencia",
        )
        "dismissed" -> ChannelFeedbackDescriptor(
            "app", "rejected", "strong_negative", "Descartó la sugerencia en la app; evitar repetirla pronto",
        )
        "snoozed" -> ChannelFeedbackDescriptor(
            "app", "snoozed", "positive_interest", "Aplazó la idea para otro momento: interesa pero no ahora",
        )
        "corrected" -> ChannelFeedbackDescriptor(
            "app",
            "corrected",
            "positive_interest",
            ("Ajustó la idea a: " + JsText.trim(text).take(42).ifEmpty { "otra versión" }).take(96),
        )
        else -> ChannelFeedbackDescriptor(
            "app", "opened", "positive_interest", "Interactuó con la sugerencia en la app",
        )
    }

    private class UnifiedFeedback(val occurredAt: Long, val wire: LlmFeedbackItemWire)

    /** The eight most recent reactions and a count of the last twenty, for the agent; null without reactions. */
    @Suppress("CyclomaticComplexMethod", "LongMethod")
    fun buildLlmFeedbackDigest(
        channelEntries: List<ChannelFeedbackEntry>,
        storeItems: List<StoreFeedbackItem> = emptyList(),
        candidates: List<CandidateLookup> = emptyList(),
    ): LlmFeedbackDigestWire? {
        val unified = mutableListOf<UnifiedFeedback>()
        val seen = HashSet<String>()
        for (entry in channelEntries) {
            if (entry.id.isEmpty() || !seen.add(entry.id)) continue
            val item = entry.question.ifEmpty { entry.actionTitle }.ifEmpty { entry.category }.take(60)
            val note = describeChannelFeedback(entry.action).note.take(96)
            val wire = LlmFeedbackItemWire(entry.channel, entry.outcome, entry.weight, item, note)
            unified += UnifiedFeedback(entry.occurredAt, wire)
        }
        for (item in storeItems) {
            if (item.id.isEmpty() || !seen.add(item.id)) continue
            val found = candidates.find { it.id == item.recommendationId }
            val (meta, label) = if (isChannelFeedbackAction(item.action)) {
                describeChannelFeedback(item.action) to
                    (found?.question ?: QUOTED.find(item.text)?.groupValues?.get(1) ?: item.recommendationId)
            } else {
                describeAppStoreAction(item.action, item.text) to
                    (found?.question ?: JsText.trim(item.text).ifEmpty { "Sugerencia previa" })
            }
            unified += UnifiedFeedback(
                item.occurredAt,
                LlmFeedbackItemWire(meta.channel, meta.outcome, meta.weight, label.take(60), meta.note.take(96)),
            )
        }
        if (unified.isEmpty()) return null

        val sorted = unified.sortedByDescending { it.occurredAt }
        var notifPos = 0
        var notifRej = 0
        var notifIgn = 0
        var widgetOpen = 0
        var widgetIgn = 0
        var appPos = 0
        for (w in sorted.take(20).map { it.wire }) {
            when (w.channel) {
                "notification" -> when (w.outcome) {
                    "approved", "curious", "opened" -> notifPos++
                    "rejected" -> notifRej++
                    "ignored" -> notifIgn++
                }
                "widget" -> when (w.outcome) {
                    "opened" -> widgetOpen++
                    "ignored" -> widgetIgn++
                }
                else -> if (w.weight == "strong_positive" || w.weight == "positive_interest") appPos++
            }
        }
        val summary = (
            "notif: $notifPos+ / $notifRej✕ / $notifIgn ign | widget: $widgetOpen abr / $widgetIgn ign(leve)" +
                (if (appPos > 0) " | app: $appPos+" else "")
            ).take(180)
        return LlmFeedbackDigestWire(summary, sorted.take(8).map { it.wire })
    }

    /** Categories of notifications rejected in the last twelve hours, in order of first appearance. */
    fun recentRejectedCategories(channelEntries: List<ChannelFeedbackEntry>, now: Long): List<String> {
        val cutoff = now - REJECTION_MEMORY_MS
        return channelEntries
            .filter { it.action == "rejected_notification" && it.occurredAt >= cutoff && it.category.isNotEmpty() }
            .map { it.category }
            .distinct()
    }

    fun isWithinSuggestionWindows(windows: List<String>, now: Long, zone: ZoneId): Boolean {
        if ("open" in windows) return false
        val hour = hourOf(now, zone)
        return OnboardingProfile.SUGGESTION_WINDOWS.any {
            it.id in windows && hour >= it.startHour && hour < it.endHour
        }
    }

    /**
     * At most one automatic notification per window and three a day, an hour apart, without repeating a question
     * for twelve hours.
     */
    fun shouldDeliverAutoNotification(
        recommendation: WidgetRecommendation,
        suggestionWindows: List<String>,
        permissionGranted: Boolean,
        history: List<AutoNotificationRecord>,
        now: Long,
        zone: ZoneId,
    ): Boolean {
        if (recommendation.shouldNotify != true || !permissionGranted) return false
        if (!isWithinSuggestionWindows(suggestionWindows, now, zone)) return false
        var sentToday = 0
        for (item in history) {
            if (now - item.sentAt < AUTO_NOTIFICATION_COOLDOWN_MS) return false
            if (sameLocalDay(item.sentAt, now, zone)) {
                sentToday++
                val sameWindow = OnboardingProfile.SUGGESTION_WINDOWS.any {
                    isWithinSuggestionWindows(listOf(it.id), item.sentAt, zone) &&
                        isWithinSuggestionWindows(listOf(it.id), now, zone)
                }
                if (sameWindow) return false
            }
            val repeated = item.question == recommendation.question
            if (repeated && now - item.sentAt < AUTO_NOTIFICATION_REPEAT_QUESTION_MS) return false
        }
        return sentToday < AUTO_NOTIFICATION_MAX_PER_DAY
    }

    /**
     * The next moment, today and inside a chosen window, when the slot's notification may go out. Only the
     * delivery attempt moves; the content's deadline is never renewed and never crosses into tomorrow.
     */
    @Suppress("LongParameterList")
    fun nextAutoNotificationAt(
        queue: PreparedRecommendationQueue,
        slot: PreparedRecommendationSlot,
        windows: List<String>,
        history: List<AutoNotificationRecord>,
        now: Long,
        zone: ZoneId,
    ): Long? {
        if (!sameLocalDay(queue.preparedAt, now, zone) || slot.deliveredNotification ||
            slot.recommendation.shouldNotify != true || slot.expiresAt <= now || "open" in windows
        ) {
            return null
        }
        val day = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        for (window in OnboardingProfile.SUGGESTION_WINDOWS) {
            if (window.id !in windows) continue
            val start = localHour(day, window.startHour, zone)
            val end = localHour(day, window.endHour, zone)
            var at = maxOf(now, slot.scheduledAt, start)
            for (item in history) {
                at = maxOf(at, item.sentAt + AUTO_NOTIFICATION_COOLDOWN_MS)
                if (item.question == slot.recommendation.question) {
                    at = maxOf(at, item.sentAt + AUTO_NOTIFICATION_REPEAT_QUESTION_MS)
                }
            }
            if (at < minOf(end, slot.expiresAt) && sameLocalDay(queue.preparedAt, at, zone) &&
                shouldDeliverAutoNotification(slot.recommendation, windows, true, history, at, zone)
            ) {
                return at
            }
        }
        return null
    }

    fun mapAgentIconToWidgetIcon(agentIcon: String?): String =
        when (agentIcon?.let { JsText.toLowerCase(JsText.trim(it)) }) {
            "coffee" -> "coffee"
            "water" -> "water"
            "walk", "park", "garden", "outdoor", "exercise", "yoga", "city", "photo" -> "walk"
            "rest", "home" -> "rest"
            "food", "market" -> "food"
            "coat", "indoor", "shopping" -> "coat"
            "study", "book", "library", "museum", "art" -> "study"
            "work", "task", "plan", "idea" -> "work"
            "breathe" -> "breathe"
            else -> "general"
        }

    fun inferWidgetEmotion(icon: String, question: String = "", reason: String = ""): String {
        val combined = JsText.toLowerCase("$question $reason")
        return when {
            COLD_WORDS.containsMatchIn(combined) -> "cold"
            REST_WORDS.containsMatchIn(combined) || icon == "rest" -> "sleepy"
            icon == "water" || icon == "breathe" -> "calm"
            icon == "walk" || icon == "food" -> "happy"
            icon == "study" || icon == "work" -> "curious"
            icon == "coat" -> "warm"
            icon == "coffee" -> "cold"
            else -> "neutral"
        }
    }

    /** Three slots an [intervalMs] apart: the primary's plan, completed with local ideas of unused categories. */
    @Suppress("LongParameterList")
    fun buildPreparedRecommendationBatch(
        primary: WidgetRecommendation,
        now: Long,
        zone: ZoneId,
        reminderTopics: List<String> = emptyList(),
        avoidCategories: List<String> = emptyList(),
        intervalMs: Long = PREPARED_BATCH_SLOT_INTERVAL_MS,
    ): PreparedRecommendationQueue {
        val interval = safeInterval(intervalMs)
        val rawItems = mutableListOf<WidgetRecommendation>()
        for ((i, item) in primary.plan.orEmpty().withIndex()) {
            if (rawItems.size >= PREPARED_BATCH_SIZE) break
            rawItems += normalizeWidgetRecommendation(item.toDraft(), now + i * interval, false)
        }
        if (rawItems.isEmpty()) {
            val cleanPrimary = normalizeWidgetRecommendation(primary.toDraft(), now)
            rawItems += normalizeWidgetRecommendation(cleanPrimary.toDraft(), now, false)
        }

        val usedIcons = avoidCategories.toMutableList()
        rawItems.forEach { if (it.icon !in usedIcons) usedIcons += it.icon }
        while (rawItems.size < PREPARED_BATCH_SIZE) {
            val slotAt = now + rawItems.size * interval
            val fallback = localFallbackRecommendation(slotAt, zone, reminderTopics, null, usedIcons.toList())
            rawItems += fallback
            if (fallback.icon !in usedIcons) usedIcons += fallback.icon
        }

        val slots = rawItems.take(PREPARED_BATCH_SIZE).mapIndexed { i, raw ->
            val scheduledAt = now + i * interval
            val draft = WidgetRecommendationDraft(
                id = raw.id,
                question = raw.question,
                emotion = raw.emotion,
                icon = raw.icon,
                actionTitle = raw.actionTitle,
                reason = raw.reason,
                shouldNotify = raw.shouldNotify ?: true,
                generatedAt = scheduledAt.toDouble(),
            )
            PreparedRecommendationSlot(
                slotIndex = i,
                scheduledAt = scheduledAt,
                expiresAt = scheduledAt + maxOf(interval, RECOMMENDATION_VALIDITY_MS),
                deliveredNotification = false,
                recommendation = normalizeWidgetRecommendation(draft, scheduledAt, false),
            )
        }
        return PreparedRecommendationQueue(version = 1, preparedAt = now, intervalMs = interval, slots = slots)
    }

    /** The prepared queue from suggestion-feed candidates; a slot never outlives its candidate. */
    @Suppress("LongParameterList")
    fun buildPreparedBatchFromFeedCandidates(
        candidates: List<FeedCandidate>,
        now: Long,
        zone: ZoneId,
        reminderTopics: List<String> = emptyList(),
        avoidCategories: List<String> = emptyList(),
        intervalMs: Long = PREPARED_BATCH_SLOT_INTERVAL_MS,
    ): PreparedRecommendationQueue {
        val interval = safeInterval(intervalMs)
        val drafts = mutableListOf<WidgetRecommendationDraft>()
        for (candidate in candidates) {
            if (drafts.size >= PREPARED_BATCH_SIZE) break
            val question = formatWidgetQuestion(candidate.question)
                .ifEmpty { formatWidgetQuestion(candidate.question.take(42)) }
            if (question.isEmpty()) continue
            val icon = mapAgentIconToWidgetIcon(candidate.icon)
            drafts += WidgetRecommendationDraft(
                id = candidate.id,
                question = question,
                emotion = inferWidgetEmotion(icon, question, candidate.reason.orEmpty()),
                icon = icon,
                actionTitle = deriveActionTitle(question, candidate.actionTitle),
                reason = normalizeRecommendationReason(candidate.reason),
                shouldNotify = true,
                generatedAt = (now + drafts.size * interval).toDouble(),
            )
        }
        val first = (drafts.firstOrNull() ?: defaultWidgetRecommendation(now).toDraft()).copy(plan = drafts)
        val primary = normalizeWidgetRecommendation(first, now)
        val queue = buildPreparedRecommendationBatch(primary, now, zone, reminderTopics, avoidCategories, interval)
        return queue.copy(
            slots = queue.slots.map { slot ->
                val expiresAt = candidates.find { it.id == slot.recommendation.id }?.expiresAt
                if (expiresAt != null) slot.copy(expiresAt = minOf(slot.expiresAt, expiresAt)) else slot
            },
        )
    }

    /** The last slot in force at [now]; before the first one starts, the first while it has not expired. */
    fun resolveActivePreparedSlot(queue: PreparedRecommendationQueue?, now: Long): PreparedRecommendationSlot? {
        if (queue == null || queue.slots.isEmpty()) return null
        queue.slots.lastOrNull { now >= it.scheduledAt && now < it.expiresAt }?.let { return it }
        return queue.slots.first().takeIf { now < it.expiresAt }
    }

    /** Ends the rejected slot (or the active one) and brings the next one forward to [now]. */
    fun advancePreparedQueueAfterReject(
        queue: PreparedRecommendationQueue?,
        rejectedId: String,
        now: Long,
    ): PreparedRecommendationQueue? {
        if (queue == null || queue.slots.isEmpty()) return null
        var rejected = queue.slots.indexOfFirst { it.recommendation.id == rejectedId }
        if (rejected < 0) resolveActivePreparedSlot(queue, now)?.let { rejected = it.slotIndex }
        if (rejected < 0) return queue
        return queue.copy(
            slots = queue.slots.mapIndexed { index, slot ->
                when {
                    index == rejected -> slot.copy(expiresAt = minOf(slot.expiresAt, now), deliveredNotification = true)
                    index == rejected + 1 && slot.scheduledAt > now && slot.expiresAt > now ->
                        slot.copy(scheduledAt = now)
                    else -> slot
                }
            },
        )
    }

    /** `normalizeWidgetRecommendation(rec, rec.generatedAt || Date.now())`. */
    private fun clean(recommendation: WidgetRecommendation, now: Long) =
        normalizeWidgetRecommendation(recommendation.toDraft(), recommendation.generatedAt.takeIf { it != 0L } ?: now)

    private fun safeInterval(intervalMs: Long) = if (intervalMs >= 1000) intervalMs else PREPARED_BATCH_SLOT_INTERVAL_MS

    private fun hourOf(epochMillis: Long, zone: ZoneId) = Instant.ofEpochMilli(epochMillis).atZone(zone).hour

    private fun sameLocalDay(a: Long, b: Long, zone: ZoneId) =
        Instant.ofEpochMilli(a).atZone(zone).toLocalDate() == Instant.ofEpochMilli(b).atZone(zone).toLocalDate()

    /** `date.setHours(hour, 0, 0, 0)`: a skipped local hour moves forward and a repeated one takes the first. */
    private fun localHour(day: LocalDate, hour: Int, zone: ZoneId): Long =
        day.atStartOfDay().plusHours(hour.toLong()).atZone(zone).toInstant().toEpochMilli()
}
