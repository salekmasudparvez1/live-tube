package com.example.ui.components

import android.annotation.SuppressLint
import android.os.Build
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.HighQuality
import androidx.compose.material.icons.filled.OpenInFull
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Subscriptions
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.example.R
import com.example.data.local.PlaylistEntity
import com.example.data.local.SubscriptionEntity
import com.example.data.model.AudioStreamOption
import com.example.data.model.PlayerEngineMode
import com.example.data.model.SponsorCategory
import com.example.data.model.SponsorSegment
import com.example.data.model.StreamDetails
import com.example.data.model.VideoItem
import com.example.data.model.VideoStreamOption
import com.example.data.remote.formatCompactNumber
import com.example.data.remote.formatDuration
import com.example.player.PlayerController
import com.example.player.PlayerUiState
import com.example.ui.theme.InteractionSegmentColor
import com.example.ui.theme.IntroSegmentColor
import com.example.ui.theme.OutroSegmentColor
import com.example.ui.theme.SelfPromoSegmentColor
import com.example.ui.theme.SponsorSegmentColor
import kotlin.math.roundToInt

@Composable
fun PlayerOverlay(
    playerState: PlayerUiState,
    mediaController: MediaController?,
    playerController: PlayerController,
    subscriptions: List<SubscriptionEntity>,
    playlists: List<Pair<PlaylistEntity, Int>>,
    isInSystemPip: Boolean,
    onRequestSystemPip: () -> Unit,
    onToggleSubscribe: (channelId: String, name: String, avatar: String, isSubscribed: Boolean) -> Unit,
    onOpenChannel: (channelId: String, name: String, avatar: String) -> Unit,
    onStartVideoDownload: (StreamDetails, VideoStreamOption) -> Unit,
    onStartAudioDownload: (StreamDetails, AudioStreamOption) -> Unit,
    onAddToPlaylist: (playlistId: Long, VideoItem) -> Unit,
    onCreatePlaylistAndAdd: (name: String, VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    modifier: Modifier = Modifier
) {
    if (!playerState.isVisible || playerState.currentVideo == null) return

    var isFloatingPopup by remember { mutableStateOf(false) }

    if (isInSystemPip) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
        ) {
            VideoViewport(
                playerState = playerState,
                mediaController = mediaController,
                modifier = Modifier.fillMaxSize()
            )
        }
        return
    }

    if (playerState.isMinimized) {
        if (isFloatingPopup) {
            FloatingPopupPlayer(
                playerState = playerState,
                mediaController = mediaController,
                onTogglePlayPause = { playerController.togglePlayPause() },
                onExpand = {
                    isFloatingPopup = false
                    playerController.setMinimized(false)
                },
                onClose = {
                    isFloatingPopup = false
                    playerController.closePlayer()
                }
            )
        } else {
            DockedMiniPlayer(
                playerState = playerState,
                onExpand = { playerController.setMinimized(false) },
                onTogglePlayPause = { playerController.togglePlayPause() },
                onOpenPopup = { isFloatingPopup = true },
                onClose = { playerController.closePlayer() },
                modifier = modifier
            )
        }
        return
    }

    BackHandler {
        if (playerState.isFullscreen) {
            playerController.setFullscreen(false)
        } else {
            playerController.setMinimized(true)
        }
    }

    ExpandedPlayerSheet(
        playerState = playerState,
        mediaController = mediaController,
        playerController = playerController,
        subscriptions = subscriptions,
        playlists = playlists,
        onEnterFloatingPopup = {
            isFloatingPopup = true
            playerController.setMinimized(true)
        },
        onRequestSystemPip = onRequestSystemPip,
        onToggleSubscribe = onToggleSubscribe,
        onOpenChannel = { id, name, avatar ->
            playerController.setMinimized(true)
            onOpenChannel(id, name, avatar)
        },
        onStartVideoDownload = onStartVideoDownload,
        onStartAudioDownload = onStartAudioDownload,
        onAddToPlaylist = onAddToPlaylist,
        onCreatePlaylistAndAdd = onCreatePlaylistAndAdd,
        onShareVideo = onShareVideo
    )
}

@OptIn(UnstableApi::class)
@Composable
private fun VideoViewport(
    playerState: PlayerUiState,
    mediaController: MediaController?,
    modifier: Modifier = Modifier
) {
    val video = playerState.currentVideo ?: return

    Box(modifier = modifier.background(Color.Black), contentAlignment = Alignment.Center) {
        when {
            playerState.isAudioOnlyMode -> {
                AsyncImage(
                    model = video.thumbnailUrl,
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = 0.55f)),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            imageVector = Icons.Default.Headphones,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(44.dp)
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Background Audio Active",
                            style = MaterialTheme.typography.labelLarge,
                            color = Color.White
                        )
                    }
                }
            }
            playerState.engineMode == PlayerEngineMode.YOUTUBE_EMBED_FALLBACK -> {
                YouTubeEmbedWebView(
                    videoId = video.id,
                    modifier = Modifier.fillMaxSize()
                )
            }
            mediaController != null -> {
                AndroidView(
                    factory = { ctx ->
                        PlayerView(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                            useController = false
                            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                            player = mediaController
                        }
                    },
                    update = { view ->
                        if (view.player !== mediaController) {
                            view.player = mediaController
                        }
                    },
                    modifier = Modifier.fillMaxSize()
                )
            }
            else -> {
                AsyncImage(
                    model = video.thumbnailUrl,
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
        }

        if (playerState.isLoading) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun YouTubeEmbedWebView(
    videoId: String,
    modifier: Modifier = Modifier
) {
    val html = remember(videoId) {
        """
        <!DOCTYPE html>
        <html>
        <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <meta name="referrer" content="strict-origin-when-cross-origin">
        <style>
          * { box-sizing: border-box; }
          html, body { margin:0; padding:0; width:100%; height:100%; background:#000; overflow:hidden; }
          iframe { position:absolute; top:0; left:0; width:100%; height:100%; border:0; }
        </style>
        </head>
        <body>
          <iframe
            id="ytplayer"
            src="https://www.youtube.com/embed/$videoId?autoplay=1&playsinline=1&rel=0&modestbranding=1&fs=1&enablejsapi=1&origin=https://www.youtube.com"
            title="YouTube video player"
            referrerpolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowfullscreen>
          </iframe>
        </body>
        </html>
        """.trimIndent()
    }

    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var isWebLoading by remember(videoId) { mutableStateOf(true) }

    DisposableEffect(videoId) {
        onDispose {
            webViewRef?.onPause()
            webViewRef?.stopLoading()
            webViewRef?.loadUrl("about:blank")
            webViewRef?.destroy()
            webViewRef = null
        }
    }

    Box(modifier = modifier.background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(android.graphics.Color.BLACK)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.loadWithOverviewMode = true
                    settings.useWideViewPort = true
                    settings.cacheMode = WebSettings.LOAD_DEFAULT
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    settings.userAgentString =
                        "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                    android.webkit.CookieManager.getInstance().setAcceptCookie(true)
                    android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            if (newProgress >= 75) {
                                isWebLoading = false
                            }
                        }
                    }
                    webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, url: String?) {
                            isWebLoading = false
                        }

                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: android.webkit.WebResourceRequest?
                        ): Boolean {
                            val host = request?.url?.host.orEmpty()
                            return !(host.contains("youtube.com") ||
                                host.contains("youtube-nocookie.com") ||
                                host.contains("googlevideo.com") ||
                                host.contains("ytimg.com") ||
                                host.contains("google.com"))
                        }
                    }
                    tag = videoId
                    loadDataWithBaseURL(
                        "https://www.youtube.com",
                        html,
                        "text/html",
                        "utf-8",
                        "https://www.youtube.com"
                    )
                    webViewRef = this
                }
            },
            update = { wv ->
                if (wv.tag != videoId) {
                    wv.tag = videoId
                    isWebLoading = true
                    wv.loadDataWithBaseURL(
                        "https://www.youtube.com",
                        html,
                        "text/html",
                        "utf-8",
                        "https://www.youtube.com"
                    )
                }
            },
            modifier = Modifier.fillMaxSize()
        )

        if (isWebLoading) {
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.align(Alignment.Center)
            )
        }
    }
}

@Composable
private fun DockedMiniPlayer(
    playerState: PlayerUiState,
    onExpand: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onOpenPopup: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val video = playerState.currentVideo ?: return

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 6.dp)
            .testTag("mini_player_bar")
            .clickable { onExpand() },
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        tonalElevation = 6.dp,
        shadowElevation = 6.dp
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                AsyncImage(
                    model = video.thumbnailUrl,
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(width = 64.dp, height = 38.dp)
                        .clip(MaterialTheme.shapes.small)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = video.title,
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${video.channelName} • ${playerState.selectedQualityLabel}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onOpenPopup) {
                    Icon(
                        imageVector = Icons.Default.PictureInPictureAlt,
                        contentDescription = "Floating popup player",
                        modifier = Modifier.size(20.dp)
                    )
                }
                if (playerState.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                    IconButton(onClick = onTogglePlayPause) {
                        Icon(
                            imageVector = if (playerState.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                            contentDescription = stringResource(R.string.cd_play_pause),
                            modifier = Modifier.size(24.dp)
                        )
                    }
                }
                IconButton(onClick = onClose) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = stringResource(R.string.cd_close_player),
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
            if (playerState.durationMs > 0L) {
                val fraction = (playerState.currentPositionMs.toFloat() / playerState.durationMs.toFloat()).coerceIn(0f, 1f)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(2.dp)
                        .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(fraction)
                            .height(2.dp)
                            .background(MaterialTheme.colorScheme.primary)
                    )
                }
            }
        }
    }
}

@Composable
private fun FloatingPopupPlayer(
    playerState: PlayerUiState,
    mediaController: MediaController?,
    onTogglePlayPause: () -> Unit,
    onExpand: () -> Unit,
    onClose: () -> Unit
) {
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        val density = LocalDensity.current
        val popupWidthPx = with(density) { 220.dp.toPx() }
        val popupHeightPx = with(density) { 156.dp.toPx() }
        val maxXPx = (constraints.maxWidth - popupWidthPx).coerceAtLeast(0f)
        val maxYPx = (constraints.maxHeight - popupHeightPx).coerceAtLeast(0f)

        var offsetX by remember { mutableFloatStateOf(maxXPx - 24f) }
        var offsetY by remember { mutableFloatStateOf((maxYPx * 0.62f).coerceAtLeast(16f)) }

        Surface(
            modifier = Modifier
                .offset { IntOffset(offsetX.roundToInt(), offsetY.roundToInt()) }
                .width(220.dp)
                .pointerInput(maxXPx, maxYPx) {
                    detectDragGestures { change, dragAmount ->
                        change.consume()
                        offsetX = (offsetX + dragAmount.x).coerceIn(0f, maxXPx)
                        offsetY = (offsetY + dragAmount.y).coerceIn(0f, maxYPx)
                    }
                }
                .testTag("floating_popup_player"),
            shape = MaterialTheme.shapes.medium,
            tonalElevation = 10.dp,
            shadowElevation = 12.dp,
            color = MaterialTheme.colorScheme.surfaceContainerHighest
        ) {
            Column {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                ) {
                    VideoViewport(
                        playerState = playerState,
                        mediaController = mediaController,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    IconButton(onClick = onExpand) {
                        Icon(
                            imageVector = Icons.Default.OpenInFull,
                            contentDescription = "Expand player",
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    if (playerState.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                        IconButton(onClick = onTogglePlayPause) {
                            Icon(
                                imageVector = if (playerState.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                                contentDescription = stringResource(R.string.cd_play_pause),
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                    IconButton(onClick = onClose) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = stringResource(R.string.cd_close_player),
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ExpandedPlayerSheet(
    playerState: PlayerUiState,
    mediaController: MediaController?,
    playerController: PlayerController,
    subscriptions: List<SubscriptionEntity>,
    playlists: List<Pair<PlaylistEntity, Int>>,
    onEnterFloatingPopup: () -> Unit,
    onRequestSystemPip: () -> Unit,
    onToggleSubscribe: (String, String, String, Boolean) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onStartVideoDownload: (StreamDetails, VideoStreamOption) -> Unit,
    onStartAudioDownload: (StreamDetails, AudioStreamOption) -> Unit,
    onAddToPlaylist: (Long, VideoItem) -> Unit,
    onCreatePlaylistAndAdd: (String, VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit
) {
    val video = playerState.currentVideo ?: return
    val details = playerState.streamDetails
    var showQualityDialog by remember { mutableStateOf(false) }
    var showSpeedDialog by remember { mutableStateOf(false) }
    var showDownloadDialog by remember { mutableStateOf(false) }
    var showPlaylistDialog by remember { mutableStateOf(false) }
    var descriptionExpanded by remember { mutableStateOf(false) }

    val channelId = details?.channelId?.ifBlank { video.channelId } ?: video.channelId
    val channelName = details?.channelName?.ifBlank { video.channelName } ?: video.channelName
    val channelAvatar = details?.channelAvatarUrl?.ifBlank { video.channelAvatarUrl } ?: video.channelAvatarUrl
    val isSubscribed = channelId.isNotBlank() && subscriptions.any { it.channelId == channelId }

    Surface(
        modifier = Modifier
            .fillMaxSize()
            .then(if (playerState.isFullscreen) Modifier else Modifier.statusBarsPadding().navigationBarsPadding()),
        color = MaterialTheme.colorScheme.background
    ) {
        if (playerState.isFullscreen) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black)
            ) {
                VideoViewport(
                    playerState = playerState,
                    mediaController = mediaController,
                    modifier = Modifier.fillMaxSize()
                )
                PlayerViewportTopBar(
                    playerState = playerState,
                    onMinimize = { playerController.setFullscreen(false) },
                    onToggleEngine = {
                        if (playerState.engineMode == PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                            playerController.playVideo(video)
                        } else {
                            playerController.switchToEmbedFallback()
                        }
                    },
                    onToggleFullscreen = { playerController.setFullscreen(false) },
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .statusBarsPadding()
                )
                if (playerState.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                    NativeTransportControls(
                        playerState = playerState,
                        playerController = playerController,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .background(Color.Black.copy(alpha = 0.65f))
                            .padding(horizontal = 16.dp, vertical = 10.dp)
                    )
                }
            }
        } else {
            Column(modifier = Modifier.fillMaxSize()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .background(Color.Black)
                ) {
                    VideoViewport(
                        playerState = playerState,
                        mediaController = mediaController,
                        modifier = Modifier.fillMaxSize()
                    )
                    PlayerViewportTopBar(
                        playerState = playerState,
                        onMinimize = { playerController.setMinimized(true) },
                        onToggleEngine = {
                            if (playerState.engineMode == PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                                playerController.playVideo(video)
                            } else {
                                playerController.switchToEmbedFallback()
                            }
                        },
                        onToggleFullscreen = { playerController.setFullscreen(true) },
                        modifier = Modifier.align(Alignment.TopCenter)
                    )
                }

                // Native ExoPlayer controls + SponsorBlock seekbar
                if (playerState.engineMode != PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        tonalElevation = 2.dp
                    ) {
                        NativeTransportControls(
                            playerState = playerState,
                            playerController = playerController,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                        )
                    }
                }

                // SponsorBlock auto-skip Undo pill
                AnimatedVisibility(
                    visible = playerState.lastSkippedNotice != null,
                    enter = fadeIn(),
                    exit = fadeOut()
                ) {
                    playerState.lastSkippedNotice?.let { notice ->
                        Surface(
                            color = MaterialTheme.colorScheme.tertiaryContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Skipped ${notice.segment.category?.displayName ?: notice.segment.categoryKey} (${formatDuration((notice.segment.endSeconds - notice.segment.startSeconds).toLong().coerceAtLeast(1L))})",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onTertiaryContainer
                                )
                                Row {
                                    TextButton(onClick = { playerController.undoLastSponsorSkip() }) {
                                        Text("Undo")
                                    }
                                    TextButton(onClick = { playerController.dismissSkipNotice() }) {
                                        Text("Dismiss")
                                    }
                                }
                            }
                        }
                    }
                }

                playerState.errorMessage?.let { err ->
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = err,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                        )
                    }
                }

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    item {
                        Text(
                            text = details?.title?.ifBlank { video.title } ?: video.title,
                            style = MaterialTheme.typography.headlineSmall
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        val meta = buildList {
                            if ((details?.viewsCount ?: video.viewsCount) >= 0) {
                                add("${formatCompactNumber(details?.viewsCount ?: video.viewsCount)} views")
                            }
                            if (!details?.uploadDate.isNullOrBlank()) add(details!!.uploadDate)
                            else if (video.publishedText.isNotBlank()) add(video.publishedText)
                            if (playerState.sponsorSegments.isNotEmpty()) {
                                add("${playerState.sponsorSegments.size} SponsorBlock segments")
                            }
                            if (!details?.sourceInstance.isNullOrBlank()) {
                                add(details!!.sourceInstance.removePrefix("https://"))
                            }
                        }
                        if (meta.isNotEmpty()) {
                            Text(
                                text = meta.joinToString(" • "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    // Action Chips Strip
                    item {
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            item {
                                AssistChip(
                                    onClick = { playerController.switchToAudioOnly() },
                                    label = { Text(if (playerState.isAudioOnlyMode) "Audio Active" else "Background Audio") },
                                    leadingIcon = {
                                        Icon(Icons.Default.Headphones, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = {
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                            onRequestSystemPip()
                                        } else {
                                            onEnterFloatingPopup()
                                        }
                                    },
                                    label = { Text("Popup") },
                                    leadingIcon = {
                                        Icon(Icons.Default.PictureInPictureAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = { showQualityDialog = true },
                                    label = { Text(playerState.selectedQualityLabel) },
                                    leadingIcon = {
                                        Icon(Icons.Default.HighQuality, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = { showSpeedDialog = true },
                                    label = { Text("${playerState.playbackSpeed}x") },
                                    leadingIcon = {
                                        Icon(Icons.Default.Speed, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = { showDownloadDialog = true },
                                    label = { Text("Download") },
                                    leadingIcon = {
                                        Icon(Icons.Default.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                                    },
                                    modifier = Modifier.testTag("player_download_btn")
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = { showPlaylistDialog = true },
                                    label = { Text("Save") },
                                    leadingIcon = {
                                        Icon(Icons.Default.PlaylistAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                            item {
                                AssistChip(
                                    onClick = { onShareVideo(video) },
                                    label = { Text("Share") },
                                    leadingIcon = {
                                        Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                                    }
                                )
                            }
                        }
                    }

                    // Channel Row
                    item {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = MaterialTheme.colorScheme.surfaceContainerLow
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = channelId.isNotBlank()) {
                                        onOpenChannel(channelId, channelName, channelAvatar)
                                    }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                ChannelAvatar(
                                    avatarUrl = channelAvatar,
                                    channelName = channelName,
                                    modifier = Modifier
                                        .size(44.dp)
                                        .clip(CircleShape)
                                )
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = channelName,
                                        style = MaterialTheme.typography.titleMedium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    val subCount = details?.subscriberCount ?: -1L
                                    if (subCount > 0L) {
                                        Text(
                                            text = "${formatCompactNumber(subCount)} subscribers",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                if (channelId.isNotBlank()) {
                                    Button(
                                        onClick = { onToggleSubscribe(channelId, channelName, channelAvatar, isSubscribed) },
                                        colors = if (isSubscribed) {
                                            ButtonDefaults.buttonColors(
                                                containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                                                contentColor = MaterialTheme.colorScheme.onSurface
                                            )
                                        } else {
                                            ButtonDefaults.buttonColors()
                                        },
                                        modifier = Modifier.testTag("player_subscribe_btn")
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Subscriptions,
                                            contentDescription = null,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(if (isSubscribed) "Subscribed" else "Subscribe")
                                    }
                                }
                            }
                        }
                    }

                    // Description
                    val descText = details?.description?.takeIf { it.isNotBlank() } ?: video.description
                    if (descText.isNotBlank()) {
                        item {
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { descriptionExpanded = !descriptionExpanded }
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        text = "Description",
                                        style = MaterialTheme.typography.labelLarge
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = descText,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = if (descriptionExpanded) 40 else 3,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }

                    // Related Videos
                    val related = (details?.relatedVideos ?: emptyList()).distinctBy { it.id }.take(15)
                    if (related.isNotEmpty()) {
                        item {
                            HorizontalDivider()
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = "Up Next",
                                style = MaterialTheme.typography.titleLarge
                            )
                        }
                        items(related, key = { it.id }) { item ->
                            CompactVideoRowCard(
                                video = item,
                                onPlay = { playerController.playVideo(it) },
                                onPlayAudio = { playerController.playVideo(it, audioOnly = true) },
                                onWatchLater = {
                                    playlists.firstOrNull { p -> p.first.isDefaultWatchLater }?.let { wl ->
                                        onAddToPlaylist(wl.first.id, it)
                                    }
                                },
                                onShare = onShareVideo
                            )
                        }
                    }
                }
            }
        }
    }

    if (showQualityDialog) {
        QualityPickerDialog(
            details = details,
            onSelectVideo = {
                playerController.selectVideoStream(it)
                showQualityDialog = false
            },
            onSelectAudioOnly = {
                playerController.switchToAudioOnly()
                showQualityDialog = false
            },
            onSwitchEmbed = {
                playerController.switchToEmbedFallback()
                showQualityDialog = false
            },
            onDismiss = { showQualityDialog = false }
        )
    }

    if (showSpeedDialog) {
        val speeds = listOf(0.5f, 0.75f, 1.0f, 1.25f, 1.5f, 1.75f, 2.0f)
        AlertDialog(
            onDismissRequest = { showSpeedDialog = false },
            title = { Text("Playback Speed") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    speeds.forEach { sp ->
                        FilterChip(
                            selected = playerState.playbackSpeed == sp,
                            onClick = {
                                playerController.setPlaybackSpeed(sp)
                                showSpeedDialog = false
                            },
                            label = { Text("${sp}x") },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSpeedDialog = false }) { Text("Close") }
            }
        )
    }

    if (showDownloadDialog) {
        DownloadOptionsDialog(
            details = details,
            onDownloadVideo = { stream ->
                details?.let { onStartVideoDownload(it, stream) }
                showDownloadDialog = false
            },
            onDownloadAudio = { stream ->
                details?.let { onStartAudioDownload(it, stream) }
                showDownloadDialog = false
            },
            onDismiss = { showDownloadDialog = false }
        )
    }

    if (showPlaylistDialog) {
        var newListName by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showPlaylistDialog = false },
            title = { Text("Save to Playlist") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    playlists.forEach { (playlist, count) ->
                        OutlinedButton(
                            onClick = {
                                onAddToPlaylist(playlist.id, video)
                                showPlaylistDialog = false
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("${playlist.name} ($count)")
                        }
                    }
                    androidx.compose.material3.OutlinedTextField(
                        value = newListName,
                        onValueChange = { newListName = it },
                        label = { Text("New playlist name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = newListName.isNotBlank(),
                    onClick = {
                        onCreatePlaylistAndAdd(newListName.trim(), video)
                        showPlaylistDialog = false
                    }
                ) {
                    Text("Create & Add")
                }
            },
            dismissButton = {
                TextButton(onClick = { showPlaylistDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun PlayerViewportTopBar(
    playerState: PlayerUiState,
    onMinimize: () -> Unit,
    onToggleEngine: () -> Unit,
    onToggleFullscreen: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(Color.Black.copy(alpha = 0.45f))
            .padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(onClick = onMinimize) {
            Icon(
                imageVector = Icons.Default.ExpandMore,
                contentDescription = stringResource(R.string.cd_mini_player),
                tint = Color.White
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onToggleEngine) {
                Icon(
                    imageVector = Icons.Outlined.SwapHoriz,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = if (playerState.engineMode == PlayerEngineMode.YOUTUBE_EMBED_FALLBACK) {
                        "Try Native"
                    } else {
                        "Embed"
                    },
                    color = Color.White,
                    style = MaterialTheme.typography.labelMedium
                )
            }
            IconButton(onClick = onToggleFullscreen) {
                Icon(
                    imageVector = if (playerState.isFullscreen) {
                        Icons.Default.FullscreenExit
                    } else {
                        Icons.Default.Fullscreen
                    },
                    contentDescription = stringResource(R.string.cd_fullscreen),
                    tint = Color.White
                )
            }
        }
    }
}

@Composable
private fun NativeTransportControls(
    playerState: PlayerUiState,
    playerController: PlayerController,
    modifier: Modifier = Modifier
) {
    val durMs = playerState.durationMs.coerceAtLeast(1L)
    val posMs = playerState.currentPositionMs.coerceIn(0L, durMs)
    var draggingValue by remember { mutableStateOf<Float?>(null) }
    val sliderPos = draggingValue ?: (posMs.toFloat() / durMs.toFloat())

    Column(modifier = modifier.fillMaxWidth()) {
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            // SponsorBlock Segment Markers Track
            if (playerState.sponsorSegments.isNotEmpty() && durMs > 1000L) {
                SponsorSegmentTrack(
                    segments = playerState.sponsorSegments,
                    durationSeconds = durMs / 1000.0,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp)
                        .height(6.dp)
                )
            }
            Slider(
                value = sliderPos.coerceIn(0f, 1f),
                onValueChange = { draggingValue = it },
                onValueChangeFinished = {
                    draggingValue?.let { frac ->
                        playerController.seekTo((frac * durMs).toLong())
                    }
                    draggingValue = null
                },
                colors = SliderDefaults.colors(
                    thumbColor = MaterialTheme.colorScheme.primary,
                    activeTrackColor = MaterialTheme.colorScheme.primary,
                    inactiveTrackColor = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.6f)
                ),
                modifier = Modifier.fillMaxWidth()
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "${formatDuration(posMs / 1000L)} / ${formatDuration(durMs / 1000L)}",
                style = MaterialTheme.typography.labelMedium,
                color = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { playerController.seekRelative(-10_000L) }) {
                    Icon(
                        imageVector = Icons.Default.Replay10,
                        contentDescription = stringResource(R.string.cd_rewind),
                        tint = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.onSurface
                    )
                }
                IconButton(
                    onClick = { playerController.togglePlayPause() },
                    modifier = Modifier.testTag("player_play_pause_btn")
                ) {
                    Icon(
                        imageVector = if (playerState.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = stringResource(R.string.cd_play_pause),
                        tint = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.size(30.dp)
                    )
                }
                IconButton(onClick = { playerController.seekRelative(10_000L) }) {
                    Icon(
                        imageVector = Icons.Default.Forward10,
                        contentDescription = stringResource(R.string.cd_forward),
                        tint = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.onSurface
                    )
                }
            }
            Text(
                text = playerState.selectedQualityLabel,
                style = MaterialTheme.typography.labelSmall,
                color = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.primary
            )
        }
    }
}

@Composable
private fun SponsorSegmentTrack(
    segments: List<SponsorSegment>,
    durationSeconds: Double,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        if (durationSeconds <= 0.0) return@Canvas
        segments.forEach { seg ->
            val startFrac = (seg.startSeconds / durationSeconds).toFloat().coerceIn(0f, 1f)
            val endFrac = (seg.endSeconds / durationSeconds).toFloat().coerceIn(startFrac, 1f)
            val color = when (seg.category) {
                SponsorCategory.SPONSOR -> SponsorSegmentColor
                SponsorCategory.SELF_PROMO -> SelfPromoSegmentColor
                SponsorCategory.INTERACTION -> InteractionSegmentColor
                SponsorCategory.INTRO -> IntroSegmentColor
                SponsorCategory.OUTRO -> OutroSegmentColor
                null -> SponsorSegmentColor
            }
            drawRect(
                color = color.copy(alpha = 0.85f),
                topLeft = Offset(x = size.width * startFrac, y = 0f),
                size = Size(width = (size.width * (endFrac - startFrac)).coerceAtLeast(4f), height = size.height)
            )
        }
    }
}

@Composable
private fun QualityPickerDialog(
    details: StreamDetails?,
    onSelectVideo: (VideoStreamOption) -> Unit,
    onSelectAudioOnly: () -> Unit,
    onSwitchEmbed: () -> Unit,
    onDismiss: () -> Unit
) {
    val muxedStreams = details?.videoStreams?.filter { !it.isVideoOnly }.orEmpty()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Stream Quality & Format") },
        text = {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    OutlinedButton(
                        onClick = onSelectAudioOnly,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Audio Only (Background Play)")
                    }
                }
                items(muxedStreams) { stream ->
                    val formatTag = if (stream.mimeType.contains("mp4", true)) "MP4/H.264" else "WebM"
                    OutlinedButton(
                        onClick = { onSelectVideo(stream) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("${stream.qualityLabel} • $formatTag (${stream.fps}fps)")
                    }
                }
                item {
                    OutlinedButton(
                        onClick = onSwitchEmbed,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("YouTube Embed Player (Compatibility)")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

@Composable
private fun DownloadOptionsDialog(
    details: StreamDetails?,
    onDownloadVideo: (VideoStreamOption) -> Unit,
    onDownloadAudio: (AudioStreamOption) -> Unit,
    onDismiss: () -> Unit
) {
    val videoOptions = details?.videoStreams?.filter { !it.isVideoOnly }.orEmpty()
    val audioOptions = details?.audioStreams.orEmpty()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Download Video or Audio") },
        text = {
            if (videoOptions.isEmpty() && audioOptions.isEmpty()) {
                Text(
                    text = "Direct downloadable streams were not provided by the active Piped instance for this video. Try switching instances in Settings > Network & Diagnostics.",
                    style = MaterialTheme.typography.bodyMedium
                )
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (videoOptions.isNotEmpty()) {
                        item {
                            Text("Video Streams (Muxed)", style = MaterialTheme.typography.labelLarge)
                        }
                        items(videoOptions) { stream ->
                            val ext = if (stream.mimeType.contains("mp4", true)) "MP4" else "WebM"
                            val sizeMb = if (stream.contentLength > 0) " • ${stream.contentLength / (1024 * 1024)} MB" else ""
                            OutlinedButton(
                                onClick = { onDownloadVideo(stream) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("${stream.qualityLabel} $ext$sizeMb")
                            }
                        }
                    }
                    if (audioOptions.isNotEmpty()) {
                        item {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text("Audio Only", style = MaterialTheme.typography.labelLarge)
                        }
                        items(audioOptions.take(4)) { audio ->
                            val ext = if (audio.mimeType.contains("mp4", true)) "M4A" else "WebM"
                            val sizeMb = if (audio.contentLength > 0) " • ${audio.contentLength / (1024 * 1024)} MB" else ""
                            OutlinedButton(
                                onClick = { onDownloadAudio(audio) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("${audio.qualityLabel} $ext$sizeMb")
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}
