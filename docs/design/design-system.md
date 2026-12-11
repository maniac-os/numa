<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Numa Design System

Design language, tokens, typography, motion, Wear Compose Material 3 components, and mascot guidelines for Numa on Wear OS.

- **Source of truth for tokens:** [`wearos/core/designsystem`](../../wearos/core/designsystem/README.md) (`NumaColors.kt`, `NumaTypography.kt`, `NumaDimens.kt`, `NumaMotion.kt`, `NumaTheme.kt`). When this document and code diverge, the code is authoritative and this document must be updated.
- **Automated enforcement:** [Wear OS Quality Standards](../wear-os-quality-standards.md#2-wear-compose-material-3-ui) checks color contrast, minimum sizes, pure black OLED background, motion tokens, and component usage automatically.

## 1. Design Principles

1. **One decision per screen.** Each view presents a single clear primary action; secondary actions (typing, skipping, going back) sit below the fold or at the bottom of the scroll container.
2. **Title first, then Numa, then actions.** The initial viewport fills the round watch face with centered content; secondary context and controls follow when scrolling.
3. **User-initiated, always reviewable voice.** Dictation never advances automatically: it shows what was transcribed and lets the user edit, repeat, or continue. Keyboard input is always available as an alternative.
4. **Confirm before acting.** Nothing is scheduled, deleted, or sent without a review step. Destructive actions require explicit confirmation.
5. **Visible value before asking for trust.** Numa explains what a capability does before requesting a runtime permission, and requests permissions only in context.
6. **Visual honesty.** AI-generated content is labeled as such; loading states reflect actual progress; development diagnostics never appear in production builds.
7. **Calm presence.** Pure black OLED background, a single mint-jade accent, gentle and brief motion, and no decorative gradients, emojis, or visual noise competing for attention.

## 2. Round Watch Canvas

Numa targets round Wear OS displays from compact 192 dp screens up to large 227–233 dp screens (`minSdk 33`).

| Measurement | Token / Value | Purpose |
| --- | --- | --- |
| Baseline display size | `NumaDimens.referenceScreen` (`233.dp`) | Layout offsets scale down by `screenRatio(width, height)` on smaller screens while text keeps its `sp` size |
| Content reading column | `NumaDimens.contentWidth` (`76%`) | Scrollable copy, notices, centered dialogs |
| Action width inside column | `NumaDimens.actionWidth` (`92%`) | Primary capsule buttons inside a column |
| Companion center band | `NumaDimens.companionCenterRatio` (`55%`) | Vertical framing of the mascot and headline |
| Minimum touch target | `NumaDimens.touchTarget` (`48.dp`) | Minimum height/size for interactive controls |
| Base spacing unit | `NumaDimens.spacing` (`8.dp`) | Consistent vertical and horizontal rhythm |
| Pill corner radius | `NumaDimens.pillRadius` (`10.dp`) | Compact chips and badges |

Circular clipping at the top and bottom edges is the most common layout failure on round watches. All scrollable lists use `TransformingLazyColumn` with `rememberResponsiveColumnPadding(...)` and `SurfaceTransformation(rememberTransformationSpec())` so top and bottom items clear the curved bezel cleanly.

## 3. Color Palette

Numa uses a single dark OLED theme defined in [`NumaColors.kt`](../../wearos/core/designsystem/src/main/kotlin/net/maniacos/numa/core/designsystem/theme/NumaColors.kt). Pure black (`#000000`) is mandatory for watch screens to conserve OLED battery and blend into the watch bezel; `#101715` is reserved for the launcher icon background.

| Token | Hex | Usage |
| --- | --- | --- |
| `background` | `#000000` | Screen background and splash window background |
| `surface` | `#1C2723` | Cards, settings rows, secondary buttons, input containers |
| `selectedSurface` | `#203A32` | Active shortcuts and selected surfaces |
| `iconSurface` | `#2A4037` | Icon containers, dismiss buttons, disabled controls |
| `surfaceBorder` | `#34483E` | Subtle borders and inactive page indicator dots |
| `accent` | `#72DFC0` | Mint-jade primary action, active selection, icons, active indicators |
| `textSelection` | `#3372DFC0` | Text selection highlight (20% mint-jade) |
| `text` | `#F5F3EB` | Warm ivory primary text and mascot body |
| `muted` | `#BDC9C2` | Supporting descriptions, hints, disabled labels |
| `danger` | `#FFAA98` | Coral errors and destructive actions |
| `notice` | `#F2CA79` | Non-destructive inline warnings and notices |
| `scrollTrack` | `#24453B` | Curved scroll indicator track |
| `scrollHighlight` / `scrollAccentEnd` | `#9DEFD7` / `#4DC9A6` | Curved scroll indicator stops |
| `launcherBackground` | `#101715` | Adaptive launcher icon background |
| `transparent` | `#00000000` | Containerless text and icon actions |

### Contrast Requirements

Every foreground-on-background pair meets WCAG AA contrast (>= 4.5:1 for text, >= 3.0:1 for large UI elements). Across all standard pairs in `NumaColors`, the lowest text-on-surface ratio is `danger` (`#FFAA98`) on `surface` (`#1C2723`) at **8.40:1**. Rules `A11Y-03` and `UI-07` enforce contrast ratios and forbid hardcoded `Color(...)` values in feature modules.

## 4. Typography and Font Scaling

Typography tokens live in [`NumaTypography.kt`](../../wearos/core/designsystem/src/main/kotlin/net/maniacos/numa/core/designsystem/theme/NumaTypography.kt) and use the system font (`FontFamily.Default`) exclusively in `sp` units so the watch respects user font-scale preferences (`A11Y-02`, `UI-08`).

| Token | Size / Line Height | Weight | Usage |
| --- | --- | --- | --- |
| `display` | `22 sp / 27 sp` | Medium | Presentation scene titles |
| `heading` | `20 sp / 24 sp` | Medium | Screen titles |
| `summary` | `18 sp / 24 sp` | Regular | Presentation summary statements |
| `body` | `16 sp / 21 sp` | Regular | Primary reading copy and button body |
| `action` | `16 sp / 21 sp` | Medium | Primary button labels |
| `label` | `14 sp / 18 sp` | Regular | Secondary buttons and list labels |
| `small` | `13 sp / 17 sp` | Regular | Inline errors and notices |
| `caption` / `captionStrong` | `12 sp / 15 sp` | Regular / Medium | Essential captions (minimum size for essential text) |
| `hint` / `hintStrong` | `10 sp / 12–13 sp` | Regular / Medium | Non-essential ephemeral gesture hints |
| `decorative` | `10 sp / 13 sp` | Medium (`0.3 sp` tracking) | Non-essential decorative taglines |

- **Line breaking:** Centered short copy uses `LineBreak.Heading` to prevent awkward single-word orphans on round screens. Long-form left-aligned copy (such as legal notices) uses `LineBreak.Paragraph`.
- **Adaptive fitting:** `rememberFittedStyle` (`NumaFittedText.kt`) preserves intended line breaks on compact 192 dp screens by scaling down font size at most by `screenRatio`, without breaking words mid-token.
- **Large font previews:** Every feature screen provides `@PreviewFontScale` coverage (`UI-10`) to ensure labels wrap cleanly (up to two lines inside capsule buttons) instead of clipping or ellipsizing.

## 5. Motion and Reduced Motion

Animation timings live in [`NumaMotion.kt`](../../wearos/core/designsystem/src/main/kotlin/net/maniacos/numa/core/designsystem/theme/NumaMotion.kt). Feature modules must not hardcode `tween(...)` durations (`UI-13`).

| Token | Duration | Usage |
| --- | --- | --- |
| `screen` | `220 ms` | Cross-fade between top-level screens (minimum `200 ms`) |
| `sceneFade` | `125 ms` | Half cross-fade between presentation scenes |
| `presentationScene` | `3090 ms` | Auto-advance dwell time per presentation scene |
| `presentationHint` | `4200 ms` | Initial gesture hint visibility duration |
| `hintFade` | `180 ms` | Gesture hint fade-out |
| `slowBoot` | `500 ms` | Delay before revealing the boot wait message |
| `mascotBob` / `mascotBobInterval` | `1400 ms` / `1600 ms` | Gentle mascot breathing/bobbing cycle |
| `greetingReadDelay` | `2000 ms` | Pause so a greeting can be read before advancing |

Motion obeys the Wear OS reduced-motion accessibility setting via `ReducedMotion.kt`: when animations are disabled or reduced at the OS level, ambient mascot bobbing stops and transitions simplify to instant or minimal fades.

## 6. Wear Compose Material 3 Components

All UI builds on `androidx.wear.compose:compose-material3` (`UI-03`). Legacy Wear Material 2, `ScalingLazyColumn`, and Horologist UI wrappers are disallowed.

| Component | Module / File | Role |
| --- | --- | --- |
| `AppScaffold` | `app/NumaApp.kt` | Single top-level scaffold owning `TimeText` (`UI-01`) |
| `ScreenScaffold` + `NumaScrollIndicator` | `component/NumaScrollIndicator.kt` | Per-screen container wiring mint-jade `accent` on `scrollTrack` |
| `NumaRoundColumn` | `component/NumaRoundColumn.kt` | Centers short screens and smoothly moves overflow below the fold on small displays or large fonts; marks controls with `roundCapsule()` and `roundText(...)` |
| `NumaEdgeButton` | `component/NumaEdgeButton.kt` | Full-width bottom primary action anchored via `ScreenScaffold(edgeButton = …)` (`UI-06`) |
| `NumaButtons` / `NumaListButton` | `component/NumaButtons.kt`, `component/NumaListButton.kt` | Capsule primary/secondary buttons and list row buttons with 48 dp minimum height and multi-line wrapping |
| `NumaVerticalPageIndicator` / `NumaHorizontalPageIndicator` | `component/NumaPageIndicator.kt` | Containerless page dots in `accent` (active) and `surfaceBorder` (inactive) |
| `NumaMascot` | `component/NumaMascot.kt` | Displays the Numa mascot at tokenized sizes (`mascotWelcome`, `mascotPresentation`, `mascotSummary`) with optional reduced-motion-aware bobbing |

## 7. Mascot and Brand Identity

The Numa mascot and launcher icon masters live in [`brand/`](../../brand/README.md) and are trademarked assets (see the [trademark policy](../../brand/TRADEMARKS.md)).

### Visual Character

Numa conveys calm, warmth, and quiet intelligence without appearing childish:

- **Body:** compact warm-ivory (`#F5F3EB`) organic, slightly asymmetric silhouette with soft curves and two small rounded feet integrated into the base.
- **Crest:** a small mint-jade (`#72DFC0`) sprout/crest tilted slightly at the top.
- **Face:** two small, balanced dark vertical eyes and a subtle, friendly mouth in deep graphite (`#101715`), remaining crisp down to `48 × 48 px`.
- **Style:** clean 2D vector-like shapes with crisp edges, solid color fields, no heavy gradients, no outlines, no drop shadows, no arms, clothing, rosy cheeks, or 3D plastic rendering.

### Rules for Creating Variants

Any new expressive or activity state (for example, listening, thinking, meditating, or checking the weather) starts from the canonical mascot master in `brand/` as the visual anchor:

- Preserve the exact silhouette, proportions, two-foot base, jade crest, facial scale, and color palette.
- Change only the expression or add a single minimal prop when the activity explicitly requires it.
- Export as a square `1024 × 1024 px` PNG with true alpha transparency, centered around ~80% of the canvas with transparent margin around the crest and base.
- Strip all non-essential PNG metadata chunks (C2PA, EXIF, XMP, text chunks) before adding assets to the repository.

## 8. Product Language and AI Disclosure

- User-facing copy is currently authored in Spanish (Mexico) in `res/values/strings.xml` and never hardcoded in Kotlin composables (`UI-09`).
- Every AI-generated recommendation, day plan, or conversational reply displays a clear AI label paired with a user report action (`AI-02`, `AI-03`).
