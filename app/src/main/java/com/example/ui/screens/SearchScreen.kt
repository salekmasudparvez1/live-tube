package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.NorthWest
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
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
import com.example.ui.components.VideoCardSkeleton
import com.example.ui.viewmodel.SearchUiState

private val QUICK_DISCOVER_TOPICS = listOf(
    "Music videos",
    "Live news",
    "Tech reviews",
    "Coding tutorials",
    "Gaming highlights",
    "Podcasts",
    "Documentaries",
    "Science explained"
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SearchScreen(
    uiState: SearchUiState,
    recentSearches: List<SearchHistoryEntity>,
    subscriptions: List<SubscriptionEntity>,
    onQueryChange: (String) -> Unit,
    onStartEditing: () -> Unit,
    onSubmitQuery: (String, (VideoItem) -> Unit, (ChannelInfo) -> Unit) -> Unit,
    onTypeFilterChange: (SearchTypeFilter) -> Unit,
    onSortFilterChange: (SearchSortFilter) -> Unit,
    onDeleteRecent: (String) -> Unit,
    onClearRecent: () -> Unit,
    onBack: () -> Unit,
    onPlayVideo: (VideoItem) -> Unit,
    onPlayAudio: (VideoItem) -> Unit,
    onOpenChannel: (String, String, String) -> Unit,
    onToggleSubscribeChannel: (id: String, name: String, avatar: String, currentlySubscribed: Boolean) -> Unit,
    onWatchLater: (VideoItem) -> Unit,
    onShareVideo: (VideoItem) -> Unit,
    modifier: Modifier = Modifier
) {
    val keyboardController = LocalSoftwareKeyboardController.current
    val focusRequester = remember { FocusRequester() }
    var sortMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        if (!uiState.hasSearched && uiState.query.isEmpty()) {
            runCatching { focusRequester.requestFocus() }
        }
    }

    val triggerSearch: (String) -> Unit = { q ->
        val trimmed = q.trim()
        if (trimmed.isNotEmpty()) {
            keyboardController?.hide()
            onSubmitQuery(
                trimmed,
                { video -> onPlayVideo(video) },
                { channel -> onOpenChannel(channel.id, channel.name, channel.avatarUrl) }
            )
        }
    }

    val showSuggestionsView = uiState.isEditingQuery || (!uiState.hasSearched && uiState.results.isEmpty())

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Authentic YouTube-style top search header: Back + Pill Search Input (no voice search) + Sort
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = {
                    keyboardController?.hide()
                    onBack()
                },
                modifier = Modifier.testTag("search_back_btn")
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Navigate back",
                    tint = MaterialTheme.colorScheme.onBackground
                )
            }

            // YouTube-style rounded pill search bar
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(42.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                    .padding(start = 16.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier.weight(1f),
                    contentAlignment = Alignment.CenterStart
                ) {
                    if (uiState.query.isEmpty()) {
                        Text(
                            text = "Search LiveTube",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    BasicTextField(
                        value = uiState.query,
                        onValueChange = onQueryChange,
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(
                            color = MaterialTheme.colorScheme.onBackground
                        ),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { triggerSearch(uiState.query) }),
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(focusRequester)
                            .onFocusChanged { focusState ->
                                if (focusState.isFocused && !uiState.isEditingQuery && uiState.hasSearched) {
                                    onStartEditing()
                                }
                            }
                            .testTag("search_input")
                    )
                }

                if (uiState.query.isNotEmpty()) {
                    IconButton(
                        onClick = {
                            onQueryChange("")
                            runCatching { focusRequester.requestFocus() }
                        },
                        modifier = Modifier.testTag("search_clear_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Clear,
                            contentDescription = "Clear search",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                } else {
                    Spacer(modifier = Modifier.width(8.dp))
                }
            }

            if (!showSuggestionsView || uiState.hasSearched) {
                Box {
                    IconButton(
                        onClick = { sortMenuOpen = true },
                        modifier = Modifier.testTag("search_sort_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Tune,
                            contentDescription = "Sort search results",
                            tint = MaterialTheme.colorScheme.onBackground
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
                                        text = if (uiState.sortFilter == sort) "✓ ${sort.label}" else sort.label,
                                        fontWeight = if (uiState.sortFilter == sort) FontWeight.SemiBold else FontWeight.Normal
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
            } else {
                Spacer(modifier = Modifier.width(12.dp))
            }
        }

        if (uiState.isLoadingSuggestions && showSuggestionsView && uiState.query.isNotBlank()) {
            LinearProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                trackColor = MaterialTheme.colorScheme.background,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.dp)
            )
        } else {
            HorizontalDivider(
                thickness = 0.5.dp,
                color = MaterialTheme.colorScheme.outlineVariant
            )
        }

        if (showSuggestionsView) {
            SearchSuggestionsList(
                query = uiState.query,
                suggestions = uiState.suggestions,
                recentSearches = recentSearches,
                onSelectQuery = { q -> triggerSearch(q) },
                onFillQuery = { q ->
                    onQueryChange(q)
                    runCatching { focusRequester.requestFocus() }
                },
                onDeleteRecent = onDeleteRecent,
                onClearRecent = onClearRecent,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            // YouTube-style Filter Chips row on results
            LazyRow(
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(SearchTypeFilter.entries) { filter ->
                    val selected = uiState.typeFilter == filter
                    FilterChip(
                        selected = selected,
                        onClick = { onTypeFilterChange(filter) },
                        label = { Text(filter.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.onBackground,
                            selectedLabelColor = MaterialTheme.colorScheme.background,
                            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            labelColor = MaterialTheme.colorScheme.onBackground
                        ),
                        border = null,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.testTag("filter_chip_${filter.name.lowercase()}")
                    )
                }
                item {
                    FilterChip(
                        selected = uiState.sortFilter != SearchSortFilter.RELEVANCE,
                        onClick = { sortMenuOpen = true },
                        label = { Text("Sort: ${uiState.sortFilter.label}") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            labelColor = MaterialTheme.colorScheme.onBackground
                        ),
                        border = null,
                        shape = RoundedCornerShape(8.dp)
                    )
                }
            }

            if (uiState.isSearching) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    items(4) {
                        VideoCardSkeleton(edgeToEdge = true)
                    }
                }
            } else {
                uiState.errorMessage?.let { err ->
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = MaterialTheme.shapes.medium,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = err,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = { triggerSearch(uiState.query) }) {
                                Text("Retry")
                            }
                        }
                    }
                }

                val dedupedResults = remember(uiState.results) {
                    uiState.results.distinctBy { item ->
                        when (item) {
                            is SearchResultItem.VideoResult -> "v:${item.video.id}"
                            is SearchResultItem.ChannelResult -> "c:${item.id}"
                            is SearchResultItem.PlaylistResult -> "p:${item.id}"
                        }
                    }
                }

                if (dedupedResults.isEmpty() && uiState.errorMessage == null) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(
                                imageVector = Icons.Default.Search,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(48.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "No results found for \"${uiState.query}\"",
                                style = MaterialTheme.typography.titleMedium
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "Try different keywords or check your connection.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(modifier = Modifier.height(16.dp))
                            Button(onClick = { triggerSearch(uiState.query) }) {
                                Text("Retry Search")
                            }
                        }
                    }
                } else {
                    LazyColumn(
                        contentPadding = PaddingValues(vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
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
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                                    )
                                }
                                is SearchResultItem.PlaylistResult -> {
                                    PlaylistResultCard(
                                        playlist = item,
                                        onClick = { triggerSearch(item.title) },
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SearchSuggestionsList(
    query: String,
    suggestions: List<String>,
    recentSearches: List<SearchHistoryEntity>,
    onSelectQuery: (String) -> Unit,
    onFillQuery: (String) -> Unit,
    onDeleteRecent: (String) -> Unit,
    onClearRecent: () -> Unit,
    modifier: Modifier = Modifier
) {
    val trimmed = query.trim()
    val matchingRecents = remember(trimmed, recentSearches) {
        if (trimmed.isEmpty()) recentSearches.take(10)
        else recentSearches.filter { it.query.contains(trimmed, ignoreCase = true) }.take(4)
    }
    val recentSet = remember(matchingRecents) {
        matchingRecents.map { it.query.lowercase() }.toSet()
    }
    val liveSuggestions = remember(suggestions, recentSet) {
        suggestions.filter { it.lowercase() !in recentSet }
    }

    LazyColumn(
        contentPadding = PaddingValues(vertical = 4.dp),
        modifier = modifier
    ) {
        // Matching recent searches first (History icon just like YouTube)
        items(matchingRecents, key = { "recent_${it.query}" }) { entry ->
            SuggestionRow(
                text = entry.query,
                queryPrefix = trimmed,
                isHistory = true,
                onClick = { onSelectQuery(entry.query) },
                onFillClick = { onFillQuery(entry.query) },
                onDeleteClick = if (trimmed.isEmpty()) {
                    { onDeleteRecent(entry.query) }
                } else null
            )
        }

        // Live YouTube autocomplete suggestions (Search icon + prefix highlight + NorthWest arrow)
        items(liveSuggestions, key = { "sug_$it" }) { suggestion ->
            SuggestionRow(
                text = suggestion,
                queryPrefix = trimmed,
                isHistory = false,
                onClick = { onSelectQuery(suggestion) },
                onFillClick = { onFillQuery(suggestion) },
                onDeleteClick = null
            )
        }

        // Clear all option when viewing history
        if (trimmed.isEmpty() && recentSearches.isNotEmpty()) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    contentAlignment = Alignment.CenterEnd
                ) {
                    TextButton(onClick = onClearRecent) {
                        Text("Clear search history", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        // Direct query row when user typed something not matched directly
        if (trimmed.isNotEmpty() && !liveSuggestions.any { it.equals(trimmed, ignoreCase = true) } &&
            !matchingRecents.any { it.query.equals(trimmed, ignoreCase = true) }
        ) {
            item(key = "direct_search_row") {
                SuggestionRow(
                    text = trimmed,
                    queryPrefix = trimmed,
                    isHistory = false,
                    onClick = { onSelectQuery(trimmed) },
                    onFillClick = { onFillQuery(trimmed) },
                    onDeleteClick = null
                )
            }
        }

        // Quick topic chips when query is empty
        if (trimmed.isEmpty()) {
            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp)
                ) {
                    Text(
                        text = "Explore topics",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        QUICK_DISCOVER_TOPICS.forEach { topic ->
                            Surface(
                                onClick = { onSelectQuery(topic) },
                                shape = RoundedCornerShape(18.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh
                            ) {
                                Text(
                                    text = topic,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp)
                                )
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = "Tip: Paste any YouTube video link, channel URL, or @handle to open it directly.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
private fun SuggestionRow(
    text: String,
    queryPrefix: String,
    isHistory: Boolean,
    onClick: () -> Unit,
    onFillClick: () -> Unit,
    onDeleteClick: (() -> Unit)?
) {
    val styledText = remember(text, queryPrefix) {
        buildAnnotatedString {
            if (queryPrefix.isNotBlank()) {
                val idx = text.indexOf(queryPrefix, ignoreCase = true)
                if (idx >= 0) {
                    if (idx > 0) {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) {
                            append(text.substring(0, idx))
                        }
                    }
                    withStyle(SpanStyle(fontWeight = FontWeight.Normal)) {
                        append(text.substring(idx, idx + queryPrefix.length))
                    }
                    val end = idx + queryPrefix.length
                    if (end < text.length) {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) {
                            append(text.substring(end))
                        }
                    }
                } else {
                    append(text)
                }
            } else {
                append(text)
            }
        }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(start = 16.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = if (isHistory) Icons.Default.History else Icons.Default.Search,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.size(22.dp)
        )
        Spacer(modifier = Modifier.width(18.dp))
        Text(
            text = styledText,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onBackground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 12.dp)
        )
        if (onDeleteClick != null) {
            IconButton(onClick = onDeleteClick) {
                Icon(
                    imageVector = Icons.Default.Clear,
                    contentDescription = "Remove $text",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp)
                )
            }
        }
        IconButton(onClick = onFillClick) {
            Icon(
                imageVector = Icons.Default.NorthWest,
                contentDescription = "Insert $text into search box",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}
