package com.husarp.ota

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.husarp.lexling.R
import com.husarp.ota.core.UpdateActivation
import kotlin.math.roundToInt
import kotlin.random.Random

internal class StartupScreen(context: Context, private val onHidden: () -> Unit = {}) : FrameLayout(context) {
    private val Int.dp get() = (this * resources.displayMetrics.density).roundToInt()
    private val scattered = Random.nextBoolean()
    private var art: Bitmap? = null
    private var triedArtwork = false
    private val artBounds = RectF()
    private val artPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val fade = Paint()
    private var bottomInset = 0
    private val handler = Handler(Looper.getMainLooper())
    private var firstDrawAt = 0L
    private var finishing = false
    private var keepMinimum = false
    private var fillAnimator: ValueAnimator? = null
    private var hidePosted = false
    private val hide = Runnable {
        cancelDismissal()
        visibility = GONE
        onHidden()
    }
    private val wordmark = startupAsset("wordmark font") { resources.getFont(R.font.lexling_wordmark) }
    private val progressSkin = startupAsset("progress drawable") { context.getDrawable(R.drawable.startup_progress) }

    private val brand = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
    }
    private val status = TextView(context).apply {
        textSize = 14f
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        visibility = GONE
    }
    private val name = TextView(context).apply {
        text = SpannableString("LEX/LING").apply {
            setSpan(ForegroundColorSpan(NativeLook.accent), 3, 4, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        setTextColor(Color.WHITE)
        wordmark?.let { typeface = it }
        letterSpacing = -.025f
        includeFontPadding = false
        gravity = Gravity.CENTER
    }
    private val bar = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
        layoutDirection = View.LAYOUT_DIRECTION_LTR
        setPadding(0, 0, 0, 0)
        progressTintList = null
        progressBackgroundTintList = null
        indeterminateTintList = ColorStateList.valueOf(NativeLook.accent)
        progressSkin?.let { progressDrawable = it }
    }

    init {
        isClickable = true
        elevation = 8.dp.toFloat()
        visibility = GONE
        setBackgroundColor(Color.BLACK)
        addView(brand, LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL))
        brand.addView(status, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { bottomMargin = 12.dp })
        brand.addView(name)
        brand.addView(bar, LinearLayout.LayoutParams(1, 4.dp).apply { topMargin = 24.dp })

        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            if (bottomInset != safe.bottom) {
                bottomInset = safe.bottom
                requestLayout()
            }
            setPadding(safe.left, safe.top, safe.right, 0)
            insets
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        if (!triedArtwork && width > 0 && height > 0) {
            triedArtwork = true
            if (wordmark != null && progressSkin != null) {
                art = startupAsset("artwork") {
                    BitmapFactory.decodeResource(resources, if (scattered) R.drawable.startup_scattered else R.drawable.startup_single)
                }
            }
        }
        val safeWidth = (width - paddingLeft - paddingRight).coerceAtLeast(1)
        val brandWidth = minOf(safeWidth, height).coerceAtLeast(1)
        val titleSize = (brandWidth * .16f).coerceIn(46.dp.toFloat(), 74.dp.toFloat())
        if (name.textSize != titleSize) name.setTextSize(TypedValue.COMPLEX_UNIT_PX, titleSize)
        val plain = art == null
        if (plain) status.visibility = VISIBLE
        (brand.layoutParams as LayoutParams).apply {
            this.width = brandWidth
            this.gravity = if (plain) Gravity.CENTER else Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            bottomMargin = if (plain) 0 else maxOf((height * .08f).roundToInt(), bottomInset + 8.dp)
        }
        bar.layoutParams.width = (brandWidth * .36f).roundToInt().coerceAtLeast(1)
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        val bitmap = art ?: return
        if (w == 0 || h == 0) return
        // Scattered spans the portrait screen from the top. L Tile uses a centered cover crop.
        val scale = if (scattered) minOf(w.toFloat(), h * .65f) / bitmap.width
            else maxOf(w.toFloat() / bitmap.width, h.toFloat() / bitmap.height)
        val artWidth = bitmap.width * scale
        val artHeight = bitmap.height * scale
        val left = (w - artWidth) / 2
        val top = if (scattered) 0f else (h - artHeight) / 2
        artBounds.set(left, top, left + artWidth, top + artHeight)
        val shader = startupAsset("artwork fade") {
            if (scattered) {
                LinearGradient(0f, h * .55f, 0f, h * .82f, Color.TRANSPARENT, Color.BLACK, Shader.TileMode.CLAMP)
            } else {
                LinearGradient(0f, 0f, 0f, h.toFloat(),
                    intArrayOf(Color.TRANSPARENT, 0x5C000000, 0xDB000000.toInt()),
                    floatArrayOf(.55f, .78f, 1f), Shader.TileMode.CLAMP)
            }
        }
        if (shader == null) usePlainScreen() else fade.shader = shader
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val bitmap = art ?: return
        val drawn = startupAsset("artwork draw") {
            canvas.drawBitmap(bitmap, null, artBounds, artPaint)
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), fade)
        }
        if (drawn == null) usePlainScreen()
    }

    override fun dispatchDraw(canvas: Canvas) {
        super.dispatchDraw(canvas)
        if (firstDrawAt == 0L) firstDrawAt = SystemClock.uptimeMillis()
        // Let a frame draw the full bar before hiding the overlay.
        if (finishing && fillAnimator == null && !hidePosted) scheduleHide()
    }

    private fun scheduleHide() {
        hidePosted = true
        handler.removeCallbacks(hide)
        if (keepMinimum && art != null) handler.postAtTime(hide, firstDrawAt + 1_000L)
        else handler.post(hide)
    }

    fun dismiss(keepMinimum: Boolean) {
        if (visibility != VISIBLE) return
        if (finishing) {
            if (this.keepMinimum && !keepMinimum) {
                this.keepMinimum = false
                if (hidePosted) scheduleHide()
            }
            return
        }
        finishing = true
        this.keepMinimum = keepMinimum
        val percent = if (bar.isIndeterminate) 0 else (100f * bar.progress / bar.max).roundToInt()
        bar.isIndeterminate = false
        bar.max = 100
        bar.progress = percent
        if (percent == bar.max || !ValueAnimator.areAnimatorsEnabled()) {
            finishFill()
            return
        }
        fillAnimator = ValueAnimator.ofInt(percent, bar.max).apply {
            duration = 275L
            addUpdateListener { bar.progress = it.animatedValue as Int }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) { finishFill() }
            })
        }
        fillAnimator?.start()
    }

    private fun finishFill() {
        fillAnimator = null
        bar.progress = bar.max
        invalidate()
    }

    private fun cancelDismissal() {
        fillAnimator?.removeAllListeners()
        fillAnimator?.cancel()
        fillAnimator = null
        handler.removeCallbacks(hide)
        hidePosted = false
        finishing = false
    }

    override fun onDetachedFromWindow() {
        cancelDismissal()
        super.onDetachedFromWindow()
    }

    private fun usePlainScreen() {
        art = null
        fade.shader = null
        requestLayout()
        invalidate()
    }

    private inline fun <T> startupAsset(name: String, load: () -> T?): T? {
        try {
            return load().also { if (it == null) Log.w("LexlingStartup", "Startup $name is unavailable") }
        } catch (e: RuntimeException) {
            Log.w("LexlingStartup", "Could not load startup $name", e)
        } catch (e: OutOfMemoryError) {
            Log.w("LexlingStartup", "Insufficient memory for startup $name", e)
        }
        return null
    }

    fun show(version: String, step: String, work: UpdateActivation.Progress? = null) {
        if (finishing) cancelDismissal()
        if (visibility != VISIBLE) firstDrawAt = 0L
        val appName = context.getString(R.string.app_name)
        name.contentDescription = if (work == null) "$appName. $step" else appName
        status.visibility = if (work != null || (triedArtwork && art == null)) VISIBLE else GONE
        if (status.text != step) status.text = step
        bar.contentDescription = version
        bar.importantForAccessibility = if (work == null) IMPORTANT_FOR_ACCESSIBILITY_NO else IMPORTANT_FOR_ACCESSIBILITY_AUTO
        val total = work?.total ?: 0
        bar.isIndeterminate = work != null && total == 0
        if (!bar.isIndeterminate) {
            bar.max = if (total > 0) total else 100
            bar.progress = work?.done ?: 58
        }
        visibility = VISIBLE
    }
}
