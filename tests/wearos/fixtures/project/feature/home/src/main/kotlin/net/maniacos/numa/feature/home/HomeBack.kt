package net.maniacos.numa.feature.home

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import androidx.wear.compose.material3.Icon
import androidx.compose.ui.graphics.vector.ImageVector
import net.maniacos.numa.core.designsystem.R

@Composable
fun HomeBack(icon: ImageVector, onExit: () -> Unit) {
    BackHandler { onExit() }
    Icon(imageVector = icon, contentDescription = stringResource(R.string.ai_report_action))
}
