plugins {
    id("numa.android.library.compose")
}
android {
    namespace = "net.maniacos.numa.core.designsystem"
}
dependencies {
    testImplementation(project(":core:testing"))
}
