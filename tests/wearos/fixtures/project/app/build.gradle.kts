plugins {
    id("numa.android.application")
}
android {
    namespace = "net.maniacos.numa"
    defaultConfig {
        applicationId = "net.maniacos.numa"
        targetSdk = 36
        versionCode = 1000000
        versionName = "1.0.0"
    }
    flavorDimensions += "server"
    productFlavors {
        create("dev") {
            dimension = "server"
            applicationIdSuffix = ".dev"
            buildConfigField("String", "NUMA_API_URL", "\"http://10.0.2.2:8788\"")
        }
        create("prod") {
            dimension = "server"
            val apiUrl = providers.gradleProperty("numa.apiUrl").orElse("").get().trim()
            require(apiUrl.startsWith("https://")) { "numa.apiUrl must use https://" }
            buildConfigField("String", "NUMA_API_URL", "\"$apiUrl\"")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}
dependencies {
    implementation(project(":core:data"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:domain"))
    implementation(project(":core:model"))
    implementation(project(":core:navigation"))
    implementation(project(":core:network"))
    implementation(project(":core:platform"))
    implementation(project(":feature:dayplan"))
    implementation(project(":feature:home"))
    implementation(project(":feature:legal"))
    implementation(project(":feature:memory"))
    implementation(project(":feature:onboarding"))
    implementation(project(":feature:recommendations"))
    implementation(project(":feature:reminders"))
    implementation(project(":surface:tile"))
    testImplementation(project(":core:testing"))
}
