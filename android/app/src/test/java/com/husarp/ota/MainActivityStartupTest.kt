package com.husarp.ota

import android.content.pm.PackageInfo
import android.graphics.Canvas
import android.graphics.Insets
import android.graphics.Rect
import android.os.Looper
import android.view.DisplayCutout
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.ServiceWorkerWebSettings
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import java.time.Duration
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowWebView

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = OtaApplication::class, shadows = [MainActivityStartupTest.TestServiceWorkerController::class])
class MainActivityStartupTest {
    @Implements(ServiceWorkerController::class)
    class TestServiceWorkerController {
        companion object {
            @JvmStatic @Implementation
            fun getInstance(): ServiceWorkerController = object : ServiceWorkerController() {
                override fun getServiceWorkerWebSettings(): ServiceWorkerWebSettings = error("Unused in this test")
                override fun setServiceWorkerClient(client: ServiceWorkerClient?) = Unit
            }
        }
    }

    @Test fun navigationBarOverlaysWebViewWhenKeyboardCloses() {
        ShadowWebView.setCurrentWebViewPackage(PackageInfo().apply {
            packageName = "com.google.android.webview"
            versionName = "130.0.0.0"
        })
        Robolectric.buildActivity(MainActivity::class.java).use { controller ->
            val activity = controller.create().get()
            val web = activity.bridge.webView
            val host = web.parent as View
            val nav = WindowInsets.Type.navigationBars()
            val ime = WindowInsets.Type.ime()
            val status = WindowInsets.Type.statusBars()
            val cutout = DisplayCutout(Insets.of(0, 0, 0, 12), null, null, null, Rect(100, 788, 180, 800))
            val bars = WindowInsets.Builder()
                .setInsets(nav, Insets.of(0, 0, 0, 48)).setVisible(nav, true)
                .setInsets(status, Insets.of(0, 24, 0, 0)).setVisible(status, true)
                .setDisplayCutout(cutout)
            val systemBars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
            systemBars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT

            val typing = host.dispatchApplyWindowInsets(bars
                .setInsets(ime, Insets.of(0, 0, 0, 300)).setVisible(ime, true).build())
            assertEquals(300, typing.getInsets(ime).bottom)
            assertEquals(Insets.NONE, typing.getInsets(nav))
            assertEquals(WindowInsetsControllerCompat.BEHAVIOR_DEFAULT, systemBars.systemBarsBehavior)

            val closed = host.dispatchApplyWindowInsets(bars.setInsets(ime, Insets.NONE).setVisible(ime, false).build())
            assertEquals(Insets.NONE, closed.getInsets(nav or ime))
            assertEquals(24, closed.getInsets(status).top)
            assertEquals(12, closed.displayCutout?.safeInsetBottom)
            assertEquals(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE, systemBars.systemBarsBehavior)
            val cssBottom = 12 / activity.resources.displayMetrics.density
            val script = shadowOf(web).lastEvaluatedJavascript
            assertTrue(script.contains("'--safe-area-inset-bottom','${cssBottom}px'"))
            assertTrue(script.contains("ota-window-insets"))
        }
    }

    @Test fun preparationFinishesAfterResumeWithTheSameBridge() {
        ShadowWebView.setCurrentWebViewPackage(PackageInfo().apply {
            packageName = "com.google.android.webview"
            versionName = "130.0.0.0"
        })
        val app = RuntimeEnvironment.getApplication() as OtaApplication
        app.startingBuiltIn = true
        val updater = app.updater
        val main = shadowOf(Looper.getMainLooper())
        Robolectric.buildActivity(MainActivity::class.java).use { controller ->
            val activity = controller.get()
            var prepared = false
            synchronized(updater.engine) {
                // Keep the worker in reconciliation until this activity is already RESUMED.
                controller.create().start().resume().visible()
                assertEquals(Lifecycle.State.RESUMED, activity.lifecycle.currentState)
                assertTrue(updater.launching)
                assertNotNull(activity.bridge)
                main.idle()
                assertEquals("https://localhost/ota-startup.html", shadowOf(activity.bridge.webView).lastLoadedUrl)
                updater.prepareLaunch { prepared = true }
                main.idleFor(Duration.ofSeconds(20))
                assertFalse(prepared)
                assertFalse(StartupCrashGuard(app).safeMode)
            }
            val bridge = activity.bridge
            val web = bridge.webView
            val overlay = activity.findViewById<ViewGroup>(android.R.id.content).let { content ->
                (0 until content.childCount).map(content::getChildAt).filterIsInstance<StartupScreen>().single()
            }
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
            while (!prepared && System.nanoTime() < deadline) {
                main.idle()
                if (!prepared) Thread.sleep(10)
            }

            assertTrue("Cold launch preparation did not finish", prepared)
            assertEquals(Lifecycle.State.RESUMED, activity.lifecycle.currentState)
            assertSame(bridge, activity.bridge)
            assertEquals("https://localhost/", shadowOf(web).lastLoadedUrl)
            web.webViewClient.onPageCommitVisible(web, bridge.appUrl)
            assertEquals(View.VISIBLE, overlay.visibility)
            web.webViewClient.onPageCommitVisible(web, "https://localhost/")
            assertEquals(View.VISIBLE, overlay.visibility)
            main.idleFor(Duration.ofMillis(350))
            overlay.draw(Canvas())
            main.idleFor(Duration.ofSeconds(1))
            assertEquals(View.GONE, overlay.visibility)
        }
    }
}
