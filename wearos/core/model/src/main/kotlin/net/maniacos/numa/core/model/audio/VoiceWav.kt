// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.model.audio

import kotlin.math.sqrt

/** The outcome of closing a recording: the WAV for the server, or why it is not worth sending. */
sealed interface WavResult {
    class Audio(val bytes: ByteArray) : WavResult

    /** Less than 100 ms of audio (`sampleRate / 5` bytes): «No llegó audio suficiente…». */
    data object TooShort : WavResult

    /** Only zeros from the microphone: «No recibí sonido del micrófono…». */
    data object Silent : WavResult

    /** RMS below [VoiceWav.MIN_RMS]: «El sonido llegó muy bajo…». */
    data object TooQuiet : WavResult
}

/**
 * WAV container for voice capture: mono 16-bit PCM with a 44-byte header and silence checks over every eighth
 * sample. Kotlin implementation of `packages/core/src/audio/VoiceWav.ts`.
 */
object VoiceWav {
    const val HEADER_BYTES: Int = 44

    /** Below this RMS the recording is treated as too quiet. */
    const val MIN_RMS: Double = 32.0

    private const val FMT_CHUNK = 16
    private const val PCM = 1
    private const val MONO = 1
    private const val BLOCK_ALIGN = 2
    private const val BITS = 16
    private const val SAMPLE_STEP = 16
    private const val MIN_SECONDS_DIVISOR = 5.0

    /** Wraps the little-endian PCM [chunks] captured at [sampleRate] Hz. */
    fun encode(sampleRate: Int, chunks: List<ByteArray>): WavResult {
        val size = chunks.sumOf { it.size }
        val bytes = ByteArray(HEADER_BYTES + size)
        ascii(bytes, 0, "RIFF")
        uint32(bytes, 4, size + 36L)
        ascii(bytes, 8, "WAVE")
        ascii(bytes, 12, "fmt ")
        uint32(bytes, 16, FMT_CHUNK.toLong())
        uint16(bytes, 20, PCM)
        uint16(bytes, 22, MONO)
        uint32(bytes, 24, sampleRate.toLong())
        uint32(bytes, 28, sampleRate * 2L)
        uint16(bytes, 32, BLOCK_ALIGN)
        uint16(bytes, 34, BITS)
        ascii(bytes, 36, "data")
        uint32(bytes, 40, size.toLong())
        var at = HEADER_BYTES
        for (chunk in chunks) {
            chunk.copyInto(bytes, at)
            at += chunk.size
        }
        var energy = 0.0
        var samples = 0
        var offset = HEADER_BYTES
        while (offset + 1 < bytes.size) {
            val value = int16(bytes, offset).toDouble()
            energy += value * value
            samples += 1
            offset += SAMPLE_STEP
        }
        if (bytes.size < HEADER_BYTES + sampleRate / MIN_SECONDS_DIVISOR || samples == 0) return WavResult.TooShort
        val rms = sqrt(energy / samples)
        return when {
            rms == 0.0 -> WavResult.Silent
            rms < MIN_RMS -> WavResult.TooQuiet
            else -> WavResult.Audio(bytes)
        }
    }

    private fun ascii(bytes: ByteArray, at: Int, value: String) {
        value.forEachIndexed { i, c -> bytes[at + i] = c.code.toByte() }
    }

    private fun uint16(bytes: ByteArray, at: Int, value: Int) {
        bytes[at] = (value and 0xFF).toByte()
        bytes[at + 1] = ((value ushr 8) and 0xFF).toByte()
    }

    private fun uint32(bytes: ByteArray, at: Int, value: Long) {
        for (i in 0 until 4) bytes[at + i] = ((value ushr (8 * i)) and 0xFF).toByte()
    }

    private fun int16(bytes: ByteArray, at: Int): Int =
        ((bytes[at].toInt() and 0xFF) or (bytes[at + 1].toInt() shl 8)).toShort().toInt()
}
