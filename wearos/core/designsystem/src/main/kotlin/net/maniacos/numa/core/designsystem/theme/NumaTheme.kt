// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.theme

import androidx.compose.runtime.Composable
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Typography

/** Material 3 color roles mapped to the Numa palette. */
val NumaColorScheme = ColorScheme(
    primary = NumaColors.accent,
    primaryDim = NumaColors.scrollAccentEnd,
    primaryContainer = NumaColors.selectedSurface,
    onPrimary = NumaColors.background,
    onPrimaryContainer = NumaColors.text,
    secondary = NumaColors.muted,
    secondaryContainer = NumaColors.surface,
    onSecondaryContainer = NumaColors.text,
    surfaceContainerLow = NumaColors.surface,
    surfaceContainer = NumaColors.surface,
    surfaceContainerHigh = NumaColors.iconSurface,
    onSurface = NumaColors.text,
    onSurfaceVariant = NumaColors.muted,
    outline = NumaColors.surfaceBorder,
    outlineVariant = NumaColors.surfaceBorder,
    background = NumaColors.background,
    onBackground = NumaColors.text,
    error = NumaColors.danger,
    onError = NumaColors.background,
)

/** Material 3 typography roles mapped to the Numa type scale. */
val NumaMaterialTypography = Typography(
    titleLarge = NumaTypography.display,
    titleMedium = NumaTypography.heading,
    bodyLarge = NumaTypography.body,
    bodyMedium = NumaTypography.label,
    bodySmall = NumaTypography.caption,
    labelLarge = NumaTypography.action,
    labelMedium = NumaTypography.action,
    labelSmall = NumaTypography.label,
)

/** Theme wrapper for every Numa screen and preview. */
@Composable
fun NumaTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = NumaColorScheme, typography = NumaMaterialTypography, content = content)
}
