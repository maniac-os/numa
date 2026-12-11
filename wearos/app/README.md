# `:app`

MainActivity, AppGraph, NumaApp (single `AppScaffold` and `NavDisplay`), IntentRouter, and the `dev` and `prod` flavors.

- Type: application; convention plugin `numa.android.application`.
- Package: `net.maniacos.numa.app`; sources in `src/main/kotlin` (plus `src/dev` and `src/prod`).
- Allowed dependencies: `:core:data`, `:core:designsystem`, `:core:domain`, `:core:model`, `:core:navigation`, `:core:network`, `:core:platform`, `:feature:dayplan`, `:feature:home`, `:feature:legal`, `:feature:memory`, `:feature:onboarding`, `:feature:recommendations`, `:feature:reminders`, `:surface:tile`.

Module metadata is defined in [`architecture/modules.json`](../architecture/modules.json).
