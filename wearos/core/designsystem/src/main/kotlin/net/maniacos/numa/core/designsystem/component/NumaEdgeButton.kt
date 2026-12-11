// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Text
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaTypography

/** Bottom action of a list screen, used only in the `edgeButton` slot of `ScreenScaffold`. */
@Composable
fun NumaEdgeButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    size: EdgeButtonSize = EdgeButtonSize.Medium,
) {
    EdgeButton(
        onClick = onClick,
        modifier = modifier,
        buttonSize = size,
        enabled = enabled,
        colors = ButtonDefaults.buttonColors(containerColor = NumaColors.accent, contentColor = NumaColors.background),
    ) {
        Text(text = text, style = NumaTypography.action, textAlign = TextAlign.Center, maxLines = 1)
    }
}
