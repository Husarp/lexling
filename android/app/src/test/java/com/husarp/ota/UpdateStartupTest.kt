package com.husarp.ota

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkInfo
import android.os.Looper
import androidx.work.Configuration
import androidx.work.WorkManager
import com.getcapacitor.JSObject
import com.husarp.lexling.R
import com.husarp.ota.core.BundleFile
import com.husarp.ota.core.CheckChannel
import com.husarp.ota.core.CheckException
import com.husarp.ota.core.Engine
import com.husarp.ota.core.EventLog
import com.husarp.ota.core.HttpStatusException
import com.husarp.ota.core.Manifest
import com.husarp.ota.core.ManifestVerifier
import com.husarp.ota.core.Transport
import com.husarp.ota.core.atomicWrite
import com.husarp.ota.core.json
import java.io.IOException
import java.util.concurrent.TimeUnit
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetworkInfo

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class UpdateStartupTest {
    private val app: Context get() = RuntimeEnvironment.getApplication()
    private val prefs get() = app.getSharedPreferences(UPDATE_SETTINGS_PREFERENCES, Context.MODE_PRIVATE)
    @get:Rule val tmp = TemporaryFolder()

    @Test fun fullDownloadNoticeUsesLocalizedDecimalMegabytes() {
        val english = NativeStrings.context(app, "en")
        val polish = NativeStrings.context(app, "pl")
        assertEquals("Full Android app download · 24.7 MB", english.apkDownloadNote(24_700_000))
        assertEquals("Pobranie całej aplikacji Android · 24,7 MB", polish.apkDownloadNote(24_700_000))
        assertEquals("Full Android app download", english.apkDownloadNote(-1))
        assertEquals("", english.apkDownloadNote(0))
    }

    @Test fun freshInstallPersistsAndAdvertisesOpen() {
        val updater = updater()
        assertEquals("open", updater.updateSettings().checkFrequency)
        assertEquals("open", prefs.getString("checkFrequency", null))
        assertEquals("[\"open\",\"1h\",\"6h\",\"24h\"]", updater.settingsJson().getJSONArray("checkFrequencies").toString())
        assertEquals("open", updater().updateSettings().checkFrequency)
    }

    @Test fun existingPreferencesWithoutFrequencyKeepSixHoursAndOtherSettings() {
        prefs.edit().putBoolean("automatic", false).putBoolean("setupAnswered", true).putInt("mobileLimitMb", 0).apply()
        val settings = updater().updateSettings()
        assertEquals("6h", settings.checkFrequency)
        assertEquals("6h", prefs.getString("checkFrequency", null))
        assertFalse(settings.smallFixes)
        assertTrue(settings.setupAnswered)
        assertEquals(0, settings.mobileLimitMb)
    }

    @Test fun existingStateWithoutPreferencesKeepsSixHours() {
        val engine = engine()
        engine.coldStart()
        assertEquals("6h", updater(engine).updateSettings().checkFrequency)
        assertEquals("6h", prefs.getString("checkFrequency", null))
    }

    @Test fun resetFromMaintenanceKeepsUpdateSettings() {
        prefs.edit().putBoolean("setupAnswered", true).putBoolean("smallFixes", false)
            .putInt("mobileLimitMb", 0).putString("checkFrequency", "24h").apply()
        val updater = updater()
        val before = updater.updateSettings()
        var completed = false

        assertTrue(updater.restart(reset = true) { completed = true })
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (updater.isBusy() && System.nanoTime() < deadline) Thread.sleep(10)
        shadowOf(Looper.getMainLooper()).idle()

        assertTrue(completed)
        assertEquals(before, updater.updateSettings())
        assertEquals(before, updater().updateSettings())
    }

    @Test fun storedFrequenciesAreKeptAndUnsupportedValuesResolveToSixHours() {
        for (frequency in listOf("1h", "6h", "24h", "open", "manual", "garbled")) {
            prefs.edit().putString("checkFrequency", frequency).apply()
            val expected = if (frequency in listOf("manual", "garbled")) "6h" else frequency
            assertEquals(expected, updater().updateSettings().checkFrequency)
            assertEquals(expected, prefs.getString("checkFrequency", null))
        }
        prefs.edit().putInt("checkFrequency", 6).apply()
        assertEquals("6h", updater().updateSettings().checkFrequency)
    }

    @Test fun openChecksOnColdStartAndOnReturnToForeground() {
        shadowOf(app.getSystemService(ConnectivityManager::class.java)).setActiveNetworkInfo(null)
        val updater = updater()
        fun checkCount() = updater.engine.log.read().lineSequence().count { "Check started (background/start)" in it }

        updater.setForeground(true)
        updater.prepareLaunch {}
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (updater.launching && System.nanoTime() < deadline) Thread.sleep(10)
        assertFalse(updater.launching)
        assertEquals(1, checkCount())

        updater.setForeground(false)
        updater.setForeground(true)
        while (updater.isBusy() && System.nanoTime() < deadline) Thread.sleep(10)
        assertEquals(2, checkCount())
    }

    @Config(application = OtaApplication::class)
    @Test fun openCancelsPeriodicWorkAndHourlyChoiceSchedulesItAgain() {
        shadowOf(app.getSystemService(ConnectivityManager::class.java)).setActiveNetworkInfo(null)
        if (!WorkManager.isInitialized()) WorkManager.initialize(app, Configuration.Builder().build())
        val manager = WorkManager.getInstance(app)
        val otaApp = app as OtaApplication
        fun activePeriodicWork() = manager.getWorkInfosForUniqueWork("ota-6h").get(10, TimeUnit.SECONDS)
            .filterNot { it.state.isFinished }
        fun frequency(value: String) = otaApp.updater.setUpdateSettings(JSObject().put("checkFrequency", value))

        otaApp.bundleSelected()
        assertTrue(activePeriodicWork().isEmpty())
        frequency("1h")
        assertEquals(TimeUnit.HOURS.toMillis(1), activePeriodicWork().single().periodicityInfo?.repeatIntervalMillis)
        frequency("open")
        assertTrue(activePeriodicWork().isEmpty())
        frequency("24h")
        assertEquals(TimeUnit.HOURS.toMillis(24), activePeriodicWork().single().periodicityInfo?.repeatIntervalMillis)
    }

    @Test fun youngStagedFixForAnUninstalledMainVersionWaitsAndCanBeUsedForRecovery() {
        val updater = updater()
        val engine = updater.engine
        val young = stage(engine, "0.75.1")

        assertTrue(updater.settingsJson().getBoolean("waitForUpdates"))
        assertNull(updater.info().optJSONObject("staged"))
        assertEquals(young.version, engine.snapshot().pending)

        updater.prepareLaunch(startingBuiltIn = true, recovery = true) {}
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (updater.launching && System.nanoTime() < deadline) Thread.sleep(10)
        assertEquals(young.version, updater.launch.version)
    }

    @Test fun youngStagedFixForTheInstalledWebVersionIsOfferedAndAppliedImmediately() {
        val engine = engine()
        val main = stage(engine, "0.75.0", kind = "feature")
        val installed = engine.coldStart()
        assertEquals(main.version, installed.version)
        assertTrue(engine.ready(installed.version, installed.token))
        val young = stage(engine, "0.75.1")
        val updater = updater(engine)

        assertEquals(young.version, updater.info().getJSONObject("staged").getString("version"))
        updater.prepareLaunch(startingBuiltIn = true) {}
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (updater.launching && System.nanoTime() < deadline) Thread.sleep(10)
        assertEquals(young.version, updater.launch.version)
    }

    @Test fun failedCheckAndThrowingObserversDoNotEscapeTheMainThread() {
        shadowOf(app.getSystemService(ConnectivityManager::class.java)).setActiveNetworkInfo(null)
        val updater = updater()
        var notified = false
        updater.onChange = { throw IllegalStateException("native notice failed") }
        updater.eventListeners.add { _, _ -> throw IOException("web listener failed") }
        updater.eventListeners.add { name, _ -> notified = name == "updateStateChanged" }

        requireNotNull(updater.check()).get(10, TimeUnit.SECONDS)
        shadowOf(Looper.getMainLooper()).idle()

        assertFalse(updater.lastCheckSucceeded)
        assertFalse(updater.shell.lastCheckSucceeded)
        assertFalse(updater.checks.hasError())
        assertTrue(notified)
        val logs = updater.engine.log.read()
        assertTrue(logs.contains("native notice failed"))
        assertTrue(logs.contains("web listener failed"))
    }

    @Test fun staleReminderSurvivesRecreationAndResetsOnAnySuccessfulChannelCheck() {
        val log = EventLog(tmp.newFile())
        val connectivity = shadowOf(app.getSystemService(ConnectivityManager::class.java))
        val first = 100L
        val month = TimeUnit.DAYS.toMillis(30)
        var now = first
        fun checks() = UpdateChecks(app, log, { now }) {}
        val tracker = checks()
        val url = "https://github.com/Husarp/lexling/releases/download/shell-channel/shell.json"
        val unpublished = Transport { _, _ -> throw HttpStatusException(404) }

        connectivity.setActiveNetworkInfo(null)
        assertThrows(CheckException::class.java) {
            tracker.fetch(CheckChannel.SHELL, url, unpublished, manual = true) { it }
        }
        assertFalse(tracker.hasError())
        assertNull(tracker.claim())
        now += month
        assertFalse(tracker.snapshot().getBoolean("stalePending"))
        assertNull(tracker.claimStaleNotice())
        now++
        assertTrue(tracker.snapshot().getBoolean("stalePending"))
        assertEquals(first, tracker.claimStaleNotice())
        val reopened = checks()
        assertNull(reopened.claimStaleNotice())

        connectivity.setActiveNetworkInfo(ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, NetworkInfo.State.CONNECTED))
        assertNull(reopened.fetch(CheckChannel.SHELL, url, unpublished) { it })
        assertEquals(now, reopened.snapshot().getJSONObject("shell").getLong("lastSuccessAt"))
        assertFalse(reopened.snapshot().getBoolean("stalePending"))
        val success = now
        now += month + 1
        assertEquals(success, reopened.claimStaleNotice())
        assertNull(tracker.claimStaleNotice())
    }

    @Test fun automaticConnectionFailureStaysQuietForTwoWeeks() {
        val log = EventLog(tmp.newFile())
        shadowOf(app.getSystemService(ConnectivityManager::class.java)).setActiveNetworkInfo(ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, NetworkInfo.State.CONNECTED))
        val weeks = TimeUnit.DAYS.toMillis(14)
        var now = 100L
        fun checks() = UpdateChecks(app, log, { now }) {}
        val url = "https://github.com/Husarp/lexling/releases/download/shell-channel/shell.json"
        val failing = Transport { _, _ -> throw HttpStatusException(500) }
        fun fail(tracker: UpdateChecks, manual: Boolean = false) =
            assertThrows(CheckException::class.java) { tracker.fetch(CheckChannel.SHELL, url, failing, manual = manual) { it } }

        val first = checks(); fail(first)
        assertNull(first.claim())
        now += weeks - 1
        val later = checks(); fail(later)
        assertNull(later.claim())
        now += 2
        val due = checks(); fail(due)
        assertNotNull(due.claim())
        val again = checks(); fail(again)
        assertNull(again.claim())
        fail(again, manual = true)
        assertNotNull(again.claim())
    }

    @Test fun polishUpdateStringsAcceptTheArgumentsPassedByNativeCode() {
        val pl = NativeStrings.context(app, "pl")
        val version = "0.74.0"
        val versions = pl.getString(R.string.ota_combined_versions, version, "0.74.1")
        assertTrue(versions.contains(version) && versions.contains("0.74.1"))
        val singleString = listOf(
            R.string.ota_start_failed, R.string.ota_notification_channel, R.string.ota_notification_installed_text,
            R.string.ota_notification_open_version, R.string.ota_installing_version, R.string.ota_install_update,
            R.string.ota_get_update, R.string.ota_rollback_title, R.string.ota_rollback_blocked,
            R.string.ota_rollback_text, R.string.ota_downloading, R.string.ota_startup_fix_ready,
            R.string.ota_app_ready_version, R.string.ota_ready_version,
            R.string.ota_lexling_version, R.string.ota_android_version, R.string.ota_ready_combined,
            R.string.ota_last_checked_today, R.string.ota_last_checked
        )
        for (id in singleString) assertTrue(pl.getString(id, version).contains(version))
        assertTrue(pl.getString(R.string.ota_versions, version, "0.74.1").contains("0.74.1"))
        assertTrue(pl.getString(R.string.ota_startup_fix_offer, version, "3 MiB").contains("3 MiB"))
        assertTrue(pl.getString(R.string.ota_megabytes, 20).contains("20"))
        assertTrue(pl.getString(R.string.ota_speed_bytes, 123L).contains("123"))
        assertTrue(pl.getString(R.string.ota_progress_percent, 42).contains("42%"))
        assertEquals("654 kB/s", pl.getString(R.string.ota_speed_kb, 654.4))   // whole kB (owner 2026-12-03)
        for (id in listOf(R.string.ota_speed_mb, R.string.ota_amount_mb)) {
            assertTrue(pl.getString(id, 1.5).contains("1,5"))
        }
        assertTrue(pl.getString(R.string.ota_download_amount, 1.5, 2.5).contains("2,5"))
    }

    private fun updater(engine: Engine = engine()) = Updater(app, engine, ManifestVerifier(ByteArray(32)))

    private fun stage(engine: Engine, version: String, kind: String = "fix"): Manifest {
        val bundle = engine.embedded.copy(version = version, kind = kind, publishedAt = System.currentTimeMillis())
        val staging = engine.root.resolve("staging/$version")
        atomicWrite(staging.resolve("bundle.json"), json.toJson(bundle).toByteArray())
        engine.commit(bundle, staging)
        return bundle
    }

    private fun engine(): Engine {
        val root = tmp.newFolder()
        val embedded = Manifest(version = "0.74.0", minShellApi = 2, releasedAt = 0, expiresAt = Long.MAX_VALUE,
            kind = "feature", message = "", files = listOf(BundleFile("index.html", "0".repeat(64), 0, "index")))
        return Engine(root, embedded, 2, EventLog(root.resolve("updater.log")))
    }
}
