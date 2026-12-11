plugins {
    id("numa.android.feature")
}
android {
    namespace = "net.maniacos.numa.feature.dayplan"
}
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:domain"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:navigation"))
    implementation(project(":core:platform"))
    testImplementation(project(":core:testing"))
}
