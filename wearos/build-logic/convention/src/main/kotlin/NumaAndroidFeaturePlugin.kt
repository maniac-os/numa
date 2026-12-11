// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.kotlin.dsl.dependencies

/** numa.android.feature: screens of one area, with their ViewModels. */
class NumaAndroidFeaturePlugin : Plugin<Project> {
    override fun apply(target: Project) = with(target) {
        pluginManager.apply("numa.android.library.compose")
        pluginManager.apply("numa.android.screenshot")
        dependencies {
            add("implementation", libs.lib("lifecycle-runtime-compose"))
            add("implementation", libs.lib("lifecycle-viewmodel-compose"))
            add("implementation", libs.lib("kotlinx-coroutines-android"))
            add("testImplementation", libs.lib("kotlinx-coroutines-test"))
        }
    }
}
