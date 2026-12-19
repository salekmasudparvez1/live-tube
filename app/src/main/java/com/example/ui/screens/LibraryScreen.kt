package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.DownloadDone
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlaylistPlay
import androidx.compose.material.icons.filled.SaveAlt
import androidx.compose.material.icons.filled.WatchLater
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.R
import com.example.data.local.DownloadEntity
import com.example.data.local.DownloadStatus
import com.example.data.local.PlaylistEntity
import com.example.data.local.PlaylistItemEntity
import com.example.data.local.SubscriptionEntity
import com.example.data.local.WatchHistoryEntity
import com.example.data.model.VideoItem
import com.example.data.remote.formatDuration
import com.example.ui.components.ChannelAvatar
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LibraryScreen(
    subscriptions: List<SubscriptionEntity>,
    playlistsWithCounts: List<Pair<PlaylistEntity, Int>>,
    selectedPlaylistId: Long?,
    selectedPlaylistItems: List<PlaylistItemEntity>,
    watchHistory: List<WatchHistoryEntity>,
    downloads: List<DownloadEntity>,
    onSelectPlaylist: (Long?) -> Unit,
    onCreatePlaylist: (String) -> Unit,
    onDeletePlaylist: (Long) -> Unit,
    onRemovePlaylistItem: (Long, String) -> Unit,
    onUnsubscribe: (String) -> Unit,
    onRemoveHistoryItem: (String) -> Unit,
    onClearHistory: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayDownload: (DownloadEntity) -> Unit,
    onCancelDownload: (String) -> Unit,
    onDeleteDownload: (DownloadEntity) -> Unit,
    onExportDownloadToUri: (DownloadEntity, android.net.Uri, (Result<Unit>) -> Unit) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    modifier: Modifier = Modifier
) {
    var activeTab by remember { mutableIntStateOf(0) }
    var showCreatePlaylistDialog by remember { mutableStateOf(false) }
    var newPlaylistName by remember { mutableStateOf("") }
    var pendingExportDownload by remember { mutableStateOf<DownloadEntity?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val portfolioUrl = stringResource(R.string.dev_portfolio_url)
    val portfolioDisplay = stringResource(R.string.dev_portfolio_display)
    val madeBy = stringResource(R.string.dev_credit_short)

    val saveToDeviceLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("*/*")
    ) { uri ->
        val dl = pendingExportDownload
        pendingExportDownload = null
        if (uri != null && dl != null) {
            onExportDownloadToUri(dl, uri) { result ->
                scope.launch {
                    snackbarHostState.showSnackbar(
                        result.fold(
                            onSuccess = { "Saved '${dl.title}' to device storage." },
                            onFailure = { "Export failed: ${it.message}" }
                        )
                    )
                }
            }
        }
    }

    if (selectedPlaylistId != null && activeTab == 1) {
        BackHandler { onSelectPlaylist(null) }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    val selectedPl = playlistsWithCounts.firstOrNull { it.first.id == selectedPlaylistId }?.first
                    Text(
                        text = if (activeTab == 1 && selectedPl != null) selectedPl.name else "Local Library",
                        style = MaterialTheme.typography.headlineSmall
                    )
                },
                navigationIcon = {
                    if (activeTab == 1 && selectedPlaylistId != null) {
                        IconButton(onClick = { onSelectPlaylist(null) }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.cd_back))
                        }
                    }
                },
                actions = {
                    if (activeTab == 1 && selectedPlaylistId == null) {
                        IconButton(
                            onClick = { showCreatePlaylistDialog = true },
                            modifier = Modifier.testTag("create_playlist_btn")
                        ) {
                            Icon(Icons.Default.Add, contentDescription = "Create playlist")
                        }
                    }
                    if (activeTab == 2 && watchHistory.isNotEmpty()) {
                        TextButton(onClick = onClearHistory) {
                            Text("Clear")
                        }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            val tabTitles = listOf("Channels", "Playlists", "History", "Downloads")
            PrimaryTabRow(selectedTabIndex = activeTab) {
                tabTitles.forEachIndexed { index, title ->
                    Tab(
                        selected = activeTab == index,
                        onClick = {
                            activeTab = index
                            if (index != 1) onSelectPlaylist(null)
                        },
                        text = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        modifier = Modifier.testTag("library_tab_${title.lowercase()}")
                    )
                }
            }

            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when (activeTab) {
                    0 -> SubscriptionsTab(
                        subscriptions = subscriptions,
                        onOpenChannel = onOpenChannel,
                        onUnsubscribe = onUnsubscribe
                    )
                    1 -> {
                        if (selectedPlaylistId == null) {
                            PlaylistsListTab(
                                playlists = playlistsWithCounts,
                                onSelectPlaylist = onSelectPlaylist,
                                onDeletePlaylist = onDeletePlaylist
                            )
                        } else {
                            PlaylistDetailTab(
                                playlistId = selectedPlaylistId,
                                items = selectedPlaylistItems,
                                onPlay = { item ->
                                    onPlayVideo(
                                        VideoItem(
                                            id = item.videoId,
                                            title = item.title,
                                            channelName = item.channelName,
                                            channelId = item.channelId,
                                            thumbnailUrl = item.thumbnailUrl,
                                            durationSeconds = item.durationSeconds
                                        )
                                    )
                                },
                                onRemove = { videoId -> onRemovePlaylistItem(selectedPlaylistId, videoId) }
                            )
                        }
                    }
                    2 -> WatchHistoryTab(
                        history = watchHistory,
                        onPlay = { h ->
                            onPlayVideo(
                                VideoItem(
                                    id = h.videoId,
                                    title = h.title,
                                    channelName = h.channelName,
                                    channelId = h.channelId,
                                    thumbnailUrl = h.thumbnailUrl,
                                    durationSeconds = h.durationSeconds
                                )
                            )
                        },
                        onRemove = onRemoveHistoryItem
                    )
                    3 -> DownloadsTab(
                        downloads = downloads,
                        onPlay = onPlayDownload,
                        onCancel = onCancelDownload,
                        onDelete = onDeleteDownload,
                        onSaveToDevice = { dl ->
                            pendingExportDownload = dl
                            val ext = if (dl.isAudioOnly) "m4a" else "mp4"
                            val safe = dl.title.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(36)
                            saveToDeviceLauncher.launch("${safe}.$ext")
                        }
                    )
                }
            }

            HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        if (portfolioUrl.startsWith("https://")) {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(portfolioUrl)))
                            }
                        }
                    }
                    .padding(horizontal = 16.dp, vertical = 10.dp)
                    .testTag("library_dev_signature_footer"),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "$madeBy  •  ",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = portfolioDisplay,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }

    if (showCreatePlaylistDialog) {
        AlertDialog(
            onDismissRequest = { showCreatePlaylistDialog = false },
            title = { Text("Create Local Playlist") },
            text = {
                OutlinedTextField(
                    value = newPlaylistName,
                    onValueChange = { newPlaylistName = it },
                    label = { Text("Playlist name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                TextButton(
                    enabled = newPlaylistName.isNotBlank(),
                    onClick = {
                        onCreatePlaylist(newPlaylistName)
                        newPlaylistName = ""
                        showCreatePlaylistDialog = false
                    }
                ) {
                    Text("Create")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreatePlaylistDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun SubscriptionsTab(
    subscriptions: List<SubscriptionEntity>,
    onOpenChannel: (String, String, String) -> Unit,
    onUnsubscribe: (String) -> Unit
) {
    if (subscriptions.isEmpty()) {
        EmptyTabMessage("No local subscriptions yet. Search for channels or import your JSON backup in Settings.")
        return
    }
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(subscriptions, key = { it.channelId }) { sub ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenChannel(sub.channelId, sub.name, sub.avatarUrl) },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ChannelAvatar(
                        avatarUrl = sub.avatarUrl,
                        channelName = sub.name,
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(sub.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("Local RSS Subscription", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    OutlinedButton(onClick = { onUnsubscribe(sub.channelId) }) {
                        Text("Remove")
                    }
                }
            }
        }
    }
}

@Composable
private fun PlaylistsListTab(
    playlists: List<Pair<PlaylistEntity, Int>>,
    onSelectPlaylist: (Long) -> Unit,
    onDeletePlaylist: (Long) -> Unit
) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(playlists, key = { it.first.id }) { (playlist, count) ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectPlaylist(playlist.id) },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = if (playlist.isDefaultWatchLater) Icons.Default.WatchLater else Icons.Default.PlaylistPlay,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(28.dp)
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(playlist.name, style = MaterialTheme.typography.titleMedium)
                        Text("$count videos", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (!playlist.isDefaultWatchLater) {
                        IconButton(onClick = { onDeletePlaylist(playlist.id) }) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = "Delete playlist")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PlaylistDetailTab(
    playlistId: Long,
    items: List<PlaylistItemEntity>,
    onPlay: (PlaylistItemEntity) -> Unit,
    onRemove: (String) -> Unit
) {
    if (items.isEmpty()) {
        EmptyTabMessage("This playlist is empty. Save videos from the Feed, Search, or Player.")
        return
    }
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(items, key = { "${playlistId}_${it.videoId}" }) { item ->
            CompactMediaRow(
                thumbnailUrl = item.thumbnailUrl,
                title = item.title,
                subtitle = buildString {
                    append(item.channelName)
                    if (item.durationSeconds > 0) append(" • ${formatDuration(item.durationSeconds)}")
                },
                onClick = { onPlay(item) },
                trailingContent = {
                    IconButton(onClick = { onRemove(item.videoId) }) {
                        Icon(Icons.Default.Close, contentDescription = "Remove from playlist")
                    }
                }
            )
        }
    }
}

@Composable
private fun WatchHistoryTab(
    history: List<WatchHistoryEntity>,
    onPlay: (WatchHistoryEntity) -> Unit,
    onRemove: (String) -> Unit
) {
    if (history.isEmpty()) {
        EmptyTabMessage("Your local watch history is empty. Everything stays private on your device.")
        return
    }
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(history, key = { it.videoId }) { h ->
            CompactMediaRow(
                thumbnailUrl = h.thumbnailUrl,
                title = h.title,
                subtitle = buildString {
                    append(h.channelName)
                    if (h.positionMs > 2000L) {
                        append(" • Resume ${formatDuration(h.positionMs / 1000L)}")
                    }
                },
                onClick = { onPlay(h) },
                trailingContent = {
                    IconButton(onClick = { onRemove(h.videoId) }) {
                        Icon(Icons.Default.Close, contentDescription = "Remove from history")
                    }
                }
            )
        }
    }
}

@Composable
private fun DownloadsTab(
    downloads: List<DownloadEntity>,
    onPlay: (DownloadEntity) -> Unit,
    onCancel: (String) -> Unit,
    onDelete: (DownloadEntity) -> Unit,
    onSaveToDevice: (DownloadEntity) -> Unit
) {
    if (downloads.isEmpty()) {
        EmptyTabMessage("No offline downloads yet. Open any video and tap Download to save video or audio.")
        return
    }
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        items(downloads, key = { it.id }) { dl ->
            val status = runCatching { DownloadStatus.valueOf(dl.status) }.getOrDefault(DownloadStatus.FAILED)
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = status == DownloadStatus.COMPLETED) { onPlay(dl) },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .width(108.dp)
                                .aspectRatio(16f / 9f)
                                .clip(MaterialTheme.shapes.small),
                            contentAlignment = Alignment.Center
                        ) {
                            AsyncImage(
                                model = dl.thumbnailUrl,
                                contentDescription = dl.title,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                            Surface(
                                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.8f),
                                shape = CircleShape
                            ) {
                                Icon(
                                    imageVector = when {
                                        status == DownloadStatus.COMPLETED && dl.isAudioOnly -> Icons.Default.Headphones
                                        status == DownloadStatus.COMPLETED -> Icons.Default.PlayArrow
                                        else -> Icons.Default.DownloadDone
                                    },
                                    contentDescription = null,
                                    modifier = Modifier
                                        .padding(6.dp)
                                        .size(18.dp)
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(dl.title, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Spacer(modifier = Modifier.height(4.dp))
                            val sizeLabel = if (dl.downloadedBytes > 0) {
                                "${dl.downloadedBytes / (1024 * 1024)} MB"
                            } else {
                                status.name
                            }
                            Text(
                                text = "${dl.formatLabel} • $sizeLabel",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            dl.errorMessage?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }

                    if (status == DownloadStatus.DOWNLOADING || status == DownloadStatus.QUEUED) {
                        Spacer(modifier = Modifier.height(8.dp))
                        if (dl.totalBytes > 0L) {
                            LinearProgressIndicator(
                                progress = { (dl.downloadedBytes.toFloat() / dl.totalBytes.toFloat()).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth()
                            )
                        } else {
                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        if (status == DownloadStatus.DOWNLOADING || status == DownloadStatus.QUEUED) {
                            TextButton(onClick = { onCancel(dl.id) }) { Text("Cancel") }
                        }
                        if (status == DownloadStatus.COMPLETED) {
                            TextButton(onClick = { onPlay(dl) }) { Text("Play Offline") }
                            TextButton(onClick = { onSaveToDevice(dl) }) {
                                Icon(Icons.Default.SaveAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Save to Device")
                            }
                        }
                        IconButton(onClick = { onDelete(dl) }) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = "Delete download")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CompactMediaRow(
    thumbnailUrl: String,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    trailingContent: @Composable () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            AsyncImage(
                model = thumbnailUrl,
                contentDescription = title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .width(108.dp)
                    .aspectRatio(16f / 9f)
                    .clip(MaterialTheme.shapes.small)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(modifier = Modifier.height(4.dp))
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            trailingContent()
        }
    }
}

@Composable
private fun EmptyTabMessage(message: String) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(32.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shape = CircleShape,
                modifier = Modifier.size(64.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.PlaylistPlay,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(30.dp)
                    )
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )
        }
    }
}
