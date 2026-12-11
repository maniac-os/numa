// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

plugins {
    id("numa.kotlin.library")
}
dependencies {
    implementation(project(":core:model"))
    implementation(libs.kotlinx.coroutines.core)
}
