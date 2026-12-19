package com.example.data.remote

import com.example.data.local.AppPreferences
import com.example.data.local.SubscriptionEntity
import com.example.data.model.ChannelInfo
import com.example.data.model.HomeCategory
import com.example.data.model.SearchResultItem
import com.example.data.model.SearchSortFilter
import com.example.data.model.SearchTypeFilter
import com.example.data.model.SponsorSegment
import com.example.data.model.StreamDetails
import com.example.data.model.TlsDiagnostics
import com.example.data.model.VideoItem
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.ConcurrentHashMap

sealed interface DirectInputResolution {
    data class OpenVideo(val video: VideoItem) : DirectInputResolution
    data class OpenChannel(val channel: ChannelInfo) : DirectInputResolution
    data object NotAUrl : DirectInputResolution
}

class YouTubeRepository(
    private val networkModule: NetworkModule,
    private val innerTubeClient: YouTubeInnerTubeClient,
    private val pipedClient: PipedApiClient,
    private val htmlFallback: YouTubeHtmlFallback,
    private val sponsorBlockClient: SponsorBlockClient,
    private val preferences: AppPreferences
) {
    private val homeFeedCache = ConcurrentHashMap<HomeCategory, List<VideoItem>>()
    private val suggestionCache = ConcurrentHashMap<String, List<String>>()

    suspend fun fetchSearchSuggestions(query: String): List<String> {
        val key = query.trim().lowercase()
        if (key.isEmpty()) return emptyList()
        suggestionCache[key]?.let { return it }
        val results = withTimeoutOrNull(3_000L) {
            runCatching { innerTubeClient.fetchSuggestions(query) }.getOrNull()
        }.orEmpty()
        if (results.isNotEmpty()) {
            suggestionCache[key] = results
        }
        return results
    }

    suspend fun fetchSubscriptionFeed(subscriptions: List<SubscriptionEntity>): List<VideoItem> =
        coroutineScope {
            if (subscriptions.isEmpty()) return@coroutineScope emptyList()
            val deferred = subscriptions.map { sub ->
                async {
                    runCatching {
                        val xml = networkModule.fetchString(
                            "https://www.youtube.com/feeds/videos.xml?channel_id=${sub.channelId}"
                        )
                        YouTubeRssParser.parseChannelFeed(
                            xmlContent = xml,
                            fallbackChannelId = sub.channelId,
                            fallbackAvatarUrl = sub.avatarUrl
                        )
                    }.getOrDefault(emptyList())
                }
            }
            deferred.awaitAll()
                .flatten()
                .distinctBy { it.id }
                .sortedByDescending { it.publishedTimestampMs }
        }

    suspend fun fetchHomeFeed(category: HomeCategory, forceRefresh: Boolean = false): List<VideoItem> {
        if (!forceRefresh) {
            homeFeedCache[category]?.takeIf { it.isNotEmpty() }?.let { return it }
        }

        val query = if (category == HomeCategory.TRENDING) "trending videos today" else category.searchQuery
        var lastError: Throwable? = null

        // 1. Primary: YouTube InnerTube JSON API (fast, structured, no dead proxy reliance)
        val innerTubeVideos = withTimeoutOrNull(6_500L) {
            runCatching {
                innerTubeClient.search(
                    query = query,
                    typeFilter = SearchTypeFilter.VIDEOS,
                    sortFilter = SearchSortFilter.RELEVANCE,
                    maxItems = 24
                ).filterIsInstance<SearchResultItem.VideoResult>().map { it.video }
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!innerTubeVideos.isNullOrEmpty()) {
            val distinct = innerTubeVideos.distinctBy { it.id }
            homeFeedCache[category] = distinct
            return distinct
        }

        // 2. Fallback: YouTube Desktop HTML parser (with consent cookie)
        val htmlVideos = withTimeoutOrNull(6_500L) {
            runCatching {
                htmlFallback.searchYouTubeHtml(query, maxItems = 22)
                    .filterIsInstance<SearchResultItem.VideoResult>()
                    .map { it.video }
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!htmlVideos.isNullOrEmpty()) {
            val distinct = htmlVideos.distinctBy { it.id }
            homeFeedCache[category] = distinct
            return distinct
        }

        // 3. Last resort: Piped API instance
        val primary = preferences.current().apiInstanceUrl
        val pipedVideos = withTimeoutOrNull(5_500L) {
            runCatching {
                if (category == HomeCategory.TRENDING || category == HomeCategory.ALL) {
                    pipedClient.fetchTrending("US", primary)
                } else {
                    pipedClient.search(
                        query = category.searchQuery,
                        typeFilter = SearchTypeFilter.VIDEOS,
                        sortFilter = SearchSortFilter.RELEVANCE,
                        primaryInstance = primary
                    ).filterIsInstance<SearchResultItem.VideoResult>().map { it.video }
                }
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!pipedVideos.isNullOrEmpty()) {
            val distinct = pipedVideos.distinctBy { it.id }
            homeFeedCache[category] = distinct
            return distinct
        }

        throw lastError ?: IllegalStateException("Couldn't reach YouTube right now. Check your internet connection and tap Retry.")
    }

    suspend fun search(
        query: String,
        typeFilter: SearchTypeFilter,
        sortFilter: SearchSortFilter
    ): List<SearchResultItem> {
        var lastError: Throwable? = null

        // 1. Primary: YouTube InnerTube JSON API
        val innerTubeResults = withTimeoutOrNull(7_000L) {
            runCatching {
                innerTubeClient.search(query, typeFilter, sortFilter, maxItems = 26)
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!innerTubeResults.isNullOrEmpty()) {
            return dedupeSearchResults(innerTubeResults)
        }

        // 2. Fallback: YouTube Desktop HTML parser
        val htmlResults = withTimeoutOrNull(7_000L) {
            runCatching {
                htmlFallback.searchYouTubeHtml(query, maxItems = 24)
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!htmlResults.isNullOrEmpty()) {
            val filtered = when (typeFilter) {
                SearchTypeFilter.ALL -> htmlResults
                SearchTypeFilter.VIDEOS -> htmlResults.filterIsInstance<SearchResultItem.VideoResult>()
                SearchTypeFilter.CHANNELS -> htmlResults.filterIsInstance<SearchResultItem.ChannelResult>()
                SearchTypeFilter.PLAYLISTS -> htmlResults.filterIsInstance<SearchResultItem.PlaylistResult>()
            }
            val sorted = when (sortFilter) {
                SearchSortFilter.VIEW_COUNT -> filtered.sortedByDescending {
                    (it as? SearchResultItem.VideoResult)?.video?.viewsCount ?: -1L
                }
                else -> filtered
            }
            if (sorted.isNotEmpty()) {
                return dedupeSearchResults(sorted)
            }
        }

        // 3. Last resort: Piped API instance
        val primary = preferences.current().apiInstanceUrl
        val pipedResult = withTimeoutOrNull(5_500L) {
            runCatching {
                pipedClient.search(query, typeFilter, sortFilter, primary)
            }.onFailure { lastError = it }.getOrNull()
        }
        if (!pipedResult.isNullOrEmpty()) {
            return dedupeSearchResults(pipedResult)
        }

        if (lastError != null) throw lastError!!
        return emptyList()
    }

    private fun dedupeSearchResults(items: List<SearchResultItem>): List<SearchResultItem> {
        return items.distinctBy { item ->
            when (item) {
                is SearchResultItem.VideoResult -> "v:${item.video.id}"
                is SearchResultItem.ChannelResult -> "c:${item.id}"
                is SearchResultItem.PlaylistResult -> "p:${item.id}"
            }
        }
    }

    suspend fun resolveDirectInput(input: String): DirectInputResolution {
        val trimmed = input.trim()
        val videoId = YouTubeUrlParser.extractVideoId(trimmed)
        if (videoId != null) {
            val oembed = htmlFallback.fetchVideoOEmbedMetadata(videoId)
                ?: VideoItem(
                    id = videoId,
                    title = "YouTube Video ($videoId)",
                    channelName = "YouTube",
                    channelId = "",
                    thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
                )
            return DirectInputResolution.OpenVideo(oembed)
        }

        val channelId = YouTubeUrlParser.extractChannelId(trimmed)
        if (channelId != null) {
            val info = fetchChannel(channelId)
            return DirectInputResolution.OpenChannel(info)
        }

        val handle = YouTubeUrlParser.extractHandle(trimmed)
        if (handle != null) {
            val info = htmlFallback.resolveChannelFromUrlOrHandle(handle)
                ?: throw IllegalStateException("Could not resolve YouTube channel $handle")
            return DirectInputResolution.OpenChannel(info)
        }

        return DirectInputResolution.NotAUrl
    }

    /**
     * Fetches playable streams + full metadata + Up Next related videos in parallel.
     * Even when direct stream extraction fails (e.g. ciphered formats / dead Piped instance),
     * the player still gets full title, description, views, channel avatar, subscribers,
     * and related videos alongside YouTube Live Embed playback.
     */
    suspend fun fetchStreamDetails(videoId: String, fallbackVideo: VideoItem? = null): StreamDetails = coroutineScope {
        val primary = preferences.current().apiInstanceUrl

        val nextMetaDef = async {
            withTimeoutOrNull(5_500L) {
                runCatching { innerTubeClient.fetchNextMetadata(videoId) }.getOrNull()
            }
        }
        val playerStreamsDef = async {
            withTimeoutOrNull(5_500L) {
                runCatching { innerTubeClient.fetchPlayerStreams(videoId) }.getOrNull()
            }
        }
        val pipedDef = async {
            withTimeoutOrNull(5_000L) {
                runCatching { pipedClient.fetchStreams(videoId, primary) }.getOrNull()
            }
        }

        val nextMeta = nextMetaDef.await()
        val playerStreams = playerStreamsDef.await()
        val piped = pipedDef.await()

        val bestStreamSource = when {
            playerStreams != null && (playerStreams.videoStreams.isNotEmpty() || !playerStreams.hlsUrl.isNullOrBlank()) -> playerStreams
            piped != null && (piped.videoStreams.isNotEmpty() || !piped.hlsUrl.isNullOrBlank()) -> piped
            else -> null
        }

        val fallbackOEmbed = if (nextMeta == null && bestStreamSource == null) {
            htmlFallback.fetchVideoOEmbedMetadata(videoId)
        } else null

        val mergedRelated = (nextMeta?.relatedVideos.orEmpty() + piped?.relatedVideos.orEmpty())
            .filter { it.id != videoId }
            .distinctBy { it.id }

        StreamDetails(
            videoId = videoId,
            title = nextMeta?.title?.takeIf { it.isNotBlank() }
                ?: bestStreamSource?.title?.takeIf { it.isNotBlank() }
                ?: fallbackOEmbed?.title
                ?: fallbackVideo?.title
                ?: "YouTube Video",
            description = nextMeta?.description?.takeIf { it.isNotBlank() }
                ?: bestStreamSource?.description?.takeIf { it.isNotBlank() }
                ?: piped?.description
                ?: "",
            channelName = nextMeta?.channelName?.takeIf { it.isNotBlank() }
                ?: bestStreamSource?.channelName?.takeIf { it.isNotBlank() }
                ?: fallbackOEmbed?.channelName
                ?: fallbackVideo?.channelName
                ?: "YouTube",
            channelId = nextMeta?.channelId?.takeIf { it.isNotBlank() }
                ?: bestStreamSource?.channelId?.takeIf { it.isNotBlank() }
                ?: fallbackOEmbed?.channelId
                ?: fallbackVideo?.channelId
                ?: "",
            channelAvatarUrl = nextMeta?.channelAvatarUrl?.takeIf { it.isNotBlank() }
                ?: piped?.channelAvatarUrl?.takeIf { it.isNotBlank() }
                ?: fallbackVideo?.channelAvatarUrl
                ?: "",
            subscriberCount = nextMeta?.subscriberCount?.takeIf { it > 0L }
                ?: piped?.subscriberCount
                ?: -1L,
            viewsCount = nextMeta?.viewsCount?.takeIf { it >= 0L }
                ?: bestStreamSource?.viewsCount?.takeIf { it >= 0L }
                ?: fallbackVideo?.viewsCount
                ?: -1L,
            likesCount = nextMeta?.likesCount?.takeIf { it >= 0L }
                ?: piped?.likesCount?.takeIf { it >= 0L }
                ?: -1L,
            durationSeconds = bestStreamSource?.durationSeconds?.takeIf { it > 0L }
                ?: piped?.durationSeconds?.takeIf { it > 0L }
                ?: fallbackVideo?.durationSeconds
                ?: 0L,
            uploadDate = nextMeta?.uploadDate?.takeIf { it.isNotBlank() }
                ?: piped?.uploadDate?.takeIf { it.isNotBlank() }
                ?: fallbackVideo?.publishedText
                ?: "",
            thumbnailUrl = bestStreamSource?.thumbnailUrl?.takeIf { it.isNotBlank() }
                ?: fallbackOEmbed?.thumbnailUrl
                ?: fallbackVideo?.thumbnailUrl
                ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            hlsUrl = bestStreamSource?.hlsUrl,
            dashUrl = bestStreamSource?.dashUrl,
            videoStreams = bestStreamSource?.videoStreams.orEmpty(),
            audioStreams = bestStreamSource?.audioStreams.orEmpty(),
            relatedVideos = mergedRelated,
            sourceInstance = bestStreamSource?.sourceInstance ?: "YouTube Live Embed",
            requiresSignIn = bestStreamSource == null && (playerStreams?.requiresSignIn == true)
        )
    }

    suspend fun fetchChannel(channelId: String, fallbackName: String = "", fallbackAvatar: String = ""): ChannelInfo {
        // 1. Primary: InnerTube /browse
        val innerTubeChannel = withTimeoutOrNull(6_000L) {
            runCatching { innerTubeClient.fetchChannel(channelId) }.getOrNull()
        }
        if (innerTubeChannel != null && innerTubeChannel.videos.isNotEmpty()) {
            return innerTubeChannel
        }

        // 2. Fallback: HTML + RSS
        val htmlInfo = withTimeoutOrNull(6_000L) {
            runCatching { htmlFallback.resolveChannelFromUrlOrHandle(channelId) }.getOrNull()
        }
        if (htmlInfo != null && htmlInfo.videos.isNotEmpty()) {
            return htmlInfo.copy(videos = htmlInfo.videos.distinctBy { it.id })
        }

        // 3. Fallback: Piped API
        val primary = preferences.current().apiInstanceUrl
        val pipedResult = withTimeoutOrNull(5_000L) {
            runCatching { pipedClient.fetchChannel(channelId, primary) }.getOrNull()
        }
        if (pipedResult != null && pipedResult.videos.isNotEmpty()) {
            return pipedResult.copy(videos = pipedResult.videos.distinctBy { it.id })
        }

        // 4. RSS only fallback
        val rssXml = runCatching {
            networkModule.fetchString("https://www.youtube.com/feeds/videos.xml?channel_id=$channelId")
        }.getOrNull()
        val rssVideos = if (rssXml != null) {
            YouTubeRssParser.parseChannelFeed(rssXml, channelId, fallbackAvatar).distinctBy { it.id }
        } else {
            emptyList()
        }
        return ChannelInfo(
            id = channelId,
            name = innerTubeChannel?.name ?: htmlInfo?.name
                ?: rssVideos.firstOrNull()?.channelName
                ?: fallbackName.ifBlank { "YouTube Channel" },
            avatarUrl = innerTubeChannel?.avatarUrl?.ifBlank { fallbackAvatar } ?: fallbackAvatar,
            bannerUrl = innerTubeChannel?.bannerUrl.orEmpty(),
            description = innerTubeChannel?.description ?: htmlInfo?.description.orEmpty(),
            subscriberCount = innerTubeChannel?.subscriberCount ?: -1L,
            videos = rssVideos
        )
    }

    suspend fun fetchSponsorSegments(videoId: String): List<SponsorSegment> {
        val settings = preferences.current()
        if (!settings.sponsorBlockEnabled) return emptyList()
        return withTimeoutOrNull(3_500L) {
            sponsorBlockClient.fetchSegments(videoId, settings.sponsorBlockCategories)
        }.orEmpty()
    }

    suspend fun testInstanceConnection(instanceUrl: String): Result<Long> {
        val url = "${instanceUrl.trim().trimEnd('/')}/trending?region=US"
        return networkModule.probeUrlLatencyMs(url)
    }

    suspend fun testYouTubeTlsConnection(): Result<Long> {
        return networkModule.probeUrlLatencyMs("https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&format=json")
    }

    fun getTlsDiagnostics(): TlsDiagnostics = networkModule.getTlsDiagnostics()
}
