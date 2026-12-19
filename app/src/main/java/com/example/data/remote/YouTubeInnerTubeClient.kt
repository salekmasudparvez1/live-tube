package com.example.data.remote

import com.example.data.auth.YouTubeAuthManager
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
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.net.URLEncoder

/**
 * Direct client for YouTube's public InnerTube JSON API and autocomplete endpoint.
 * Much faster, lighter, and more reliable than public Piped proxies or regex HTML scraping.
 */
class YouTubeInnerTubeClient(
    private val networkModule: NetworkModule,
    private val authManager: YouTubeAuthManager? = null
) {
    private val json = Json { ignoreUnknownKeys = true }

    private fun webHeaders(): Map<String, String> = buildMap {
        put("User-Agent", NetworkModule.DESKTOP_USER_AGENT)
        put("Origin", "https://www.youtube.com")
        put("Referer", "https://www.youtube.com/")
        put("X-YouTube-Client-Name", "1")
        put("X-YouTube-Client-Version", WEB_CLIENT_VERSION)
        val auth = authManager?.buildYouTubeAuthHeaders("https://www.youtube.com")
        if (!auth.isNullOrEmpty()) {
            putAll(auth)
        } else {
            put("Cookie", NetworkModule.YOUTUBE_CONSENT_COOKIE)
        }
    }

    companion object {
        private const val WEB_CLIENT_VERSION = "2.20250401.01.00"
        private const val IOS_CLIENT_VERSION = "20.10.4"
        private const val ANDROID_CLIENT_VERSION = "20.10.38"
        private const val ANDROID_VR_VERSION = "1.60.19"
        private const val TV_EMBED_VERSION = "2.0"
        const val ANDROID_VR_USER_AGENT =
            "com.google.android.apps.youtube.vr.oculus/$ANDROID_VR_VERSION (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"
    }

    private fun webContext(): JsonObject = buildJsonObject {
        putJsonObject("context") {
            putJsonObject("client") {
                put("clientName", "WEB")
                put("clientVersion", WEB_CLIENT_VERSION)
                put("hl", "en")
                put("gl", "US")
            }
        }
    }

    /**
     * Fetches live YouTube search autocomplete suggestions.
     */
    suspend fun fetchSuggestions(query: String): List<String> {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return emptyList()
        val encoded = URLEncoder.encode(trimmed, "UTF-8")

        // Primary: YouTube's JSON suggest endpoint (client=firefox returns clean JSON array)
        val urls = listOf(
            "https://suggestqueries-clients6.youtube.com/complete/search?client=firefox&ds=yt&hl=en&q=$encoded",
            "https://clients1.google.com/complete/search?client=firefox&ds=yt&hl=en&q=$encoded",
            "https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=en&q=$encoded"
        )

        for (url in urls) {
            val result = runCatching {
                val body = networkModule.fetchString(
                    url,
                    mapOf("User-Agent" to NetworkModule.DESKTOP_USER_AGENT)
                )
                parseSuggestionPayload(body)
            }
            val list = result.getOrNull()
            if (!list.isNullOrEmpty()) {
                return list.distinct().take(10)
            }
        }
        return emptyList()
    }

    private fun parseSuggestionPayload(body: String): List<String> {
        val cleaned = body.trim()
        // Format: ["query", ["suggestion1", "suggestion2", ...]] or JSONP callback([...])
        val jsonStart = cleaned.indexOf('[')
        val jsonEnd = cleaned.lastIndexOf(']')
        if (jsonStart < 0 || jsonEnd <= jsonStart) return emptyList()
        val arr = json.parseToJsonElement(cleaned.substring(jsonStart, jsonEnd + 1)).jsonArray
        if (arr.size < 2) return emptyList()
        val suggestionsEl = arr[1] as? JsonArray ?: return emptyList()
        return suggestionsEl.mapNotNull { item ->
            when (item) {
                is JsonArray -> item.firstOrNull()?.strOrNull()
                else -> item.strOrNull()
            }?.takeIf { it.isNotBlank() }
        }
    }

    /**
     * Searches YouTube via InnerTube JSON API.
     */
    suspend fun search(
        query: String,
        typeFilter: SearchTypeFilter = SearchTypeFilter.ALL,
        sortFilter: SearchSortFilter = SearchSortFilter.RELEVANCE,
        maxItems: Int = 25
    ): List<SearchResultItem> {
        val body = buildJsonObject {
            putJsonObject("context") {
                putJsonObject("client") {
                    put("clientName", "WEB")
                    put("clientVersion", WEB_CLIENT_VERSION)
                    put("hl", "en")
                    put("gl", "US")
                }
            }
            put("query", query)
            buildSearchParams(typeFilter, sortFilter)?.let { put("params", it) }
        }.toString()

        val raw = networkModule.postJson(
            url = "https://www.youtube.com/youtubei/v1/search?prettyPrint=false",
            jsonBody = body,
            headers = webHeaders()
        )
        val root = json.parseToJsonElement(raw).jsonObject
        val results = mutableListOf<SearchResultItem>()
        val seen = HashSet<String>()

        collectSearchRenderers(root, results, seen, maxItems)
        return when (sortFilter) {
            SearchSortFilter.VIEW_COUNT -> results.sortedByDescending {
                (it as? SearchResultItem.VideoResult)?.video?.viewsCount ?: -1L
            }
            else -> results
        }
    }

    private fun buildSearchParams(typeFilter: SearchTypeFilter, sortFilter: SearchSortFilter): String? {
        // Standard YouTube protobuf search filter params (base64)
        return when (typeFilter) {
            SearchTypeFilter.VIDEOS -> when (sortFilter) {
                SearchSortFilter.UPLOAD_DATE -> "CAISAhAB"
                SearchSortFilter.VIEW_COUNT -> "CAMSAhAB"
                SearchSortFilter.RATING -> "CAESAhAB"
                SearchSortFilter.RELEVANCE -> "EgIQAQ=="
            }
            SearchTypeFilter.CHANNELS -> "EgIQAg=="
            SearchTypeFilter.PLAYLISTS -> "EgIQAw=="
            SearchTypeFilter.ALL -> when (sortFilter) {
                SearchSortFilter.UPLOAD_DATE -> "CAI="
                SearchSortFilter.VIEW_COUNT -> "CAM="
                SearchSortFilter.RATING -> "CAE="
                SearchSortFilter.RELEVANCE -> null
            }
        }
    }

    private fun collectSearchRenderers(
        element: JsonElement,
        out: MutableList<SearchResultItem>,
        seen: MutableSet<String>,
        maxItems: Int
    ) {
        if (out.size >= maxItems) return
        when (element) {
            is JsonObject -> {
                element["videoRenderer"]?.let { vr ->
                    if (vr is JsonObject) {
                        parseVideoRenderer(vr)?.let { v ->
                            if (seen.add("v:${v.id}")) out.add(SearchResultItem.VideoResult(v))
                        }
                    }
                    return
                }
                element["compactVideoRenderer"]?.let { cvr ->
                    if (cvr is JsonObject) {
                        parseVideoRenderer(cvr)?.let { v ->
                            if (seen.add("v:${v.id}")) out.add(SearchResultItem.VideoResult(v))
                        }
                    }
                    return
                }
                element["channelRenderer"]?.let { cr ->
                    if (cr is JsonObject) {
                        parseChannelRenderer(cr)?.let { c ->
                            if (seen.add("c:${c.id}")) out.add(c)
                        }
                    }
                    return
                }
                element["playlistRenderer"]?.let { pr ->
                    if (pr is JsonObject) {
                        parsePlaylistRenderer(pr)?.let { p ->
                            if (seen.add("p:${p.id}")) out.add(p)
                        }
                    }
                    return
                }
                for ((_, value) in element) {
                    if (out.size >= maxItems) return
                    if (value is JsonObject || value is JsonArray) {
                        collectSearchRenderers(value, out, seen, maxItems)
                    }
                }
            }
            is JsonArray -> {
                for (item in element) {
                    if (out.size >= maxItems) return
                    collectSearchRenderers(item, out, seen, maxItems)
                }
            }
            else -> Unit
        }
    }

    /**
     * Fetches rich video metadata + description + related "Up Next" videos using InnerTube /next.
     */
    suspend fun fetchNextMetadata(videoId: String): StreamDetails? {
        val body = buildJsonObject {
            putJsonObject("context") {
                putJsonObject("client") {
                    put("clientName", "WEB")
                    put("clientVersion", WEB_CLIENT_VERSION)
                    put("hl", "en")
                    put("gl", "US")
                }
            }
            put("videoId", videoId)
        }.toString()

        val raw = networkModule.postJson(
            url = "https://www.youtube.com/youtubei/v1/next?prettyPrint=false",
            jsonBody = body,
            headers = webHeaders()
        )
        val root = json.parseToJsonElement(raw).jsonObject

        val relatedItems = mutableListOf<SearchResultItem>()
        val seen = HashSet<String>()
        val secondaryResults = root["contents"]?.jsonObject
            ?.get("twoColumnWatchNextResults")?.jsonObject
            ?.get("secondaryResults")?.jsonObject
            ?.get("secondaryResults")
        if (secondaryResults != null) {
            collectSearchRenderers(secondaryResults, relatedItems, seen, maxItems = 20)
        }
        val relatedVideos = relatedItems
            .filterIsInstance<SearchResultItem.VideoResult>()
            .map { it.video }
            .filter { it.id != videoId }

        val primaryContents = root["contents"]?.jsonObject
            ?.get("twoColumnWatchNextResults")?.jsonObject
            ?.get("results")?.jsonObject
            ?.get("results")?.jsonObject
            ?.get("contents")?.jsonArray

        var title = ""
        var viewsCount = -1L
        var uploadDate = ""
        var likesCount = -1L
        var channelName = ""
        var channelId = ""
        var avatarUrl = ""
        var subCount = -1L
        var description = ""

        primaryContents?.forEach { entry ->
            val obj = entry as? JsonObject ?: return@forEach
            obj["videoPrimaryInfoRenderer"]?.jsonObject?.let { primary ->
                if (title.isBlank()) title = extractText(primary["title"]).orEmpty()
                val viewText = extractText(
                    primary["viewCount"]?.jsonObject?.get("videoViewCountRenderer")?.jsonObject?.get("viewCount")
                ) ?: extractText(
                    primary["viewCount"]?.jsonObject?.get("videoViewCountRenderer")?.jsonObject?.get("shortViewCount")
                )
                if (viewText != null) viewsCount = parseCompactCount(viewText)
                if (uploadDate.isBlank()) uploadDate = extractText(primary["dateText"]).orEmpty()
                if (uploadDate.isBlank()) uploadDate = extractText(primary["relativeDateText"]).orEmpty()
                if (likesCount < 0L) {
                    val buttons = primary["videoActions"]?.jsonObject
                        ?.get("menuRenderer")?.jsonObject
                        ?.get("topLevelButtons")?.jsonArray
                    buttons?.forEach { btn ->
                        val bObj = btn as? JsonObject ?: return@forEach
                        val vmText = bObj["segmentedLikeDislikeButtonViewModel"]?.jsonObject
                            ?.get("likeButtonViewModel")?.jsonObject
                            ?.get("likeButtonViewModel")?.jsonObject
                            ?.get("toggleButtonViewModel")?.jsonObject
                            ?.get("toggleButtonViewModel")?.jsonObject
                            ?.get("defaultButtonViewModel")?.jsonObject
                            ?.get("buttonViewModel")?.jsonObject
                            ?.get("title")?.strOrNull()
                        if (!vmText.isNullOrBlank()) {
                            val parsed = parseCompactCount(vmText)
                            if (parsed >= 0L) likesCount = parsed
                        }
                        if (likesCount < 0L) {
                            val legacy = bObj["segmentedLikeDislikeButtonRenderer"]?.jsonObject
                                ?.get("likeButton")?.jsonObject
                                ?.get("toggleButtonRenderer")?.jsonObject
                            val legacyText = extractText(legacy?.get("defaultText"))
                            if (!legacyText.isNullOrBlank()) {
                                val parsed = parseCompactCount(legacyText)
                                if (parsed >= 0L) likesCount = parsed
                            }
                        }
                    }
                }
            }
            obj["videoSecondaryInfoRenderer"]?.jsonObject?.let { secondary ->
                val owner = secondary["owner"]?.jsonObject?.get("videoOwnerRenderer")?.jsonObject
                if (owner != null) {
                    if (channelName.isBlank()) channelName = extractText(owner["title"]).orEmpty()
                    if (channelId.isBlank()) {
                        channelId = owner["title"]?.jsonObject?.get("runs")?.jsonArray
                            ?.firstOrNull()?.jsonObject
                            ?.get("navigationEndpoint")?.jsonObject
                            ?.get("browseEndpoint")?.jsonObject
                            ?.get("browseId")?.strOrNull().orEmpty()
                    }
                    if (avatarUrl.isBlank()) {
                        val rawThumb = owner["thumbnail"]?.jsonObject?.get("thumbnails")?.jsonArray
                            ?.lastOrNull()?.jsonObject?.get("url")?.strOrNull().orEmpty()
                        avatarUrl = if (rawThumb.startsWith("//")) "https:$rawThumb" else rawThumb
                    }
                    val subText = extractText(owner["subscriberCountText"])
                    if (subText != null) subCount = parseCompactCount(subText)
                }
                if (description.isBlank()) {
                    description = extractText(secondary["attributedDescription"])
                        ?: extractText(secondary["description"])
                        ?: ""
                }
            }
        }

        if (title.isBlank() && relatedVideos.isEmpty()) return null

        return StreamDetails(
            videoId = videoId,
            title = title.ifBlank { "YouTube Video" },
            description = description,
            channelName = channelName.ifBlank { "YouTube" },
            channelId = channelId,
            channelAvatarUrl = avatarUrl,
            subscriberCount = subCount,
            viewsCount = viewsCount,
            likesCount = likesCount,
            uploadDate = uploadDate,
            thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            relatedVideos = relatedVideos,
            sourceInstance = "YouTube InnerTube"
        )
    }

    /**
     * Queries InnerTube /player across modern mobile/VR/TV-embed client contexts.
     * Prioritizes ANDROID_VR and TVHTML5_SIMPLY_EMBEDDED_PLAYER which commonly return
     * directly playable (non-ciphered) MP4/WebM/HLS stream URLs.
     */
    suspend fun fetchPlayerStreams(videoId: String): StreamDetails? {
        data class ClientSpec(
            val name: String,
            val version: String,
            val id: String,
            val ua: String
        )

        val clients = listOf(
            ClientSpec(
                name = "ANDROID_VR",
                version = ANDROID_VR_VERSION,
                id = "28",
                ua = ANDROID_VR_USER_AGENT
            ),
            ClientSpec(
                name = "ANDROID",
                version = ANDROID_CLIENT_VERSION,
                id = "3",
                ua = "com.google.android.youtube/$ANDROID_CLIENT_VERSION (Linux; U; Android 15) gzip"
            ),
            ClientSpec(
                name = "IOS",
                version = IOS_CLIENT_VERSION,
                id = "5",
                ua = "com.google.ios.youtube/$IOS_CLIENT_VERSION (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"
            ),
            ClientSpec(
                name = "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
                version = TV_EMBED_VERSION,
                id = "85",
                ua = "Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            )
        )

        var sawLoginRequired = false
        for (client in clients) {
            val result = runCatching {
                val payload = buildJsonObject {
                    putJsonObject("context") {
                        putJsonObject("client") {
                            put("clientName", client.name)
                            put("clientVersion", client.version)
                            put("hl", "en")
                            put("gl", "US")
                            when (client.name) {
                                "ANDROID" -> put("androidSdkVersion", 35)
                                "ANDROID_VR" -> {
                                    put("deviceMake", "Oculus")
                                    put("deviceModel", "Quest 3")
                                    put("osName", "Android")
                                    put("osVersion", "12L")
                                }
                                "IOS" -> {
                                    put("deviceMake", "Apple")
                                    put("deviceModel", "iPhone16,2")
                                    put("osName", "iPhone")
                                    put("osVersion", "18.3.2.22D82")
                                }
                            }
                        }
                        if (client.name == "TVHTML5_SIMPLY_EMBEDDED_PLAYER") {
                            putJsonObject("thirdParty") {
                                put("embedUrl", "https://www.youtube.com")
                            }
                        }
                    }
                    put("videoId", videoId)
                    put("contentCheckOk", true)
                    put("racyCheckOk", true)
                }.toString()

                val headers = buildMap {
                    put("User-Agent", client.ua)
                    put("X-YouTube-Client-Name", client.id)
                    put("X-YouTube-Client-Version", client.version)
                    put("Origin", "https://www.youtube.com")
                    put("Referer", "https://www.youtube.com/")
                    val auth = authManager?.buildYouTubeAuthHeaders("https://www.youtube.com")
                    if (!auth.isNullOrEmpty()) {
                        putAll(auth)
                    } else {
                        put("Cookie", NetworkModule.YOUTUBE_CONSENT_COOKIE)
                    }
                }

                val raw = networkModule.postJson(
                    url = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                    jsonBody = payload,
                    headers = headers
                )
                val root = json.parseToJsonElement(raw).jsonObject
                val status = root["playabilityStatus"]?.jsonObject?.get("status")?.strOrNull()
                if (status == "LOGIN_REQUIRED") {
                    sawLoginRequired = true
                }
                parsePlayerResponse(videoId, root, "YouTube ${client.name}")
            }.getOrNull()

            if (result != null && (result.videoStreams.isNotEmpty() || !result.hlsUrl.isNullOrBlank())) {
                return result
            }
        }
        if (sawLoginRequired) {
            return StreamDetails(
                videoId = videoId,
                title = "",
                description = "",
                channelName = "",
                channelId = "",
                channelAvatarUrl = "",
                thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
                sourceInstance = "YouTube",
                requiresSignIn = true
            )
        }
        return null
    }

    private fun parsePlayerResponse(videoId: String, root: JsonObject, source: String): StreamDetails? {
        val status = root["playabilityStatus"]?.jsonObject?.get("status")?.strOrNull()
        if (status != null && status != "OK") return null

        val vd = root["videoDetails"]?.jsonObject
        val streaming = root["streamingData"]?.jsonObject ?: return null

        val hlsUrl = streaming["hlsManifestUrl"]?.strOrNull()
        val videoStreams = mutableListOf<VideoStreamOption>()
        val audioStreams = mutableListOf<AudioStreamOption>()

        val parseFormatList: (JsonArray?, Boolean) -> Unit = { arr, adaptive ->
            arr?.forEach { elem ->
                val f = elem as? JsonObject ?: return@forEach
                val directUrl = f["url"]?.strOrNull() ?: return@forEach
                val mime = f["mimeType"]?.strOrNull() ?: return@forEach
                val bitrate = f["bitrate"]?.jsonPrimitive?.longOrNull ?: 0L
                val length = f["contentLength"]?.strOrNull()?.toLongOrNull() ?: -1L
                val codec = mime.substringAfter("codecs=\"", "").substringBefore("\"")
                if (mime.startsWith("video/")) {
                    val height = f["height"]?.jsonPrimitive?.intOrNull ?: 360
                    val qualityLabel = f["qualityLabel"]?.strOrNull() ?: "${height}p"
                    val fps = f["fps"]?.jsonPrimitive?.intOrNull ?: 30
                    videoStreams.add(
                        VideoStreamOption(
                            url = directUrl,
                            qualityLabel = qualityLabel,
                            height = height,
                            mimeType = mime.substringBefore(";"),
                            codec = codec,
                            fps = fps,
                            bitrate = bitrate,
                            isVideoOnly = adaptive,
                            contentLength = length
                        )
                    )
                } else if (mime.startsWith("audio/")) {
                    val label = f["audioQuality"]?.strOrNull()
                        ?.removePrefix("AUDIO_QUALITY_")
                        ?.lowercase()?.replaceFirstChar { it.uppercase() }
                        ?: "${bitrate / 1000} kbps"
                    audioStreams.add(
                        AudioStreamOption(
                            url = directUrl,
                            qualityLabel = label,
                            bitrate = bitrate,
                            mimeType = mime.substringBefore(";"),
                            codec = codec,
                            contentLength = length
                        )
                    )
                }
            }
        }

        parseFormatList(streaming["formats"]?.jsonArray, false)
        parseFormatList(streaming["adaptiveFormats"]?.jsonArray, true)

        if (videoStreams.isEmpty() && audioStreams.isEmpty() && hlsUrl.isNullOrBlank()) return null

        val rawThumb = vd?.get("thumbnail")?.jsonObject?.get("thumbnails")?.jsonArray
            ?.lastOrNull()?.jsonObject?.get("url")?.strOrNull()
            ?: "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"

        return StreamDetails(
            videoId = videoId,
            title = vd?.get("title")?.strOrNull().orEmpty(),
            description = vd?.get("shortDescription")?.strOrNull().orEmpty(),
            channelName = vd?.get("author")?.strOrNull().orEmpty(),
            channelId = vd?.get("channelId")?.strOrNull().orEmpty(),
            channelAvatarUrl = "",
            viewsCount = vd?.get("viewCount")?.strOrNull()?.toLongOrNull() ?: -1L,
            durationSeconds = vd?.get("lengthSeconds")?.strOrNull()?.toLongOrNull() ?: 0L,
            thumbnailUrl = rawThumb,
            hlsUrl = hlsUrl,
            videoStreams = videoStreams,
            audioStreams = audioStreams,
            sourceInstance = source
        )
    }

    /**
     * Loads channel metadata and latest videos via InnerTube /browse.
     */
    suspend fun fetchChannel(channelId: String): ChannelInfo? {
        val payload = buildJsonObject {
            putJsonObject("context") {
                putJsonObject("client") {
                    put("clientName", "WEB")
                    put("clientVersion", WEB_CLIENT_VERSION)
                    put("hl", "en")
                    put("gl", "US")
                }
            }
            put("browseId", channelId)
            // Videos tab param
            put("params", "EgZ2aWRlb3PyBgQKAjoA")
        }.toString()

        val raw = networkModule.postJson(
            url = "https://www.youtube.com/youtubei/v1/browse?prettyPrint=false",
            jsonBody = payload,
            headers = webHeaders()
        )
        val root = json.parseToJsonElement(raw).jsonObject
        val meta = root["metadata"]?.jsonObject?.get("channelMetadataRenderer")?.jsonObject
        val header = root["header"]?.jsonObject?.get("pageHeaderRenderer")?.jsonObject
            ?: root["header"]?.jsonObject?.get("c4TabbedHeaderRenderer")?.jsonObject

        val name = meta?.get("title")?.strOrNull()
            ?: extractText(header?.get("title"))
            ?: "YouTube Channel"
        val description = meta?.get("description")?.strOrNull().orEmpty()
        val avatarRaw = meta?.get("avatar")?.jsonObject?.get("thumbnails")?.jsonArray
            ?.lastOrNull()?.jsonObject?.get("url")?.strOrNull().orEmpty()
        val avatar = if (avatarRaw.startsWith("//")) "https:$avatarRaw" else avatarRaw
        val bannerRaw = header?.get("banner")?.jsonObject?.get("thumbnails")?.jsonArray
            ?.lastOrNull()?.jsonObject?.get("url")?.strOrNull().orEmpty()
        val banner = if (bannerRaw.startsWith("//")) "https:$bannerRaw" else bannerRaw
        val subText = extractText(header?.get("subscriberCountText"))
        val subCount = subText?.let { parseCompactCount(it) } ?: -1L

        val collected = mutableListOf<SearchResultItem>()
        val seen = HashSet<String>()
        root["contents"]?.let { collectSearchRenderers(it, collected, seen, maxItems = 25) }
        val videos = collected.filterIsInstance<SearchResultItem.VideoResult>().map {
            it.video.copy(
                channelId = it.video.channelId.ifBlank { channelId },
                channelName = it.video.channelName.ifBlank { name },
                channelAvatarUrl = it.video.channelAvatarUrl.ifBlank { avatar }
            )
        }

        if (videos.isEmpty() && name == "YouTube Channel") return null

        return ChannelInfo(
            id = channelId,
            name = name,
            avatarUrl = avatar,
            bannerUrl = banner,
            description = description,
            subscriberCount = subCount,
            videos = videos.distinctBy { it.id }
        )
    }

    private fun parseVideoRenderer(obj: JsonObject): VideoItem? {
        val videoId = obj["videoId"]?.strOrNull()?.takeIf { it.length == 11 } ?: return null
        val title = extractText(obj["title"]) ?: return null
        val channelName = extractText(obj["ownerText"])
            ?: extractText(obj["longBylineText"])
            ?: extractText(obj["shortBylineText"])
            ?: "YouTube"
        val channelId = extractBrowseId(obj["ownerText"])
            ?: extractBrowseId(obj["longBylineText"])
            ?: extractBrowseId(obj["shortBylineText"])
            ?: ""
        val lengthText = extractText(obj["lengthText"]).orEmpty()
        val publishedText = extractText(obj["publishedTimeText"]).orEmpty()
        val viewCountText = extractText(obj["viewCountText"])
            ?: extractText(obj["shortViewCountText"])
            ?: ""
        val badgesStr = obj["badges"]?.toString().orEmpty()
        val isLive = lengthText.isBlank() && (
            viewCountText.contains("watching", ignoreCase = true) ||
                badgesStr.contains("BADGE_STYLE_TYPE_LIVE_NOW") ||
                badgesStr.contains("\"LIVE\"")
            )
        val rawAvatar = obj["channelThumbnailSupportedRenderers"]?.jsonObject
            ?.get("channelThumbnailWithLinkRenderer")?.jsonObject
            ?.get("thumbnail")?.jsonObject
            ?.get("thumbnails")?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("url")?.strOrNull()
            ?: obj["channelThumbnail"]?.jsonObject
                ?.get("thumbnails")?.jsonArray?.firstOrNull()?.jsonObject
                ?.get("url")?.strOrNull()
            ?: ""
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

    private fun parseChannelRenderer(obj: JsonObject): SearchResultItem.ChannelResult? {
        val channelId = obj["channelId"]?.strOrNull() ?: return null
        val name = extractText(obj["title"]) ?: return null
        val rawAvatar = obj["thumbnail"]?.jsonObject
            ?.get("thumbnails")?.jsonArray?.lastOrNull()?.jsonObject
            ?.get("url")?.strOrNull().orEmpty()
        val avatar = if (rawAvatar.startsWith("//")) "https:$rawAvatar" else rawAvatar
        val subText = extractText(obj["subscriberCountText"])
            ?: extractText(obj["videoCountText"])
            ?: ""
        val desc = extractText(obj["descriptionSnippet"]).orEmpty()
        return SearchResultItem.ChannelResult(
            id = channelId,
            name = name,
            avatarUrl = avatar,
            subscriberText = subText,
            description = desc
        )
    }

    private fun parsePlaylistRenderer(obj: JsonObject): SearchResultItem.PlaylistResult? {
        val id = obj["playlistId"]?.strOrNull() ?: return null
        val title = extractText(obj["title"]) ?: return null
        val uploader = extractText(obj["longBylineText"])
            ?: extractText(obj["shortBylineText"])
            ?: "Playlist"
        val thumbRaw = obj["thumbnails"]?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("thumbnails")?.jsonArray?.lastOrNull()?.jsonObject
            ?.get("url")?.strOrNull().orEmpty()
        val thumb = if (thumbRaw.startsWith("//")) "https:$thumbRaw" else thumbRaw
        val videoCount = obj["videoCount"]?.strOrNull()?.filter { it.isDigit() }?.toIntOrNull() ?: 0
        return SearchResultItem.PlaylistResult(
            id = id,
            title = title,
            uploaderName = uploader,
            thumbnailUrl = thumb,
            videoCount = videoCount
        )
    }

    private fun extractBrowseId(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        return obj["runs"]?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("navigationEndpoint")?.jsonObject
            ?.get("browseEndpoint")?.jsonObject
            ?.get("browseId")?.strOrNull()
    }

    private fun extractText(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return null
        obj["simpleText"]?.strOrNull()?.takeIf { it.isNotBlank() }?.let { return it }
        obj["content"]?.strOrNull()?.takeIf { it.isNotBlank() }?.let { return it }
        val runs = obj["runs"] as? JsonArray ?: return null
        return runs.mapNotNull { (it as? JsonObject)?.get("text")?.strOrNull() }
            .joinToString("")
            .takeIf { it.isNotBlank() }
    }

    private fun JsonElement.strOrNull(): String? =
        runCatching { jsonPrimitive.content }.getOrNull()?.takeIf { it != "null" }
}

/**
 * Correctly parses YouTube view/subscriber strings such as:
 * "1.2M views" -> 1_200_000L
 * "45K watching" -> 45_000L
 * "1,234,567 views" -> 1_234_567L
 */
fun parseCompactCount(text: String): Long {
    val clean = text.trim().uppercase()
    if (clean.isBlank()) return -1L
    val match = Regex("""([0-9][0-9.,]*)\s*([KMB])?""").find(clean) ?: return -1L
    val numberPart = match.groupValues[1]
    val suffix = match.groupValues[2]
    if (suffix.isEmpty()) {
        return numberPart.replace(",", "").substringBefore(".").toLongOrNull() ?: -1L
    }
    val num = numberPart.replace(",", "").toDoubleOrNull() ?: return -1L
    val multiplier = when (suffix) {
        "B" -> 1_000_000_000.0
        "M" -> 1_000_000.0
        "K" -> 1_000.0
        else -> 1.0
    }
    return (num * multiplier).toLong()
}

fun parseDurationString(text: String): Long {
    if (text.isBlank()) return 0L
    val parts = text.trim().split(":").mapNotNull { it.trim().toLongOrNull() }
    return when (parts.size) {
        3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
        2 -> parts[0] * 60 + parts[1]
        1 -> parts[0]
        else -> 0L
    }
}
