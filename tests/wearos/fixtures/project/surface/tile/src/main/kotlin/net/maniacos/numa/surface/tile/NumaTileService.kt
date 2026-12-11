package net.maniacos.numa.surface.tile

import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import net.maniacos.numa.core.designsystem.R

/** Shows the prepared suggestion from local storage; never calls the server. */
class NumaTileService : TileService() {
    override fun onTileRequest(requestParams: RequestBuilders.TileRequest) =
        Futures.immediateFuture(TileBuilders.Tile.Builder().setResourcesVersion(getString(R.string.ai_short_label)).build())

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest) =
        Futures.immediateFuture(ResourceBuilders.Resources.Builder().setVersion("1").build())
}
