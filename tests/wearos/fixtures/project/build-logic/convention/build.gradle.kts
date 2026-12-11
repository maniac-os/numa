plugins {
    `kotlin-dsl`
}
dependencies {
    compileOnly(libs.android.gradlePlugin)
}
gradlePlugin {
    plugins {
        register("numa-android-application") {
            id = "numa.android.application"
            implementationClass = "NumaConventionPlugin"
        }
        register("numa-android-feature") {
            id = "numa.android.feature"
            implementationClass = "NumaConventionPlugin"
        }
        register("numa-android-library") {
            id = "numa.android.library"
            implementationClass = "NumaConventionPlugin"
        }
        register("numa-android-library-compose") {
            id = "numa.android.library.compose"
            implementationClass = "NumaConventionPlugin"
        }
        register("numa-kotlin-library") {
            id = "numa.kotlin.library"
            implementationClass = "NumaConventionPlugin"
        }
    }
}
