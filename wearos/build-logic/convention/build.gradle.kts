// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

// Convention plugins (numa.*) centralize SDK levels, Java target, Compose, lint and test setup.
plugins {
    `kotlin-dsl`
}
dependencies {
    compileOnly(libs.android.gradlePlugin)
    compileOnly(libs.kotlin.gradlePlugin)
    compileOnly(libs.compose.gradlePlugin)
    compileOnly(libs.roborazzi.gradlePlugin)
}
gradlePlugin {
    plugins {
        register("numaAndroidApplication") {
            id = "numa.android.application"
            implementationClass = "NumaAndroidApplicationPlugin"
        }
        register("numaAndroidLibrary") {
            id = "numa.android.library"
            implementationClass = "NumaAndroidLibraryPlugin"
        }
        register("numaAndroidLibraryCompose") {
            id = "numa.android.library.compose"
            implementationClass = "NumaAndroidLibraryComposePlugin"
        }
        register("numaAndroidFeature") {
            id = "numa.android.feature"
            implementationClass = "NumaAndroidFeaturePlugin"
        }
        register("numaAndroidScreenshot") {
            id = "numa.android.screenshot"
            implementationClass = "NumaAndroidScreenshotPlugin"
        }
        register("numaKotlinLibrary") {
            id = "numa.kotlin.library"
            implementationClass = "NumaKotlinLibraryPlugin"
        }
    }
}
