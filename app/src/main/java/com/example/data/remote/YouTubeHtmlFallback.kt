package com.example.data.remote

import com.example.data.model.ChannelInfo
import com.example.data.model.SearchResultItem
import com.example.data.model.VideoItem
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.URLEncoder

object YouTubeUrlParser {
    private val videoIdRegexes = listOf(
        Regex("""(?:youtube\.com/watch\?.*?v=|youtu\.be/|youtube\.com/shorts/|youtube\.com/embed/)([a-zA-Z0-9_-]{11})"""),
        Regex("""^([a-zA-Z0-9_-]{11})$""")
    )
    private val channelIdRegex = Regex("""youtube\.com/channel/(UC[a-zA-Z0-9_-]{18,})""")
    private val handleRegex = Regex("""youtube\.com/(@[a-zA-Z0-9_.-]+)""")

    fun extractVideoId(input: String): String? {
        val trimmed = input.trim()
        for (regex in videoIdRegexes) {
            val match = regex.find(trimmed)
            if (match != null) return match.groupValues[1]
        }
        return null
    }

    fun extractChannelId(input: String): String? {
        val trimmed = input.trim()
        if (trimmed.startsWith("UC") && trimmed.length in 20..30 && !trimmed.contains(" ")) {
            return trimmed
        }
        return channelIdRegex.find(trimmed)?.groupValues?.getOrNull(1)
    }

    fun extractHandle(input: String): String? {
        val trimmed = input.trim()
        if (trimmed.startsWith("@") && !trimmed.contains(" ")) {
            return trimmed
        }
        return handleRegex.find(trimmed)?.groupValues?.getOrNull(1)
    }
}

class YouTubeHtmlFallback(private val networkModule: NetworkModule) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun searchYouTubeHtml(query: String): List<SearchResultItem> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val html = networkModule.fetchString("https://www.youtube.com/results?search_query=$encoded&hl=en")
        val marker = "var ytInitialData = "
        val startIdx = html.indexOf(marker)
        if (startIdx < 0) return emptyList()
        val jsonStart = startIdx + marker.length
        val jsonEnd = html.indexOf(";</script>", jsonStart).takeIf { it > jsonStart } ?: return emptyList()
        val rawJson = html.substring(jsonStart, jsonEnd)
        val root = json.parseToJsonElement(rawJson).jsonObject

        val results = mutableListOf<SearchResultItem>()
        collectYtInitialResults(root, results)
        return results.distinctBy {
            when (it) {
                is SearchResultItem.VideoResult -> "v:${it.video.id}"
                is SearchResultItem.ChannelResult -> "c:${it.id}"
                is SearchResultItem.PlaylistResult -> "p:${it.id}"
            }
        }
    }

    suspend fun resolveChannelFromUrlOrHandle(urlOrHandle: String): ChannelInfo? {
        val targetUrl = when {
            urlOrHandle.startsWith("http") -> urlOrHandle
            urlOrHandle.startsWith("@") -> "https://www.youtube.com/$urlOrHandle"
            urlOrHandle.startsWith("UC") -> "https://www.youtube.com/channel/$urlOrHandle"
            else -> return null
        }
        val html = networkModule.fetchString(targetUrl)
        val channelId = Regex(""""externalId":"(UC[a-zA-Z0-9_-]{18,})"""").find(html)?.groupValues?.getOrNull(1)
            ?: Regex("""youtube\.com/channel/(UC[a-zA-Z0-9_-]{18,})""").find(html)?.groupValues?.getOrNull(1)
            ?: return null
        val title = Regex("""<meta property="og:title" content="([^"]+)"""").find(html)?.groupValues?.getOrNull(1)
            ?: "YouTube Channel"
        val avatar = Regex("""<meta property="og:image" content="([^"]+)"""").find(html)?.groupValues?.getOrNull(1)
            ?: ""
        val desc = Regex("""<meta property="og:description" content="([^"]*)"""").find(html)?.groupValues?.getOrNull(1)
            ?: ""
        val rssXml = runCatching {
            networkModule.fetchString("https://www.youtube.com/feeds/videos.xml?channel_id=$channelId")
        }.getOrNull()
        val videos = if (rssXml != null) {
            YouTubeRssParser.parseChannelFeed(rssXml, channelId, avatar)
        } else {
            emptyList()
        }
        return ChannelInfo(
            id = channelId,
            name = decodeHtmlEntities(title),
            avatarUrl = avatar,
            description = decodeHtmlEntities(desc),
            videos = videos
        )
    }

    suspend fun fetchVideoOEmbedMetadata(videoId: String): VideoItem? {
        return runCatching {
            val url = "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=$videoId&format=json"
            val body = networkModule.fetchString(url)
            val obj = json.parseToJsonElement(body).jsonObject
            val title = obj["title"]?.jsonPrimitive?.content ?: "YouTube Video"
            val authorName = obj["author_name"]?.jsonPrimitive?.content ?: "YouTube Channel"
            val authorUrl = obj["author_url"]?.jsonPrimitive?.content.orEmpty()
            val thumbnail = obj["thumbnail_url"]?.jsonPrimitive?.content
                ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
            val resolvedChannelId = YouTubeUrlParser.extractChannelId(authorUrl)
                ?: YouTubeUrlParser.extractHandle(authorUrl)?.let {
                    resolveChannelFromUrlOrHandle(it)?.id
                }
                ?: ""
            VideoItem(
                id = videoId,
                title = title,
                channelName = authorName,
                channelId = resolvedChannelId,
                thumbnailUrl = thumbnail
            )
        }.getOrNull()
    }

    private fun collectYtInitialResults(element: JsonElement, out: MutableList<SearchResultItem>) {
        when (element) {
            is JsonObject -> {
                element["videoRenderer"]?.let { vr ->
                    parseVideoRenderer(vr.jsonObject)?.let { out.add(SearchResultItem.VideoResult(it)) }
                }
                element["channelRenderer"]?.let { cr ->
                    parseChannelRenderer(cr.jsonObject)?.let { out.add(it) }
                }
                element.values.forEach { collectYtInitialResults(it, out) }
            }
            is JsonArray -> element.forEach { collectYtInitialResults(it, out) }
            else -> Unit
        }
    }

    private fun parseVideoRenderer(obj: JsonObject): VideoItem? {
        val videoId = obj["videoId"]?.jsonPrimitive?.content ?: return null
        val title = extractRunsText(obj["title"]) ?: return null
        val channelName = extractRunsText(obj["ownerText"]) ?: extractRunsText(obj["longBylineText"]) ?: "YouTube"
        val channelId = obj["ownerText"]?.jsonObject
            ?.get("runs")?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("navigationEndpoint")?.jsonObject
            ?.get("browseEndpoint")?.jsonObject
            ?.get("browseId")?.jsonPrimitive?.content.orEmpty()
        val lengthText = extractSimpleOrRunsText(obj["lengthText"]).orEmpty()
        val publishedText = extractSimpleOrRunsText(obj["publishedTimeText"]).orEmpty()
        val viewCountText = extractSimpleOrRunsText(obj["viewCountText"]).orEmpty()
        val avatarUrl = obj["channelThumbnailSupportedRenderers"]?.jsonObject
            ?.get("channelThumbnailWithLinkRenderer")?.jsonObject
            ?.get("thumbnail")?.jsonObject
            ?.get("thumbnails")?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("url")?.jsonPrimitive?.content.orEmpty()

        return VideoItem(
            id = videoId,
            title = title,
            channelName = channelName,
            channelId = channelId,
            channelAvatarUrl = avatarUrl,
            thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            durationSeconds = parseDurationText(lengthText),
            viewsCount = parseViewsCount(viewCountText),
            publishedText = publishedText
        )
    }

    private fun parseChannelRenderer(obj: JsonObject): SearchResultItem.ChannelResult? {
        val channelId = obj["channelId"]?.jsonPrimitive?.content ?: return null
        val name = extractSimpleOrRunsText(obj["title"]) ?: return null
        val rawAvatar = obj["thumbnail"]?.jsonObject
            ?.get("thumbnails")?.jsonArray?.lastOrNull()?.jsonObject
            ?.get("url")?.jsonPrimitive?.content.orEmpty()
        val avatar = if (rawAvatar.startsWith("//")) "https:$rawAvatar" else rawAvatar
        val subText = extractSimpleOrRunsText(obj["subscriberCountText"])
            ?: extractSimpleOrRunsText(obj["videoCountText"])
            ?: ""
        val desc = extractRunsText(obj["descriptionSnippet"]).orEmpty()
        return SearchResultItem.ChannelResult(
            id = channelId,
            name = name,
            avatarUrl = avatar,
            subscriberText = subText,
            description = desc
        )
    }

    private fun extractRunsText(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        val runs = obj["runs"] as? JsonArray ?: return null
        return runs.mapNotNull { (it as? JsonObject)?.get("text")?.jsonPrimitive?.content }.joinToString("")
            .takeIf { it.isNotBlank() }
    }

    private fun extractSimpleOrRunsText(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        obj["simpleText"]?.jsonPrimitive?.content?.let { return it }
        return extractRunsText(obj)
    }

    private fun parseDurationText(text: String): Long {
        if (text.isBlank()) return 0L
        val parts = text.trim().split(":").mapNotNull { it.toLongOrNull() }
        return when (parts.size) {
            3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
            2 -> parts[0] * 60 + parts[1]
            1 -> parts[0]
            else -> 0L
        }
    }

    private fun parseViewsCount(text: String): Long {
        val digits = text.filter { it.isDigit() }
        return digits.toLongOrNull() ?: -1L
    }

    private fun decodeHtmlEntities(input: String): String {
        return input
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
    }
}
