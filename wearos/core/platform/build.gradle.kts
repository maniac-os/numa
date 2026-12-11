// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

plugins {
    id("numa.android.library.compose")
}
android {
    namespace = "net.maniacos.numa.core.platform"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    implementation(project(":core:designsystem"))
    testImplementation(project(":core:testing"))
}
