package com.thatht137.fightingclub

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class WebCaptureTempCleanerTest {

    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun deletesStaleCapacitorCaptureFilesIncludingZeroByteOnes() {
        val dir = tempFolder.newFolder("Pictures")
        val nowMs = 1_800_000_000_000L
        val minAgeMs = WebCaptureTempCleaner.DEFAULT_MIN_AGE_MS

        val stalePhoto = File(dir, "JPEG_20261214_041500_1234567890.jpg").apply {
            writeBytes(byteArrayOf(1, 2, 3, 4))
            setLastModified(nowMs - minAgeMs - 1_000L)
        }
        val staleCancelledEmpty = File(dir, "JPEG_20261214_041501_9876543210.jpg").apply {
            createNewFile()
            setLastModified(nowMs - minAgeMs)
        }

        val deleted = WebCaptureTempCleaner.cleanDirectory(dir, nowMs = nowMs, minAgeMs = minAgeMs)

        assertEquals(2, deleted)
        assertFalse(stalePhoto.exists())
        assertFalse(staleCancelledEmpty.exists())
    }

    @Test
    fun preservesRecentCaptureFilesAndUnrelatedEntries() {
        val dir = tempFolder.newFolder("Pictures")
        val nowMs = 1_800_000_000_000L
        val minAgeMs = WebCaptureTempCleaner.DEFAULT_MIN_AGE_MS

        val recentCapture = File(dir, "JPEG_20261214_041900_1111111111.jpg").apply {
            writeBytes(byteArrayOf(9, 8, 7))
            setLastModified(nowMs - minAgeMs + 60_000L)
        }
        val unrelatedPhoto = File(dir, "avatar.jpg").apply {
            writeBytes(byteArrayOf(5, 6))
            setLastModified(nowMs - minAgeMs * 10)
        }
        val malformedName = File(dir, "JPEG_20261214_041500_.jpg").apply {
            writeBytes(byteArrayOf(5, 6))
            setLastModified(nowMs - minAgeMs * 10)
        }
        val subDir = File(dir, "JPEG_20261214_041500_dir.jpg").apply {
            mkdir()
            setLastModified(nowMs - minAgeMs * 10)
        }

        val deleted = WebCaptureTempCleaner.cleanDirectory(dir, nowMs = nowMs, minAgeMs = minAgeMs)

        assertEquals(0, deleted)
        assertTrue(recentCapture.exists())
        assertTrue(unrelatedPhoto.exists())
        assertTrue(malformedName.exists())
        assertTrue(subDir.isDirectory)
    }

    @Test
    fun returnsZeroForMissingOrNullDirectory() {
        assertEquals(0, WebCaptureTempCleaner.cleanDirectory(null))
        assertEquals(0, WebCaptureTempCleaner.cleanDirectory(File(tempFolder.root, "nonexistent")))
    }
}
