// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

/** Animation durations and delays in milliseconds. Screen transitions fade for at least 200 ms. */
object NumaMotion {
    /** Fade between screens. */
    const val screen = 220

    /** Half of the cross-fade between presentation scenes (125 + 125 ms). */
    const val sceneFade = 125

    /** Duration each presentation scene stays before advancing automatically. */
    const val presentationScene = 3090

    /** Duration the presentation gesture hints remain visible on first reveal. */
    const val presentationHint = 4200

    /** Boot: delay before showing «Un momento…». */
    const val slowBoot = 500

    /** Mascot bob: a 1400 ms ease every 1600 ms. */
    const val mascotBob = 1400
    const val mascotBobInterval = 1600

    /** Fade duration for the presentation gesture hints. */
    const val hintFade = 180

    /** Delay to let the greeting be read before continuing. */
    const val greetingReadDelay = 2000
}
