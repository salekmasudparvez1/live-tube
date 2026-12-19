package com.example.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.auth.YouTubeAccountProfile
import com.example.data.local.SubscriptionEntity
import com.example.data.model.ChannelInfo
import com.example.data.model.HomeCategory
import com.example.data.model.VideoItem
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import com.example.ui.components.ChannelAvatar
import com.example.ui.components.VideoCard
import com.example.ui.components.VideoCardSkeleton
import com.example.ui.viewmodel.FeedUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    uiState: FeedUiState,
    onSelectCategory: (HomeCategory) -> Unit,
    onRefresh: () -> Unit,
    onOpenSearch: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayAudio: (VideoItem) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onWatchLater: (VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    onResolveQuickUrl: (String, (VideoItem) -> Unit, (ChannelInfo) -> Unit, (String) -> Unit) -> Unit,
    authProfile: YouTubeAccountProfile = YouTubeAccountProfile(),
    onOpenAccount: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    var showUrlDialog by remember { mutableStateOf(false) }
    var quickUrlInput by remember { mutableStateOf("") }
    var quickUrlError by remember { mutableStateOf<String?>(null) }

    val videos = remember(uiState.homeVideos) { uiState.homeVideos.distinctBy { it.id } }

    Column(modifier = modifier.fillMaxSize()) {
        LiveTubeTopBar(
            authProfile = authProfile,
            onOpenUrl = { showUrlDialog = true },
            onRefresh = onRefresh,
            onOpenSearch = onOpenSearch,
            onOpenAccount = onOpenAccount
        )

        // YouTube-style Category Pill Strip
        LazyRow(
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(HomeCategory.entries) { cat ->
                val selected = uiState.selectedCategory == cat
                FilterChip(
                    selected = selected,
                    onClick = { onSelectCategory(cat) },
                    label = {
                        Text(
                            text = cat.label,
                            style = MaterialTheme.typography.labelLarge
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.onBackground,
                        selectedLabelColor = MaterialTheme.colorScheme.background,
                        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                        labelColor = MaterialTheme.colorScheme.onBackground
                    ),
                    border = null,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.testTag("home_cat_${cat.name.lowercase()}")
                )
            }
        }

        if (uiState.isLoadingHome) {
            LinearProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.fillMaxWidth()
            )
        }

        uiState.errorMessage?.let { err ->
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 6.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = err,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = onRefresh) { Text("Retry") }
                }
            }
        }

        PullToRefreshBox(
            isRefreshing = uiState.isLoadingHome && videos.isNotEmpty(),
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize()
        ) {
            BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                val isTablet = maxWidth >= 680.dp
                val columns = if (isTablet) 2 else 1
                LazyVerticalGrid(
                    columns = GridCells.Fixed(columns),
                    contentPadding = if (isTablet) PaddingValues(16.dp) else PaddingValues(vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(if (isTablet) 14.dp else 0.dp),
                    verticalArrangement = Arrangement.spacedBy(if (isTablet) 14.dp else 2.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    if (videos.isEmpty() && uiState.isLoadingHome) {
                        items(4) {
                            VideoCardSkeleton(edgeToEdge = !isTablet)
                        }
                    } else if (videos.isEmpty() && !uiState.isLoadingHome) {
                        item(span = { GridItemSpan(columns) }) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(32.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(
                                        text = "Couldn't load feed right now",
                                        style = MaterialTheme.typography.titleMedium
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = "Check your internet connection and tap Retry.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Spacer(modifier = Modifier.height(14.dp))
                                    Button(onClick = onRefresh) {
                                        Icon(
                                            imageVector = Icons.Default.Refresh,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Retry Feed")
                                    }
                                }
                            }
                        }
                    } else {
                        items(videos, key = { "home_${uiState.selectedCategory.name}_${it.id}" }) { video ->
                            VideoCard(
                                video = video,
                                onPlay = onPlayVideo,
                                onPlayAudio = onPlayAudio,
                                onOpenChannel = onOpenChannel,
                                onWatchLater = onWatchLater,
                                onShare = onShareVideo,
                                edgeToEdge = !isTablet
                            )
                        }
                    }
                }
            }
        }
    }

    if (showUrlDialog) {
        AlertDialog(
            onDismissRequest = {
                showUrlDialog = false
                quickUrlError = null
            },
            title = { Text("Open YouTube Link or @Handle") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = quickUrlInput,
                        onValueChange = {
                            quickUrlInput = it
                            quickUrlError = null
                        },
                        label = { Text("Video URL, Channel URL, or @handle") },
                        placeholder = { Text("https://youtu.be/... or @mkbhd") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    quickUrlError?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = quickUrlInput.isNotBlank(),
                    onClick = {
                        onResolveQuickUrl(
                            quickUrlInput,
                            { video ->
                                showUrlDialog = false
                                quickUrlInput = ""
                                onPlayVideo(video)
                            },
                            { channel ->
                                showUrlDialog = false
                                quickUrlInput = ""
                                onOpenChannel(channel.id, channel.name, channel.avatarUrl)
                            },
                            { err -> quickUrlError = err }
                        )
                    }
                ) {
                    Text("Open")
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    showUrlDialog = false
                    quickUrlError = null
                }) {
                    Text("Cancel")
                }
            }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SubscriptionsScreen(
    uiState: FeedUiState,
    subscriptions: List<SubscriptionEntity>,
    onSelectChannelFilter: (String?) -> Unit,
    onRefresh: () -> Unit,
    onOpenSearch: () -> Unit,
    onNavigateToSettingsBackup: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayAudio: (VideoItem) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onWatchLater: (VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    modifier: Modifier = Modifier
) {
    val videos = remember(uiState.subscriptionVideos, uiState.selectedChannelId) {
        val list = if (uiState.selectedChannelId == null) {
            uiState.subscriptionVideos
        } else {
            uiState.subscriptionVideos.filter { it.channelId == uiState.selectedChannelId }
        }
        list.distinctBy { it.id }
    }

    Column(modifier = modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text("Subscriptions", style = MaterialTheme.typography.headlineSmall) },
            actions = {
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh subscriptions")
                }
                IconButton(onClick = onOpenSearch) {
                    Icon(Icons.Default.Search, contentDescription = "Search channels")
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
        )

        if (uiState.isLoadingSubscriptions) {
            LinearProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (subscriptions.isEmpty()) {
            EmptySubscriptionsCard(
                onSearchChannels = onOpenSearch,
                onImportBackup = onNavigateToSettingsBackup,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp)
            )
        } else {
            // YouTube-style circular channel avatars bar
            LazyRow(
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(subscriptions, key = { it.channelId }) { sub ->
                    val selected = uiState.selectedChannelId == sub.channelId
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .width(64.dp)
                            .clickable {
                                onSelectChannelFilter(if (selected) null else sub.channelId)
                            }
                    ) {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
                                .clip(CircleShape)
                                .background(
                                    if (selected) MaterialTheme.colorScheme.primary
                                    else Color.Transparent
                                )
                                .padding(if (selected) 2.5.dp else 0.dp)
                        ) {
                            ChannelAvatar(
                                avatarUrl = sub.avatarUrl,
                                channelName = sub.name,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(CircleShape)
                            )
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = sub.name,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            PullToRefreshBox(
                isRefreshing = uiState.isLoadingSubscriptions && videos.isNotEmpty(),
                onRefresh = onRefresh,
                modifier = Modifier.fillMaxSize()
            ) {
                BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                    val isTablet = maxWidth >= 680.dp
                    val columns = if (isTablet) 2 else 1
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(columns),
                        contentPadding = if (isTablet) PaddingValues(16.dp) else PaddingValues(vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(if (isTablet) 14.dp else 0.dp),
                        verticalArrangement = Arrangement.spacedBy(if (isTablet) 14.dp else 2.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        if (videos.isEmpty() && uiState.isLoadingSubscriptions) {
                            items(3) {
                                VideoCardSkeleton(edgeToEdge = !isTablet)
                            }
                        } else {
                            items(videos, key = { "sub_${it.id}" }) { video ->
                                VideoCard(
                                    video = video,
                                    onPlay = onPlayVideo,
                                    onPlayAudio = onPlayAudio,
                                    onOpenChannel = onOpenChannel,
                                    onWatchLater = onWatchLater,
                                    onShare = onShareVideo,
                                    edgeToEdge = !isTablet
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LiveTubeTopBar(
    authProfile: YouTubeAccountProfile,
    onOpenUrl: () -> Unit,
    onRefresh: () -> Unit,
    onOpenSearch: () -> Unit,
    onOpenAccount: () -> Unit
) {
    TopAppBar(
        title = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    color = MaterialTheme.colorScheme.primary,
                    shape = RoundedCornerShape(7.dp),
                    modifier = Modifier.size(width = 32.dp, height = 22.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Default.PlayArrow,
                            contentDescription = stringResource(R.string.cd_app_logo),
                            tint = Color.White,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = stringResource(R.string.app_name),
                    style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
                )
            }
        },
        actions = {
            IconButton(
                onClick = onOpenUrl,
                modifier = Modifier.testTag("feed_open_url_btn")
            ) {
                Icon(Icons.Default.Link, contentDescription = "Open YouTube URL or handle")
            }
            IconButton(
                onClick = onRefresh,
                modifier = Modifier.testTag("feed_refresh_btn")
            ) {
                Icon(Icons.Default.Refresh, contentDescription = "Refresh feed")
            }
            IconButton(
                onClick = onOpenSearch,
                modifier = Modifier.testTag("top_search_btn")
            ) {
                Icon(Icons.Default.Search, contentDescription = "Search YouTube")
            }
            IconButton(
                onClick = onOpenAccount,
                modifier = Modifier.testTag("top_account_btn")
            ) {
                if (authProfile.isSignedIn && authProfile.avatarUrl.startsWith("https://")) {
                    ChannelAvatar(
                        avatarUrl = authProfile.avatarUrl,
                        channelName = authProfile.displayName.ifBlank { "YouTube" },
                        modifier = Modifier
                            .size(26.dp)
                            .clip(CircleShape)
                    )
                } else {
                    Icon(
                        imageVector = Icons.Outlined.AccountCircle,
                        contentDescription = if (authProfile.isSignedIn) "YouTube account signed in" else "Sign in to YouTube"
                    )
                }
            }
        },
        colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
    )
}

@Composable
private fun EmptySubscriptionsCard(
    onSearchChannels: () -> Unit,
    onImportBackup: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Card(
            shape = MaterialTheme.shapes.extraLarge,
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                Image(
                    painter = painterResource(id = R.drawable.img_empty_feed),
                    contentDescription = "No subscriptions yet",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(160.dp)
                )
                Column(modifier = Modifier.padding(20.dp)) {
                    Text(
                        text = "Your Private Feed, Zero Login",
                        style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Subscribe to YouTube channels locally via RSS feeds or import an existing NewPipe/BravePipe JSON backup.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(
                        onClick = onSearchChannels,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("empty_search_btn")
                    ) {
                        Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Find Channels")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = onImportBackup,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.UploadFile, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Import JSON Backup")
                    }
                }
            }
        }
    }
}
