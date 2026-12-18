plugins {
  id("com.android.application")
}

android {
  namespace = "com.manve.demo360"
  compileSdk = 36

  defaultConfig {
    applicationId = "com.manve.demo360"
    minSdk = 26
    targetSdk = 36
    versionCode = 1
    versionName = "0.1-demo"
  }

  // The app ships the tablet UI straight from presenter/tablet-ui, so the
  // browser preview and the APK can never drift apart. Edit the web files
  // there, rebuild, and the app picks them up.
  sourceSets {
    getByName("main") {
      assets.srcDir("../../tablet-ui")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}

dependencies {
  // Pinned to what tv-signage-player already uses, so the build resolves
  // from the local Gradle cache instead of webkit's older core.
  implementation("androidx.core:core:1.18.0")
  implementation("androidx.webkit:webkit:1.14.0")
  implementation("androidx.core:core-splashscreen:1.0.1")
}
