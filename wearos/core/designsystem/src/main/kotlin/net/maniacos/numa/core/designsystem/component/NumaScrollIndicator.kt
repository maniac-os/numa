// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalScrollCaptureInProgress
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.ScrollIndicatorDefaults
import net.maniacos.numa.core.designsystem.theme.NumaColors

/**
 * Scroll indicator styled with Numa tokens (`accent` indicator on `scrollTrack`) instead of the gray Material
 * default. Pass it to the `scrollIndicator` slot of `ScreenScaffold`; it is hidden during scroll capture as
 * Wear Compose recommends.
 */
@Composable
fun BoxScope.NumaScrollIndicator(state: ScrollState, modifier: Modifier = Modifier) {
    if (LocalScrollCaptureInProgress.current) return
    ScrollIndicator(
        state = state,
        modifier = modifier.align(Alignment.CenterEnd),
        colors = ScrollIndicatorDefaults.colors(indicatorColor = NumaColors.accent, trackColor = NumaColors.scrollTrack),
    )
}
