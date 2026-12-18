package com.example.data.download

import android.content.Context
import android.net.Uri
import android.os.Environment
import com.example.data.local.DownloadEntity
import com.example.data.local.DownloadStatus
import com.example.data.local.LocalLibraryRepository
import com.example.data.remote.NetworkModule
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class VideoDownloadManager(
    private val context: Context,
    private val networkModule: NetworkModule,
    private val libraryRepository: LocalLibraryRepository
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val activeJobs = ConcurrentHashMap<String, Job>()

    private fun downloadsDirectory(): File {
        val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
        return File(dir, "NovaPipeMedia").apply { if (!exists()) mkdirs() }
    }

    fun startDownload(
        videoId: String,
        title: String,
        channelName: String,
        thumbnailUrl: String,
        streamUrl: String,
        formatLabel: String,
        mimeType: String,
        isAudioOnly: Boolean
    ): String {
        val downloadId = UUID.randomUUID().toString()
        val ext = when {
            isAudioOnly && mimeType.contains("webm", ignoreCase = true) -> "webm"
            isAudioOnly -> "m4a"
            mimeType.contains("webm", ignoreCase = true) -> "webm"
            else -> "mp4"
        }
        val safeName = title.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(48).ifBlank { videoId }
        val targetFile = File(downloadsDirectory(), "${safeName}_${videoId}_${downloadId.take(6)}.$ext")

        val entity = DownloadEntity(
            id = downloadId,
            videoId = videoId,
            title = title,
            channelName = channelName,
            thumbnailUrl = thumbnailUrl,
            formatLabel = formatLabel,
            isAudioOnly = isAudioOnly,
            localPath = targetFile.absolutePath,
            mimeType = mimeType,
            totalBytes = 0L,
            downloadedBytes = 0L,
            status = DownloadStatus.QUEUED.name
        )

        val job = scope.launch {
            libraryRepository.upsertDownload(entity)
            try {
                libraryRepository.updateDownloadProgress(downloadId, 0L, 0L, DownloadStatus.DOWNLOADING.name)
                val request = Request.Builder().url(streamUrl).get().build()
                networkModule.downloadClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        throw IllegalStateException("HTTP ${response.code} downloading media")
                    }
                    val body = response.body ?: throw IllegalStateException("Empty download stream")
                    val total = body.contentLength()
                    var downloaded = 0L
                    var lastReportTime = 0L

                    body.byteStream().use { input ->
                        FileOutputStream(targetFile).use { output ->
                            val buffer = ByteArray(16 * 1024)
                            while (true) {
                                val read = input.read(buffer)
                                if (read == -1) break
                                output.write(buffer, 0, read)
                                downloaded += read
                                val now = System.currentTimeMillis()
                                if (now - lastReportTime >= 250L) {
                                    lastReportTime = now
                                    libraryRepository.updateDownloadProgress(
                                        id = downloadId,
                                        downloaded = downloaded,
                                        total = total,
                                        status = DownloadStatus.DOWNLOADING.name
                                    )
                                }
                            }
                            output.flush()
                        }
                    }

                    libraryRepository.updateDownloadProgress(
                        id = downloadId,
                        downloaded = downloaded,
                        total = if (total > 0L) total else downloaded,
                        status = DownloadStatus.COMPLETED.name
                    )
                }
            } catch (t: Throwable) {
                runCatching { if (targetFile.exists()) targetFile.delete() }
                val status = if (t is kotlinx.coroutines.CancellationException) {
                    DownloadStatus.CANCELLED.name
                } else {
                    DownloadStatus.FAILED.name
                }
                libraryRepository.updateDownloadProgress(
                    id = downloadId,
                    downloaded = 0L,
                    total = 0L,
                    status = status,
                    error = t.message ?: "Download failed"
                )
            } finally {
                activeJobs.remove(downloadId)
            }
        }
        activeJobs[downloadId] = job
        return downloadId
    }

    fun cancelDownload(downloadId: String) {
        activeJobs[downloadId]?.cancel()
        activeJobs.remove(downloadId)
        scope.launch {
            libraryRepository.updateDownloadProgress(downloadId, 0L, 0L, DownloadStatus.CANCELLED.name)
        }
    }

    fun deleteDownload(download: DownloadEntity) {
        activeJobs[download.id]?.cancel()
        activeJobs.remove(download.id)
        scope.launch {
            runCatching {
                val f = File(download.localPath)
                if (f.exists()) f.delete()
            }
            libraryRepository.deleteDownloadRecord(download.id)
        }
    }

    suspend fun exportDownloadToUri(download: DownloadEntity, destUri: Uri): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                val src = File(download.localPath)
                require(src.exists()) { "Downloaded file no longer exists on disk." }
                context.contentResolver.openOutputStream(destUri)?.use { out ->
                    FileInputStream(src).use { input ->
                        input.copyTo(out, bufferSize = 16 * 1024)
                    }
                } ?: error("Unable to open destination file.")
                Unit
            }
        }
}
