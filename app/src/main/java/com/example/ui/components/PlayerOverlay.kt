package com.example.ui.components

import android.annotation.SuppressLint
import android.os.Build
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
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
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.OpenInFull
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.ThumbDown
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Headphones
import androidx.compose.material.icons.outlined.HighQuality
import androidx.compose.material.icons.outlined.PictureInPictureAlt
import androidx.compose.material.icons.outlined.PlaylistAdd
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Speed
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material.icons.outlined.ThumbDown
import androidx.compose.material.icons.outlined.ThumbUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.example.R
import com.example.data.auth.YouTubeAccountProfile
import com.example.data.auth.YouTubeAuthManager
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

private fun PlayerEngineMode.isWebMode(): Boolean =
    this == PlayerEngineMode.YOUTUBE_EMBED_FALLBACK ||
        this == PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK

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
    authProfile: YouTubeAccountProfile = YouTubeAccountProfile(),
    authRefreshKey: Int = 0,
    onRequestSignIn: () -> Unit = {},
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
                authProfile = authProfile,
                authRefreshKey = authRefreshKey,
                onRequestSignIn = onRequestSignIn,
                onRetryNative = { playerController.playVideo(playerState.currentVideo) },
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
                authProfile = authProfile,
                authRefreshKey = authRefreshKey,
                onRequestSignIn = onRequestSignIn,
                onRetryNative = { playerController.playVideo(playerState.currentVideo) },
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
        onShareVideo = onShareVideo,
        authProfile = authProfile,
        authRefreshKey = authRefreshKey,
        onRequestSignIn = onRequestSignIn
    )
}

@OptIn(UnstableApi::class)
@Composable
private fun VideoViewport(
    playerState: PlayerUiState,
    mediaController: MediaController?,
    authProfile: YouTubeAccountProfile,
    authRefreshKey: Int,
    onRequestSignIn: () -> Unit,
    onRetryNative: () -> Unit,
    modifier: Modifier = Modifier
) {
    val video = playerState.currentVideo ?: return

    Box(modifier = modifier.background(Color.Black), contentAlignment = Alignment.Center) {
        when {
            playerState.requiresSignIn && !authProfile.isSignedIn -> {
                SignInRequiredOverlay(
                    onSignIn = onRequestSignIn,
                    onRetry = onRetryNative,
                    modifier = Modifier.fillMaxSize()
                )
            }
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
                            tint = Color.White,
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
                    useMobileWatchPage = false,
                    authRefreshKey = authRefreshKey,
                    onRequestSignIn = onRequestSignIn,
                    onRetryNative = onRetryNative,
                    modifier = Modifier.fillMaxSize()
                )
            }
            playerState.engineMode == PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK -> {
                YouTubeEmbedWebView(
                    videoId = video.id,
                    useMobileWatchPage = true,
                    authRefreshKey = authRefreshKey,
                    onRequestSignIn = onRequestSignIn,
                    onRetryNative = onRetryNative,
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

/**
 * Fixes YouTube Error 152-4 by loading the embed URL directly with an explicit
 * app-package Referer header (matching YouTube's Android WebView origin check).
 * Also supports direct m.youtube.com watch mode for videos whose creators block embedding.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun YouTubeEmbedWebView(
    videoId: String,
    useMobileWatchPage: Boolean,
    authRefreshKey: Int,
    onRequestSignIn: () -> Unit,
    onRetryNative: () -> Unit,
    modifier: Modifier = Modifier
) {
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var isWebLoading by remember(videoId, useMobileWatchPage, authRefreshKey) { mutableStateOf(true) }
    var needsSignIn by remember(videoId, useMobileWatchPage, authRefreshKey) { mutableStateOf(false) }
    val loadKey = "$videoId|$useMobileWatchPage|$authRefreshKey"

    DisposableEffect(loadKey) {
        onDispose {
            webViewRef?.onPause()
            webViewRef?.stopLoading()
            webViewRef?.loadUrl("about:blank")
            webViewRef?.destroy()
            webViewRef = null
        }
    }

    fun loadTarget(wv: WebView) {
        val appOrigin = "https://${wv.context.packageName}"
        val targetUrl = if (useMobileWatchPage) {
            "https://m.youtube.com/watch?v=$videoId&autoplay=1"
        } else {
            "https://www.youtube.com/embed/$videoId?autoplay=1&playsinline=1&rel=0&modestbranding=1&fs=1&enablejsapi=1&origin=$appOrigin&widget_referrer=$appOrigin"
        }
        val headers = mapOf(
            "Referer" to appOrigin,
            "Referrer-Policy" to "strict-origin-when-cross-origin"
        )
        wv.loadUrl(targetUrl, headers)
    }

    Box(modifier = modifier.background(Color.Black)) {
        if (needsSignIn) {
            SignInRequiredOverlay(
                onSignIn = onRequestSignIn,
                onRetry = {
                    needsSignIn = false
                    isWebLoading = true
                    webViewRef?.let { loadTarget(it) } ?: onRetryNative()
                },
                modifier = Modifier.fillMaxSize()
            )
            return@Box
        }

        AndroidView(
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(android.graphics.Color.BLACK)
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        mediaPlaybackRequiresUserGesture = false
                        javaScriptCanOpenWindowsAutomatically = false
                        setSupportMultipleWindows(false)
                        allowFileAccess = false
                        allowContentAccess = false
                        loadWithOverviewMode = true
                        useWideViewPort = true
                        cacheMode = WebSettings.LOAD_DEFAULT
                        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        userAgentString =
                            "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                    }
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            if (newProgress >= 75) isWebLoading = false
                        }
                    }
                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(
                            view: WebView?,
                            url: String?,
                            favicon: android.graphics.Bitmap?
                        ) {
                            if (url != null && YouTubeAuthManager.isGoogleSignInUrl(url)) {
                                view?.stopLoading()
                                isWebLoading = false
                                needsSignIn = true
                            }
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            if (url != null && YouTubeAuthManager.isGoogleSignInUrl(url)) {
                                view?.stopLoading()
                                isWebLoading = false
                                needsSignIn = true
                                return
                            }
                            isWebLoading = false
                            if (useMobileWatchPage) {
                                // Hide mobile header/banners cleanly so video fills the player box
                                view?.evaluateJavascript(
                                    """
                                    (function(){
                                      var s = document.createElement('style');
                                      s.innerHTML = 'ytm-mobile-topbar-renderer, ytm-pivot-bar-renderer, .watch-below-the-player, ytm-promoted-sparkles-web-renderer, .ytp-impression-link { display: none !important; } body { background:#000 !important; overflow:hidden !important; } .player-container, #player-container-id { position:fixed !important; top:0 !important; left:0 !important; width:100vw !important; height:100vh !important; z-index:9999 !important; background:#000 !important; }';
                                      document.head.appendChild(s);
                                    })();
                                    """.trimIndent(),
                                    null
                                )
                            }
                        }

                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            val rawUrl = request?.url?.toString().orEmpty()
                            if (YouTubeAuthManager.isGoogleSignInUrl(rawUrl)) {
                                view?.stopLoading()
                                isWebLoading = false
                                needsSignIn = true
                                return true
                            }
                            return !YouTubeAuthManager.isSafePlayerWebUrl(rawUrl)
                        }
                    }
                    tag = loadKey
                    loadTarget(this)
                    webViewRef = this
                }
            },
            update = { wv ->
                if (wv.tag != loadKey) {
                    wv.tag = loadKey
                    needsSignIn = false
                    isWebLoading = true
                    loadTarget(wv)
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
private fun SignInRequiredOverlay(
    onSignIn: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .background(Color(0xFF0F0F0F))
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                text = "Sign in to confirm & watch",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "YouTube requires your Google account to play this video.",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFFAAAAAA),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(14.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    onClick = onSignIn,
                    shape = RoundedCornerShape(20.dp),
                    color = Color.White,
                    modifier = Modifier.testTag("player_signin_btn")
                ) {
                    Text(
                        text = "Sign in",
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = Color(0xFF0F0F0F),
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 9.dp)
                    )
                }
                Surface(
                    onClick = onRetry,
                    shape = RoundedCornerShape(20.dp),
                    color = Color(0xFF272727),
                    modifier = Modifier.testTag("player_signin_retry_btn")
                ) {
                    Text(
                        text = "Retry",
                        style = MaterialTheme.typography.labelLarge,
                        color = Color.White,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp)
                    )
                }
            }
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
            .padding(horizontal = 0.dp, vertical = 0.dp)
            .testTag("mini_player_bar")
            .clickable { onExpand() },
        color = MaterialTheme.colorScheme.surfaceContainer,
        tonalElevation = 4.dp,
        shadowElevation = 6.dp
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 8.dp, end = 2.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                AsyncImage(
                    model = video.thumbnailUrl,
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(width = 68.dp, height = 40.dp)
                        .clip(RoundedCornerShape(4.dp))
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
                        text = video.channelName,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onOpenPopup) {
                    Icon(
                        imageVector = Icons.Outlined.PictureInPictureAlt,
                        contentDescription = "Floating popup player",
                        modifier = Modifier.size(20.dp)
                    )
                }
                if (!playerState.engineMode.isWebMode()) {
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
    authProfile: YouTubeAccountProfile,
    authRefreshKey: Int,
    onRequestSignIn: () -> Unit,
    onRetryNative: () -> Unit,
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
            color = MaterialTheme.colorScheme.surfaceContainerHigh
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
                        authProfile = authProfile,
                        authRefreshKey = authRefreshKey,
                        onRequestSignIn = onRequestSignIn,
                        onRetryNative = onRetryNative,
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
                    if (!playerState.engineMode.isWebMode()) {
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
    onShareVideo: (VideoItem) -> Unit,
    authProfile: YouTubeAccountProfile,
    authRefreshKey: Int,
    onRequestSignIn: () -> Unit
) {
    val video = playerState.currentVideo ?: return
    val details = playerState.streamDetails
    var showQualityDialog by remember { mutableStateOf(false) }
    var showSpeedDialog by remember { mutableStateOf(false) }
    var showDownloadDialog by remember { mutableStateOf(false) }
    var showPlaylistDialog by remember { mutableStateOf(false) }
    var descriptionExpanded by remember { mutableStateOf(false) }
    var liked by remember(video.id) { mutableStateOf(false) }
    var disliked by remember(video.id) { mutableStateOf(false) }

    val channelId = details?.channelId?.ifBlank { video.channelId } ?: video.channelId
    val channelName = details?.channelName?.ifBlank { video.channelName } ?: video.channelName
    val channelAvatar = details?.channelAvatarUrl?.ifBlank { video.channelAvatarUrl } ?: video.channelAvatarUrl
    val isSubscribed = channelId.isNotBlank() && subscriptions.any { it.channelId == channelId }
    val views = details?.viewsCount?.takeIf { it >= 0L } ?: video.viewsCount
    val uploadDate = details?.uploadDate?.takeIf { it.isNotBlank() } ?: video.publishedText
    val baseLikes = details?.likesCount ?: -1L
    val likeDisplay = when {
        baseLikes > 0L && liked -> formatCompactNumber(baseLikes + 1L)
        baseLikes > 0L -> formatCompactNumber(baseLikes)
        liked -> "1"
        else -> "Like"
    }

    val cycleEngine: () -> Unit = {
        when (playerState.engineMode) {
            PlayerEngineMode.EXOPLAYER_NATIVE, PlayerEngineMode.LOCAL_DOWNLOAD ->
                playerController.switchToEmbedFallback()
            PlayerEngineMode.YOUTUBE_EMBED_FALLBACK ->
                playerController.switchToMobileWebFallback()
            PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK ->
                playerController.playVideo(video)
        }
    }

    Surface(
        modifier = Modifier
            .fillMaxSize()
            .then(
                if (playerState.isFullscreen) Modifier
                else Modifier.statusBarsPadding().navigationBarsPadding()
            ),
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
                    authProfile = authProfile,
                    authRefreshKey = authRefreshKey,
                    onRequestSignIn = onRequestSignIn,
                    onRetryNative = { playerController.playVideo(video) },
                    modifier = Modifier.fillMaxSize()
                )
                PlayerViewportOverlayControls(
                    isFullscreen = true,
                    onMinimize = { playerController.setFullscreen(false) },
                    onToggleFullscreen = { playerController.setFullscreen(false) },
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .statusBarsPadding()
                )
                if (!playerState.engineMode.isWebMode()) {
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
                // Edge-to-edge 16:9 YouTube viewport
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .background(Color.Black)
                ) {
                    VideoViewport(
                        playerState = playerState,
                        mediaController = mediaController,
                        authProfile = authProfile,
                        authRefreshKey = authRefreshKey,
                        onRequestSignIn = onRequestSignIn,
                        onRetryNative = { playerController.playVideo(video) },
                        modifier = Modifier.fillMaxSize()
                    )
                    PlayerViewportOverlayControls(
                        isFullscreen = false,
                        onMinimize = { playerController.setMinimized(true) },
                        onToggleFullscreen = { playerController.setFullscreen(true) },
                        modifier = Modifier.align(Alignment.TopCenter)
                    )
                }

                // Native ExoPlayer controls (only when using native engine)
                if (!playerState.engineMode.isWebMode()) {
                    Surface(color = MaterialTheme.colorScheme.background) {
                        NativeTransportControls(
                            playerState = playerState,
                            playerController = playerController,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                        )
                    }
                }

                // SponsorBlock auto-skip notice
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
                                    .padding(horizontal = 14.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Skipped ${notice.segment.category?.displayName ?: notice.segment.categoryKey}",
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

                // Authentic YouTube Watch Page scrollable content
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 24.dp)
                ) {
                    // 1. Video Title & Compact Single-Line Meta + "...more"
                    item {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { descriptionExpanded = !descriptionExpanded }
                                .padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 10.dp)
                        ) {
                            Text(
                                text = details?.title?.ifBlank { video.title } ?: video.title,
                                style = MaterialTheme.typography.titleLarge.copy(
                                    fontSize = 18.sp,
                                    lineHeight = 24.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                color = MaterialTheme.colorScheme.onBackground,
                                maxLines = if (descriptionExpanded) 6 else 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            val metaLine = buildAnnotatedString {
                                if (views >= 0L) {
                                    append("${formatCompactNumber(views)} views")
                                }
                                if (uploadDate.isNotBlank()) {
                                    if (length > 0) append("   ")
                                    append(uploadDate)
                                }
                                if (length > 0) append("   ")
                                withStyle(
                                    SpanStyle(
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.onBackground
                                    )
                                ) {
                                    append(if (descriptionExpanded) "less" else "...more")
                                }
                            }
                            Text(
                                text = metaLine,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    // 2. YouTube Channel Row (NO card box, monochrome white Subscribe pill!)
                    item {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = channelId.isNotBlank()) {
                                    onOpenChannel(channelId, channelName, channelAvatar)
                                }
                                .padding(horizontal = 14.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            ChannelAvatar(
                                avatarUrl = channelAvatar,
                                channelName = channelName,
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(CircleShape)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Row(
                                modifier = Modifier.weight(1f),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = channelName,
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        fontWeight = FontWeight.SemiBold
                                    ),
                                    color = MaterialTheme.colorScheme.onBackground,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false)
                                )
                                val subCount = details?.subscriberCount ?: -1L
                                if (subCount > 0L) {
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = formatCompactNumber(subCount),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1
                                    )
                                }
                            }
                            if (channelId.isNotBlank()) {
                                Spacer(modifier = Modifier.width(10.dp))
                                Surface(
                                    onClick = { onToggleSubscribe(channelId, channelName, channelAvatar, isSubscribed) },
                                    shape = RoundedCornerShape(20.dp),
                                    color = if (isSubscribed) {
                                        MaterialTheme.colorScheme.surfaceContainerHigh
                                    } else {
                                        MaterialTheme.colorScheme.onBackground
                                    },
                                    modifier = Modifier.testTag("player_subscribe_btn")
                                ) {
                                    Text(
                                        text = if (isSubscribed) "Subscribed" else "Subscribe",
                                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                        color = if (isSubscribed) {
                                            MaterialTheme.colorScheme.onBackground
                                        } else {
                                            MaterialTheme.colorScheme.background
                                        },
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp)
                                    )
                                }
                            }
                        }
                    }

                    // 3. Exact YouTube Horizontal Action Pills Row (filled #272727, monochrome icons)
                    item {
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            // Segmented Like / Dislike pill
                            item {
                                Surface(
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    shape = RoundedCornerShape(20.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Row(
                                            modifier = Modifier
                                                .clickable {
                                                    liked = !liked
                                                    if (liked) disliked = false
                                                }
                                                .padding(start = 14.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(
                                                imageVector = if (liked) Icons.Default.ThumbUp else Icons.Outlined.ThumbUp,
                                                contentDescription = "Like video",
                                                tint = MaterialTheme.colorScheme.onBackground,
                                                modifier = Modifier.size(18.dp)
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                text = likeDisplay,
                                                style = MaterialTheme.typography.labelLarge,
                                                color = MaterialTheme.colorScheme.onBackground
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .width(1.dp)
                                                .height(18.dp)
                                                .background(MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                                        )
                                        Box(
                                            modifier = Modifier
                                                .clickable {
                                                    disliked = !disliked
                                                    if (disliked) liked = false
                                                }
                                                .padding(start = 12.dp, end = 14.dp, top = 8.dp, bottom = 8.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = if (disliked) Icons.Default.ThumbDown else Icons.Outlined.ThumbDown,
                                                contentDescription = "Dislike video",
                                                tint = MaterialTheme.colorScheme.onBackground,
                                                modifier = Modifier.size(18.dp)
                                            )
                                        }
                                    }
                                }
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.Share,
                                    label = "Share",
                                    onClick = { onShareVideo(video) }
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.Download,
                                    label = "Download",
                                    onClick = { showDownloadDialog = true },
                                    modifier = Modifier.testTag("player_download_btn")
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.PlaylistAdd,
                                    label = "Save",
                                    onClick = { showPlaylistDialog = true }
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = if (playerState.isAudioOnlyMode) Icons.Default.Headphones else Icons.Outlined.Headphones,
                                    label = if (playerState.isAudioOnlyMode) "Audio on" else "Audio",
                                    onClick = { playerController.switchToAudioOnly() }
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.PictureInPictureAlt,
                                    label = "Popup",
                                    onClick = {
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) onRequestSystemPip()
                                        else onEnterFloatingPopup()
                                    }
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.SwapHoriz,
                                    label = when (playerState.engineMode) {
                                        PlayerEngineMode.EXOPLAYER_NATIVE -> "Native"
                                        PlayerEngineMode.YOUTUBE_EMBED_FALLBACK -> "Embed"
                                        PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK -> "Web"
                                        PlayerEngineMode.LOCAL_DOWNLOAD -> "Offline"
                                    },
                                    onClick = cycleEngine
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.HighQuality,
                                    label = "Quality",
                                    onClick = { showQualityDialog = true }
                                )
                            }
                            item {
                                YtActionPill(
                                    icon = Icons.Outlined.Speed,
                                    label = "${playerState.playbackSpeed}x",
                                    onClick = { showSpeedDialog = true }
                                )
                            }
                        }
                    }

                    // 4. Subtle YouTube-style Description / Details Teaser Box
                    val descText = details?.description?.takeIf { it.isNotBlank() } ?: video.description
                    item {
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceContainer,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 4.dp)
                                .clickable { descriptionExpanded = !descriptionExpanded }
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = if (descriptionExpanded) "Description" else "About & Player",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                        color = MaterialTheme.colorScheme.onBackground
                                    )
                                    val badgeLabel = when (playerState.engineMode) {
                                        PlayerEngineMode.EXOPLAYER_NATIVE -> "ExoPlayer"
                                        PlayerEngineMode.YOUTUBE_EMBED_FALLBACK -> "YouTube Embed"
                                        PlayerEngineMode.YOUTUBE_MOBILE_WEB_FALLBACK -> "YouTube Web"
                                        PlayerEngineMode.LOCAL_DOWNLOAD -> "Offline"
                                    }
                                    Text(
                                        text = buildString {
                                            append(badgeLabel)
                                            if (playerState.sponsorSegments.isNotEmpty()) {
                                                append(" • ${playerState.sponsorSegments.size} skips")
                                            }
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = descText.ifBlank { "Tap 'Switch Player' below if a video is blocked from embedding." },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = if (descriptionExpanded) 40 else 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (descriptionExpanded) {
                                    Spacer(modifier = Modifier.height(10.dp))
                                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedButton(onClick = { playerController.playVideo(video) }) {
                                            Text("Native", style = MaterialTheme.typography.labelMedium)
                                        }
                                        OutlinedButton(onClick = { playerController.switchToEmbedFallback() }) {
                                            Text("Embed", style = MaterialTheme.typography.labelMedium)
                                        }
                                        OutlinedButton(onClick = { playerController.switchToMobileWebFallback() }) {
                                            Text("Web Player", style = MaterialTheme.typography.labelMedium)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // 5. Full-bleed YouTube-style Up Next Videos Feed
                    val related = (details?.relatedVideos ?: emptyList()).distinctBy { it.id }.take(18)
                    if (related.isNotEmpty()) {
                        item {
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "Up next",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onBackground,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                            )
                        }
                        items(related, key = { it.id }) { item ->
                            VideoCard(
                                video = item,
                                onPlay = { playerController.playVideo(it) },
                                onPlayAudio = { playerController.playVideo(it, audioOnly = true) },
                                onOpenChannel = onOpenChannel,
                                onWatchLater = {
                                    playlists.firstOrNull { p -> p.first.isDefaultWatchLater }?.let { wl ->
                                        onAddToPlaylist(wl.first.id, it)
                                    }
                                },
                                onShare = onShareVideo,
                                edgeToEdge = true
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
            onSwitchWebPlayer = {
                playerController.switchToMobileWebFallback()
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
                    OutlinedTextField(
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
private fun YtActionPill(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        onClick = onClick,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = RoundedCornerShape(20.dp),
        modifier = modifier
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun PlayerViewportOverlayControls(
    isFullscreen: Boolean,
    onMinimize: () -> Unit,
    onToggleFullscreen: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(onClick = onMinimize) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .background(Color.Black.copy(alpha = 0.45f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Default.ExpandMore,
                    contentDescription = stringResource(R.string.cd_mini_player),
                    tint = Color.White,
                    modifier = Modifier.size(22.dp)
                )
            }
        }
        IconButton(onClick = onToggleFullscreen) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .background(Color.Black.copy(alpha = 0.45f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (isFullscreen) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                    contentDescription = stringResource(R.string.cd_fullscreen),
                    tint = Color.White,
                    modifier = Modifier.size(20.dp)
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
            if (playerState.sponsorSegments.isNotEmpty() && durMs > 1000L) {
                SponsorSegmentTrack(
                    segments = playerState.sponsorSegments,
                    durationSeconds = durMs / 1000.0,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp)
                        .height(5.dp)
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
                    inactiveTrackColor = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.7f)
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
                color = if (playerState.isFullscreen) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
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
    onSwitchWebPlayer: () -> Unit,
    onDismiss: () -> Unit
) {
    val muxedStreams = details?.videoStreams?.filter { !it.isVideoOnly }.orEmpty()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Quality & Player Engine") },
        text = {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    OutlinedButton(onClick = onSelectAudioOnly, modifier = Modifier.fillMaxWidth()) {
                        Text("Audio Only (Background Play)")
                    }
                }
                items(muxedStreams) { stream ->
                    val formatTag = if (stream.mimeType.contains("mp4", true)) "MP4/H.264" else "WebM"
                    OutlinedButton(onClick = { onSelectVideo(stream) }, modifier = Modifier.fillMaxWidth()) {
                        Text("${stream.qualityLabel} • $formatTag (${stream.fps}fps)")
                    }
                }
                item {
                    OutlinedButton(onClick = onSwitchEmbed, modifier = Modifier.fillMaxWidth()) {
                        Text("YouTube Embed Player (Fixed 152-4)")
                    }
                }
                item {
                    OutlinedButton(onClick = onSwitchWebPlayer, modifier = Modifier.fillMaxWidth()) {
                        Text("YouTube Mobile Web Player (Fallback)")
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
                    text = "Direct downloadable streams were not provided for this video. Try switching the fallback API instance in Settings > Network & Diagnostics.",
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
