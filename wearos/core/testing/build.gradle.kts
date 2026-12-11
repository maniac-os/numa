// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

plugins {
    id("numa.android.library")
}

// Conformance vectors exported from packages/core.
val conformanceDir = rootProject.file("../contracts/conformance")

android {
    namespace = "net.maniacos.numa.core.testing"
    testOptions {
        unitTests.all {
            it.systemProperty("numa.conformance.dir", conformanceDir.absolutePath)
            it.inputs.dir(conformanceDir).withPathSensitivity(PathSensitivity.RELATIVE).withPropertyName("conformanceVectors")
        }
    }
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    implementation(platform(libs.junit.bom))
    implementation(libs.junit.jupiter.api)
    implementation(libs.kotlinx.serialization.json)
}
