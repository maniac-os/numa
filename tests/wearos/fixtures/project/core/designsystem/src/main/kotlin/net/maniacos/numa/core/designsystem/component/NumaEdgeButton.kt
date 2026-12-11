package net.maniacos.numa.core.designsystem.component

import androidx.compose.runtime.Composable
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.Text

@Composable
fun NumaEdgeButton(label: String, onClick: () -> Unit) {
    EdgeButton(onClick = onClick) { Text(label) }
}
