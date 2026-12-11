// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: MPL-2.0

import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.kotlin.dsl.configure

/** numa.android.library.compose: Android libraries with Compose for Wear (design system, navigation, platform). */
class NumaAndroidLibraryComposePlugin : Plugin<Project> {
    override fun apply(target: Project) = with(target) {
        pluginManager.apply("numa.android.library")
        extensions.configure<LibraryExtension> { configureCompose(this) }
    }
}
