// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.json

/**
 * JavaScript value representation reproducing the `JSON.stringify` behavior `packages/core` relies on. Functions
 * and symbols behave as [Undefined]; a Date becomes its ISO text before reaching here
 * ([net.maniacos.numa.core.model.js.JsDate.toIsoString]).
 */
sealed interface JsValue {
    data object Undefined : JsValue

    data object Null : JsValue

    data class Bool(val value: Boolean) : JsValue

    data class Num(val value: Double) : JsValue

    data class Str(val value: String) : JsValue

    data class Arr(val items: List<JsValue>) : JsValue

    /**
     * A plain object. [entries] keep insertion order; a repeated key keeps its first position and its last
     * value, as assignment does in JavaScript. [keys] applies the own-property order of ECMAScript: array
     * indices in ascending order first, then the other keys in insertion order.
     */
    class Obj(entries: List<Pair<String, JsValue>>) : JsValue {
        private val members: Map<String, JsValue> = LinkedHashMap<String, JsValue>().apply {
            for ((key, value) in entries) put(key, value)
        }

        val keys: List<String> =
            members.keys.filter(::isArrayIndex).sortedBy { it.toLong() } + members.keys.filterNot(::isArrayIndex)

        operator fun get(key: String): JsValue? = members[key]

        override fun equals(other: Any?): Boolean = other is Obj && other.members == members && other.keys == keys

        override fun hashCode(): Int = members.hashCode()

        override fun toString(): String = "Obj(${keys.joinToString { "$it=${members[it]}" }})"
    }

    companion object {
        fun obj(vararg entries: Pair<String, JsValue>): Obj = Obj(entries.toList())

        fun arr(vararg items: JsValue): Arr = Arr(items.toList())

        fun str(value: String): Str = Str(value)

        fun num(value: Double): Num = Num(value)

        fun num(value: Long): Num = Num(value.toDouble())

        fun bool(value: Boolean): Bool = Bool(value)

        /** A canonical numeric string from 0 to 2^32 − 2 (ECMAScript array index). */
        fun isArrayIndex(key: String): Boolean {
            if (key.isEmpty() || key.length > 10 || key.any { it !in '0'..'9' }) return false
            if (key.length > 1 && key[0] == '0') return false
            return key.toLong() <= MAX_ARRAY_INDEX
        }

        private const val MAX_ARRAY_INDEX = 4_294_967_294L
    }
}
