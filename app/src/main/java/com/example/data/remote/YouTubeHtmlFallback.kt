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
        Regex("""(?:youtube\.com/watch\?.*?v=|youtu\.be/|youtube\.com/shorts/|youtube\.com/embed/|youtube\.com/live/)([a-zA-Z0-9_-]{11})"""),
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

    /**
     * Lightweight, low-memory scanner that extracts only individual videoRenderer / channelRenderer
     * JSON blocks from YouTube search HTML without parsing the entire 2MB+ ytInitialData DOM tree.
     */
    private val htmlHeaders = mapOf(
        "User-Agent" to NetworkModule.DESKTOP_USER_AGENT,
        "Cookie" to NetworkModule.YOUTUBE_CONSENT_COOKIE,
        "Accept-Language" to "en-US,en;q=0.9"
    )

    suspend fun searchYouTubeHtml(query: String, maxItems: Int = 22): List<SearchResultItem> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val html = networkModule.fetchString(
            "https://www.youtube.com/results?search_query=$encoded&hl=en&gl=US",
            headers = htmlHeaders
        )
        val results = mutableListOf<SearchResultItem>()
        val seenKeys = HashSet<String>()

        extractBlocks(html, "\"videoRenderer\":{", maxItems) { blockJson ->
            runCatching {
                val obj = json.parseToJsonElement(blockJson).jsonObject
                parseVideoRenderer(obj)?.let { video ->
                    if (seenKeys.add("v:${video.id}")) {
                        results.add(SearchResultItem.VideoResult(video))
                    }
                }
            }
        }

        if (results.isEmpty()) {
            extractBlocks(html, "\"compactVideoRenderer\":{", maxItems) { blockJson ->
                runCatching {
                    val obj = json.parseToJsonElement(blockJson).jsonObject
                    parseVideoRenderer(obj)?.let { video ->
                        if (seenKeys.add("v:${video.id}")) {
                            results.add(SearchResultItem.VideoResult(video))
                        }
                    }
                }
            }
        }

        extractBlocks(html, "\"channelRenderer\":{", 6) { blockJson ->
            runCatching {
                val obj = json.parseToJsonElement(blockJson).jsonObject
                parseChannelRenderer(obj)?.let { channel ->
                    if (seenKeys.add("c:${channel.id}")) {
                        results.add(channel)
                    }
                }
            }
        }

        extractBlocks(html, "\"playlistRenderer\":{", 6) { blockJson ->
            runCatching {
                val obj = json.parseToJsonElement(blockJson).jsonObject
                parsePlaylistRenderer(obj)?.let { playlist ->
                    if (seenKeys.add("p:${playlist.id}")) {
                        results.add(playlist)
                    }
                }
            }
        }

        return results
    }

    private inline fun extractBlocks(
        source: String,
        marker: String,
        limit: Int,
        onBlock: (String) -> Unit
    ) {
        var searchFrom = 0
        var count = 0
        while (count < limit) {
            val idx = source.indexOf(marker, searchFrom)
            if (idx < 0) break
            val objStart = idx + marker.length - 1 // points at '{'
            val objEnd = findMatchingBrace(source, objStart, maxScanChars = 24_000)
            if (objEnd > objStart) {
                onBlock(source.substring(objStart, objEnd + 1))
                count++
                searchFrom = objEnd + 1
            } else {
                searchFrom = objStart + 1
            }
        }
    }

    private fun findMatchingBrace(text: String, openIndex: Int, maxScanChars: Int): Int {
        var depth = 0
        var inString = false
        var escaped = false
        val limit = (openIndex + maxScanChars).coerceAtMost(text.length)
        for (i in openIndex until limit) {
            val c = text[i]
            if (escaped) {
                escaped = false
                continue
            }
            if (c == '\\' && inString) {
                escaped = true
                continue
            }
            if (c == '"') {
                inString = !inString
                continue
            }
            if (!inString) {
                if (c == '{') depth++
                else if (c == '}') {
                    depth--
                    if (depth == 0) return i
                }
            }
        }
        return -1
    }

    suspend fun resolveChannelFromUrlOrHandle(urlOrHandle: String): ChannelInfo? {
        val targetUrl = when {
            urlOrHandle.startsWith("http") -> urlOrHandle
            urlOrHandle.startsWith("@") -> "https://www.youtube.com/$urlOrHandle"
            urlOrHandle.startsWith("UC") -> "https://www.youtube.com/channel/$urlOrHandle"
            else -> return null
        }
        val html = networkModule.fetchString(targetUrl, headers = htmlHeaders)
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
            videos = videos.distinctBy { it.id }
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
        val isLive = lengthText.isBlank() && (
            viewCountText.contains("watching", ignoreCase = true) ||
                obj["badges"]?.toString()?.contains("LIVE", ignoreCase = true) == true
            )
        val rawAvatar = obj["channelThumbnailSupportedRenderers"]?.jsonObject
            ?.get("channelThumbnailWithLinkRenderer")?.jsonObject
            ?.get("thumbnail")?.jsonObject
            ?.get("thumbnails")?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("url")?.jsonPrimitive?.content.orEmpty()
        val avatarUrl = if (rawAvatar.startsWith("//")) "https:$rawAvatar" else rawAvatar

        return VideoItem(
            id = videoId,
            title = title,
            channelName = channelName,
            channelId = channelId,
            channelAvatarUrl = avatarUrl,
            thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            durationSeconds = parseDurationString(lengthText),
            viewsCount = parseCompactCount(viewCountText),
            publishedText = if (isLive && publishedText.isBlank()) "Live now" else publishedText,
            isLive = isLive
        )
    }

    private fun parsePlaylistRenderer(obj: JsonObject): SearchResultItem.PlaylistResult? {
        val id = obj["playlistId"]?.jsonPrimitive?.content ?: return null
        val title = extractSimpleOrRunsText(obj["title"]) ?: return null
        val uploader = extractRunsText(obj["longBylineText"])
            ?: extractRunsText(obj["shortBylineText"])
            ?: "Playlist"
        val rawThumb = obj["thumbnails"]?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("thumbnails")?.jsonArray?.lastOrNull()?.jsonObject
            ?.get("url")?.jsonPrimitive?.content.orEmpty()
        val thumb = if (rawThumb.startsWith("//")) "https:$rawThumb" else rawThumb
        val videoCount = obj["videoCount"]?.jsonPrimitive?.content?.filter { it.isDigit() }?.toIntOrNull() ?: 0
        return SearchResultItem.PlaylistResult(
            id = id,
            title = title,
            uploaderName = uploader,
            thumbnailUrl = thumb,
            videoCount = videoCount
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

    private fun decodeHtmlEntities(input: String): String {
        return input
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
    }
}
