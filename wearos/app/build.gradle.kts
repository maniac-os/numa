// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

import com.android.build.api.variant.BuildConfigField
import org.gradle.api.GradleException

// Application entry point, dependency graph, navigation host and server flavor configuration.
plugins {
    id("numa.android.application")
}

val devApiUrl = providers.gradleProperty("numa.devApiUrl").orElse("http://10.0.2.2:8788")
val prodApiUrl = providers.gradleProperty("numa.apiUrl")

android {
    namespace = "net.maniacos.numa"
    defaultConfig {
        applicationId = "net.maniacos.numa"
        // versionCode = MAJOR * 1,000,000 + MINOR * 1,000 + PATCH
        versionCode = 1000
        versionName = "0.1.0"
    }
    buildFeatures {
        buildConfig = true
    }
    flavorDimensions += "server"
    productFlavors {
        create("dev") {
            dimension = "server"
            applicationIdSuffix = ".dev"
        }
        create("prod") {
            dimension = "server"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

androidComponents {
    onVariants { variant ->
        val apiUrlField = when (variant.flavorName) {
            "dev" -> devApiUrl.map { url ->
                BuildConfigField("String", "\"${url.trim()}\"", "Development server base URL")
            }
            "prod" -> prodApiUrl.orElse("").map { url ->
                val trimmed = url.trim()
                if (trimmed.isEmpty()) {
                    throw GradleException(
                        "Missing required Gradle property 'numa.apiUrl' for prod variants (e.g. -Pnuma.apiUrl=https://api.example.invalid).",
                    )
                }
                if (!trimmed.startsWith("https://") || trimmed.length <= "https://".length) {
                    throw GradleException(
                        "Gradle property 'numa.apiUrl' must start with https:// for prod variants (got '$trimmed').",
                    )
                }
                BuildConfigField("String", "\"$trimmed\"", "Production server base URL")
            }
            else -> error("Unexpected flavor: ${variant.flavorName}")
        }
        variant.buildConfigFields?.put("NUMA_API_URL", apiUrlField)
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
