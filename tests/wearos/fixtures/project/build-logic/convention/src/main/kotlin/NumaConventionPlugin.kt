import com.android.build.api.dsl.CommonExtension
import org.gradle.api.Plugin
import org.gradle.api.Project

class NumaConventionPlugin : Plugin<Project> {
    override fun apply(target: Project) {
        target.extensions.configure(CommonExtension::class.java) {
            compileSdk { version = release(37) { minorApiLevel = 2 } }
            defaultConfig {
                minSdk = 33
            }
        }
    }
}

object NumaSdk {
    const val targetSdk = 36
}
