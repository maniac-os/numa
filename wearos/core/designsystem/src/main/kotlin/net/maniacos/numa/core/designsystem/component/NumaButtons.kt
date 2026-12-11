// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.core.designsystem.component

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Text
import net.maniacos.numa.core.designsystem.theme.NumaColors
import net.maniacos.numa.core.designsystem.theme.NumaDimens
import net.maniacos.numa.core.designsystem.theme.NumaTypography

/** Capsule for the primary action of a screen («Empezar», «Continuar»): accent background with black text. */
@Composable
fun NumaPrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    NumaCapsule(text, onClick, modifier, enabled, NumaColors.accent, NumaColors.background, NumaTypography.action)
}

/** Surface capsule for a secondary action («Volver a ver»). */
@Composable
fun NumaSecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    NumaCapsule(text, onClick, modifier, enabled, NumaColors.surface, NumaColors.muted, NumaTypography.label)
}

/** Quiet action without a container («Privacidad», «Cancelar»). */
@Composable
fun NumaQuietButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    NumaCapsule(text, onClick, modifier, enabled, NumaColors.transparent, NumaColors.muted, NumaTypography.label)
}

/**
 * Capsule button with a 48 dp minimum height. With a larger system font the label may wrap onto two lines,
 * growing the capsule vertically instead of truncating the label.
 */
@Composable
private fun NumaCapsule(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier,
    enabled: Boolean,
    container: Color,
    content: Color,
    style: TextStyle,
) {
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = NumaDimens.touchTarget),
        enabled = enabled,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = container,
            disabledContentColor = NumaColors.surfaceBorder,
        ),
        contentPadding = PaddingValues(horizontal = 12.dp),
    ) {
        Text(
            text = text,
            style = style,
            textAlign = TextAlign.Center,
            maxLines = LABEL_LINES,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

private const val LABEL_LINES = 2
