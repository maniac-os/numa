// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnItemScope
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.TransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaTypography

/**
 * Row of a `TransformingLazyColumn`: scales and fades at the screen edges using [transformedHeight] and
 * [SurfaceTransformation].
 */
@Composable
fun TransformingLazyColumnItemScope.NumaListButton(
    text: String,
    onClick: () -> Unit,
    transformationSpec: TransformationSpec,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    enabled: Boolean = true,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        transformation = SurfaceTransformation(transformationSpec),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) NumaColors.selectedSurface else NumaColors.surface,
            contentColor = NumaColors.text,
        ),
        modifier = modifier
            .fillMaxWidth()
            .transformedHeight(this, transformationSpec)
            .minimumVerticalContentPadding(ButtonDefaults.minimumVerticalListContentPadding),
    ) {
        Text(text = text, style = NumaTypography.body, textAlign = TextAlign.Start, modifier = Modifier.fillMaxWidth())
    }
}
