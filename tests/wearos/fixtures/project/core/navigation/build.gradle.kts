plugins {
    id("numa.android.library.compose")
}
android {
    namespace = "net.maniacos.numa.core.navigation"
}
dependencies {
    implementation(project(":core:model"))
    testImplementation(project(":core:testing"))
}
