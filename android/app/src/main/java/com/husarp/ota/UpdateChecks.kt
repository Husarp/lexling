package com.husarp.ota

import android.content.Context
import android.net.ConnectivityManager
import com.getcapacitor.JSObject
import com.husarp.lexling.R
import com.husarp.ota.core.*
import java.text.DateFormat
import java.util.Date
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

class UpdateChecks(context: Context, private val log: EventLog,
                   private val now: () -> Long = System::currentTimeMillis, private val changed: () -> Unit) {
    private val prefs = context.getSharedPreferences("ota-checks", Context.MODE_PRIVATE)
    private val firstObservedAt = prefs.getLong("firstObservedAt", 0).takeIf { it > 0 }
        ?: now().also { prefs.edit().putLong("firstObservedAt", it).apply() }
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    private val manualNotices = CheckNoticeGate()
    private val automaticNotices = CheckNoticeGate()
    private var automaticNoticeClaimed = false

    private fun connected() = connectivity.activeNetwork != null

    fun <Manifest> fetch(channel: CheckChannel, url: String, transport: Transport,
                         manual: Boolean = false, reportFailure: Boolean = true,
                         verify: (DownloadedManifest) -> Manifest): Pair<DownloadedManifest, Manifest>? {
        // The signed release channels can be unpublished.
        val (source, manifest) = checked(channel, manual, reportFailure,
            { fetchManifest(url, transport, log, allowMissing = true) }) { it?.let(verify) }
        return if (source != null && manifest != null) source to manifest else null
    }

    private fun <Source, Manifest> checked(channel: CheckChannel, manual: Boolean, reportFailure: Boolean,
        fetch: () -> Source, verify: (Source) -> Manifest): Pair<Source, Manifest> {
        prefs.edit().putLong("$channel.attempt", now()).apply()
        val result = try {
            verifyUpdateCheck(::connected, fetch, verify)
        } catch (error: CheckException) {
            failure(channel, error, manual, reportFailure)
            throw error
        }
        success(channel)
        return result
    }

    @Synchronized private fun failure(channel: CheckChannel, error: CheckException, manual: Boolean, reportFailure: Boolean) {
        prefs.edit().putString("$channel.error", error.failure.name).apply()
        if (error.failure == CheckFailure.OFFLINE) {
            manualNotices.succeeded(channel)
            automaticNotices.succeeded(channel)
        } else if (reportFailure) {
            if (manual) {
                automaticNotices.succeeded(channel)
                manualNotices.failed(channel, error.failure, manual = true)
            } else if (!automaticNoticeClaimed && automaticNoticeDue(error.failure)) {
                automaticNotices.failed(channel, error.failure, manual = true)
            }
        }
        log.add("$channel: ${error.failure.message}${error.cause?.message?.let { ": $it" }.orEmpty()}")
        changed()
    }

    // Owner 2026-12-02: the game works offline and a single failed check while online is noise, so an automatic
    // connection failure is reported only after two weeks without a successful check, at most once in two weeks.
    // A manual check and a bad signature/manifest still report at once. Same rule as connectionNoticeDue in ota-logic.js.
    private fun automaticNoticeDue(failure: CheckFailure): Boolean {
        if (failure == CheckFailure.MANIFEST) return true
        val gap = TimeUnit.DAYS.toMillis(14)
        val reachedAt = lastSuccess().takeIf { it > 0 } ?: firstObservedAt
        if (now() - reachedAt < gap || now() - prefs.getLong("connectionNoticeAt", 0) < gap) return false
        prefs.edit().putLong("connectionNoticeAt", now()).apply()
        return true
    }

    @Synchronized private fun success(channel: CheckChannel) {
        prefs.edit().putLong("$channel.success", now()).remove("$channel.error").remove("staleNoticeShown").apply()
        manualNotices.succeeded(channel)
        automaticNotices.succeeded(channel)
        changed()
    }

    @Synchronized fun claim(): CheckNotice? {
        manualNotices.claim()?.let { return it }
        return automaticNotices.claim()?.also { automaticNoticeClaimed = true }
    }
    private fun lastSuccess() = CheckChannel.entries.maxOf { prefs.getLong("$it.success", 0) }
    private fun staleSince() = (lastSuccess().takeIf { it > 0 } ?: firstObservedAt)
        .takeIf { now() - it > TimeUnit.DAYS.toMillis(30) }

    @Synchronized fun claimStaleNotice(): Long? {
        if (prefs.getBoolean("staleNoticeShown", false)) return null
        val since = staleSince() ?: return null
        prefs.edit().putBoolean("staleNoticeShown", true).apply()
        return since
    }

    fun hasError() = CheckChannel.entries.any { userError(it) != null }

    private fun error(channel: CheckChannel) = prefs.getString("$channel.error", null)?.let { name ->
        CheckFailure.entries.find { it.name == name }
    }
    private fun userError(channel: CheckChannel) = error(channel)?.takeUnless { it == CheckFailure.OFFLINE }

    fun displayStatus(strings: Context): String {
        if (hasError()) return strings.getString(R.string.ota_check_failed)
        val last = lastSuccess()
        if (last == 0L) return ""
        val time = Instant.ofEpochMilli(last).atZone(ZoneId.systemDefault())
        val locale = strings.resources.configuration.locales[0]
        return if (time.toLocalDate() == LocalDate.now())
            strings.getString(R.string.ota_last_checked_today, time.format(DateTimeFormatter.ofPattern("HH:mm", locale)))
        else strings.getString(R.string.ota_last_checked,
            time.format(DateTimeFormatter.ofPattern("d MMM yyyy HH:mm", locale)))
    }

    fun summary(includeOffline: Boolean = true): String = CheckChannel.entries.firstNotNullOfOrNull {
        if (includeOffline) error(it) else userError(it)
    }?.message ?: run {
        val last = lastSuccess()
        if (last == 0L) "Last checked: never" else "Last checked: ${DateFormat.getDateTimeInstance().format(Date(last))}"
    }

    @Synchronized fun snapshot(checking: Boolean = false) = JSObject().apply {
        for (channel in CheckChannel.entries) {
            val failure = userError(channel)
            val last = prefs.getLong("$channel.success", 0)
            put(channel.name.lowercase(), JSObject()
                .put("lastAttemptAt", if (error(channel) == CheckFailure.OFFLINE) last else prefs.getLong("$channel.attempt", last))
                .put("lastSuccessAt", last)
                .put("error", failure?.message)
                .put("code", failure?.name))
        }
        put("summary", summary(includeOffline = false))
        put("failed", hasError())
        put("noticePending", manualNotices.hasPending() || automaticNotices.hasPending())
        val since = staleSince()
        put("staleSince", since ?: 0L)
        put("stalePending", !checking && since != null && !prefs.getBoolean("staleNoticeShown", false))
    }
}

internal fun Context.checkFailureText(failure: CheckFailure) = getString(when (failure) {
    CheckFailure.OFFLINE -> R.string.ota_check_failed
    CheckFailure.UNREACHABLE -> R.string.ota_check_unreachable
    CheckFailure.TIMEOUT -> R.string.ota_check_timeout
    CheckFailure.TLS -> R.string.ota_check_tls
    CheckFailure.NOT_FOUND -> R.string.ota_check_not_found
    CheckFailure.DENIED -> R.string.ota_check_denied
    CheckFailure.RATE_LIMITED -> R.string.ota_check_rate_limited
    CheckFailure.SERVER -> R.string.ota_check_server
    CheckFailure.MANIFEST -> R.string.ota_check_invalid
})
