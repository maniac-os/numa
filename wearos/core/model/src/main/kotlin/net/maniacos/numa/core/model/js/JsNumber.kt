// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.js

import java.math.BigDecimal
import java.math.BigInteger
import java.math.MathContext
import java.math.RoundingMode

/**
 * Reproduces the JavaScript `Number::toString` and `Number.prototype.toFixed` behavior `packages/core` relies on.
 * Digits come from [BigDecimal], never from [Double.toString], whose output differs across JVM/Android and
 * JavaScript ("1.0E21" vs "1e+21").
 */
object JsNumber {
    /** String(x) for a JavaScript number. */
    fun toString(x: Double): String = when {
        x.isNaN() -> "NaN"
        x == 0.0 -> "0"
        x < 0 -> "-" + toString(-x)
        x.isInfinite() -> "Infinity"
        else -> format(shortest(x))
    }

    /** x.toFixed(digits), for 0 ≤ digits ≤ 100. */
    fun toFixed(x: Double, digits: Int): String {
        require(digits in 0..100) { "toFixed accepts between 0 and 100 decimal digits." }
        return when {
            x.isNaN() -> "NaN"
            x < 0 -> "-" + toFixed(-x, digits)
            x >= 1e21 -> toString(x)
            // The larger n when two are equally close: half up on the exact binary value.
            else -> BigDecimal(x).setScale(digits, RoundingMode.HALF_UP).toPlainString()
        }
    }

    /** Decimal digits s (no trailing zeros) and exponent n with x = 0.s × 10^n, as few digits as possible. */
    private data class Shortest(val digits: String, val n: Int)

    private fun shortest(x: Double): Shortest {
        val exact = BigDecimal(x)
        for (precision in 1..MAX_DIGITS) {
            val nearest = exact.round(MathContext(precision, RoundingMode.HALF_EVEN))
            val step = BigDecimal.ONE.scaleByPowerOfTen(-nearest.scale())
            // Near a power of two the interval that rounds to x is not symmetric: a neighbour of the nearest
            // candidate can round-trip when the nearest one does not.
            val best = listOf(nearest, nearest.subtract(step), nearest.add(step))
                .filter { it.signum() > 0 && it.toPlainString().toDouble() == x }
                .minByOrNull { it.subtract(exact).abs() }
            if (best != null) return split(best)
        }
        return split(exact.round(MathContext(MAX_DIGITS, RoundingMode.HALF_EVEN)))
    }

    private fun split(value: BigDecimal): Shortest {
        var unscaled: BigInteger = value.unscaledValue()
        var scale = value.scale()
        while (unscaled.signum() != 0 && unscaled.mod(BigInteger.TEN).signum() == 0) {
            unscaled = unscaled.divide(BigInteger.TEN)
            scale -= 1
        }
        val digits = unscaled.toString()
        return Shortest(digits, digits.length - scale)
    }

    private fun format(s: Shortest): String {
        val k = s.digits.length
        val n = s.n
        return when {
            n in k..21 -> s.digits + "0".repeat(n - k)
            n in 1..21 -> s.digits.substring(0, n) + "." + s.digits.substring(n)
            n in -5..0 -> "0." + "0".repeat(-n) + s.digits
            else -> {
                val e = n - 1
                val exponent = (if (e < 0) "-" else "+") + kotlin.math.abs(e)
                val mantissa = if (k == 1) s.digits else s.digits[0] + "." + s.digits.substring(1)
                mantissa + "e" + exponent
            }
        }
    }

    private const val MAX_DIGITS = 17
}
