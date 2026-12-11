// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.recommendation

/**
 * Closed icon vocabulary for recommendation cards, shared with the server. Kotlin implementation of
 * `packages/core/src/recommendation/RecommendationIcons.ts`.
 */
object RecommendationIcons {
    val RECOMMENDATION_ICONS: List<String> = listOf(
        "book", "library", "museum", "art", "coffee", "food", "market", "shopping",
        "music", "theater", "cinema", "park", "garden", "walk", "exercise", "yoga",
        "rest", "task", "plan", "idea", "photo", "event", "game", "study",
        "friends", "home", "city", "outdoor", "indoor", "gift", "general",
    )

    /** The meaning of each key, as the server prompt explains it to the model. */
    const val RECOMMENDATION_ICON_GUIDE: String =
        "book=librería o lectura; " +
            "library=biblioteca; " +
            "museum=museo o edificio histórico; " +
            "art=galería, arte o creatividad; " +
            "coffee=café; " +
            "food=comida o restaurante; " +
            "market=mercado o tianguis; " +
            "shopping=compras; " +
            "music=concierto o música; " +
            "theater=teatro o danza; " +
            "cinema=cine; " +
            "park=parque o naturaleza; " +
            "garden=jardín o flores; " +
            "walk=caminata o recorrido; " +
            "exercise=ejercicio; " +
            "yoga=yoga o estiramiento; " +
            "rest=descanso o pausa; " +
            "task=avanzar un pendiente; " +
            "plan=planear el día o la semana; " +
            "idea=idea o proyecto creativo; " +
            "photo=fotografía o mirador; " +
            "event=evento o feria; " +
            "game=juegos; " +
            "study=estudio o aprendizaje; " +
            "friends=plan con otras personas; " +
            "home=algo en casa; " +
            "city=arquitectura o ciudad; " +
            "outdoor=plan al aire libre; " +
            "indoor=plan bajo techo; " +
            "gift=regalo o detalle; " +
            "general=otra idea."

    /** The key itself when it belongs to the vocabulary; any other value is "general". */
    fun recommendationIcon(value: String?): String = if (value != null && value in RECOMMENDATION_ICONS) value else "general"
}
