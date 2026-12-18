package com.example.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.example.data.local.SearchHistoryEntity
import com.example.data.local.SubscriptionEntity
import com.example.data.model.ChannelInfo
import com.example.data.model.SearchResultItem
import com.example.data.model.SearchSortFilter
import com.example.data.model.SearchTypeFilter
import com.example.data.model.VideoItem
import com.example.ui.components.ChannelResultCard
import com.example.ui.components.PlaylistResultCard
import com.example.ui.components.VideoCard
import com.example.ui.viewmodel.SearchUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchScreen(
    uiState: SearchUiState,
    recentSearches: List<SearchHistoryEntity>,
    subscriptions: List<SubscriptionEntity>,
    onQueryChange: (String) -> Unit,
    onSubmitQuery: (String, (VideoItem) -> Unit, (ChannelInfo) -> Unit) -> Unit,
    onTypeFilterChange: (SearchTypeFilter) -> Unit,
    onSortFilterChange: (SearchSortFilter) -> Unit,
    onDeleteRecent: (String) -> Unit,
    onClearRecent: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayAudio: (VideoItem) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onToggleSubscribeChannel: (id: String, name: String, avatar: String, currentlySubscribed: Boolean) -> Unit,
    onWatchLater: (VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    modifier: Modifier = Modifier
) {
    val keyboardController = LocalSoftwareKeyboardController.current
    var sortMenuOpen by remember { mutableStateOf(false) }

    val triggerSearch: (String) -> Unit = { q ->
        keyboardController?.hide()
        onSubmitQuery(
            q,
            { video -> onPlayVideo(video) },
            { channel -> onOpenChannel(channel.id, channel.name, channel.avatarUrl) }
        )
    }

    Column(modifier = modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text("Search", style = MaterialTheme.typography.headlineSmall) },
            actions = {
                Box {
                    IconButton(
                        onClick = { sortMenuOpen = true },
                        modifier = Modifier.testTag("search_sort_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Tune,
                            contentDescription = "Sort search results"
                        )
                    }
                    DropdownMenu(
                        expanded = sortMenuOpen,
                        onDismissRequest = { sortMenuOpen = false }
                    ) {
                        SearchSortFilter.entries.forEach { sort ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = if (uiState.sortFilter == sort) "✓ ${sort.label}" else sort.label
                                    )
                                },
                                onClick = {
                                    sortMenuOpen = false
                                    onSortFilterChange(sort)
                                }
                            )
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
        )

        OutlinedTextField(
            value = uiState.query,
            onValueChange = onQueryChange,
            placeholder = { Text("Search videos, channels, or paste YouTube URL / @handle") },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            trailingIcon = {
                if (uiState.query.isNotEmpty()) {
                    IconButton(onClick = { onQueryChange("") }) {
                        Icon(Icons.Default.Clear, contentDescription = "Clear search")
                    }
                }
            },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { triggerSearch(uiState.query) }),
            shape = MaterialTheme.shapes.large,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .testTag("search_input")
        )

        // Type & Sort Filter Chips
        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(SearchTypeFilter.entries) { filter ->
                FilterChip(
                    selected = uiState.typeFilter == filter,
                    onClick = { onTypeFilterChange(filter) },
                    label = { Text(filter.label) },
                    modifier = Modifier.testTag("filter_chip_${filter.name.lowercase()}")
                )
            }
            item {
                FilterChip(
                    selected = uiState.sortFilter != SearchSortFilter.RELEVANCE,
                    onClick = { sortMenuOpen = true },
                    label = { Text("Sort: ${uiState.sortFilter.label}") }
                )
            }
        }

        if (uiState.isSearching) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        uiState.errorMessage?.let { err ->
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
            ) {
                Text(
                    text = err,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        if (!uiState.hasSearched && uiState.results.isEmpty()) {
            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                if (recentSearches.isNotEmpty()) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Recent Searches", style = MaterialTheme.typography.titleMedium)
                            TextButton(onClick = onClearRecent) { Text("Clear all") }
                        }
                    }
                    items(recentSearches, key = { it.query }) { entry ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { triggerSearch(entry.query) }
                                .padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Default.History,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text(
                                text = entry.query,
                                style = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = { onDeleteRecent(entry.query) }) {
                                Icon(
                                    imageVector = Icons.Default.Clear,
                                    contentDescription = "Remove ${entry.query}",
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                } else {
                    item {
                        Spacer(modifier = Modifier.height(24.dp))
                        Text(
                            text = "Tip: You can search by keyword, filter by Videos/Channels/Playlists, or paste any YouTube video or @channel link directly above.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        } else {
            val dedupedResults = remember(uiState.results) {
                uiState.results.distinctBy { item ->
                    when (item) {
                        is SearchResultItem.VideoResult -> "v:${item.video.id}"
                        is SearchResultItem.ChannelResult -> "c:${item.id}"
                        is SearchResultItem.PlaylistResult -> "p:${item.id}"
                    }
                }
            }
            LazyColumn(
                contentPadding = PaddingValues(vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(
                    items = dedupedResults,
                    key = { item ->
                        when (item) {
                            is SearchResultItem.VideoResult -> "v_${item.video.id}"
                            is SearchResultItem.ChannelResult -> "c_${item.id}"
                            is SearchResultItem.PlaylistResult -> "p_${item.id}"
                        }
                    }
                ) { item ->
                    when (item) {
                        is SearchResultItem.VideoResult -> {
                            VideoCard(
                                video = item.video,
                                onPlay = onPlayVideo,
                                onPlayAudio = onPlayAudio,
                                onOpenChannel = onOpenChannel,
                                onWatchLater = onWatchLater,
                                onShare = onShareVideo,
                                edgeToEdge = true
                            )
                        }
                        is SearchResultItem.ChannelResult -> {
                            val subscribed = subscriptions.any { it.channelId == item.id }
                            ChannelResultCard(
                                channel = item,
                                isSubscribed = subscribed,
                                onOpenChannel = { onOpenChannel(item.id, item.name, item.avatarUrl) },
                                onToggleSubscribe = {
                                    onToggleSubscribeChannel(item.id, item.name, item.avatarUrl, subscribed)
                                },
                                modifier = Modifier.padding(horizontal = 12.dp)
                            )
                        }
                        is SearchResultItem.PlaylistResult -> {
                            PlaylistResultCard(
                                playlist = item,
                                onClick = {
                                    triggerSearch(item.title)
                                },
                                modifier = Modifier.padding(horizontal = 12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
