package com.thatht137.fightingclub

import android.content.Context
import android.os.Environment
import android.util.Log
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Cleans up temporary camera capture JPEGs left behind by Capacitor's
 * BridgeWebChromeClient for HTML file inputs with capture.
 *
 * Capacitor creates `JPEG_yyyyMMdd_HHmmss_*.jpg` under app-private
 * `files/Pictures/` and never deletes them after upload or cancellation.
 * Running a startup sweep with a conservative grace window reclaims those
 * files without risking a photo currently being captured if Android restarts
 * the app process while the system camera is open.
 */
internal object WebCaptureTempCleaner {

    private const val TAG = "WebCaptureTempCleaner"
    private val CAPACITOR_CAPTURE_FILENAME = Regex("""^JPEG_\d{8}_\d{6}_.+\.jpg$""")
    internal val DEFAULT_MIN_AGE_MS: Long = TimeUnit.MINUTES.toMillis(30)

    fun cleanAsync(context: Context) {
        val appContext = context.applicationContext
        Thread(
            {
                runCatching {
                    val picturesDir = appContext.getExternalFilesDir(Environment.DIRECTORY_PICTURES)
                    val deletedCount = cleanDirectory(picturesDir)
                    if (deletedCount > 0) {
                        Log.i(TAG, "Cleaned $deletedCount stale WebView capture temp file(s)")
                    }
                }.onFailure { error ->
                    Log.w(TAG, "Failed to clean WebView capture temp files", error)
                }
            },
            "orahako-capture-cleanup",
        ).apply {
            isDaemon = true
            start()
        }
    }

    internal fun cleanDirectory(
        directory: File?,
        nowMs: Long = System.currentTimeMillis(),
        minAgeMs: Long = DEFAULT_MIN_AGE_MS,
    ): Int {
        if (directory == null || !directory.isDirectory) {
            return 0
        }
        val entries = directory.listFiles() ?: return 0
        var deletedCount = 0
        for (entry in entries) {
            if (!entry.isFile) continue
            if (!CAPACITOR_CAPTURE_FILENAME.matches(entry.name)) continue
            val lastModified = entry.lastModified()
            if (lastModified <= 0L) continue
            if (nowMs - lastModified < minAgeMs) continue
            if (entry.delete()) {
                deletedCount += 1
            }
        }
        return deletedCount
    }
}
