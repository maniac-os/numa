// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.material3.HorizontalPageIndicator
import androidx.wear.compose.material3.VerticalPageIndicator
import net.maniacos.numa.core.designsystem.theme.NumaColors

/**
 * Page dots with the current page in `accent`, the others in `surfaceBorder`, and no background behind the dots.
 * Pass it to the `pageIndicator` slot of `VerticalPagerScaffold` instead of the gray Material default.
 */
@Composable
fun NumaVerticalPageIndicator(state: PagerState, modifier: Modifier = Modifier) {
    VerticalPageIndicator(
        pagerState = state,
        modifier = modifier.testTag(PAGE_INDICATOR_TAG),
        selectedColor = NumaColors.accent,
        unselectedColor = NumaColors.surfaceBorder,
        backgroundColor = NumaColors.transparent,
    )
}

/** [NumaVerticalPageIndicator] for the `pageIndicator` slot of `HorizontalPagerScaffold`. */
@Composable
fun NumaHorizontalPageIndicator(state: PagerState, modifier: Modifier = Modifier) {
    HorizontalPageIndicator(
        pagerState = state,
        modifier = modifier.testTag(PAGE_INDICATOR_TAG),
        selectedColor = NumaColors.accent,
        unselectedColor = NumaColors.surfaceBorder,
        backgroundColor = NumaColors.transparent,
    )
}

/** Test tag of the page dots, which text must not overlap. */
const val PAGE_INDICATOR_TAG = "numa-page-indicator"
