package com.example.data.remote

import android.util.Xml
import com.example.data.model.VideoItem
import org.xmlpull.v1.XmlPullParser
import java.io.StringReader
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

object YouTubeRssParser {

    fun parseChannelFeed(
        xmlContent: String,
        fallbackChannelId: String,
        fallbackAvatarUrl: String = ""
    ): List<VideoItem> {
        val items = mutableListOf<VideoItem>()
        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        parser.setInput(StringReader(xmlContent))

        var feedChannelTitle = ""
        var inEntry = false
        var inAuthor = false
        var currentTag = ""

        var videoId = ""
        var title = ""
        var channelId = fallbackChannelId
        var channelName = ""
        var published = ""
        var thumbnail = ""
        var description = ""
        var views = -1L

        var eventType = parser.eventType
        while (eventType != XmlPullParser.END_DOCUMENT) {
            when (eventType) {
                XmlPullParser.START_TAG -> {
                    currentTag = parser.name
                    when (currentTag) {
                        "entry" -> {
                            inEntry = true
                            videoId = ""
                            title = ""
                            channelId = fallbackChannelId
                            channelName = feedChannelTitle
                            published = ""
                            thumbnail = ""
                            description = ""
                            views = -1L
                        }
                        "author" -> inAuthor = true
                        "media:thumbnail" -> {
                            if (inEntry) {
                                thumbnail = parser.getAttributeValue(null, "url").orEmpty()
                            }
                        }
                        "media:statistics" -> {
                            if (inEntry) {
                                views = parser.getAttributeValue(null, "views")?.toLongOrNull() ?: -1L
                            }
                        }
                    }
                }
                XmlPullParser.TEXT -> {
                    val text = parser.text ?: ""
                    if (text.isNotBlank()) {
                        if (!inEntry && currentTag == "title" && feedChannelTitle.isEmpty()) {
                            feedChannelTitle = text
                        } else if (inEntry) {
                            when (currentTag) {
                                "yt:videoId" -> videoId += text
                                "yt:channelId" -> channelId = text
                                "title" -> title += text
                                "published" -> published += text
                                "media:description" -> description += text
                                "name" -> if (inAuthor) channelName = text
                            }
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    when (parser.name) {
                        "author" -> inAuthor = false
                        "entry" -> {
                            inEntry = false
                            if (videoId.isNotBlank() && title.isNotBlank()) {
                                val ts = parseIso8601ToMillis(published.trim())
                                items.add(
                                    VideoItem(
                                        id = videoId.trim(),
                                        title = title.trim(),
                                        channelName = channelName.ifBlank { feedChannelTitle.ifBlank { "YouTube Channel" } },
                                        channelId = channelId.trim(),
                                        channelAvatarUrl = fallbackAvatarUrl,
                                        thumbnailUrl = thumbnail.ifBlank { "https://i.ytimg.com/vi/${videoId.trim()}/hqdefault.jpg" },
                                        durationSeconds = 0L,
                                        viewsCount = views,
                                        publishedText = formatRelativeDate(ts),
                                        publishedTimestampMs = ts,
                                        description = description.trim()
                                    )
                                )
                            }
                        }
                    }
                    currentTag = ""
                }
            }
            eventType = parser.next()
        }
        return items
    }

    private fun parseIso8601ToMillis(iso: String): Long {
        if (iso.isBlank()) return 0L
        val patterns = listOf(
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ssZ"
        )
        val normalized = iso.replace(Regex("([+-]\\d{2}):(\\d{2})$"), "$1$2")
        for (pattern in patterns) {
            try {
                val sdf = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }
                val parsed = sdf.parse(if (pattern.endsWith("Z") && !pattern.contains("XXX")) normalized else iso)
                if (parsed != null) return parsed.time
            } catch (_: Throwable) {
            }
        }
        return 0L
    }

    fun formatRelativeDate(timestampMs: Long): String {
        if (timestampMs <= 0L) return ""
        val diff = System.currentTimeMillis() - timestampMs
        if (diff < 0) return "Just now"
        val minutes = diff / 60_000
        val hours = minutes / 60
        val days = hours / 24
        return when {
            minutes < 60 -> "${minutes.coerceAtLeast(1)}m ago"
            hours < 24 -> "${hours}h ago"
            days < 30 -> "${days}d ago"
            days < 365 -> "${days / 30}mo ago"
            else -> "${days / 365}y ago"
        }
    }
}
