package com.husarp.ota

import android.app.Application
import android.graphics.Color
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.ProgressBar
import com.husarp.lexling.R
import com.husarp.ota.core.UpdateBannerPhase
import com.husarp.ota.core.UpdateBannerStep
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class NativeUpdateBannerTest {
    @Test fun accentChangesRecolorDownloadAndInstallingHasNoProgress() {
        val app = RuntimeEnvironment.getApplication()
        val host = FrameLayout(app)
        var dismissed: String? = null
        val banner = NativeUpdateBanner(host) { dismissed = it }
        val download = UpdateBannerItem("download", "Downloading", "", percent = 45, downloading = true,
            step = UpdateBannerStep("web:2", UpdateBannerPhase.DOWNLOADING))

        fun render(item: UpdateBannerItem) = banner.render(item, 0, 0, 0)
        fun row() = host.getChildAt(0) as ViewGroup
        fun body() = row().getChildAt(1) as ViewGroup
        fun bar() = body().getChildAt(1) as ProgressBar

        render(download)
        assertEquals(NativeLook.accent, bar().progressTintList?.defaultColor)
        NativeLook.saveAppearance(app, false, "en", "#49566A")
        render(download)
        val accent = Color.rgb(73, 86, 106)
        assertEquals(accent, bar().progressTintList?.defaultColor)
        assertEquals(accent, (row().getChildAt(0) as ImageView).imageTintList?.defaultColor)
        assertEquals(45, bar().progress)
        NativeLook.saveAppearance(app, false, "en", null)
        assertEquals(accent, NativeLook.accent(app))

        val close = row().getChildAt(2) as ImageButton
        assertEquals(app.getString(R.string.ota_dismiss_notice), close.contentDescription)
        close.performClick()
        assertEquals(download.key, dismissed)

        render(UpdateBannerItem("install", "Installing", "", percent = 45, installing = true))
        assertEquals(1, body().childCount)
        assertEquals(2, row().childCount)
    }
}
