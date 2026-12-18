package com.example.data.local

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
data class NovaPipeFullBackup(
    val app: String = "LiveTube",
    val schemaVersion: Int = 1,
    val exportedAt: Long = System.currentTimeMillis(),
    val subscriptions: List<BackupSubscription> = emptyList(),
    val playlists: List<BackupPlaylist> = emptyList(),
    val history: List<BackupHistoryItem> = emptyList(),
    val settings: BackupSettings? = null
)

@Serializable
data class BackupSubscription(
    val channelId: String,
    val name: String,
    val avatarUrl: String = "",
    val subscriberCountText: String = "",
    val subscribedAt: Long = 0L
)

@Serializable
data class BackupPlaylist(
    val name: String,
    val isDefaultWatchLater: Boolean = false,
    val items: List<BackupPlaylistItem> = emptyList()
)

@Serializable
data class BackupPlaylistItem(
    val videoId: String,
    val title: String,
    val channelName: String,
    val channelId: String,
    val thumbnailUrl: String,
    val durationSeconds: Long = 0L,
    val addedAt: Long = 0L
)

@Serializable
data class BackupHistoryItem(
    val videoId: String,
    val title: String,
    val channelName: String,
    val channelId: String,
    val thumbnailUrl: String,
    val durationSeconds: Long = 0L,
    val positionMs: Long = 0L,
    val watchedAt: Long = 0L
)

@Serializable
data class BackupSettings(
    val defaultResolution: String,
    val preferredFormat: String,
    val sponsorBlockEnabled: Boolean,
    val sponsorBlockCategories: List<String>,
    val backgroundPlayEnabled: Boolean,
    val preferIpv4: Boolean,
    val apiInstanceUrl: String
)

@Serializable
data class NewPipeSubscriptionsExport(
    @SerialName("app_version") val appVersion: String = "0.28.0",
    @SerialName("app_version_int") val appVersionInt: Int = 1000,
    val subscriptions: List<NewPipeSubscriptionEntry> = emptyList()
)

@Serializable
data class NewPipeSubscriptionEntry(
    @SerialName("service_id") val serviceId: Int = 0,
    val url: String,
    val name: String
)

data class ImportSummary(
    val subscriptionsImported: Int,
    val playlistsImported: Int,
    val historyImported: Int,
    val sourceFormat: String
)

class LocalLibraryRepository(
    private val db: NovaPipeDatabase,
    private val preferences: AppPreferences
) {
    private val json = Json {
        prettyPrint = true
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    val subscriptions: Flow<List<SubscriptionEntity>> = db.subscriptionDao().getAllSubscriptions()
    val playlists: Flow<List<PlaylistEntity>> = db.playlistDao().getAllPlaylists()
    val allPlaylistItems: Flow<List<PlaylistItemEntity>> = db.playlistDao().getAllPlaylistItems()
    val watchHistory: Flow<List<WatchHistoryEntity>> = db.watchHistoryDao().getWatchHistory()
    val downloads: Flow<List<DownloadEntity>> = db.downloadDao().getAllDownloads()
    val recentSearches: Flow<List<SearchHistoryEntity>> = db.searchHistoryDao().getRecentSearches()

    fun isSubscribed(channelId: String): Flow<Boolean> = db.subscriptionDao().isSubscribed(channelId)

    fun playlistItems(playlistId: Long): Flow<List<PlaylistItemEntity>> =
        db.playlistDao().getItemsForPlaylist(playlistId)

    val playlistWithCounts: Flow<List<Pair<PlaylistEntity, Int>>> = combine(
        playlists,
        allPlaylistItems
    ) { lists, items ->
        val counts = items.groupingBy { it.playlistId }.eachCount()
        lists.map { it to (counts[it.id] ?: 0) }
    }

    suspend fun ensureWatchLaterExists(): Long {
        val existing = db.playlistDao().getWatchLaterPlaylist()
        if (existing != null) return existing.id
        return db.playlistDao().insertPlaylist(
            PlaylistEntity(name = "Watch Later", isDefaultWatchLater = true)
        )
    }

    suspend fun toggleSubscription(
        channelId: String,
        name: String,
        avatarUrl: String = "",
        subscriberCountText: String = "",
        currentlySubscribed: Boolean
    ) {
        if (currentlySubscribed) {
            db.subscriptionDao().deleteSubscription(channelId)
        } else {
            db.subscriptionDao().insertSubscription(
                SubscriptionEntity(
                    channelId = channelId,
                    name = name,
                    avatarUrl = avatarUrl,
                    subscriberCountText = subscriberCountText
                )
            )
        }
    }

    suspend fun subscribe(channelId: String, name: String, avatarUrl: String = "", subscriberCountText: String = "") {
        db.subscriptionDao().insertSubscription(
            SubscriptionEntity(
                channelId = channelId,
                name = name,
                avatarUrl = avatarUrl,
                subscriberCountText = subscriberCountText
            )
        )
    }

    suspend fun unsubscribe(channelId: String) {
        db.subscriptionDao().deleteSubscription(channelId)
    }

    suspend fun createPlaylist(name: String): Long {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return -1L
        return db.playlistDao().insertPlaylist(PlaylistEntity(name = trimmed))
    }

    suspend fun deletePlaylist(playlistId: Long) {
        db.playlistDao().deletePlaylist(playlistId)
    }

    suspend fun addToPlaylist(playlistId: Long, item: PlaylistItemEntity) {
        db.playlistDao().insertPlaylistItem(item.copy(playlistId = playlistId))
    }

    suspend fun addToWatchLater(
        videoId: String,
        title: String,
        channelName: String,
        channelId: String,
        thumbnailUrl: String,
        durationSeconds: Long
    ) {
        val watchLaterId = ensureWatchLaterExists()
        db.playlistDao().insertPlaylistItem(
            PlaylistItemEntity(
                playlistId = watchLaterId,
                videoId = videoId,
                title = title,
                channelName = channelName,
                channelId = channelId,
                thumbnailUrl = thumbnailUrl,
                durationSeconds = durationSeconds
            )
        )
    }

    suspend fun removeFromPlaylist(playlistId: Long, videoId: String) {
        db.playlistDao().removePlaylistItem(playlistId, videoId)
    }

    suspend fun recordWatchHistory(
        videoId: String,
        title: String,
        channelName: String,
        channelId: String,
        thumbnailUrl: String,
        durationSeconds: Long,
        positionMs: Long = 0L
    ) {
        val existing = db.watchHistoryDao().getByVideoId(videoId)
        db.watchHistoryDao().upsertHistory(
            WatchHistoryEntity(
                videoId = videoId,
                title = title,
                channelName = channelName,
                channelId = channelId,
                thumbnailUrl = thumbnailUrl,
                durationSeconds = durationSeconds,
                positionMs = if (positionMs > 0L) positionMs else (existing?.positionMs ?: 0L),
                watchedAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun updateWatchPosition(videoId: String, positionMs: Long) {
        db.watchHistoryDao().updatePosition(videoId, positionMs)
    }

    suspend fun getSavedPositionMs(videoId: String): Long {
        return db.watchHistoryDao().getByVideoId(videoId)?.positionMs ?: 0L
    }

    suspend fun removeHistoryItem(videoId: String) {
        db.watchHistoryDao().deleteByVideoId(videoId)
    }

    suspend fun clearHistory() {
        db.watchHistoryDao().clearAll()
    }

    suspend fun saveSearchQuery(query: String) {
        val trimmed = query.trim()
        if (trimmed.isNotEmpty()) {
            db.searchHistoryDao().insertSearch(SearchHistoryEntity(query = trimmed))
        }
    }

    suspend fun deleteSearchQuery(query: String) {
        db.searchHistoryDao().deleteSearch(query)
    }

    suspend fun clearSearchHistory() {
        db.searchHistoryDao().clearAll()
    }

    suspend fun getCompletedDownload(videoId: String): DownloadEntity? =
        db.downloadDao().getCompletedForVideo(videoId)

    suspend fun upsertDownload(download: DownloadEntity) = db.downloadDao().upsertDownload(download)

    suspend fun updateDownloadProgress(id: String, downloaded: Long, total: Long, status: String, error: String? = null) =
        db.downloadDao().updateProgress(id, downloaded, total, status, error)

    suspend fun deleteDownloadRecord(id: String) = db.downloadDao().deleteById(id)

    suspend fun getDownloadById(id: String): DownloadEntity? = db.downloadDao().getById(id)

    suspend fun exportFullBackupJson(): String {
        val subs = db.subscriptionDao().getAllSubscriptionsOnce()
        val playlists = db.playlistDao().getAllPlaylistsOnce()
        val items = db.playlistDao().getAllPlaylistItemsOnce().groupBy { it.playlistId }
        val history = db.watchHistoryDao().getAllWatchHistoryOnce()
        val settings = preferences.current()

        val backup = NovaPipeFullBackup(
            subscriptions = subs.map {
                BackupSubscription(
                    channelId = it.channelId,
                    name = it.name,
                    avatarUrl = it.avatarUrl,
                    subscriberCountText = it.subscriberCountText,
                    subscribedAt = it.subscribedAt
                )
            },
            playlists = playlists.map { pl ->
                BackupPlaylist(
                    name = pl.name,
                    isDefaultWatchLater = pl.isDefaultWatchLater,
                    items = (items[pl.id] ?: emptyList()).map { item ->
                        BackupPlaylistItem(
                            videoId = item.videoId,
                            title = item.title,
                            channelName = item.channelName,
                            channelId = item.channelId,
                            thumbnailUrl = item.thumbnailUrl,
                            durationSeconds = item.durationSeconds,
                            addedAt = item.addedAt
                        )
                    }
                )
            },
            history = history.map { h ->
                BackupHistoryItem(
                    videoId = h.videoId,
                    title = h.title,
                    channelName = h.channelName,
                    channelId = h.channelId,
                    thumbnailUrl = h.thumbnailUrl,
                    durationSeconds = h.durationSeconds,
                    positionMs = h.positionMs,
                    watchedAt = h.watchedAt
                )
            },
            settings = BackupSettings(
                defaultResolution = settings.defaultResolution.name,
                preferredFormat = settings.preferredFormat.name,
                sponsorBlockEnabled = settings.sponsorBlockEnabled,
                sponsorBlockCategories = settings.sponsorBlockCategories.toList(),
                backgroundPlayEnabled = settings.backgroundPlayEnabled,
                preferIpv4 = settings.preferIpv4,
                apiInstanceUrl = settings.apiInstanceUrl
            )
        )
        return json.encodeToString(backup)
    }

    suspend fun exportNewPipeSubscriptionsJson(): String {
        val subs = db.subscriptionDao().getAllSubscriptionsOnce()
        val export = NewPipeSubscriptionsExport(
            subscriptions = subs.map {
                NewPipeSubscriptionEntry(
                    serviceId = 0,
                    url = "https://www.youtube.com/channel/${it.channelId}",
                    name = it.name
                )
            }
        )
        return json.encodeToString(export)
    }

    suspend fun importBackupOrSubscriptions(rawText: String): Result<ImportSummary> = runCatching {
        val trimmed = rawText.trim()
        // Check if CSV (Google Takeout subscriptions.csv)
        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
            val imported = parseTakeoutCsv(trimmed)
            require(imported.isNotEmpty()) { "No valid YouTube channel entries found in file." }
            db.subscriptionDao().insertSubscriptions(imported)
            return@runCatching ImportSummary(
                subscriptionsImported = imported.size,
                playlistsImported = 0,
                historyImported = 0,
                sourceFormat = "YouTube CSV"
            )
        }

        val root = json.parseToJsonElement(trimmed).jsonObject
        val appField = root["app"]?.jsonPrimitive?.content

        if (appField == "NovaPipe" || appField == "LiveTube") {
            val backup = json.decodeFromString<NovaPipeFullBackup>(trimmed)
            val subEntities = backup.subscriptions.map {
                SubscriptionEntity(
                    channelId = it.channelId,
                    name = it.name,
                    avatarUrl = it.avatarUrl,
                    subscriberCountText = it.subscriberCountText,
                    subscribedAt = if (it.subscribedAt > 0L) it.subscribedAt else System.currentTimeMillis()
                )
            }
            if (subEntities.isNotEmpty()) {
                db.subscriptionDao().insertSubscriptions(subEntities)
            }

            var playlistCount = 0
            backup.playlists.forEach { pl ->
                val plId = if (pl.isDefaultWatchLater) {
                    ensureWatchLaterExists()
                } else {
                    db.playlistDao().insertPlaylist(PlaylistEntity(name = pl.name))
                }
                playlistCount++
                pl.items.forEach { item ->
                    db.playlistDao().insertPlaylistItem(
                        PlaylistItemEntity(
                            playlistId = plId,
                            videoId = item.videoId,
                            title = item.title,
                            channelName = item.channelName,
                            channelId = item.channelId,
                            thumbnailUrl = item.thumbnailUrl,
                            durationSeconds = item.durationSeconds,
                            addedAt = if (item.addedAt > 0L) item.addedAt else System.currentTimeMillis()
                        )
                    )
                }
            }

            backup.history.forEach { h ->
                db.watchHistoryDao().upsertHistory(
                    WatchHistoryEntity(
                        videoId = h.videoId,
                        title = h.title,
                        channelName = h.channelName,
                        channelId = h.channelId,
                        thumbnailUrl = h.thumbnailUrl,
                        durationSeconds = h.durationSeconds,
                        positionMs = h.positionMs,
                        watchedAt = if (h.watchedAt > 0L) h.watchedAt else System.currentTimeMillis()
                    )
                )
            }

            backup.settings?.let { s ->
                preferences.restoreFromBackup(
                    resolutionName = s.defaultResolution,
                    formatName = s.preferredFormat,
                    sponsorEnabled = s.sponsorBlockEnabled,
                    sponsorCategories = s.sponsorBlockCategories.toSet(),
                    backgroundPlay = s.backgroundPlayEnabled,
                    preferIpv4 = s.preferIpv4,
                    apiInstanceUrl = s.apiInstanceUrl
                )
            }

            return@runCatching ImportSummary(
                subscriptionsImported = subEntities.size,
                playlistsImported = playlistCount,
                historyImported = backup.history.size,
                sourceFormat = "LiveTube Full Backup"
            )
        }

        // NewPipe / BravePipe subscriptions JSON format
        val subsArray: JsonArray = root["subscriptions"]?.jsonArray
            ?: error("Unrecognized JSON backup format.")
        val imported = mutableListOf<SubscriptionEntity>()
        for (elem in subsArray) {
            val obj: JsonObject = elem.jsonObject
            val serviceId = obj["service_id"]?.jsonPrimitive?.content?.toIntOrNull() ?: 0
            if (serviceId != 0) continue
            val url = obj["url"]?.jsonPrimitive?.content ?: continue
            val name = obj["name"]?.jsonPrimitive?.content ?: "YouTube Channel"
            val channelId = extractChannelIdFromUrl(url) ?: continue
            imported.add(SubscriptionEntity(channelId = channelId, name = name))
        }
        require(imported.isNotEmpty()) { "No YouTube subscriptions found in JSON." }
        db.subscriptionDao().insertSubscriptions(imported)
        ImportSummary(
            subscriptionsImported = imported.size,
            playlistsImported = 0,
            historyImported = 0,
            sourceFormat = "NewPipe / BravePipe JSON"
        )
    }

    private fun parseTakeoutCsv(csv: String): List<SubscriptionEntity> {
        val result = mutableListOf<SubscriptionEntity>()
        csv.lineSequence().drop(1).forEach { line ->
            val parts = line.split(',')
            if (parts.size >= 3) {
                val id = parts[0].trim().trim('"')
                val title = parts.drop(2).joinToString(",").trim().trim('"')
                if (id.startsWith("UC") && id.length >= 20) {
                    result.add(SubscriptionEntity(channelId = id, name = title.ifEmpty { id }))
                }
            }
        }
        return result
    }

    private fun extractChannelIdFromUrl(url: String): String? {
        val regex = Regex("""youtube\.com/channel/(UC[a-zA-Z0-9_-]{18,})""")
        return regex.find(url)?.groupValues?.getOrNull(1)
    }
}
