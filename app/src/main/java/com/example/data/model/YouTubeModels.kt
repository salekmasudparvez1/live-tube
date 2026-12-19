package com.example.data.model

import kotlinx.serialization.Serializable

@Serializable
data class VideoItem(
    val id: String,
    val title: String,
    val channelName: String,
    val channelId: String,
    val channelAvatarUrl: String = "",
    val thumbnailUrl: String,
    val durationSeconds: Long = 0L,
    val viewsCount: Long = -1L,
    val publishedText: String = "",
    val publishedTimestampMs: Long = 0L,
    val description: String = "",
    val isShort: Boolean = false,
    val isLive: Boolean = false
)

@Serializable
data class ChannelInfo(
    val id: String,
    val name: String,
    val avatarUrl: String = "",
    val bannerUrl: String = "",
    val description: String = "",
    val subscriberCount: Long = -1L,
    val verified: Boolean = false,
    val videos: List<VideoItem> = emptyList()
)

@Serializable
data class VideoStreamOption(
    val url: String,
    val qualityLabel: String,
    val height: Int,
    val mimeType: String,
    val codec: String,
    val fps: Int = 30,
    val bitrate: Long = 0L,
    val isVideoOnly: Boolean = false,
    val contentLength: Long = -1L
)

@Serializable
data class AudioStreamOption(
    val url: String,
    val qualityLabel: String,
    val bitrate: Long = 0L,
    val mimeType: String,
    val codec: String,
    val contentLength: Long = -1L
)

@Serializable
data class StreamDetails(
    val videoId: String,
    val title: String,
    val description: String,
    val channelName: String,
    val channelId: String,
    val channelAvatarUrl: String,
    val subscriberCount: Long = -1L,
    val viewsCount: Long = -1L,
    val likesCount: Long = -1L,
    val durationSeconds: Long = 0L,
    val uploadDate: String = "",
    val thumbnailUrl: String,
    val hlsUrl: String? = null,
    val dashUrl: String? = null,
    val videoStreams: List<VideoStreamOption> = emptyList(),
    val audioStreams: List<AudioStreamOption> = emptyList(),
    val relatedVideos: List<VideoItem> = emptyList(),
    val sourceInstance: String = "",
    val requiresSignIn: Boolean = false
)

enum class HomeCategory(val label: String, val searchQuery: String) {
    ALL("All", "popular videos today"),
    LIVE("Live", "live stream now news music"),
    MUSIC("Music", "official music video 2026"),
    GAMING("Gaming", "gaming highlights walkthrough"),
    TECH("Tech", "tech review smartphone coding"),
    NEWS("News", "world news live update"),
    PODCASTS("Podcasts", "tech science podcast full episode"),
    TRENDING("Trending", "trending")
}

enum class SearchTypeFilter(val label: String, val pipedValue: String, val invidiousValue: String) {
    ALL("All", "all", "all"),
    VIDEOS("Videos", "videos", "video"),
    CHANNELS("Channels", "channels", "channel"),
    PLAYLISTS("Playlists", "playlists", "playlist")
}

enum class SearchSortFilter(val label: String, val invidiousValue: String) {
    RELEVANCE("Relevance", "relevance"),
    UPLOAD_DATE("Upload Date", "upload_date"),
    VIEW_COUNT("Views", "views"),
    RATING("Rating", "rating")
}

sealed interface SearchResultItem {
    data class VideoResult(val video: VideoItem) : SearchResultItem
    data class ChannelResult(
        val id: String,
        val name: String,
        val avatarUrl: String,
        val subscriberText: String,
        val description: String
    ) : SearchResultItem
    data class PlaylistResult(
        val id: String,
        val title: String,
        val uploaderName: String,
        val thumbnailUrl: String,
        val videoCount: Int
    ) : SearchResultItem
}

enum class SponsorCategory(
    val apiKey: String,
    val displayName: String,
    val shortLabel: String
) {
    SPONSOR("sponsor", "Sponsor", "Sponsor"),
    SELF_PROMO("selfpromo", "Self-Promotion", "Self-Promo"),
    INTERACTION("interaction", "Subscribe / Like Reminder", "Interaction"),
    INTRO("intro", "Intro / Intermission", "Intro"),
    OUTRO("outro", "Outro / Credits", "Outro")
}

@Serializable
data class SponsorSegment(
    val uuid: String,
    val categoryKey: String,
    val startSeconds: Double,
    val endSeconds: Double
) {
    val category: SponsorCategory?
        get() = SponsorCategory.entries.firstOrNull { it.apiKey == categoryKey }
}

enum class PreferredFormat(val label: String, val hint: String) {
    MP4_H264("MPEG-4 / H.264", "Best hardware compatibility on Android 7"),
    WEBM_VP9("WebM / VP9", "Smaller size, higher efficiency"),
    AUTO("Auto", "Pick highest available stream")
}

enum class PreferredResolution(val label: String, val maxHeight: Int) {
    RES_360P("360p", 360),
    RES_480P("480p", 480),
    RES_720P("720p", 720),
    RES_1080P("1080p", 1080)
}

enum class PlayerEngineMode {
    EXOPLAYER_NATIVE,
    YOUTUBE_EMBED_FALLBACK,
    YOUTUBE_MOBILE_WEB_FALLBACK,
    LOCAL_DOWNLOAD
}

data class TlsDiagnostics(
    val conscryptInstalled: Boolean,
    val activeProviderName: String,
    val supportedProtocols: List<String>,
    val androidVersionLabel: String
)
