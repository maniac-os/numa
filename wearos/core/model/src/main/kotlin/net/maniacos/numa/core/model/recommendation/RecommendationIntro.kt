// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

import net.maniacos.numa.core.model.js.JsText

/**
 * Access to one context source: «activity», «location» or «pulse»; support «supported», «unsupported» or
 * «unknown»; decision is the last recorded choice (granted, requested, denied or later; "" when never asked).
 */
data class RecommendationAccess(
    val source: String,
    val support: String,
    val granted: Boolean,
    val activated: Boolean,
    val requested: Boolean,
    val decision: String? = null,
)

/** Destination «intro», «home», «recommendations» or «settings». */
data class RecommendationIntroMove(val scene: String, val destination: String, val completed: Boolean)

/** Scenes, re-asks and copy for the recommendations introduction. Kotlin implementation of `packages/core/src/recommendation/RecommendationIntro.ts`. */
object RecommendationIntro {
    const val RECOMMENDATION_INTRO_VERSION: Int = 1

    /**
     * Pulse is health data: its scene is the express consent, whatever the state of the system permission. The
     * summary keeps in view what the express act covers; the rest, already in the accepted privacy notice, opens
     * from the «i» as short paragraphs.
     */
    const val PULSE_CONSENT_SUMMARY: String = "Si quieres, uso tu pulso para afinar tus ideas."
    const val PULSE_CONSENT_DETAIL: String = "Tu pulso es un dato de salud y usarlo es opcional.\n" +
        "Lo leo sólo mientras usas Numa, nunca con fines médicos ni de diagnóstico.\n" +
        "Guardo las lecturas cifradas en el reloj hasta 14 días.\n" +
        "Como indicador de contexto puede enviarse al modelo de IA en Amazon Web Services, en Estados Unidos.\n" +
        "Al autorizar queda un comprobante con la fecha y la versión del aviso; " +
        "después el reloj te pedirá su permiso de datos de salud.\n" +
        "Sin tu autorización Numa funciona igual.\n" +
        "Puedes retirarla en Ajustes › Dejar de usar mi pulso: dejo de leerlo y borro las lecturas."

    fun introMove(scene: String, scenes: List<String>, back: Boolean = false, fromSettings: Boolean = false): RecommendationIntroMove {
        val index = scenes.indexOf(scene)
        if (index < 0) {
            return RecommendationIntroMove(
                scene = if (fromSettings) scenes.firstOrNull()?.takeIf { it.isNotEmpty() } ?: "opening" else "opening",
                destination = if (fromSettings && scenes.isEmpty()) "settings" else "intro",
                completed = false,
            )
        }
        if (back && index == 0) return RecommendationIntroMove("opening", if (fromSettings) "settings" else "home", false)
        if (!back && (fromSettings || scene == "closing") && index == scenes.size - 1) {
            return RecommendationIntroMove(scene, if (fromSettings) "settings" else "recommendations", true)
        }
        val next = scenes.getOrNull(index + if (back) -1 else 1)?.takeIf { it.isNotEmpty() } ?: "opening"
        return RecommendationIntroMove(next, "intro", false)
    }

    fun introScenes(access: List<RecommendationAccess>, fromSettings: Boolean = false): List<String> {
        val sources = access.filter { it.support != "unsupported" }.map { it.source }
        return if (fromSettings) sources else listOf("opening") + sources + "closing"
    }

    /**
     * Sources granted previously and no longer in force (an expired one-time grant or a revocation).
     * Location is also lapsed while the system location switch is «disabled», because the permission alone
     * cannot provide a position. «Ahora no» or a denial in the dialog stops the re-ask.
     */
    fun lapsedSources(access: List<RecommendationAccess>, locationSwitch: String = "unknown"): List<String> = access
        .filter {
            it.support != "unsupported" && it.decision == "granted" &&
                (!it.granted || (it.source == "location" && locationSwitch == "disabled"))
        }
        .map { it.source }

    /** The location scene opens in its help mode (switch guidance) when the grant is in force but services are off. */
    fun reaskLocationHelp(access: List<RecommendationAccess>, lapsed: List<String>, locationSwitch: String): Boolean {
        val location = access.find { it.source == "location" }
        return "location" in lapsed && location != null && location.granted && locationSwitch == "disabled"
    }

    /** The re-ask shows only the lapsed scenes and the closing; it never starts with «opening». */
    fun reaskScenes(lapsed: List<String>): List<String> = lapsed + "closing"

    fun isReask(scenes: List<String>): Boolean = scenes.isNotEmpty() && scenes[0] != "opening"

    fun introPhrase(scene: String): String = when (scene) {
        "activity" -> "Un plan a tu ritmo."
        "location" -> "Un lugar por descubrir."
        "pulse" -> "También, una pausa."
        "closing" -> "Tú eliges. Yo te acompaño."
        else -> "Ideas que van contigo."
    }

    fun introAction(scene: String, access: RecommendationAccess? = null, pulseConsent: Boolean = true): String = when {
        scene == "closing" -> "Ver ideas"
        scene == "pulse" && !pulseConsent -> "Autorizo pulso"
        access == null || access.granted -> "Continuar"
        access.requested -> "Revisar permiso"
        scene == "activity" -> "Usar actividad"
        scene == "location" -> "Usar ubicación"
        else -> "Usar pulso"
    }

    /** State «enabled», «disabled» or «unknown»: «permission», «continue», «settings» or «recheck». */
    fun locationHelpAction(granted: Boolean, state: String): String = when {
        !granted -> "permission"
        state == "enabled" -> "continue"
        state == "disabled" -> "settings"
        else -> "recheck"
    }

    /** Menu names follow the device UI language, independent of Numa's Spanish copy. */
    fun locationSettingsHint(systemLanguage: String): String =
        when (JsText.toLowerCase(JsText.trim(systemLanguage)).replace('_', '-').substringBefore('-')) {
            "es" -> "Privacidad y seguridad > Ubicación\nActiva Servicios de ubicación"
            "en" -> "Privacy & security > Location\nActiva Location Services"
            else -> "En Ajustes, busca la opción de ubicación\ny activa el servicio."
        }
}
