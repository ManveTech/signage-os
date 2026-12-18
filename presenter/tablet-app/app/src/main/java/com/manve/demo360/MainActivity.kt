package com.manve.demo360

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.TextView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

/**
 * MANVE Demo 360°: a full-screen WebView around presenter/tablet-ui.
 *
 * The UI is served from the APK's assets through WebViewAssetLoader on an
 * https origin, not file://, so localStorage, blob: images and WebGL behave
 * exactly as they do in the browser preview.
 */
class MainActivity : Activity() {

  private var web: WebView? = null
  private var pageReady = false
  private var pendingFiles: ValueCallback<Array<Uri>>? = null

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    // Hold the native splash until the page has loaded, so there's no blank
    // frame between it and the web splash.
    installSplashScreen().setKeepOnScreenCondition { !pageReady }
    super.onCreate(savedInstanceState)

    // The manifest keeps the app off phones in Google Play, but a sideloaded
    // APK installs anywhere. Below 600dp the layout was never designed to
    // work, so say so instead of showing a broken screen.
    if (resources.configuration.smallestScreenWidthDp < 600) {
      pageReady = true
      setContentView(TextView(this).apply {
        text = getString(R.string.tablet_only)
        gravity = Gravity.CENTER
        textSize = 18f
        setPadding(48, 48, 48, 48)
        setTextColor(Color.WHITE)
        setBackgroundColor(Color.parseColor("#0A0C11"))
      })
      return
    }

    goImmersive()

    val assets = WebViewAssetLoader.Builder()
      .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
      .build()

    web = WebView(this).apply {
      setBackgroundColor(Color.parseColor("#0A0C11"))
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      settings.mediaPlaybackRequiresUserGesture = false
      // Lets the page tell it's inside the app (it hides its own
      // full-screen button, which a WebView can't honour).
      settings.userAgentString = settings.userAgentString + " ManveDemo360App"
      overScrollMode = View.OVER_SCROLL_NEVER

      webViewClient = object : WebViewClientCompat() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
          assets.shouldInterceptRequest(request.url)

        override fun onPageFinished(view: WebView, url: String) {
          pageReady = true
        }
      }

      // <input type="file"> does nothing in a WebView unless the app opens
      // the picker itself. The tablet UI uses it for "Add from tablet" and
      // "Upload 360 photo".
      webChromeClient = object : WebChromeClient() {
        override fun onShowFileChooser(
          view: WebView,
          callback: ValueCallback<Array<Uri>>,
          params: FileChooserParams,
        ): Boolean {
          pendingFiles?.onReceiveValue(null)
          pendingFiles = callback
          return try {
            startActivityForResult(params.createIntent(), PICK_FILES)
            true
          } catch (e: Exception) {
            pendingFiles = null
            false
          }
        }
      }
      loadUrl("https://appassets.androidplatform.net/index.html")
    }
    setContentView(web)
  }

  @Deprecated("Activity result API needs ComponentActivity; this app avoids AppCompat on purpose.")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == PICK_FILES) {
      pendingFiles?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
      pendingFiles = null
    }
  }

  // Back goes up one screen in the web UI (or closes a sheet); only on the
  // home screen does it leave the app.
  @Deprecated("Kept for API 26-32; there is no predictive back animation to lose here.")
  override fun onBackPressed() {
    val w = web ?: return super.onBackPressed()
    w.evaluateJavascript("window.appBack ? appBack() : false") { handled ->
      if (handled != "true") finish()
    }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && web != null) goImmersive()
  }

  private fun goImmersive() {
    if (Build.VERSION.SDK_INT >= 30) {
      window.insetsController?.let {
        it.hide(WindowInsets.Type.systemBars())
        it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      }
    } else {
      @Suppress("DEPRECATION")
      window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
    }
  }

  override fun onDestroy() {
    web?.destroy()
    super.onDestroy()
  }

  private companion object {
    const val PICK_FILES = 41
  }
}
