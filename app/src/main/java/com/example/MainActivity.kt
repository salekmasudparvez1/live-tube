package com.example

import android.Manifest
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Subscriptions
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Subscriptions
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.example.data.model.VideoItem
import com.example.data.remote.DirectInputResolution
import com.example.ui.components.PlayerOverlay
import com.example.ui.navigation.AuthRoute
import com.example.ui.navigation.ChannelRoute
import com.example.ui.navigation.FeedRoute
import com.example.ui.navigation.LibraryRoute
import com.example.ui.navigation.SearchRoute
import com.example.ui.navigation.SettingsRoute
import com.example.ui.navigation.SubscriptionsRoute
import com.example.ui.screens.ChannelScreen
import com.example.ui.screens.HomeScreen
import com.example.ui.screens.LibraryScreen
import com.example.ui.screens.SearchScreen
import com.example.ui.screens.SettingsScreen
import com.example.ui.screens.SubscriptionsScreen
import com.example.ui.screens.YouTubeAuthScreen
import com.example.ui.theme.NovaPipeTheme
import com.example.ui.viewmodel.ChannelViewModel
import com.example.ui.viewmodel.FeedViewModel
import com.example.ui.viewmodel.LibraryViewModel
import com.example.ui.viewmodel.NovaPipeViewModelFactory
import com.example.ui.viewmodel.SearchViewModel
import com.example.ui.viewmodel.SettingsViewModel
import kotlinx.coroutines.launch

private data class TopNavItem(
    val labelRes: Int,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val route: Any,
    val tag: String
)

class MainActivity : ComponentActivity() {

    private var isInPipModeState by mutableStateOf(false)
    private var incomingDeepLink by mutableStateOf<String?>(null)

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        incomingDeepLink = intent?.dataString

        val appContainer = (application as NovaPipeApplication).container
        val factory = NovaPipeViewModelFactory(appContainer)

        setContent {
            val windowSizeClass = calculateWindowSizeClass(this)
            val settingsVm: SettingsViewModel = viewModel(factory = factory)
            val settings by settingsVm.settings.collectAsStateWithLifecycle()

            NovaPipeTheme(themeMode = settings.themeMode) {
                NovaPipeAppShell(
                    windowWidthSizeClass = windowSizeClass.widthSizeClass,
                    container = appContainer,
                    factory = factory,
                    settingsVm = settingsVm,
                    isInPipMode = isInPipModeState,
                    deepLinkUrl = incomingDeepLink,
                    onConsumeDeepLink = { incomingDeepLink = null },
                    onRequestSystemPip = { enterSystemPipMode() },
                    onShareVideo = { video -> shareVideoLink(video) }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.dataString?.let { incomingDeepLink = it }
    }

    override fun onStop() {
        super.onStop()
        val container = (application as NovaPipeApplication).container
        if (!isChangingConfigurations) {
            container.playerController.onAppBackgrounded(container.backgroundPlayEnabledFlag)
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        isInPipModeState = isInPictureInPictureMode
    }

    private fun enterSystemPipMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    private fun shareVideoLink(video: VideoItem) {
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, video.title)
            putExtra(Intent.EXTRA_TEXT, "https://www.youtube.com/watch?v=${video.id}")
        }
        startActivity(Intent.createChooser(shareIntent, "Share video"))
    }
}

@Composable
private fun NovaPipeAppShell(
    windowWidthSizeClass: WindowWidthSizeClass,
    container: AppContainer,
    factory: NovaPipeViewModelFactory,
    settingsVm: SettingsViewModel,
    isInPipMode: Boolean,
    deepLinkUrl: String?,
    onConsumeDeepLink: () -> Unit,
    onRequestSystemPip: () -> Unit,
    onShareVideo: (VideoItem) -> Unit
) {
    val navController = rememberNavController()
    val feedVm: FeedViewModel = viewModel(factory = factory)
    val searchVm: SearchViewModel = viewModel(factory = factory)
    val libraryVm: LibraryViewModel = viewModel(factory = factory)

    val playerState by container.playerController.state.collectAsStateWithLifecycle()
    val mediaController by container.playerController.mediaController.collectAsStateWithLifecycle()
    val subscriptions by libraryVm.subscriptions.collectAsStateWithLifecycle()
    val playlistsWithCounts by libraryVm.playlistsWithCounts.collectAsStateWithLifecycle()
    val settings by settingsVm.settings.collectAsStateWithLifecycle()
    val authProfile by container.authManager.profile.collectAsStateWithLifecycle()
    var authRefreshKey by remember { mutableStateOf(0) }
    var returnToPlayerAfterAuth by remember { mutableStateOf(false) }

    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { _ -> }

    fun ensureNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    LaunchedEffect(deepLinkUrl) {
        val url = deepLinkUrl ?: return@LaunchedEffect
        onConsumeDeepLink()
        runCatching { container.youtubeRepository.resolveDirectInput(url) }
            .onSuccess { res ->
                when (res) {
                    is DirectInputResolution.OpenVideo -> {
                        ensureNotificationPermissionIfNeeded()
                        container.playerController.playVideo(res.video)
                    }
                    is DirectInputResolution.OpenChannel -> {
                        navController.navigate(
                            ChannelRoute(
                                channelId = res.channel.id,
                                channelName = res.channel.name,
                                channelAvatarUrl = res.channel.avatarUrl
                            )
                        )
                    }
                    DirectInputResolution.NotAUrl -> Unit
                }
            }
    }

    val navItems = remember {
        listOf(
            TopNavItem(R.string.tab_home, Icons.Filled.Home, Icons.Outlined.Home, FeedRoute, "nav_feed"),
            TopNavItem(R.string.tab_subscriptions, Icons.Filled.Subscriptions, Icons.Outlined.Subscriptions, SubscriptionsRoute, "nav_subscriptions"),
            TopNavItem(R.string.tab_search, Icons.Filled.Search, Icons.Outlined.Search, SearchRoute, "nav_search"),
            TopNavItem(R.string.tab_library, Icons.Filled.VideoLibrary, Icons.Outlined.VideoLibrary, LibraryRoute, "nav_library"),
            TopNavItem(R.string.tab_settings, Icons.Filled.Settings, Icons.Outlined.Settings, SettingsRoute, "nav_settings")
        )
    }

    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val currentDestination = navBackStackEntry?.destination
    val isOnAuthScreen = currentDestination?.hasRoute(AuthRoute::class) == true
    val useRail = windowWidthSizeClass != WindowWidthSizeClass.Compact

    fun navigateTop(route: Any) {
        navController.navigate(route) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    val openChannel: (String, String, String) -> Unit = { id, name, avatar ->
        if (id.isNotBlank()) {
            navController.navigate(ChannelRoute(id, name, avatar))
        }
    }

    val playVideo: (VideoItem) -> Unit = { video ->
        if (settings.backgroundPlayEnabled) {
            ensureNotificationPermissionIfNeeded()
        }
        container.playerController.playVideo(video, audioOnly = false)
    }

    val playAudio: (VideoItem) -> Unit = { video ->
        ensureNotificationPermissionIfNeeded()
        container.playerController.playVideo(video, audioOnly = true)
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Scaffold(
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                if (!useRail && !isInPipMode && !isOnAuthScreen) {
                    Column(modifier = Modifier.navigationBarsPadding()) {
                        HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)
                        NavigationBar(
                            containerColor = MaterialTheme.colorScheme.background,
                            tonalElevation = 0.dp
                        ) {
                            navItems.forEach { item ->
                                val selected = currentDestination?.hasRoute(item.route::class) == true
                                NavigationBarItem(
                                    selected = selected,
                                    onClick = { navigateTop(item.route) },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) item.selectedIcon else item.unselectedIcon,
                                            contentDescription = stringResource(item.labelRes)
                                        )
                                    },
                                    label = {
                                        Text(
                                            text = stringResource(item.labelRes),
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            softWrap = false,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    },
                                    alwaysShowLabel = true,
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = MaterialTheme.colorScheme.onBackground,
                                        selectedTextColor = MaterialTheme.colorScheme.onBackground,
                                        indicatorColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                                    ),
                                    modifier = Modifier.testTag(item.tag)
                                )
                            }
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .padding(innerPadding)
            ) {
                if (useRail && !isInPipMode && !isOnAuthScreen) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.background,
                        modifier = Modifier.navigationBarsPadding()
                    ) {
                        navItems.forEach { item ->
                            val selected = currentDestination?.hasRoute(item.route::class) == true
                            NavigationRailItem(
                                selected = selected,
                                onClick = { navigateTop(item.route) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) item.selectedIcon else item.unselectedIcon,
                                        contentDescription = stringResource(item.labelRes)
                                    )
                                },
                                label = {
                                    Text(
                                        text = stringResource(item.labelRes),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                },
                                colors = NavigationRailItemDefaults.colors(
                                    selectedIconColor = MaterialTheme.colorScheme.onBackground,
                                    selectedTextColor = MaterialTheme.colorScheme.onBackground,
                                    indicatorColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                                ),
                                modifier = Modifier.testTag(item.tag)
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxSize()) {
                    NavHost(
                        navController = navController,
                        startDestination = FeedRoute
                    ) {
                        composable<FeedRoute> {
                            val feedState by feedVm.uiState.collectAsStateWithLifecycle()
                            HomeScreen(
                                uiState = feedState,
                                onSelectCategory = feedVm::selectCategory,
                                onRefresh = feedVm::refreshHome,
                                onOpenSearch = { navigateTop(SearchRoute) },
                                onPlayVideo = playVideo,
                                onPlayAudio = playAudio,
                                onOpenChannel = openChannel,
                                onWatchLater = { v ->
                                    libraryVm.addToWatchLater(v)
                                    scope.launch { snackbarHostState.showSnackbar("Saved to Watch Later") }
                                },
                                onShareVideo = onShareVideo,
                                onResolveQuickUrl = { input, onV, onC, onE ->
                                    feedVm.resolveQuickUrl(input, onV, onC, onE)
                                },
                                authProfile = authProfile,
                                onOpenAccount = {
                                    if (authProfile.isSignedIn) {
                                        navigateTop(SettingsRoute)
                                    } else {
                                        returnToPlayerAfterAuth = false
                                        navController.navigate(AuthRoute)
                                    }
                                }
                            )
                        }

                        composable<SubscriptionsRoute> {
                            val feedState by feedVm.uiState.collectAsStateWithLifecycle()
                            SubscriptionsScreen(
                                uiState = feedState,
                                subscriptions = subscriptions,
                                onSelectChannelFilter = feedVm::selectChannelFilter,
                                onRefresh = feedVm::refreshSubscriptions,
                                onOpenSearch = { navigateTop(SearchRoute) },
                                onNavigateToSettingsBackup = { navigateTop(SettingsRoute) },
                                onPlayVideo = playVideo,
                                onPlayAudio = playAudio,
                                onOpenChannel = openChannel,
                                onWatchLater = { v ->
                                    libraryVm.addToWatchLater(v)
                                    scope.launch { snackbarHostState.showSnackbar("Saved to Watch Later") }
                                },
                                onShareVideo = onShareVideo
                            )
                        }

                        composable<SearchRoute> {
                            val searchState by searchVm.uiState.collectAsStateWithLifecycle()
                            val recent by searchVm.recentSearches.collectAsStateWithLifecycle()
                            SearchScreen(
                                uiState = searchState,
                                recentSearches = recent,
                                subscriptions = subscriptions,
                                onQueryChange = searchVm::updateQuery,
                                onStartEditing = searchVm::startEditingQuery,
                                onSubmitQuery = searchVm::submitQuery,
                                onTypeFilterChange = searchVm::setTypeFilter,
                                onSortFilterChange = searchVm::setSortFilter,
                                onDeleteRecent = searchVm::deleteRecentSearch,
                                onClearRecent = searchVm::clearRecentSearches,
                                onBack = {
                                    if (!navController.popBackStack()) {
                                        navigateTop(FeedRoute)
                                    }
                                },
                                onPlayVideo = playVideo,
                                onPlayAudio = playAudio,
                                onOpenChannel = openChannel,
                                onToggleSubscribeChannel = { id, name, avatar, currentlySub ->
                                    scope.launch {
                                        container.libraryRepository.toggleSubscription(
                                            channelId = id,
                                            name = name,
                                            avatarUrl = avatar,
                                            currentlySubscribed = currentlySub
                                        )
                                    }
                                },
                                onWatchLater = { v ->
                                    libraryVm.addToWatchLater(v)
                                    scope.launch { snackbarHostState.showSnackbar("Saved to Watch Later") }
                                },
                                onShareVideo = onShareVideo
                            )
                        }

                        composable<LibraryRoute> {
                            val selectedPlId by libraryVm.selectedPlaylistId.collectAsStateWithLifecycle()
                            val selectedPlItems by libraryVm.selectedPlaylistItems.collectAsStateWithLifecycle()
                            val history by libraryVm.watchHistory.collectAsStateWithLifecycle()
                            val downloads by libraryVm.downloads.collectAsStateWithLifecycle()
                            LibraryScreen(
                                subscriptions = subscriptions,
                                playlistsWithCounts = playlistsWithCounts,
                                selectedPlaylistId = selectedPlId,
                                selectedPlaylistItems = selectedPlItems,
                                watchHistory = history,
                                downloads = downloads,
                                onSelectPlaylist = libraryVm::selectPlaylist,
                                onCreatePlaylist = libraryVm::createPlaylist,
                                onDeletePlaylist = libraryVm::deletePlaylist,
                                onRemovePlaylistItem = libraryVm::removeFromPlaylist,
                                onUnsubscribe = libraryVm::unsubscribe,
                                onRemoveHistoryItem = libraryVm::removeHistoryItem,
                                onClearHistory = libraryVm::clearHistory,
                                onPlayVideo = playVideo,
                                onPlayDownload = { dl ->
                                    ensureNotificationPermissionIfNeeded()
                                    container.playerController.playOfflineDownload(dl)
                                },
                                onCancelDownload = libraryVm::cancelDownload,
                                onDeleteDownload = libraryVm::deleteDownload,
                                onExportDownloadToUri = libraryVm::exportDownloadToUri,
                                onOpenChannel = openChannel
                            )
                        }

                        composable<SettingsRoute> {
                            val settingsUi by settingsVm.uiState.collectAsStateWithLifecycle()
                            SettingsScreen(
                                settings = settings,
                                uiState = settingsUi,
                                viewModel = settingsVm,
                                authProfile = authProfile,
                                onOpenSignIn = {
                                    returnToPlayerAfterAuth = false
                                    navController.navigate(AuthRoute)
                                },
                                onRefreshAccount = {
                                    scope.launch {
                                        container.authManager.syncSessionFromCookies(container.networkModule)
                                            .onSuccess { p ->
                                                authRefreshKey++
                                                snackbarHostState.showSnackbar("Session verified for ${p.displayName}")
                                            }
                                            .onFailure { err ->
                                                snackbarHostState.showSnackbar(err.message ?: "Session expired. Please sign in again.")
                                            }
                                    }
                                },
                                onSignOut = {
                                    scope.launch {
                                        container.authManager.signOut()
                                        authRefreshKey++
                                        snackbarHostState.showSnackbar("Signed out of YouTube")
                                    }
                                }
                            )
                        }

                        composable<AuthRoute> {
                            YouTubeAuthScreen(
                                authManager = container.authManager,
                                networkModule = container.networkModule,
                                onSignedIn = { displayName ->
                                    authRefreshKey++
                                    navController.popBackStack()
                                    if (returnToPlayerAfterAuth) {
                                        returnToPlayerAfterAuth = false
                                        container.playerController.retryCurrentVideoAfterAuth()
                                    }
                                    scope.launch {
                                        snackbarHostState.showSnackbar("Signed in as $displayName")
                                    }
                                },
                                onCancel = {
                                    returnToPlayerAfterAuth = false
                                    navController.popBackStack()
                                }
                            )
                        }

                        composable<ChannelRoute> { backStackEntry ->
                            val route: ChannelRoute = backStackEntry.toRoute()
                            val channelVm: ChannelViewModel = viewModel(factory = factory)
                            LaunchedEffect(route.channelId) {
                                channelVm.loadChannel(route.channelId, route.channelName, route.channelAvatarUrl)
                            }
                            val chState by channelVm.uiState.collectAsStateWithLifecycle()
                            val isSub by channelVm.isSubscribed.collectAsStateWithLifecycle()
                            ChannelScreen(
                                uiState = chState,
                                isSubscribed = isSub,
                                onBack = { navController.popBackStack() },
                                onToggleSubscribe = channelVm::toggleSubscribe,
                                onPlayVideo = playVideo,
                                onPlayAudio = playAudio,
                                onWatchLater = { v ->
                                    libraryVm.addToWatchLater(v)
                                    scope.launch { snackbarHostState.showSnackbar("Saved to Watch Later") }
                                },
                                onShareVideo = onShareVideo,
                                onRetry = {
                                    channelVm.loadChannel(route.channelId, route.channelName, route.channelAvatarUrl)
                                }
                            )
                        }
                    }
                }
            }
        }

        // Player Overlay (Expanded Sheet, Docked Mini-Player, Floating Popup, or System PiP)
        if (!isOnAuthScreen) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .then(
                        if (playerState.isMinimized && !useRail) {
                            Modifier
                                .navigationBarsPadding()
                                .padding(bottom = 82.dp)
                        } else if (playerState.isMinimized && useRail) {
                            Modifier
                                .navigationBarsPadding()
                                .padding(start = 84.dp, bottom = 12.dp)
                        } else {
                            Modifier
                        }
                    )
            ) {
                PlayerOverlay(
                    playerState = playerState,
                    mediaController = mediaController,
                    playerController = container.playerController,
                    subscriptions = subscriptions,
                    playlists = playlistsWithCounts,
                    isInSystemPip = isInPipMode,
                    onRequestSystemPip = onRequestSystemPip,
                    onToggleSubscribe = { id, name, avatar, currentlySub ->
                        scope.launch {
                            container.libraryRepository.toggleSubscription(
                                channelId = id,
                                name = name,
                                avatarUrl = avatar,
                                currentlySubscribed = currentlySub
                            )
                        }
                    },
                    onOpenChannel = openChannel,
                    onStartVideoDownload = { details, stream ->
                        ensureNotificationPermissionIfNeeded()
                        container.downloadManager.startDownload(
                            videoId = details.videoId,
                            title = details.title,
                            channelName = details.channelName,
                            thumbnailUrl = details.thumbnailUrl,
                            streamUrl = stream.url,
                            formatLabel = "${stream.qualityLabel} ${if (stream.mimeType.contains("mp4", true)) "MP4" else "WebM"}",
                            mimeType = stream.mimeType,
                            isAudioOnly = false
                        )
                        scope.launch { snackbarHostState.showSnackbar("Download started — check Library > Downloads") }
                    },
                    onStartAudioDownload = { details, audio ->
                        ensureNotificationPermissionIfNeeded()
                        container.downloadManager.startDownload(
                            videoId = details.videoId,
                            title = details.title,
                            channelName = details.channelName,
                            thumbnailUrl = details.thumbnailUrl,
                            streamUrl = audio.url,
                            formatLabel = "Audio ${audio.qualityLabel}",
                            mimeType = audio.mimeType,
                            isAudioOnly = true
                        )
                        scope.launch { snackbarHostState.showSnackbar("Audio download started — check Library > Downloads") }
                    },
                    onAddToPlaylist = { playlistId, video ->
                        libraryVm.addToPlaylist(playlistId, video)
                        scope.launch { snackbarHostState.showSnackbar("Added to playlist") }
                    },
                    onCreatePlaylistAndAdd = { name, video ->
                        scope.launch {
                            val id = container.libraryRepository.createPlaylist(name)
                            if (id > 0L) {
                                libraryVm.addToPlaylist(id, video)
                                snackbarHostState.showSnackbar("Saved to '$name'")
                            }
                        }
                    },
                    onShareVideo = onShareVideo,
                    authProfile = authProfile,
                    authRefreshKey = authRefreshKey,
                    onRequestSignIn = {
                        returnToPlayerAfterAuth = true
                        container.playerController.setMinimized(true)
                        navController.navigate(AuthRoute)
                    },
                    modifier = Modifier.align(androidx.compose.ui.Alignment.BottomCenter)
                )
            }
        }
    }
}
