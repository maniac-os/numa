# `:core:designsystem`

Wear Compose Material 3 theme, design tokens, typography, motion and Numa visual components.

- Type: android-library; convention plugin `numa.android.library.compose`.
- Package: `net.maniacos.numa.core.designsystem`; sources in `src/main/kotlin`.
- Allowed dependencies: none.

Module metadata is defined in [`modules.json`](../../architecture/modules.json).

Every scrollable screen passes `scrollIndicator = { NumaScrollIndicator(state) }` to `ScreenScaffold`, so the indicator uses Numa colors (`accent` on `scrollTrack`) instead of the Material gray default. If a screen uses another scroll state such as `TransformingLazyColumnState`, add the corresponding overload in `NumaScrollIndicator.kt`.

Components for round displays and user font scaling:

| Component | Usage |
| --- | --- |
| `NumaVerticalPageIndicator` and `NumaHorizontalPageIndicator` | Page dots in `accent` (mint) for the active page and `surfaceBorder` for the rest, with no background. Pass to the `pageIndicator` slot of `VerticalPagerScaffold` or `HorizontalPagerScaffold`. |
| `rememberFittedStyle` and `fittedStyle` (`theme/NumaFittedText.kt`) | For short texts (titles, greetings, one phrase per line): preserves the line count on a 233 dp display by scaling font size down at most by the screen ratio, without breaking inside a word. |
| `NumaRoundColumn` | Scrollable column that centers content when it fits and moves elements below the fold if the circular edge would clip them in the initial viewport. Mark capsule buttons with `roundCapsule()` and texts with `roundText(...)`. |

`NumaTypography` uses balanced line breaking (`LineBreak.Heading`) for centered text on round screens; long-form copy such as legal documents should use `LineBreak.Paragraph`. Button capsules have a minimum height of 48 dp and expand to two lines when larger system font scales require it instead of ellipsizing labels.
