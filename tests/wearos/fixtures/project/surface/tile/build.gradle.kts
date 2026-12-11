plugins {
    id("numa.android.library")
}
android {
    namespace = "net.maniacos.numa.surface.tile"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    implementation(project(":core:designsystem"))
    testImplementation(project(":core:testing"))
}
