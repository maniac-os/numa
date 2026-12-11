package net.maniacos.numa.core.designsystem.component

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.Text
import net.maniacos.numa.core.designsystem.R

/** In-app AI output reporting action shown alongside every AI disclosure label. */
@Composable
fun AiReportAction(onReport: () -> Unit) {
    Button(onClick = onReport) { Text(stringResource(R.string.ai_report_action)) }
}
