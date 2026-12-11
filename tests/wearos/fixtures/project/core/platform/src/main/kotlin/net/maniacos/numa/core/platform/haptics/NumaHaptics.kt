package net.maniacos.numa.core.platform.haptics

import android.os.VibrationEffect
import android.os.Vibrator

/** Central haptics wrapper; disabled by default until enabled in Settings. */
class NumaHaptics(private val vibrator: Vibrator, private val hapticsEnabled: () -> Boolean) {
    fun tap() {
        if (!hapticsEnabled()) return
        vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK))
    }

    companion object {
        const val DEFAULT_ENABLED = false
    }
}
