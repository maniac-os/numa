package net.maniacos.numa.feature.recommendations

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import androidx.wear.compose.ui.tooling.preview.WearPreviewDevices
import androidx.wear.compose.ui.tooling.preview.WearPreviewFontScales
import net.maniacos.numa.core.designsystem.R
import net.maniacos.numa.core.designsystem.component.AiReportAction
import net.maniacos.numa.core.designsystem.component.NumaEdgeButton

@Composable
fun RecommendationsScreen(items: List<String>, actionLabel: String, onAction: () -> Unit, onReport: () -> Unit) {
    val state = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()
    ScreenScaffold(
        scrollState = state,
        modifier = Modifier.testTag("screen.recommendations"),
        edgeButton = { NumaEdgeButton(label = actionLabel, onClick = onAction) }
    ) { contentPadding ->
        TransformingLazyColumn(state = state, contentPadding = contentPadding) {
            items(items.size) { index ->
                Button(
                    onClick = onAction,
                    modifier = Modifier.transformedHeight(this, transformationSpec),
                    transformation = SurfaceTransformation(transformationSpec)
                ) {
                    Text(items[index])
                }
            }
            item {
                Text(
                    text = stringResource(R.string.ai_generated_label),
                    modifier = Modifier.transformedHeight(this, transformationSpec)
                )
            }
            item { AiReportAction(onReport = onReport) }
        }
    }
}

@WearPreviewDevices
@WearPreviewFontScales
@Composable
private fun RecommendationsScreenPreview() {
    RecommendationsScreen(items = listOf("Pagar la luz", "Llamar a mamá"), actionLabel = "Nuevo", onAction = {}, onReport = {})
}
