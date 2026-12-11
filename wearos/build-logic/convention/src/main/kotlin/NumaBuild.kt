// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

import com.android.build.api.dsl.CommonExtension
import org.gradle.api.JavaVersion
import org.gradle.api.Project
import org.gradle.api.artifacts.VersionCatalog
import org.gradle.api.artifacts.VersionCatalogsExtension
import org.gradle.kotlin.dsl.dependencies
import org.gradle.kotlin.dsl.getByType

// Android SDK levels: minSdk 33, targetSdk 36, compileSdk 37.2.
internal val Project.libs: VersionCatalog
    get() = extensions.getByType<VersionCatalogsExtension>().named("libs")

internal fun VersionCatalog.lib(alias: String) = findLibrary(alias).get()

internal fun Project.configureAndroid(android: CommonExtension) {
    android.apply {
        compileSdk { version = release(37) { minorApiLevel = 2 } }
        defaultConfig.minSdk = 33
        compileOptions.sourceCompatibility = JavaVersion.VERSION_17
        compileOptions.targetCompatibility = JavaVersion.VERSION_17
        lint.abortOnError = true
        lint.checkReleaseBuilds = true
        // Unit tests run on JUnit Jupiter.
        testOptions.unitTests.all { it.useJUnitPlatform() }
    }
    addJupiter()
}

internal fun Project.configureCompose(android: CommonExtension) {
    pluginManager.apply("org.jetbrains.kotlin.plugin.compose")
    android.buildFeatures.compose = true
    dependencies {
        val bom = platform(libs.lib("compose-bom"))
        add("implementation", bom)
        add("implementation", libs.lib("compose-ui"))
        add("implementation", libs.lib("wear-compose-material3"))
        add("implementation", libs.lib("wear-compose-foundation"))
        add("implementation", libs.lib("compose-ui-tooling-preview"))
        add("implementation", libs.lib("wear-compose-ui-tooling"))
        add("debugImplementation", libs.lib("compose-ui-tooling"))
    }
}

internal fun Project.addJupiter() {
    dependencies {
        add("testImplementation", platform(libs.lib("junit-bom")))
        add("testImplementation", libs.lib("junit-jupiter"))
        add("testRuntimeOnly", libs.lib("junit-platform-launcher"))
    }
}
