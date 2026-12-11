// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

package net.maniacos.numa.feature.onboarding

import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** [RoundScreenFitTest] on the small round Wear OS display (192 dp). */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w192dp-h192dp-round-watch-xhdpi")
class SmallRoundScreenFitTest(fontScale: Float) : RoundScreenFitTest(fontScale)

/** [RoundScreenFitTest] on the large round Wear OS display (227 dp). */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w227dp-h227dp-round-watch-xhdpi")
class LargeRoundScreenFitTest(fontScale: Float) : RoundScreenFitTest(fontScale)

/** [RoundScreenFitTest] on the 233 dp reference display. */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w233dp-h233dp-round-watch-xhdpi")
class ReferenceRoundScreenFitTest(fontScale: Float) : RoundScreenFitTest(fontScale)
