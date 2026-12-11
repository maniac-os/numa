plugins {
    id("numa.android.library")
}
android {
    namespace = "net.maniacos.numa.core.testing"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
}
