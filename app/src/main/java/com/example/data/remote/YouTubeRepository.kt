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
    private val pipedClient: PipedApiClient,
    private val htmlFallback: YouTubeHtmlFallback,
    private val sponsorBlockClient: SponsorBlockClient,
    private val preferences: AppPreferences
) {
    private val homeFeedCache = ConcurrentHashMap<HomeCategory, List<VideoItem>>()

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

        val primary = preferences.current().apiInstanceUrl
        val videos: List<VideoItem> = when (category) {
            HomeCategory.TRENDING, HomeCategory.ALL -> {
                val piped = withTimeoutOrNull(5_500L) {
                    runCatching { pipedClient.fetchTrending("US", primary) }.getOrNull()
                }
                if (!piped.isNullOrEmpty()) {
                    piped
                } else {
                    htmlFallback.searchYouTubeHtml(category.searchQuery, maxItems = 20)
                        .filterIsInstance<SearchResultItem.VideoResult>()
                        .map { it.video }
                }
            }
            else -> {
                val piped = withTimeoutOrNull(5_500L) {
                    runCatching {
                        pipedClient.search(
                            query = category.searchQuery,
                            typeFilter = SearchTypeFilter.VIDEOS,
                            sortFilter = SearchSortFilter.RELEVANCE,
                            primaryInstance = primary
                        )
                    }.getOrNull()
                }
                val fromPiped = piped
                    ?.filterIsInstance<SearchResultItem.VideoResult>()
                    ?.map { it.video }
                    .orEmpty()

                if (fromPiped.isNotEmpty()) {
                    fromPiped
                } else {
                    htmlFallback.searchYouTubeHtml(category.searchQuery, maxItems = 20)
                        .filterIsInstance<SearchResultItem.VideoResult>()
                        .map { it.video }
                }
            }
        }.distinctBy { it.id }

        if (videos.isNotEmpty()) {
            homeFeedCache[category] = videos
        }
        return videos
    }

    suspend fun search(
        query: String,
        typeFilter: SearchTypeFilter,
        sortFilter: SearchSortFilter
    ): List<SearchResultItem> {
        val primary = preferences.current().apiInstanceUrl
        val pipedResult = withTimeoutOrNull(6_000L) {
            runCatching {
                pipedClient.search(query, typeFilter, sortFilter, primary)
            }.getOrNull()
        }
        if (!pipedResult.isNullOrEmpty()) {
            return pipedResult.distinctBy { item ->
                when (item) {
                    is SearchResultItem.VideoResult -> "v:${item.video.id}"
                    is SearchResultItem.ChannelResult -> "c:${item.id}"
                    is SearchResultItem.PlaylistResult -> "p:${item.id}"
                }
            }
        }

        val htmlResults = htmlFallback.searchYouTubeHtml(query, maxItems = 24)
        val filtered = when (typeFilter) {
            SearchTypeFilter.ALL -> htmlResults
            SearchTypeFilter.VIDEOS -> htmlResults.filterIsInstance<SearchResultItem.VideoResult>()
            SearchTypeFilter.CHANNELS -> htmlResults.filterIsInstance<SearchResultItem.ChannelResult>()
            SearchTypeFilter.PLAYLISTS -> htmlResults.filterIsInstance<SearchResultItem.PlaylistResult>()
        }.distinctBy { item ->
            when (item) {
                is SearchResultItem.VideoResult -> "v:${item.video.id}"
                is SearchResultItem.ChannelResult -> "c:${item.id}"
                is SearchResultItem.PlaylistResult -> "p:${item.id}"
            }
        }
        return when (sortFilter) {
            SearchSortFilter.VIEW_COUNT -> filtered.sortedByDescending {
                (it as? SearchResultItem.VideoResult)?.video?.viewsCount ?: -1L
            }
            else -> filtered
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

    suspend fun fetchStreamDetails(videoId: String, fallbackVideo: VideoItem? = null): StreamDetails {
        val primary = preferences.current().apiInstanceUrl
        val pipedResult = withTimeoutOrNull(6_000L) {
            runCatching { pipedClient.fetchStreams(videoId, primary) }.getOrNull()
        }
        if (pipedResult != null) {
            return pipedResult.copy(relatedVideos = pipedResult.relatedVideos.distinctBy { it.id })
        }

        val meta = htmlFallback.fetchVideoOEmbedMetadata(videoId) ?: fallbackVideo
        return StreamDetails(
            videoId = videoId,
            title = meta?.title ?: "YouTube Video",
            description = "Playing via LiveTube YouTube Player.",
            channelName = meta?.channelName ?: "YouTube",
            channelId = meta?.channelId.orEmpty(),
            channelAvatarUrl = meta?.channelAvatarUrl.orEmpty(),
            durationSeconds = meta?.durationSeconds ?: 0L,
            thumbnailUrl = meta?.thumbnailUrl ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            sourceInstance = "YouTube Live Embed"
        )
    }

    suspend fun fetchChannel(channelId: String, fallbackName: String = "", fallbackAvatar: String = ""): ChannelInfo {
        val primary = preferences.current().apiInstanceUrl
        val pipedResult = withTimeoutOrNull(5_500L) {
            runCatching { pipedClient.fetchChannel(channelId, primary) }.getOrNull()
        }
        if (pipedResult != null && pipedResult.videos.isNotEmpty()) {
            return pipedResult.copy(videos = pipedResult.videos.distinctBy { it.id })
        }

        val htmlInfo = runCatching { htmlFallback.resolveChannelFromUrlOrHandle(channelId) }.getOrNull()
        if (htmlInfo != null) return htmlInfo.copy(videos = htmlInfo.videos.distinctBy { it.id })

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
            name = rssVideos.firstOrNull()?.channelName ?: fallbackName.ifBlank { "YouTube Channel" },
            avatarUrl = fallbackAvatar,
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
