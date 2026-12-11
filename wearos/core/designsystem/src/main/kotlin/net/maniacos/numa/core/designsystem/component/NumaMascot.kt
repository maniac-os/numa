// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import net.maniacos.numa.core.designsystem.R
import net.maniacos.numa.core.designsystem.motion.rememberReducedMotion
import net.maniacos.numa.core.designsystem.theme.NumaMotion

/**
 * The Numa mascot with a gentle lift of 2 dp and 4 % every 1.6 s. It stays still when paused or when the system
 * removes animations.
 */
@Composable
fun NumaMascot(
    size: Dp,
    modifier: Modifier = Modifier,
    @DrawableRes artwork: Int = R.drawable.numa_mascot,
    contentDescription: String? = stringResource(R.string.mascot_content_description),
    paused: Boolean = false,
) {
    val still = paused || rememberReducedMotion()
    val lift: State<Float> = if (still) remember { mutableFloatStateOf(0f) } else rememberLift()
    Image(
        painter = painterResource(artwork),
        contentDescription = contentDescription,
        contentScale = ContentScale.Fit,
        modifier = modifier.size(size).graphicsLayer {
            val l = lift.value
            scaleX = 1f + LIFT_SCALE * l
            scaleY = 1f + LIFT_SCALE * l
            translationY = -LIFT_OFFSET.toPx() * l
        },
    )
}

@Composable
private fun rememberLift(): State<Float> =
    rememberInfiniteTransition().animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = NumaMotion.mascotBob,
                delayMillis = NumaMotion.mascotBobInterval - NumaMotion.mascotBob,
                easing = FastOutSlowInEasing,
            ),
            repeatMode = RepeatMode.Reverse,
        ),
    )

/**
 * How far the lift raises the top of a mascot of [size] above its box: the offset plus half of the growth. Screens
 * keep at least this space between the mascot and what is above it, so the floating mascot does not touch it.
 */
fun mascotLiftReach(size: Dp): Dp = LIFT_OFFSET + size * (LIFT_SCALE / 2f)

private const val LIFT_SCALE = 0.04f
private val LIFT_OFFSET = 2.dp
