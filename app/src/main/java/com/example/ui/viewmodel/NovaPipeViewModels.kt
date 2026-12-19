package com.example.ui.viewmodel

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.AppContainer
import com.example.data.download.VideoDownloadManager
import com.example.data.local.AppPreferences
import com.example.data.local.DownloadEntity
import com.example.data.local.ImportSummary
import com.example.data.local.LocalLibraryRepository
import com.example.data.local.PlaylistEntity
import com.example.data.local.PlaylistItemEntity
import com.example.data.local.SearchHistoryEntity
import com.example.data.local.SubscriptionEntity
import com.example.data.local.UserSettings
import com.example.data.local.WatchHistoryEntity
import com.example.data.model.ChannelInfo
import com.example.data.model.HomeCategory
import com.example.data.model.PreferredFormat
import com.example.data.model.PreferredResolution
import com.example.data.model.SearchResultItem
import com.example.data.model.SearchSortFilter
import com.example.data.model.SearchTypeFilter
import com.example.data.model.TlsDiagnostics
import com.example.data.model.VideoItem
import com.example.data.remote.DirectInputResolution
import com.example.data.remote.YouTubeRepository
import com.example.ui.theme.ThemeMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class FeedUiState(
    val selectedCategory: HomeCategory = HomeCategory.ALL,
    val selectedChannelId: String? = null,
    val homeVideos: List<VideoItem> = emptyList(),
    val subscriptionVideos: List<VideoItem> = emptyList(),
    val isLoadingHome: Boolean = false,
    val isLoadingSubscriptions: Boolean = false,
    val errorMessage: String? = null
)

class FeedViewModel(
    private val youtubeRepository: YouTubeRepository,
    private val libraryRepository: LocalLibraryRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(FeedUiState())
    val uiState: StateFlow<FeedUiState> = _uiState.asStateFlow()

    val subscriptions: StateFlow<List<SubscriptionEntity>> = libraryRepository.subscriptions
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    init {
        viewModelScope.launch {
            libraryRepository.subscriptions.collect { subs ->
                refreshSubscriptionFeed(subs)
            }
        }
        loadHomeCategory(HomeCategory.ALL)
    }

    fun selectCategory(category: HomeCategory) {
        _uiState.update { it.copy(selectedCategory = category) }
        loadHomeCategory(category, forceRefresh = false)
    }

    fun selectChannelFilter(channelId: String?) {
        _uiState.update { it.copy(selectedChannelId = channelId) }
    }

    fun refreshHome() {
        loadHomeCategory(_uiState.value.selectedCategory, forceRefresh = true)
    }

    fun refreshSubscriptions() {
        refreshSubscriptionFeed(subscriptions.value)
    }

    private fun loadHomeCategory(category: HomeCategory, forceRefresh: Boolean = false) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingHome = true, errorMessage = null) }
            runCatching { youtubeRepository.fetchHomeFeed(category, forceRefresh) }
                .onSuccess { videos ->
                    _uiState.update {
                        it.copy(
                            homeVideos = videos.distinctBy { v -> v.id },
                            isLoadingHome = false
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoadingHome = false,
                            errorMessage = err.message ?: "Unable to load YouTube feed"
                        )
                    }
                }
        }
    }

    private fun refreshSubscriptionFeed(subs: List<SubscriptionEntity>) {
        if (subs.isEmpty()) {
            _uiState.update { it.copy(subscriptionVideos = emptyList(), isLoadingSubscriptions = false) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingSubscriptions = true, errorMessage = null) }
            runCatching { youtubeRepository.fetchSubscriptionFeed(subs) }
                .onSuccess { videos ->
                    _uiState.update {
                        it.copy(
                            subscriptionVideos = videos.distinctBy { v -> v.id },
                            isLoadingSubscriptions = false
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoadingSubscriptions = false,
                            errorMessage = err.message ?: "Failed to refresh subscriptions"
                        )
                    }
                }
        }
    }

    fun resolveQuickUrl(
        input: String,
        onVideo: (VideoItem) -> Unit,
        onChannel: (ChannelInfo) -> Unit,
        onError: (String) -> Unit
    ) {
        viewModelScope.launch {
            runCatching { youtubeRepository.resolveDirectInput(input) }
                .onSuccess { res ->
                    when (res) {
                        is DirectInputResolution.OpenVideo -> onVideo(res.video)
                        is DirectInputResolution.OpenChannel -> onChannel(res.channel)
                        DirectInputResolution.NotAUrl -> onError("Paste a valid YouTube video URL, channel URL, or @handle.")
                    }
                }
                .onFailure { err ->
                    onError(err.message ?: "Could not open URL")
                }
        }
    }
}

data class SearchUiState(
    val query: String = "",
    val typeFilter: SearchTypeFilter = SearchTypeFilter.ALL,
    val sortFilter: SearchSortFilter = SearchSortFilter.RELEVANCE,
    val results: List<SearchResultItem> = emptyList(),
    val suggestions: List<String> = emptyList(),
    val isLoadingSuggestions: Boolean = false,
    val isSearching: Boolean = false,
    val hasSearched: Boolean = false,
    val isEditingQuery: Boolean = true,
    val errorMessage: String? = null
)

class SearchViewModel(
    private val youtubeRepository: YouTubeRepository,
    private val libraryRepository: LocalLibraryRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(SearchUiState())
    val uiState: StateFlow<SearchUiState> = _uiState.asStateFlow()

    val recentSearches: StateFlow<List<SearchHistoryEntity>> = libraryRepository.recentSearches
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private var suggestionJob: kotlinx.coroutines.Job? = null

    fun updateQuery(query: String) {
        _uiState.update {
            it.copy(
                query = query,
                isEditingQuery = true,
                errorMessage = null
            )
        }
        suggestionJob?.cancel()
        val trimmed = query.trim()
        if (trimmed.isEmpty() || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            _uiState.update { it.copy(suggestions = emptyList(), isLoadingSuggestions = false) }
            return
        }
        suggestionJob = viewModelScope.launch {
            _uiState.update { it.copy(isLoadingSuggestions = true) }
            kotlinx.coroutines.delay(180L)
            val fetched = runCatching { youtubeRepository.fetchSearchSuggestions(trimmed) }.getOrDefault(emptyList())
            _uiState.update {
                if (it.query.trim() == trimmed) {
                    it.copy(suggestions = fetched, isLoadingSuggestions = false)
                } else {
                    it
                }
            }
        }
    }

    fun startEditingQuery() {
        _uiState.update { it.copy(isEditingQuery = true) }
        val trimmed = _uiState.value.query.trim()
        if (trimmed.isNotEmpty() && _uiState.value.suggestions.isEmpty()) {
            updateQuery(trimmed)
        }
    }

    fun setTypeFilter(filter: SearchTypeFilter) {
        _uiState.update { it.copy(typeFilter = filter) }
        if (_uiState.value.query.isNotBlank() && _uiState.value.hasSearched) {
            performSearch()
        }
    }

    fun setSortFilter(sort: SearchSortFilter) {
        _uiState.update { it.copy(sortFilter = sort) }
        if (_uiState.value.query.isNotBlank() && _uiState.value.hasSearched) {
            performSearch()
        }
    }

    fun submitQuery(
        rawQuery: String = _uiState.value.query,
        onDirectVideo: (VideoItem) -> Unit,
        onDirectChannel: (ChannelInfo) -> Unit
    ) {
        val trimmed = rawQuery.trim()
        if (trimmed.isEmpty()) return
        suggestionJob?.cancel()
        _uiState.update {
            it.copy(
                query = trimmed,
                isEditingQuery = false,
                isLoadingSuggestions = false
            )
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true, errorMessage = null) }
            val direct = runCatching { youtubeRepository.resolveDirectInput(trimmed) }.getOrNull()
            when (direct) {
                is DirectInputResolution.OpenVideo -> {
                    _uiState.update { it.copy(isSearching = false) }
                    onDirectVideo(direct.video)
                    return@launch
                }
                is DirectInputResolution.OpenChannel -> {
                    _uiState.update { it.copy(isSearching = false) }
                    onDirectChannel(direct.channel)
                    return@launch
                }
                else -> Unit
            }

            libraryRepository.saveSearchQuery(trimmed)
            performSearchInternal(trimmed)
        }
    }

    private fun performSearch() {
        val q = _uiState.value.query.trim()
        if (q.isEmpty()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true, isEditingQuery = false, errorMessage = null) }
            performSearchInternal(q)
        }
    }

    private suspend fun performSearchInternal(query: String) {
        val st = _uiState.value
        runCatching {
            youtubeRepository.search(query, st.typeFilter, st.sortFilter)
        }.onSuccess { items ->
            _uiState.update {
                it.copy(
                    results = items,
                    isSearching = false,
                    hasSearched = true,
                    isEditingQuery = false,
                    errorMessage = null
                )
            }
        }.onFailure { err ->
            _uiState.update {
                it.copy(
                    isSearching = false,
                    hasSearched = true,
                    isEditingQuery = false,
                    errorMessage = err.message ?: "Search failed. Check your connection and tap Retry."
                )
            }
        }
    }

    fun deleteRecentSearch(query: String) {
        viewModelScope.launch { libraryRepository.deleteSearchQuery(query) }
    }

    fun clearRecentSearches() {
        viewModelScope.launch { libraryRepository.clearSearchHistory() }
    }
}

class LibraryViewModel(
    private val libraryRepository: LocalLibraryRepository,
    private val downloadManager: VideoDownloadManager
) : ViewModel() {

    val subscriptions: StateFlow<List<SubscriptionEntity>> = libraryRepository.subscriptions
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val playlistsWithCounts: StateFlow<List<Pair<PlaylistEntity, Int>>> = libraryRepository.playlistWithCounts
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allPlaylistItems: StateFlow<List<PlaylistItemEntity>> = libraryRepository.allPlaylistItems
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val watchHistory: StateFlow<List<WatchHistoryEntity>> = libraryRepository.watchHistory
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val downloads: StateFlow<List<DownloadEntity>> = libraryRepository.downloads
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _selectedPlaylistId = MutableStateFlow<Long?>(null)
    val selectedPlaylistId: StateFlow<Long?> = _selectedPlaylistId.asStateFlow()

    val selectedPlaylistItems: StateFlow<List<PlaylistItemEntity>> = combine(
        _selectedPlaylistId,
        allPlaylistItems
    ) { id, items ->
        if (id == null) emptyList() else items.filter { it.playlistId == id }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    fun selectPlaylist(playlistId: Long?) {
        _selectedPlaylistId.value = playlistId
    }

    fun createPlaylist(name: String) {
        viewModelScope.launch { libraryRepository.createPlaylist(name) }
    }

    fun deletePlaylist(playlistId: Long) {
        if (_selectedPlaylistId.value == playlistId) {
            _selectedPlaylistId.value = null
        }
        viewModelScope.launch { libraryRepository.deletePlaylist(playlistId) }
    }

    fun removeFromPlaylist(playlistId: Long, videoId: String) {
        viewModelScope.launch { libraryRepository.removeFromPlaylist(playlistId, videoId) }
    }

    fun addToWatchLater(video: VideoItem) {
        viewModelScope.launch {
            libraryRepository.addToWatchLater(
                videoId = video.id,
                title = video.title,
                channelName = video.channelName,
                channelId = video.channelId,
                thumbnailUrl = video.thumbnailUrl,
                durationSeconds = video.durationSeconds
            )
        }
    }

    fun addToPlaylist(playlistId: Long, video: VideoItem) {
        viewModelScope.launch {
            libraryRepository.addToPlaylist(
                playlistId,
                PlaylistItemEntity(
                    playlistId = playlistId,
                    videoId = video.id,
                    title = video.title,
                    channelName = video.channelName,
                    channelId = video.channelId,
                    thumbnailUrl = video.thumbnailUrl,
                    durationSeconds = video.durationSeconds
                )
            )
        }
    }

    fun unsubscribe(channelId: String) {
        viewModelScope.launch { libraryRepository.unsubscribe(channelId) }
    }

    fun removeHistoryItem(videoId: String) {
        viewModelScope.launch { libraryRepository.removeHistoryItem(videoId) }
    }

    fun clearHistory() {
        viewModelScope.launch { libraryRepository.clearHistory() }
    }

    fun cancelDownload(id: String) = downloadManager.cancelDownload(id)
    fun deleteDownload(download: DownloadEntity) = downloadManager.deleteDownload(download)

    fun exportDownloadToUri(download: DownloadEntity, uri: Uri, onResult: (Result<Unit>) -> Unit) {
        viewModelScope.launch {
            onResult(downloadManager.exportDownloadToUri(download, uri))
        }
    }
}

data class ChannelUiState(
    val isLoading: Boolean = true,
    val channel: ChannelInfo? = null,
    val errorMessage: String? = null
)

class ChannelViewModel(
    private val youtubeRepository: YouTubeRepository,
    private val libraryRepository: LocalLibraryRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChannelUiState())
    val uiState: StateFlow<ChannelUiState> = _uiState.asStateFlow()

    private val _currentChannelId = MutableStateFlow("")

    val isSubscribed: StateFlow<Boolean> = combine(
        _currentChannelId,
        libraryRepository.subscriptions
    ) { id, subs ->
        id.isNotBlank() && subs.any { it.channelId == id }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), false)

    fun loadChannel(channelId: String, fallbackName: String, fallbackAvatar: String) {
        _currentChannelId.value = channelId
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching { youtubeRepository.fetchChannel(channelId, fallbackName, fallbackAvatar) }
                .onSuccess { info ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            channel = info.copy(videos = info.videos.distinctBy { v -> v.id })
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = err.message ?: "Unable to load channel"
                        )
                    }
                }
        }
    }

    fun toggleSubscribe() {
        val ch = _uiState.value.channel ?: return
        viewModelScope.launch {
            libraryRepository.toggleSubscription(
                channelId = ch.id,
                name = ch.name,
                avatarUrl = ch.avatarUrl,
                subscriberCountText = if (ch.subscriberCount > 0) "${ch.subscriberCount}" else "",
                currentlySubscribed = isSubscribed.value
            )
        }
    }
}

data class SettingsUiState(
    val tlsDiagnostics: TlsDiagnostics,
    val diagnosticMessage: String? = null,
    val isTestingConnection: Boolean = false,
    val backupMessage: String? = null
)

class SettingsViewModel(
    private val preferences: AppPreferences,
    private val youtubeRepository: YouTubeRepository,
    private val libraryRepository: LocalLibraryRepository
) : ViewModel() {

    val settings: StateFlow<UserSettings> = preferences.settingsFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), UserSettings())

    private val _uiState = MutableStateFlow(
        SettingsUiState(tlsDiagnostics = youtubeRepository.getTlsDiagnostics())
    )
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    fun setDefaultResolution(res: PreferredResolution) {
        viewModelScope.launch { preferences.setDefaultResolution(res) }
    }

    fun setPreferredFormat(format: PreferredFormat) {
        viewModelScope.launch { preferences.setPreferredFormat(format) }
    }

    fun setSponsorBlockEnabled(enabled: Boolean) {
        viewModelScope.launch { preferences.setSponsorBlockEnabled(enabled) }
    }

    fun toggleSponsorCategory(key: String) {
        viewModelScope.launch { preferences.toggleSponsorCategory(key) }
    }

    fun setBackgroundPlayEnabled(enabled: Boolean) {
        viewModelScope.launch { preferences.setBackgroundPlayEnabled(enabled) }
    }

    fun setPreferIpv4(enabled: Boolean) {
        viewModelScope.launch { preferences.setPreferIpv4(enabled) }
    }

    fun setApiInstanceUrl(url: String) {
        viewModelScope.launch { preferences.setApiInstanceUrl(url) }
    }

    fun setThemeMode(mode: ThemeMode) {
        viewModelScope.launch { preferences.setThemeMode(mode) }
    }

    fun setAutoPlayNext(enabled: Boolean) {
        viewModelScope.launch { preferences.setAutoPlayNext(enabled) }
    }

    fun testConnections() {
        viewModelScope.launch {
            _uiState.update { it.copy(isTestingConnection = true, diagnosticMessage = null) }
            val ytRes = youtubeRepository.testYouTubeTlsConnection()
            val instanceUrl = settings.value.apiInstanceUrl
            val instRes = youtubeRepository.testInstanceConnection(instanceUrl)

            val ytText = ytRes.fold(
                onSuccess = { "YouTube TLS OK (${it}ms)" },
                onFailure = { "YouTube TLS failed: ${it.message}" }
            )
            val instText = instRes.fold(
                onSuccess = { "API Instance OK (${it}ms)" },
                onFailure = { "Instance error: ${it.message}" }
            )
            _uiState.update {
                it.copy(
                    isTestingConnection = false,
                    diagnosticMessage = "$ytText • $instText"
                )
            }
        }
    }

    suspend fun generateFullBackupJson(): String = libraryRepository.exportFullBackupJson()

    suspend fun generateNewPipeSubscriptionsJson(): String =
        libraryRepository.exportNewPipeSubscriptionsJson()

    fun importJsonOrCsv(rawText: String, onDone: (Result<ImportSummary>) -> Unit) {
        viewModelScope.launch {
            val res = libraryRepository.importBackupOrSubscriptions(rawText)
            res.onSuccess { summary ->
                _uiState.update {
                    it.copy(
                        backupMessage = "Imported ${summary.subscriptionsImported} channels, ${summary.playlistsImported} playlists, ${summary.historyImported} history items (${summary.sourceFormat})."
                    )
                }
            }.onFailure { err ->
                _uiState.update { it.copy(backupMessage = "Import failed: ${err.message}") }
            }
            onDone(res)
        }
    }

    fun setBackupMessage(msg: String?) {
        _uiState.update { it.copy(backupMessage = msg) }
    }
}

class NovaPipeViewModelFactory(
    private val container: AppContainer
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        return when {
            modelClass.isAssignableFrom(FeedViewModel::class.java) ->
                FeedViewModel(container.youtubeRepository, container.libraryRepository) as T
            modelClass.isAssignableFrom(SearchViewModel::class.java) ->
                SearchViewModel(container.youtubeRepository, container.libraryRepository) as T
            modelClass.isAssignableFrom(LibraryViewModel::class.java) ->
                LibraryViewModel(container.libraryRepository, container.downloadManager) as T
            modelClass.isAssignableFrom(ChannelViewModel::class.java) ->
                ChannelViewModel(container.youtubeRepository, container.libraryRepository) as T
            modelClass.isAssignableFrom(SettingsViewModel::class.java) ->
                SettingsViewModel(
                    container.preferences,
                    container.youtubeRepository,
                    container.libraryRepository
                ) as T
            else -> throw IllegalArgumentException("Unknown ViewModel class: ${modelClass.name}")
        }
    }
}
