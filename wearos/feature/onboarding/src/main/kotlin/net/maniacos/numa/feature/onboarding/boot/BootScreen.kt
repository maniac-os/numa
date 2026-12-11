// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding.boot

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.ui.tooling.preview.WearPreviewDevices
import androidx.wear.compose.ui.tooling.preview.WearPreviewFontScales
import net.maniacos.numa.core.designsystem.R as DesignSystemR
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaDimens
import net.maniacos.numa.core.designsystem.theme.NumaTheme
import net.maniacos.numa.core.designsystem.theme.NumaTypography
import net.maniacos.numa.feature.onboarding.R

/**
 * Boot splash shown while Numa loads local state, displaying «Un momento…» after [net.maniacos.numa.core.designsystem.theme.NumaMotion.slowBoot]
 * and an error message if loading fails.
 */
@Composable
fun BootScreen(slow: Boolean, error: String?, modifier: Modifier = Modifier) {
    ScreenScaffold(modifier = modifier.testTag("screen.boot")) { _ ->
        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 26.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Image(
                painter = painterResource(DesignSystemR.drawable.numa_boot_icon),
                contentDescription = stringResource(R.string.boot_icon_content_description),
                modifier = Modifier.size(NumaDimens.bootIcon),
            )
            when {
                error != null -> Text(
                    text = error,
                    style = NumaTypography.body,
                    color = NumaColors.danger,
                    modifier = Modifier.fillMaxWidth(),
                )
                slow -> Text(
                    text = stringResource(R.string.boot_slow_message),
                    style = NumaTypography.heading,
                    color = NumaColors.text,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@WearPreviewDevices
@Composable
private fun BootScreenSlowPreview() {
    NumaTheme { BootScreen(slow = true, error = null) }
}

@WearPreviewFontScales
@Composable
private fun BootScreenFontScalePreview() {
    NumaTheme { BootScreen(slow = true, error = null) }
}
