// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.api.tasks.Sync
import org.gradle.api.tasks.testing.Test
import org.gradle.kotlin.dsl.configure
import org.gradle.kotlin.dsl.dependencies
import org.gradle.kotlin.dsl.register
import org.gradle.kotlin.dsl.withType

/**
 * numa.android.screenshot: screen tests with Robolectric and Roborazzi. Robolectric runs offline using
 * the android-all jar resolved through Gradle dependency verification. JUnit 4 tests run on the JUnit
 * Platform through the vintage engine alongside Jupiter tests.
 */
class NumaAndroidScreenshotPlugin : Plugin<Project> {
    override fun apply(target: Project) = with(target) {
        pluginManager.apply("io.github.takahirom.roborazzi")
        extensions.configure<LibraryExtension> { testOptions.unitTests.isIncludeAndroidResources = true }
        val androidAll = configurations.create("robolectricAndroidAll") {
            isCanBeConsumed = false
            isTransitive = false
        }
        dependencies {
            add(androidAll.name, libs.lib("robolectric-android-all"))
            add("testImplementation", platform(libs.lib("compose-bom")))
            add("testImplementation", libs.lib("compose-ui-test-junit4"))
            add("testImplementation", libs.lib("compose-ui-test-manifest"))
            add("testImplementation", libs.lib("junit4"))
            add("testImplementation", libs.lib("robolectric"))
            add("testImplementation", libs.lib("roborazzi"))
            add("testImplementation", libs.lib("roborazzi-compose"))
            add("testImplementation", libs.lib("roborazzi-rule"))
            add("testRuntimeOnly", libs.lib("junit-vintage-engine"))
        }
        val jarDir = layout.buildDirectory.dir("robolectric-jars")
        val jars = tasks.register<Sync>("robolectricJars") {
            from(androidAll)
            into(jarDir)
        }
        tasks.withType<Test>().configureEach {
            dependsOn(jars)
            systemProperty("robolectric.offline", "true")
            systemProperty("robolectric.dependency.dir", jarDir.get().asFile.absolutePath)
        }
    }
}
