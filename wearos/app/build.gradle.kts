// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

// Application module skeleton; flavors and build-time server configuration are added with the app entry point.
plugins {
    id("numa.android.application")
}

android {
    namespace = "net.maniacos.numa"
    defaultConfig {
        applicationId = "net.maniacos.numa"
        // versionCode = MAJOR * 1,000,000 + MINOR * 1,000 + PATCH
        versionCode = 1000
        versionName = "0.1.0"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

dependencies {
    implementation(project(":core:data"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:domain"))
    implementation(project(":core:model"))
    implementation(project(":core:navigation"))
    implementation(project(":core:network"))
    implementation(project(":core:platform"))
    implementation(project(":feature:dayplan"))
    implementation(project(":feature:home"))
    implementation(project(":feature:legal"))
    implementation(project(":feature:memory"))
    implementation(project(":feature:onboarding"))
    implementation(project(":feature:recommendations"))
    implementation(project(":feature:reminders"))
    implementation(project(":surface:tile"))
    implementation(libs.activity.compose)
    implementation(libs.core.splashscreen)
    implementation(libs.wear.compose.navigation3)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    testImplementation(project(":core:testing"))
}
