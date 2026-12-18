package com.example.data.remote

import com.example.data.local.UserSettings
import com.example.data.model.AudioStreamOption
import com.example.data.model.ChannelInfo
import com.example.data.model.SearchResultItem
import com.example.data.model.SearchSortFilter
import com.example.data.model.SearchTypeFilter
import com.example.data.model.StreamDetails
import com.example.data.model.VideoItem
import com.example.data.model.VideoStreamOption
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.net.URLEncoder

class PipedApiClient(private val networkModule: NetworkModule) {
    private val json = Json { ignoreUnknownKeys = true }

    private fun instanceOrder(primaryInstance: String): List<String> {
        val cleaned = primaryInstance.trim().trimEnd('/')
        return (listOf(cleaned) + UserSettings.DEFAULT_PIPED_INSTANCES).distinct().take(2)
    }

    suspend fun search(
        query: String,
        typeFilter: SearchTypeFilter,
        sortFilter: SearchSortFilter,
        primaryInstance: String
    ): List<SearchResultItem> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        var lastError: Throwable? = null

        for (instance in instanceOrder(primaryInstance)) {
            val result = runCatching {
                val url = "$instance/search?q=$encoded&filter=${typeFilter.pipedValue}"
                val body = networkModule.fetchString(url)
                val obj = json.parseToJsonElement(body).jsonObject
                val items = obj["items"]?.jsonArray ?: JsonArray(emptyList())
                items.mapNotNull { parsePipedSearchItem(it.jsonObject) }
            }
            if (result.isSuccess) {
                val list = result.getOrThrow()
                if (list.isNotEmpty()) {
                    return applySortFilter(list, sortFilter)
                }
            } else {
                lastError = result.exceptionOrNull()
            }
        }
        throw lastError ?: IllegalStateException("All Piped search instances failed")
    }

    suspend fun fetchTrending(
        region: String = "US",
        primaryInstance: String
    ): List<VideoItem> {
        var lastError: Throwable? = null
        for (instance in instanceOrder(primaryInstance)) {
            val result = runCatching {
                val url = "$instance/trending?region=$region"
                val body = networkModule.fetchString(url)
                val arr = json.parseToJsonElement(body).jsonArray
                arr.mapNotNull { parsePipedVideoItem(it.jsonObject) }.distinctBy { it.id }
            }
            if (result.isSuccess && result.getOrThrow().isNotEmpty()) {
                return result.getOrThrow()
            } else if (result.isFailure) {
                lastError = result.exceptionOrNull()
            }
        }
        throw lastError ?: IllegalStateException("Unable to load trending feed")
    }

    suspend fun fetchStreams(
        videoId: String,
        primaryInstance: String
    ): StreamDetails {
        var lastError: Throwable? = null
        for (instance in instanceOrder(primaryInstance)) {
            val result = runCatching {
                val url = "$instance/streams/$videoId"
                val body = networkModule.fetchString(url)
                val obj = json.parseToJsonElement(body).jsonObject
                parseStreamDetails(videoId, obj, instance)
            }
            if (result.isSuccess) {
                return result.getOrThrow()
            } else {
                lastError = result.exceptionOrNull()
            }
        }
        throw lastError ?: IllegalStateException("Stream extraction failed")
    }

    suspend fun fetchChannel(
        channelId: String,
        primaryInstance: String
    ): ChannelInfo {
        var lastError: Throwable? = null
        for (instance in instanceOrder(primaryInstance)) {
            val result = runCatching {
                val url = "$instance/channel/$channelId"
                val body = networkModule.fetchString(url)
                val obj = json.parseToJsonElement(body).jsonObject
                val name = obj["name"]?.strOrNull() ?: "Channel"
                val avatar = obj["avatarUrl"]?.strOrNull().orEmpty()
                val banner = obj["bannerUrl"]?.strOrNull().orEmpty()
                val description = obj["description"]?.strOrNull().orEmpty()
                val subCount = obj["subscriberCount"]?.longOrNull ?: -1L
                val verified = obj["verified"]?.boolOrNull ?: false
                val related = obj["relatedStreams"]?.jsonArray?.mapNotNull {
                    parsePipedVideoItem(it.jsonObject, fallbackChannelId = channelId, fallbackChannelName = name, fallbackAvatar = avatar)
                } ?: emptyList()

                ChannelInfo(
                    id = obj["id"]?.strOrNull() ?: channelId,
                    name = name,
                    avatarUrl = avatar,
                    bannerUrl = banner,
                    description = description,
                    subscriberCount = subCount,
                    verified = verified,
                    videos = related
                )
            }
            if (result.isSuccess) {
                return result.getOrThrow()
            } else {
                lastError = result.exceptionOrNull()
            }
        }
        throw lastError ?: IllegalStateException("Unable to load channel")
    }

    private fun parsePipedSearchItem(obj: JsonObject): SearchResultItem? {
        val type = obj["type"]?.strOrNull() ?: ""
        val url = obj["url"]?.strOrNull() ?: ""
        return when {
            type == "channel" || url.startsWith("/channel/") -> {
                val id = url.removePrefix("/channel/").substringBefore("?").takeIf { it.isNotBlank() } ?: return null
                val name = obj["name"]?.strOrNull() ?: return null
                val avatar = obj["thumbnail"]?.strOrNull().orEmpty()
                val subs = obj["subscribers"]?.longOrNull?.let { formatCompactNumber(it) + " subscribers" }.orEmpty()
                val desc = obj["description"]?.strOrNull().orEmpty()
                SearchResultItem.ChannelResult(id, name, avatar, subs, desc)
            }
            type == "playlist" || url.startsWith("/playlist") -> {
                val id = url.substringAfter("list=", "").substringBefore("&").takeIf { it.isNotBlank() } ?: return null
                val title = obj["name"]?.strOrNull() ?: return null
                val uploader = obj["uploaderName"]?.strOrNull().orEmpty()
                val thumb = obj["thumbnail"]?.strOrNull().orEmpty()
                val videos = obj["videos"]?.intOrNull ?: 0
                SearchResultItem.PlaylistResult(id, title, uploader, thumb, videos)
            }
            else -> parsePipedVideoItem(obj)?.let { SearchResultItem.VideoResult(it) }
        }
    }

    private fun parsePipedVideoItem(
        obj: JsonObject,
        fallbackChannelId: String = "",
        fallbackChannelName: String = "",
        fallbackAvatar: String = ""
    ): VideoItem? {
        val rawUrl = obj["url"]?.strOrNull() ?: return null
        val videoId = YouTubeUrlParser.extractVideoId("https://www.youtube.com$rawUrl")
            ?: rawUrl.substringAfter("v=", "").substringBefore("&").takeIf { it.length == 11 }
            ?: return null
        val title = obj["title"]?.strOrNull() ?: return null
        val uploaderUrl = obj["uploaderUrl"]?.strOrNull().orEmpty()
        val channelId = uploaderUrl.removePrefix("/channel/").substringBefore("?").ifBlank { fallbackChannelId }
        val channelName = obj["uploaderName"]?.strOrNull()?.ifBlank { fallbackChannelName } ?: "YouTube"
        val avatar = obj["uploaderAvatar"]?.strOrNull()?.ifBlank { fallbackAvatar } ?: fallbackAvatar
        val thumb = obj["thumbnail"]?.strOrNull()?.ifBlank { "https://i.ytimg.com/vi/$videoId/hqdefault.jpg" }
            ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
        val duration = obj["duration"]?.longOrNull ?: 0L
        val views = obj["views"]?.longOrNull ?: -1L
        val uploadedDate = obj["uploadedDate"]?.strOrNull().orEmpty()
        val uploadedMs = obj["uploaded"]?.longOrNull ?: 0L
        val isShort = obj["isShort"]?.boolOrNull ?: false

        return VideoItem(
            id = videoId,
            title = title,
            channelName = channelName,
            channelId = channelId,
            channelAvatarUrl = avatar,
            thumbnailUrl = thumb,
            durationSeconds = duration.coerceAtLeast(0L),
            viewsCount = views,
            publishedText = uploadedDate,
            publishedTimestampMs = uploadedMs,
            isShort = isShort,
            isLive = duration < 0L
        )
    }

    private fun parseStreamDetails(videoId: String, obj: JsonObject, instance: String): StreamDetails {
        val title = obj["title"]?.strOrNull() ?: "Video"
        val description = obj["description"]?.strOrNull().orEmpty()
        val uploader = obj["uploader"]?.strOrNull() ?: "YouTube Channel"
        val uploaderUrl = obj["uploaderUrl"]?.strOrNull().orEmpty()
        val channelId = uploaderUrl.removePrefix("/channel/").substringBefore("?")
        val avatar = obj["uploaderAvatar"]?.strOrNull().orEmpty()
        val subCount = obj["uploaderSubscriberCount"]?.longOrNull ?: -1L
        val views = obj["views"]?.longOrNull ?: -1L
        val likes = obj["likes"]?.longOrNull ?: -1L
        val duration = obj["duration"]?.longOrNull ?: 0L
        val uploadDate = obj["uploadDate"]?.strOrNull().orEmpty()
        val thumb = obj["thumbnailUrl"]?.strOrNull() ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
        val hls = obj["hls"]?.strOrNull()
        val dash = obj["dash"]?.strOrNull()

        val videoStreams = obj["videoStreams"]?.jsonArray?.mapNotNull { elem ->
            val s = elem.jsonObject
            val url = s["url"]?.strOrNull() ?: return@mapNotNull null
            val quality = s["quality"]?.strOrNull() ?: ""
            val height = s["height"]?.intOrNull ?: quality.filter { it.isDigit() }.toIntOrNull() ?: 360
            val mimeType = s["mimeType"]?.strOrNull() ?: "video/mp4"
            val codec = s["codec"]?.strOrNull() ?: ""
            val fps = s["fps"]?.intOrNull ?: 30
            val bitrate = s["bitrate"]?.longOrNull ?: 0L
            val videoOnly = s["videoOnly"]?.boolOrNull ?: false
            val contentLength = s["contentLength"]?.longOrNull ?: -1L
            VideoStreamOption(
                url = url,
                qualityLabel = quality.ifBlank { "${height}p" },
                height = height,
                mimeType = mimeType,
                codec = codec,
                fps = fps,
                bitrate = bitrate,
                isVideoOnly = videoOnly,
                contentLength = contentLength
            )
        } ?: emptyList()

        val audioStreams = obj["audioStreams"]?.jsonArray?.mapNotNull { elem ->
            val s = elem.jsonObject
            val url = s["url"]?.strOrNull() ?: return@mapNotNull null
            val quality = s["quality"]?.strOrNull() ?: ""
            val bitrate = s["bitrate"]?.longOrNull ?: 0L
            val mimeType = s["mimeType"]?.strOrNull() ?: "audio/mp4"
            val codec = s["codec"]?.strOrNull() ?: ""
            val contentLength = s["contentLength"]?.longOrNull ?: -1L
            AudioStreamOption(
                url = url,
                qualityLabel = quality.ifBlank { "${bitrate / 1000} kbps" },
                bitrate = bitrate,
                mimeType = mimeType,
                codec = codec,
                contentLength = contentLength
            )
        } ?: emptyList()

        val related = obj["relatedStreams"]?.jsonArray?.mapNotNull { parsePipedVideoItem(it.jsonObject) } ?: emptyList()

        return StreamDetails(
            videoId = videoId,
            title = title,
            description = description,
            channelName = uploader,
            channelId = channelId,
            channelAvatarUrl = avatar,
            subscriberCount = subCount,
            viewsCount = views,
            likesCount = likes,
            durationSeconds = duration,
            uploadDate = uploadDate,
            thumbnailUrl = thumb,
            hlsUrl = hls,
            dashUrl = dash,
            videoStreams = videoStreams,
            audioStreams = audioStreams,
            relatedVideos = related,
            sourceInstance = instance
        )
    }

    private fun applySortFilter(
        items: List<SearchResultItem>,
        sortFilter: SearchSortFilter
    ): List<SearchResultItem> {
        return when (sortFilter) {
            SearchSortFilter.RELEVANCE, SearchSortFilter.RATING -> items
            SearchSortFilter.VIEW_COUNT -> items.sortedByDescending {
                (it as? SearchResultItem.VideoResult)?.video?.viewsCount ?: -1L
            }
            SearchSortFilter.UPLOAD_DATE -> items.sortedByDescending {
                (it as? SearchResultItem.VideoResult)?.video?.publishedTimestampMs ?: 0L
            }
        }
    }

    private fun JsonElement.strOrNull(): String? =
        runCatching { jsonPrimitive.content }.getOrNull()?.takeIf { it != "null" }

    private val JsonElement.longOrNull: Long?
        get() = runCatching { jsonPrimitive.longOrNull }.getOrNull()

    private val JsonElement.intOrNull: Int?
        get() = runCatching { jsonPrimitive.intOrNull }.getOrNull()

    private val JsonElement.boolOrNull: Boolean?
        get() = runCatching { jsonPrimitive.booleanOrNull }.getOrNull()
}

fun formatCompactNumber(count: Long): String {
    if (count < 0) return ""
    return when {
        count >= 1_000_000_000 -> String.format("%.1fB", count / 1_000_000_000.0)
        count >= 1_000_000 -> String.format("%.1fM", count / 1_000_000.0)
        count >= 1_000 -> String.format("%.1fK", count / 1_000.0)
        else -> count.toString()
    }
}

fun formatDuration(seconds: Long): String {
    if (seconds <= 0L) return ""
    val h = seconds / 3600
    val m = (seconds % 3600) / 60
    val s = seconds % 60
    return if (h > 0) {
        String.format("%d:%02d:%02d", h, m, s)
    } else {
        String.format("%d:%02d", m, s)
    }
}
