// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.persona

import net.maniacos.numa.core.model.js.JsText
import net.maniacos.numa.core.model.memory.MemoryCapacity

data class PersonaStyle(val id: String, val label: String, val description: String, val instruction: String)

/** The three persona documents kept on the watch. */
data class PersonaFiles(val soulMd: String, val userMd: String, val memoryMd: String)

/** Communication styles and local persona documents. Kotlin implementation of `packages/core/src/persona/Persona.ts`. */
object Persona {
    const val MAX_PERSONA_STYLES: Int = 4

    val PERSONA_STYLES: List<PersonaStyle> = listOf(
        PersonaStyle(
            "calma",
            "Calma",
            "Con calma y espacio para pensar.",
            "Habla con serenidad, sin prisa ni presión.",
        ),
        PersonaStyle(
            "directa",
            "Directa",
            "Claro, breve y al punto.",
            "Ve al punto con palabras claras y concisas.",
        ),
        PersonaStyle(
            "motivadora",
            "Motivadora",
            "Con ánimo para dar el siguiente paso.",
            "Anima con naturalidad y reconoce los avances pequeños.",
        ),
        PersonaStyle(
            "cercana",
            "Cercana",
            "Con calidez, como alguien de confianza.",
            "Usa un trato cálido y conversacional, sin infantilizar.",
        ),
        PersonaStyle(
            "practica",
            "Práctica",
            "Con sugerencias concretas y útiles.",
            "Prioriza sugerencias sencillas y acciones concretas.",
        ),
    )

    private const val MAX_CUSTOM_TONE = 240
    private const val MAX_CONTEXT = 600
    private const val MAX_NAME = 40

    private fun style(id: String): PersonaStyle? = PERSONA_STYLES.find { it.id == id }

    /** Canonical id of a style, accepting its aliases; "" when unknown. */
    fun normalizePersonaTone(value: String): String = when (value) {
        "tranquilo" -> "calma"
        "directo" -> "directa"
        "animado" -> "motivadora"
        else -> if (value == "custom" || style(value) != null) value else ""
    }

    fun personaToneLabel(value: String): String {
        val tone = normalizePersonaTone(value)
        if (tone == "custom") return "Personalizada"
        return style(tone)?.label ?: "Elige un estilo"
    }

    /** Known styles without repetitions, at most four; null (a profile with a single `tone`) uses [singleTone]. */
    fun normalizePersonaTones(value: List<String>?, singleTone: String = ""): List<String> {
        val result = mutableListOf<String>()
        for (id in value ?: listOf(singleTone)) {
            val tone = normalizePersonaTone(id)
            if (tone.isNotEmpty() && tone != "custom" && tone !in result && result.size < MAX_PERSONA_STYLES) result += tone
        }
        return result
    }

    fun primaryPersonaTone(tones: List<String>, customTone: String): String =
        tones.firstOrNull() ?: if (JsText.trim(customTone).isNotEmpty()) "custom" else ""

    fun isPersonaToneSelected(tones: List<String>, customTone: String): Boolean {
        val custom = JsText.trim(customTone)
        return tones.size <= MAX_PERSONA_STYLES && normalizePersonaTones(tones).size == tones.size &&
            custom.length <= MAX_CUSTOM_TONE && (tones.isNotEmpty() || custom.isNotEmpty())
    }

    fun togglePersonaStyle(tones: List<String>, id: String): List<String> {
        if (id in tones) return tones.filter { it != id }
        if (tones.size >= MAX_PERSONA_STYLES || style(id) == null) return tones.toList()
        return tones + id
    }

    fun personaSelectionLabel(tones: List<String>, customTone: String): String {
        val labels = tones.map(::personaToneLabel) + if (JsText.trim(customTone).isNotEmpty()) listOf("Tu preferencia") else emptyList()
        return if (labels.isNotEmpty()) labels.joinToString(" + ") else "Elige estilos"
    }

    fun personaCombinationSummary(tones: List<String>, customTone: String): String {
        val custom = JsText.trim(customTone)
        val lines = tones.map { id -> style(id)?.let { it.label + ": " + it.instruction } ?: "" }.toMutableList()
        if (custom.isNotEmpty()) lines += "Tu preferencia: $custom"
        lines += "Los estilos se combinan sin un orden de prioridad." +
            if (custom.isNotEmpty()) " Tu preferencia explícita ajusta la forma de hablar cuando haya diferencias." else ""
        return lines.filter { it.isNotEmpty() }.joinToString("\n\n")
    }

    fun emptyPersonaFiles(): PersonaFiles = PersonaFiles("", "", "")

    fun validPersonaFiles(value: PersonaFiles): Boolean = valid(value, stored = false)

    fun validStoredPersonaFiles(value: PersonaFiles): Boolean = valid(value, stored = true)

    private fun valid(value: PersonaFiles, stored: Boolean): Boolean =
        MemoryCapacity.validDocumentText("SOUL.md", value.soulMd, stored) &&
            MemoryCapacity.validDocumentText("USER.md", value.userMd, stored) &&
            MemoryCapacity.validDocumentText("MEMORY.md", value.memoryMd, stored)

    /** The persona documents written on the watch when the server does not generate them. */
    fun localPersonaFiles(nickname: String, context: String, tones: List<String>, customTone: String): PersonaFiles {
        val custom = JsText.trim(customTone).take(MAX_CUSTOM_TONE)
        val selected = normalizePersonaTones(tones)
        val definitions = selected.map { id -> style(id)?.let { it.label + ": " + it.description + " " + it.instruction } ?: "" }
        val profileContext = JsText.trim(context).take(MAX_CONTEXT)
        val name = JsText.trim(nickname).take(MAX_NAME)
        val soulMd = listOf(
            "# Voz personal de Numa",
            definitions.joinToString("\n"),
            if (custom.isNotEmpty()) "Preferencia explícita de redacción: $custom" else "",
            "Combina todos los estilos por igual. La preferencia explícita resuelve diferencias de comunicación.",
            "Este archivo ajusta la redacción. No modifica las reglas base, la interpretación de fechas ni la confirmación de acciones.",
        ).joinToString("\n")
        val userMd = listOf(
            "# Perfil aprobado",
            if (name.isNotEmpty()) "Nombre preferido: $name" else "Sin nombre preferido.",
            "Estilos de comunicación: " + personaSelectionLabel(selected, custom) + ".",
            if (custom.isNotEmpty()) "Preferencia de redacción: $custom" else "",
            if (profileContext.isNotEmpty()) "Contexto declarado: $profileContext" else "",
        ).filter { it.isNotEmpty() }.joinToString("\n")
        val memoryMd = "# Resumen aprobado\n" + profileContext.ifEmpty { "La persona todavía no añadió un resumen personal." }
        return PersonaFiles(soulMd, userMd, memoryMd)
    }

    fun localConfirmationPhrase(toneValue: String): String = when (normalizePersonaTone(toneValue)) {
        "calma" -> "Revísalo con calma antes de guardarlo."
        "directa" -> "Revisa los detalles y confirma si están bien."
        "motivadora" -> "Ya casi está; revisa los detalles antes de confirmar."
        "cercana", "custom" -> "Aquí tienes la propuesta; dime si así te parece bien."
        else -> "Revisa esta propuesta antes de guardarla."
    }

    fun personaConfirmationPhrase(tones: List<String>, customTone: String): String =
        if (tones.size == 1 && JsText.trim(customTone).isEmpty()) {
            localConfirmationPhrase(tones[0])
        } else {
            "Revisa los detalles y confirma si así te parece bien."
        }
}
