package com.example.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.example.data.local.AppPreferences
import com.example.data.local.DownloadEntity
import com.example.data.local.LocalLibraryRepository
import com.example.data.model.AudioStreamOption
import com.example.data.model.PlayerEngineMode
import com.example.data.model.PreferredFormat
import com.example.data.model.PreferredResolution
import com.example.data.model.SponsorSegment
import com.example.data.model.StreamDetails
import com.example.data.model.VideoItem
import com.example.data.model.VideoStreamOption
import com.example.data.remote.YouTubeRepository
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

data class SkippedSegmentNotice(
    val segment: SponsorSegment,
    val returnPositionMs: Long
)

data class PlayerUiState(
    val isVisible: Boolean = false,
    val isMinimized: Boolean = false,
    val isFullscreen: Boolean = false,
    val isLoading: Boolean = false,
    val currentVideo: VideoItem? = null,
    val streamDetails: StreamDetails? = null,
    val engineMode: PlayerEngineMode = PlayerEngineMode.EXOPLAYER_NATIVE,
    val selectedQualityLabel: String = "Auto",
    val isAudioOnlyMode: Boolean = false,
    val isPlaying: Boolean = false,
    val currentPositionMs: Long = 0L,
    val durationMs: Long = 0L,
    val bufferedPositionMs: Long = 0L,
    val playbackSpeed: Float = 1.0f,
    val sponsorSegments: List<SponsorSegment> = emptyList(),
    val lastSkippedNotice: SkippedSegmentNotice? = null,
    val errorMessage: String? = null,
    val requiresSignIn: Boolean = false
)

private data class PendingMediaRequest(
    val url: String,
    val videoId: String,
    val title: String,
    val channelName: String,
    val thumbnailUrl: String,
    val seekMs: Long
)

class PlayerController(
    private val context: Context,
    private val youtubeRepository: YouTubeRepository,
    private val libraryRepository: LocalLibraryRepository,
    private val preferences: AppPreferences
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _state = MutableStateFlow(PlayerUiState())
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    private val _mediaController = MutableStateFlow<MediaController?>(null)
    val mediaController: StateFlow<MediaController?> = _mediaController.asStateFlow()

    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var pendingRequest: PendingMediaRequest? = null
    private var loadJob: Job? = null
    private var progressJob: Job? = null
    private var historyTickCounter = 0
    private val skippedSegmentUuids = mutableSetOf<String>()

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _state.update { it.copy(isPlaying = isPlaying) }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            val ctrl = _mediaController.value ?: return
            val dur = ctrl.duration.takeIf { it > 0L } ?: _state.value.durationMs
            _state.update { it.copy(durationMs = dur) }
            if (playbackState == Player.STATE_ENDED) {
                val nextVideo = _state.value.streamDetails?.relatedVideos?.firstOrNull()
                if (nextVideo != null && _state.value.engineMode == PlayerEngineMode.EXOPLAYER_NATIVE) {
                    scope.launch {
                        if (preferences.current().autoPlayNext) {
                            playVideo(nextVideo, audioOnly = _state.value.isAudioOnlyMode)
                        }
                    }
                }
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val current = _state.value.currentVideo
            if (current != null && _state.value.engineMode == PlayerEngineMode.EXOPLAYER_NATIVE) {
                _state.update {
                    it.copy(
                        isLoading = false,
                        engineMode = PlayerEngineMode.YOUTUBE_EMBED_FALLBACK,
                        selectedQualityLabel = "YouTube Live Embed",
                        errorMessage = null
                    )
                }
            } else {
                _state.update { it.copy(isLoading = false, errorMessage = error.message ?: "Playback error") }
            }
        }
    }

    private fun ensureControllerConnected() {
        if (_mediaController.value != null || controllerFuture != null) return
        runCatching {
            val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
            val future = MediaController.Builder(context, token).buildAsync()
            controllerFuture = future
            future.addListener(
                {
                    runCatching {
                        val controller = future.get()
                        controller.addListener(playerListener)
                        _mediaController.value = controller
                        pendingRequest?.let { req ->
                            pendingRequest = null
                            applyMediaRequest(controller, req)
                        }
                    }.onFailure {
                        controllerFuture = null
                        if (_state.value.currentVideo != null && _state.value.engineMode == PlayerEngineMode.EXOPLAYER_NATIVE) {
                            _state.update {
                                it.copy(
                                    isLoading = false,
                                    engineMode = PlayerEngineMode.YOUTUBE_EMBED_FALLBACK,
                                    selectedQualityLabel = "YouTube Live Embed"
                                )
                            }
                        }
                    }
                },
                ContextCompat.getMainExecutor(context)
            )
        }
        startProgressLoopIfNeeded()
    }

    private fun startProgressLoopIfNeeded() {
        if (progressJob?.isActive == true) return
        progressJob = scope.launch {
            while (isActive) {
                val ctrl = _mediaController.value
                val st = _state.value
                if (ctrl != null && st.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK &&
                    st.engineMode != PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK && st.currentVideo != null) {
                    val pos = ctrl.currentPosition.coerceAtLeast(0L)
                    val dur = ctrl.duration.takeIf { it > 0L }
                        ?: (st.streamDetails?.durationSeconds?.times(1000L) ?: 0L)
                    val buf = ctrl.bufferedPosition.coerceAtLeast(0L)
                    _state.update {
                        it.copy(
                            currentPositionMs = pos,
                            durationMs = dur,
                            bufferedPositionMs = buf,
                            isPlaying = ctrl.isPlaying
                        )
                    }

                    if (ctrl.isPlaying && st.sponsorSegments.isNotEmpty()) {
                        val posSec = pos / 1000.0
                        val hit = st.sponsorSegments.firstOrNull { seg ->
                            !skippedSegmentUuids.contains(seg.uuid) &&
                                posSec >= seg.startSeconds &&
                                posSec < seg.endSeconds - 0.5
                        }
                        if (hit != null) {
                            skippedSegmentUuids.add(hit.uuid)
                            val targetMs = (hit.endSeconds * 1000.0).toLong()
                            ctrl.seekTo(targetMs)
                            _state.update {
                                it.copy(
                                    lastSkippedNotice = SkippedSegmentNotice(
                                        segment = hit,
                                        returnPositionMs = pos
                                    )
                                )
                            }
                        }
                    }

                    historyTickCounter++
                    if (historyTickCounter >= 8 && pos > 2000L) {
                        historyTickCounter = 0
                        val vid = st.currentVideo.id
                        scope.launch(Dispatchers.IO) {
                            runCatching { libraryRepository.updateWatchPosition(vid, pos) }
                        }
                    }
                }
                delay(500L)
            }
        }
    }

    fun playVideo(video: VideoItem, audioOnly: Boolean = false) {
        ensureControllerConnected()
        loadJob?.cancel()
        skippedSegmentUuids.clear()
        _state.update {
            it.copy(
                isVisible = true,
                isMinimized = false,
                isLoading = true,
                currentVideo = video,
                streamDetails = null,
                isAudioOnlyMode = audioOnly,
                currentPositionMs = 0L,
                durationMs = video.durationSeconds * 1000L,
                sponsorSegments = emptyList(),
                lastSkippedNotice = null,
                errorMessage = null,
                requiresSignIn = false
            )
        }

        loadJob = scope.launch {
            val settings = preferences.current()
            val savedPosMs = runCatching { libraryRepository.getSavedPositionMs(video.id) }.getOrDefault(0L)

            val localDownload = runCatching { libraryRepository.getCompletedDownload(video.id) }.getOrNull()
            if (localDownload != null && File(localDownload.localPath).exists()) {
                val meta = youtubeRepository.fetchStreamDetails(video.id, video)
                playLocalFileInternal(localDownload, video, meta, savedPosMs)
                return@launch
            }

            launch(Dispatchers.IO) {
                runCatching {
                    libraryRepository.recordWatchHistory(
                        videoId = video.id,
                        title = video.title,
                        channelName = video.channelName,
                        channelId = video.channelId,
                        thumbnailUrl = video.thumbnailUrl,
                        durationSeconds = video.durationSeconds,
                        positionMs = savedPosMs
                    )
                }
            }

            val (details, segments) = coroutineScope {
                val detailsDef = async { youtubeRepository.fetchStreamDetails(video.id, video) }
                val segmentsDef = async { youtubeRepository.fetchSponsorSegments(video.id) }
                detailsDef.await() to segmentsDef.await()
            }

            launch(Dispatchers.IO) {
                runCatching {
                    libraryRepository.recordWatchHistory(
                        videoId = details.videoId,
                        title = details.title,
                        channelName = details.channelName,
                        channelId = details.channelId,
                        thumbnailUrl = details.thumbnailUrl,
                        durationSeconds = details.durationSeconds,
                        positionMs = savedPosMs
                    )
                }
            }

            val selectedUrl: String?
            val selectedLabel: String
            if (audioOnly) {
                val bestAudio = pickBestAudioStream(details.audioStreams)
                selectedUrl = bestAudio?.url ?: details.hlsUrl
                selectedLabel = bestAudio?.qualityLabel ?: "Audio"
            } else {
                val bestVideo = pickBestVideoStream(
                    details.videoStreams,
                    settings.preferredFormat,
                    settings.defaultResolution
                )
                selectedUrl = bestVideo?.url ?: details.hlsUrl
                selectedLabel = bestVideo?.let { "${it.qualityLabel} (${if (it.mimeType.contains("mp4")) "MP4" else "WebM"})" }
                    ?: if (details.hlsUrl != null) "HLS Auto" else "YouTube Player"
            }

            if (selectedUrl != null) {
                startExoPlayerStream(
                    url = selectedUrl,
                    videoId = details.videoId,
                    title = details.title,
                    channelName = details.channelName,
                    thumbnailUrl = details.thumbnailUrl,
                    seekMs = savedPosMs
                )
                _state.update {
                    it.copy(
                        isLoading = false,
                        currentVideo = video.copy(
                            title = details.title,
                            channelName = details.channelName,
                            channelId = details.channelId,
                            channelAvatarUrl = details.channelAvatarUrl,
                            durationSeconds = details.durationSeconds
                        ),
                        streamDetails = details,
                        engineMode = PlayerEngineMode.EXOPLAYER_NATIVE,
                        selectedQualityLabel = selectedLabel,
                        sponsorSegments = segments,
                        durationMs = details.durationSeconds * 1000L
                    )
                }
            } else {
                _mediaController.value?.pause()
                _mediaController.value?.clearMediaItems()
                _state.update {
                    it.copy(
                        isLoading = false,
                        currentVideo = video.copy(
                            title = details.title,
                            channelName = details.channelName,
                            channelId = details.channelId,
                            channelAvatarUrl = details.channelAvatarUrl
                        ),
                        streamDetails = details,
                        engineMode = PlayerEngineMode.YOUTUBE_EMBED_FALLBACK,
                        selectedQualityLabel = "YouTube Player",
                        sponsorSegments = segments,
                        requiresSignIn = details.requiresSignIn
                    )
                }
            }
        }
    }

    fun playOfflineDownload(download: DownloadEntity) {
        ensureControllerConnected()
        val file = File(download.localPath)
        if (!file.exists()) {
            _state.update { it.copy(errorMessage = "Downloaded file not found on disk.") }
            return
        }
        loadJob?.cancel()
        val video = VideoItem(
            id = download.videoId,
            title = download.title,
            channelName = download.channelName,
            channelId = "",
            thumbnailUrl = download.thumbnailUrl
        )
        _state.update {
            it.copy(
                isVisible = true,
                isMinimized = false,
                isLoading = false,
                currentVideo = video,
                streamDetails = null,
                engineMode = PlayerEngineMode.LOCAL_DOWNLOAD,
                selectedQualityLabel = "Offline • ${download.formatLabel}",
                isAudioOnlyMode = download.isAudioOnly,
                sponsorSegments = emptyList(),
                errorMessage = null
            )
        }
        startExoPlayerStream(
            url = Uri.fromFile(file).toString(),
            videoId = download.videoId,
            title = download.title,
            channelName = download.channelName,
            thumbnailUrl = download.thumbnailUrl,
            seekMs = 0L
        )
    }

    private fun playLocalFileInternal(
        download: DownloadEntity,
        video: VideoItem,
        details: StreamDetails,
        savedPosMs: Long
    ) {
        startExoPlayerStream(
            url = Uri.fromFile(File(download.localPath)).toString(),
            videoId = video.id,
            title = details.title,
            channelName = details.channelName,
            thumbnailUrl = details.thumbnailUrl,
            seekMs = savedPosMs
        )
        _state.update {
            it.copy(
                isLoading = false,
                streamDetails = details,
                engineMode = PlayerEngineMode.LOCAL_DOWNLOAD,
                selectedQualityLabel = "Offline • ${download.formatLabel}",
                isAudioOnlyMode = download.isAudioOnly
            )
        }
    }

    private fun startExoPlayerStream(
        url: String,
        videoId: String,
        title: String,
        channelName: String,
        thumbnailUrl: String,
        seekMs: Long
    ) {
        val req = PendingMediaRequest(url, videoId, title, channelName, thumbnailUrl, seekMs)
        val ctrl = _mediaController.value
        if (ctrl == null) {
            pendingRequest = req
            ensureControllerConnected()
            return
        }
        applyMediaRequest(ctrl, req)
    }

    private fun applyMediaRequest(ctrl: MediaController, req: PendingMediaRequest) {
        val metadata = MediaMetadata.Builder()
            .setTitle(req.title)
            .setArtist(req.channelName)
            .setArtworkUri(Uri.parse(req.thumbnailUrl))
            .build()
        val mediaItem = MediaItem.Builder()
            .setMediaId(req.videoId)
            .setUri(req.url)
            .setMediaMetadata(metadata)
            .build()
        ctrl.setMediaItem(mediaItem)
        if (req.seekMs > 2000L) {
            ctrl.seekTo(req.seekMs)
        }
        ctrl.prepare()
        ctrl.playWhenReady = true
    }

    fun selectVideoStream(option: VideoStreamOption) {
        val details = _state.value.streamDetails ?: return
        val pos = _mediaController.value?.currentPosition ?: _state.value.currentPositionMs
        startExoPlayerStream(
            url = option.url,
            videoId = details.videoId,
            title = details.title,
            channelName = details.channelName,
            thumbnailUrl = details.thumbnailUrl,
            seekMs = pos
        )
        _state.update {
            it.copy(
                engineMode = PlayerEngineMode.EXOPLAYER_NATIVE,
                isAudioOnlyMode = false,
                selectedQualityLabel = "${option.qualityLabel} (${if (option.mimeType.contains("mp4")) "MP4" else "WebM"})",
                errorMessage = null
            )
        }
    }

    fun switchToAudioOnly() {
        val details = _state.value.streamDetails ?: return
        val bestAudio = pickBestAudioStream(details.audioStreams) ?: return
        val pos = _mediaController.value?.currentPosition ?: _state.value.currentPositionMs
        startExoPlayerStream(
            url = bestAudio.url,
            videoId = details.videoId,
            title = details.title,
            channelName = details.channelName,
            thumbnailUrl = details.thumbnailUrl,
            seekMs = pos
        )
        _state.update {
            it.copy(
                engineMode = PlayerEngineMode.EXOPLAYER_NATIVE,
                isAudioOnlyMode = true,
                selectedQualityLabel = "Audio • ${bestAudio.qualityLabel}",
                errorMessage = null
            )
        }
    }

    fun switchToEmbedFallback() {
        _mediaController.value?.pause()
        _state.update {
            it.copy(
                engineMode = PlayerEngineMode.YOUTUBE_EMBED_FALLBACK,
                selectedQualityLabel = "Embed Player",
                errorMessage = null
            )
        }
    }

    fun switchToMobileWebFallback() {
        _mediaController.value?.pause()
        _state.update {
            it.copy(
                engineMode = PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK,
                selectedQualityLabel = "Web Player",
                errorMessage = null
            )
        }
    }

    fun retryCurrentVideoAfterAuth() {
        val video = _state.value.currentVideo ?: return
        val audioOnly = _state.value.isAudioOnlyMode
        _state.update { it.copy(requiresSignIn = false, isMinimized = false) }
        playVideo(video, audioOnly = audioOnly)
    }

    fun togglePlayPause() {
        val ctrl = _mediaController.value ?: return
        if (ctrl.isPlaying) ctrl.pause() else ctrl.play()
    }

    fun seekTo(positionMs: Long) {
        _mediaController.value?.seekTo(positionMs.coerceAtLeast(0L))
    }

    fun seekRelative(deltaMs: Long) {
        val ctrl = _mediaController.value ?: return
        val target = (ctrl.currentPosition + deltaMs).coerceIn(0L, ctrl.duration.coerceAtLeast(0L))
        ctrl.seekTo(target)
    }

    fun setPlaybackSpeed(speed: Float) {
        _mediaController.value?.setPlaybackSpeed(speed)
        _state.update { it.copy(playbackSpeed = speed) }
    }

    fun undoLastSponsorSkip() {
        val notice = _state.value.lastSkippedNotice ?: return
        _mediaController.value?.seekTo(notice.returnPositionMs)
        _state.update { it.copy(lastSkippedNotice = null) }
    }

    fun dismissSkipNotice() {
        _state.update { it.copy(lastSkippedNotice = null) }
    }

    fun setMinimized(minimized: Boolean) {
        _state.update { it.copy(isMinimized = minimized, isFullscreen = if (minimized) false else it.isFullscreen) }
    }

    fun setFullscreen(fullscreen: Boolean) {
        _state.update { it.copy(isFullscreen = fullscreen, isMinimized = if (fullscreen) false else it.isMinimized) }
    }

    fun closePlayer() {
        loadJob?.cancel()
        pendingRequest = null
        _mediaController.value?.stop()
        _mediaController.value?.clearMediaItems()
        _state.value = PlayerUiState()
    }

    fun onAppBackgrounded(backgroundPlayEnabled: Boolean) {
        if (!backgroundPlayEnabled &&
            _state.value.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK &&
            _state.value.engineMode != PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK
        ) {
            _mediaController.value?.pause()
        }
    }

    private fun pickBestVideoStream(
        streams: List<VideoStreamOption>,
        preferredFormat: PreferredFormat,
        preferredResolution: PreferredResolution
    ): VideoStreamOption? {
        val muxed = streams.filter { !it.isVideoOnly }
        val pool = muxed.ifEmpty { streams }
        if (pool.isEmpty()) return null

        val formatFiltered = when (preferredFormat) {
            PreferredFormat.MP4_H264 -> pool.filter {
                it.mimeType.contains("mp4", ignoreCase = true) ||
                    it.codec.contains("avc", ignoreCase = true)
            }.ifEmpty { pool }
            PreferredFormat.WEBM_VP9 -> pool.filter {
                it.mimeType.contains("webm", ignoreCase = true) ||
                    it.codec.contains("vp9", ignoreCase = true)
            }.ifEmpty { pool }
            PreferredFormat.AUTO -> pool
        }

        val withinCap = formatFiltered.filter { it.height <= preferredResolution.maxHeight }
        return withinCap.maxByOrNull { it.height }
            ?: formatFiltered.minByOrNull { it.height }
    }

    private fun pickBestAudioStream(streams: List<AudioStreamOption>): AudioStreamOption? {
        if (streams.isEmpty()) return null
        val m4a = streams.filter { it.mimeType.contains("mp4", ignoreCase = true) }
        return (m4a.ifEmpty { streams }).maxByOrNull { it.bitrate }
    }

    fun release() {
        progressJob?.cancel()
        loadJob?.cancel()
        controllerFuture?.let { MediaController.releaseFuture(it) }
    }
}
