// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

plugins {
    id("numa.android.library")
}
android {
    namespace = "net.maniacos.numa.core.network"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    testImplementation(project(":core:testing"))
}
