package com.example.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.local.SubscriptionEntity
import com.example.data.model.ChannelInfo
import com.example.data.model.VideoItem
import com.example.ui.components.ChannelAvatar
import com.example.ui.components.VideoCard
import com.example.ui.viewmodel.FeedTabMode
import com.example.ui.viewmodel.FeedUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedScreen(
    uiState: FeedUiState,
    subscriptions: List<SubscriptionEntity>,
    onSelectTab: (FeedTabMode) -> Unit,
    onSelectChannelFilter: (String?) -> Unit,
    onRefresh: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayAudio: (VideoItem) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onWatchLater: (VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    onNavigateToSearch: () -> Unit,
    onNavigateToSettingsBackup: () -> Unit,
    onResolveQuickUrl: (String, (VideoItem) -> Unit, (ChannelInfo) -> Unit, (String) -> Unit) -> Unit,
    modifier: Modifier = Modifier
) {
    var showUrlDialog by remember { mutableStateOf(false) }
    var quickUrlInput by remember { mutableStateOf("") }
    var quickUrlError by remember { mutableStateOf<String?>(null) }

    val displayedVideos = remember(uiState, subscriptions) {
        if (uiState.tabMode == FeedTabMode.TRENDING) {
            uiState.trendingVideos
        } else {
            val ch = uiState.selectedChannelId
            if (ch == null) uiState.subscriptionVideos
            else uiState.subscriptionVideos.filter { it.channelId == ch }
        }
    }

    val isLoading = if (uiState.tabMode == FeedTabMode.SUBSCRIPTIONS) {
        uiState.isLoadingFeed
    } else {
        uiState.isLoadingTrending
    }

    Column(modifier = modifier.fillMaxSize()) {
        TopAppBar(
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Image(
                        painter = painterResource(id = R.drawable.img_launcher_fg),
                        contentDescription = stringResource(R.string.cd_app_logo),
                        modifier = Modifier
                            .size(30.dp)
                            .clip(MaterialTheme.shapes.small)
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = stringResource(R.string.app_name),
                        style = MaterialTheme.typography.headlineSmall
                    )
                }
            },
            actions = {
                IconButton(
                    onClick = { showUrlDialog = true },
                    modifier = Modifier.testTag("feed_open_url_btn")
                ) {
                    Icon(
                        imageVector = Icons.Default.Link,
                        contentDescription = "Open YouTube URL or handle"
                    )
                }
                IconButton(
                    onClick = onRefresh,
                    modifier = Modifier.testTag("feed_refresh_btn")
                ) {
                    Icon(
                        imageVector = Icons.Default.Refresh,
                        contentDescription = "Refresh feed"
                    )
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = MaterialTheme.colorScheme.background
            )
        )

        // Feed / Trending switcher
        SingleChoiceSegmentedButtonRow(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp)
        ) {
            SegmentedButton(
                selected = uiState.tabMode == FeedTabMode.SUBSCRIPTIONS,
                onClick = { onSelectTab(FeedTabMode.SUBSCRIPTIONS) },
                shape = SegmentedButtonDefaults.itemShape(index = 0, count = 2),
                modifier = Modifier.testTag("tab_subscriptions_feed")
            ) {
                Text("Subscriptions (${subscriptions.size})")
            }
            SegmentedButton(
                selected = uiState.tabMode == FeedTabMode.TRENDING,
                onClick = { onSelectTab(FeedTabMode.TRENDING) },
                shape = SegmentedButtonDefaults.itemShape(index = 1, count = 2),
                modifier = Modifier.testTag("tab_trending_feed")
            ) {
                Text("Trending")
            }
        }

        if (isLoading) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        if (uiState.tabMode == FeedTabMode.SUBSCRIPTIONS && subscriptions.isNotEmpty()) {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                item {
                    FilterChip(
                        selected = uiState.selectedChannelId == null,
                        onClick = { onSelectChannelFilter(null) },
                        label = { Text("All Channels") }
                    )
                }
                items(subscriptions, key = { it.channelId }) { sub ->
                    FilterChip(
                        selected = uiState.selectedChannelId == sub.channelId,
                        onClick = {
                            onSelectChannelFilter(
                                if (uiState.selectedChannelId == sub.channelId) null else sub.channelId
                            )
                        },
                        leadingIcon = {
                            ChannelAvatar(
                                avatarUrl = sub.avatarUrl,
                                channelName = sub.name,
                                modifier = Modifier
                                    .size(20.dp)
                                    .clip(CircleShape)
                            )
                        },
                        label = { Text(sub.name) }
                    )
                }
            }
        }

        uiState.errorMessage?.let { err ->
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
            ) {
                Text(
                    text = err,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        if (uiState.tabMode == FeedTabMode.SUBSCRIPTIONS && subscriptions.isEmpty()) {
            EmptySubscriptionsCard(
                onExploreTrending = { onSelectTab(FeedTabMode.TRENDING) },
                onSearchChannels = onNavigateToSearch,
                onImportBackup = onNavigateToSettingsBackup,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp)
            )
        } else {
            BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                val columns = if (maxWidth >= 680.dp) 2 else 1
                LazyVerticalGrid(
                    columns = GridCells.Fixed(columns),
                    contentPadding = PaddingValues(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    if (displayedVideos.isEmpty() && !isLoading) {
                        item(span = { GridItemSpan(columns) }) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 48.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "No videos found. Pull or tap Refresh to check RSS & API feeds.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    } else {
                        items(displayedVideos, key = { "${uiState.tabMode}_${it.id}" }) { video ->
                            VideoCard(
                                video = video,
                                onPlay = onPlayVideo,
                                onPlayAudio = onPlayAudio,
                                onOpenChannel = onOpenChannel,
                                onWatchLater = onWatchLater,
                                onShare = onShareVideo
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

@Composable
private fun EmptySubscriptionsCard(
    onExploreTrending: () -> Unit,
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
                        .height(170.dp)
                )
                Column(modifier = Modifier.padding(20.dp)) {
                    Text(
                        text = "Your Private Feed, Zero Login",
                        style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Subscribe to YouTube channels locally via public RSS feeds, import an existing NewPipe/BravePipe JSON file, or browse Trending right away.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(18.dp))
                    Button(
                        onClick = onSearchChannels,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("empty_search_btn")
                    ) {
                        Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Search YouTube Channels")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = onExploreTrending,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.TrendingUp, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Trending")
                        }
                        OutlinedButton(
                            onClick = onImportBackup,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.UploadFile, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Import JSON")
                        }
                    }
                }
            }
        }
    }
}
