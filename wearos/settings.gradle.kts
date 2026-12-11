// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

// Modules and their allowed dependencies are documented in architecture/modules.json.
pluginManagement {
    includeBuild("build-logic")
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "numa-wearos"
include(
    ":app",
    ":core:model",
    ":core:domain",
    ":core:designsystem",
    ":core:navigation",
    ":core:data",
    ":core:network",
    ":core:platform",
    ":core:testing",
    ":feature:legal",
    ":feature:onboarding",
    ":feature:home",
    ":feature:reminders",
    ":feature:recommendations",
    ":feature:dayplan",
    ":feature:memory",
    ":surface:tile"
)
