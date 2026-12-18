package com.example.data.remote

import com.example.data.model.SponsorSegment
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.URLEncoder

class SponsorBlockClient(private val networkModule: NetworkModule) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun fetchSegments(
        videoId: String,
        categories: Set<String>
    ): List<SponsorSegment> {
        if (videoId.isBlank() || categories.isEmpty()) return emptyList()
        return runCatching {
            val catsJson = categories.joinToString(prefix = "[", postfix = "]") { "\"$it\"" }
            val encodedCats = URLEncoder.encode(catsJson, "UTF-8")
            val url = "https://sponsor.ajay.app/api/skipSegments?videoID=$videoId&categories=$encodedCats"
            val body = networkModule.fetchString(url)
            val arr = json.parseToJsonElement(body).jsonArray
            arr.mapNotNull { elem ->
                val obj = elem.jsonObject
                val segment = obj["segment"]?.jsonArray ?: return@mapNotNull null
                if (segment.size < 2) return@mapNotNull null
                val start = segment[0].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
                val end = segment[1].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
                val category = obj["category"]?.jsonPrimitive?.content ?: return@mapNotNull null
                val uuid = obj["UUID"]?.jsonPrimitive?.content ?: "$category-$start"
                SponsorSegment(
                    uuid = uuid,
                    categoryKey = category,
                    startSeconds = start,
                    endSeconds = end
                )
            }.sortedBy { it.startSeconds }
        }.getOrDefault(emptyList())
    }
}
