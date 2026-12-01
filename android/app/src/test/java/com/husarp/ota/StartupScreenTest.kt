package com.husarp.ota

import android.animation.ValueAnimator
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.ProgressBar
import com.husarp.lexling.R
import com.husarp.ota.StartupScreen.Stage
import com.husarp.ota.core.UpdateActivation
import java.io.ByteArrayInputStream
import java.time.Duration
import java.util.concurrent.TimeUnit.MILLISECONDS
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowChoreographer
import org.robolectric.util.ReflectionHelpers
import org.robolectric.util.ReflectionHelpers.ClassParameter

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class StartupScreenTest {
    private val app: Context get() = RuntimeEnvironment.getApplication()

    @Before fun paceFrames() {
        ShadowChoreographer.setPaused(true)
        ShadowChoreographer.setFrameDelay(Duration.ofMillis(16))
    }

    @Test fun packagedArtworkFontAndDrawablesLoad() {
        for (id in listOf(R.drawable.startup_scattered, R.drawable.startup_single)) {
            val bitmap = requireNotNull(BitmapFactory.decodeResource(app.resources, id))
            assertEquals(608, bitmap.width)
            assertEquals(1080, bitmap.height)
        }
        assertNotNull(app.resources.getFont(R.font.lexling_wordmark))
        assertNotNull(app.getDrawable(R.drawable.startup_progress))
        val icon = requireNotNull(app.getDrawable(R.drawable.ic_stat_update))
        val pixels = Bitmap.createBitmap(24, 24, Bitmap.Config.ARGB_8888)
        icon.setBounds(0, 0, 24, 24)
        icon.draw(Canvas(pixels))
        assertTrue(Color.alpha(pixels.getPixel(4, 12)) > 0)
        assertNotEquals(Color.BLACK, draw(StartupScreen(app)).getPixel(180, 120))
    }

    @Test fun undecodableArtworkKeepsThePlainScreenAndProgress() {
        val screen = StartupScreen(withResources(object : DelegatingResources(app.resources) {
            override fun openRawResource(id: Int, value: android.util.TypedValue) =
                ByteArrayInputStream(byteArrayOf())
        }))
        assertEquals(Color.BLACK, draw(screen).getPixel(180, 120))
        assertEquals(View.VISIBLE, screen.visibility)
        val brand = screen.getChildAt(0) as ViewGroup
        assertEquals(160, (brand.getChildAt(2) as ProgressBar).progress)
    }

    @Test fun wordmarkFontLoadFailureKeepsThePlainScreen() {
        val screen = StartupScreen(withResources(object : DelegatingResources(app.resources) {
            override fun getFont(id: Int): android.graphics.Typeface =
                throw NotFoundException("Wordmark font unavailable")
        }))
        assertEquals(Color.BLACK, draw(screen).getPixel(180, 120))
        assertEquals(View.VISIBLE, screen.visibility)
    }

    @Test fun minimumStartsWithFirstDrawEvenWhenAnimationsAreDisabled() {
        setAnimatorScale(0f)
        try {
            val screen = StartupScreen(app)
            screen.show("0.74.0", "Ładowanie", Stage.LOADING)
            screen.dismiss(keepMinimum = true)
            assertEquals(progressBar(screen).max, progressBar(screen).progress)
            advance(300)
            drawFrame(screen)
            advance(999)
            assertEquals(View.VISIBLE, screen.visibility)
            advance(1)
            assertEquals(View.GONE, screen.visibility)
        } finally {
            setAnimatorScale(1f)
        }
    }

    @Test fun startupMilestonesAdvanceWithOrWithoutFileCounts() {
        val screen = StartupScreen(app)
        val bar = progressBar(screen)
        val version = "0.74.0"
        val checking = UpdateActivation.Progress(version, UpdateActivation.Step.CHECKING_FILES)
        val applying = UpdateActivation.Progress(version, UpdateActivation.Step.APPLYING)

        screen.show(version, "Loading", Stage.PREPARING)
        assertEquals(0, bar.progress)
        screen.show(version, "Checking", Stage.CHECKING_FILES, checking)
        assertFalse(bar.isIndeterminate)
        assertEquals(100, bar.progress)
        screen.show(version, "Checking", Stage.CHECKING_FILES, checking.copy(done = 2, total = 4))
        assertEquals(150, bar.progress)
        screen.show(version, "Applying", Stage.APPLYING, applying)
        assertEquals(200, bar.progress)
        screen.show(version, "Loading", Stage.PREPARING)
        assertEquals(200, bar.progress)
        screen.show(version, "Loading", Stage.LOADING)
        assertEquals(300, bar.progress)
        screen.show(version, "Starting", Stage.STARTING)
        assertEquals(400, bar.progress)
        assertFalse(bar.isIndeterminate)
    }

    @Test fun progressFillsBeforeHideEvenWithoutTheMinimum() {
        val screen = StartupScreen(app)
        val frame = draw(screen)
        val bar = progressBar(screen)
        screen.dismiss(keepMinimum = false)
        assertEquals(160, bar.progress)
        repeat(9) { advance(16) }
        assertTrue("Expected partial fill, got ${bar.progress} of ${bar.max}", bar.progress in 161 until bar.max)
        assertEquals(View.VISIBLE, screen.visibility)
        repeat(11) { advance(16) }
        assertEquals(bar.max, bar.progress)
        assertEquals(View.VISIBLE, screen.visibility)
        screen.draw(Canvas(frame))
        advance(0)
        assertEquals(View.GONE, screen.visibility)
    }

    @Test fun artworkFallbackFillsWithoutTheMinimum() {
        val screen = StartupScreen(withResources(object : DelegatingResources(app.resources) {
            override fun getFont(id: Int): android.graphics.Typeface = throw NotFoundException()
        }))
        val frame = draw(screen)
        screen.dismiss(keepMinimum = true)
        repeat(20) { advance(16) }
        assertEquals(progressBar(screen).max, progressBar(screen).progress)
        screen.draw(Canvas(frame))
        advance(0)
        assertEquals(View.GONE, screen.visibility)
    }

    private fun advance(millis: Long) = shadowOf(Looper.getMainLooper()).idleFor(millis, MILLISECONDS)

    private fun setAnimatorScale(scale: Float) {
        ReflectionHelpers.callStaticMethod<Unit>(ValueAnimator::class.java, "setDurationScale", ClassParameter.from(Float::class.java, scale))
    }

    private fun progressBar(screen: StartupScreen) = (screen.getChildAt(0) as ViewGroup).getChildAt(2) as ProgressBar

    private fun draw(screen: StartupScreen): Bitmap {
        screen.show("0.74.0", "Sprawdzanie", Stage.CHECKING_FILES,
            UpdateActivation.Progress("0.74.0", UpdateActivation.Step.CHECKING_FILES, 3, 5))
        return drawFrame(screen)
    }

    private fun drawFrame(screen: StartupScreen): Bitmap {
        val width = View.MeasureSpec.makeMeasureSpec(360, View.MeasureSpec.EXACTLY)
        val height = View.MeasureSpec.makeMeasureSpec(640, View.MeasureSpec.EXACTLY)
        screen.measure(width, height)
        screen.layout(0, 0, 360, 640)
        return Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888).also { screen.draw(Canvas(it)) }
    }

    private fun withResources(resources: Resources): Context = object : ContextWrapper(app) {
        override fun getResources() = resources
    }

    @Suppress("DEPRECATION")
    private open class DelegatingResources(base: Resources) :
        Resources(base.assets, base.displayMetrics, base.configuration)
}
