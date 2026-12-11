// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

plugins {
    id("numa.android.library.compose")
    alias(libs.plugins.kotlin.serialization)
}
android {
    namespace = "net.maniacos.numa.core.navigation"
}
dependencies {
    implementation(project(":core:model"))
    api(libs.navigation3.runtime)
    implementation(libs.navigation3.ui)
    implementation(libs.wear.compose.navigation3)
    implementation(libs.kotlinx.serialization.json)
    testImplementation(project(":core:testing"))
}
