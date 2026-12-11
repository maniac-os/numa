plugins {
    id("numa.android.library")
}
android {
    namespace = "net.maniacos.numa.core.data"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    testImplementation(project(":core:testing"))
}
