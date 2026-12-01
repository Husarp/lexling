package com.husarp.ota.core

const val MIB = 1024L * 1024
const val SMALL_FIX_LIMIT = 5L * MIB
const val LEGACY_CHECK_FREQUENCY = "6h"
val CHECK_FREQUENCIES = listOf("open", "1h", "6h", "24h")
/** -1 = unlimited, 0 = never (mobile only). Limits count transfer bytes. */
data class UpdateSettings(
    val smallFixes: Boolean = true,
    val majorUpdates: Boolean = false,
    val shellUpdates: Boolean = true,
    val wifiLimitMb: Int = 20,
    val mobileLimitMb: Int = 5,
    val setupAnswered: Boolean = false,
    val checkFrequency: String = "open",
    val waitForUpdates: Boolean = true
) {
    fun validate(): UpdateSettings {
        require(checkFrequency in CHECK_FREQUENCIES) { "Invalid check frequency" }
        require(wifiLimitMb in listOf(5,20,50,100,-1)) { "Invalid Wi-Fi limit" }
        require(mobileLimitMb in listOf(0,5,20,50,-1)) { "Invalid mobile limit" }
        return this
    }
    val periodicHours: Long? get() = checkFrequency.removeSuffix("h").toLongOrNull()
    fun allowsBytes(bytes: Long, unmetered: Boolean): Boolean {
        val limit = if(unmetered) wifiLimitMb else mobileLimitMb
        return limit == -1 || (limit > 0 && bytes <= limit * 1_000_000L)
    }
}
fun migrateCheckFrequency(value: String) = when (value) {
    "manual" -> LEGACY_CHECK_FREQUENCY
    else -> value
}

fun migrateUpdateSettings(oldAutomatic: Boolean?) = UpdateSettings(
    smallFixes = oldAutomatic != false, majorUpdates = false
)
fun automaticDownload(settings: UpdateSettings, kind: String, bytes: Long, unmetered: Boolean, critical: Boolean = false): Boolean {
    // Automatic downloads start after update settings are saved.
    if (!settings.setupAnswered) return false
    val smallFix = kind == "fix" && bytes <= SMALL_FIX_LIMIT
    if (critical) return true
    val enabled = when {
        kind == "shell" -> settings.shellUpdates // Off: offer Later / Update; the user decides.
        smallFix -> settings.smallFixes
        else -> settings.majorUpdates
    }
    return enabled && settings.allowsBytes(bytes, unmetered)
}
fun automaticShellInstall(settings: UpdateSettings) = settings.setupAnswered && settings.shellUpdates
