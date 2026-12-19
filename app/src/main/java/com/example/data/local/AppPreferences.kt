package com.example.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.data.auth.YouTubeAccountProfile
import com.example.data.model.PreferredFormat
import com.example.data.model.PreferredResolution
import com.example.data.model.SponsorCategory
import com.example.ui.theme.ThemeMode
import androidx.datastore.preferences.core.longPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "novapipe_settings")

data class UserSettings(
    val defaultResolution: PreferredResolution = PreferredResolution.RES_720P,
    val preferredFormat: PreferredFormat = PreferredFormat.MP4_H264,
    val sponsorBlockEnabled: Boolean = true,
    val sponsorBlockCategories: Set<String> = setOf(
        SponsorCategory.SPONSOR.apiKey,
        SponsorCategory.SELF_PROMO.apiKey,
        SponsorCategory.INTRO.apiKey,
        SponsorCategory.OUTRO.apiKey
    ),
    val backgroundPlayEnabled: Boolean = true,
    val preferIpv4: Boolean = true,
    val apiInstanceUrl: String = DEFAULT_PIPED_INSTANCES.first(),
    val themeMode: ThemeMode = ThemeMode.DARK,
    val autoPlayNext: Boolean = false
) {
    companion object {
        val DEFAULT_PIPED_INSTANCES = listOf(
            "https://pipedapi.kavin.rocks",
            "https://pipedapi.adminforge.de",
            "https://api.piped.private.coffee",
            "https://pipedapi.in.projectsegfau.lt"
        )
    }
}

class AppPreferences(private val context: Context) {
    private object Keys {
        val DEFAULT_RESOLUTION = stringPreferencesKey("default_resolution")
        val PREFERRED_FORMAT = stringPreferencesKey("preferred_format")
        val SPONSOR_BLOCK_ENABLED = booleanPreferencesKey("sponsor_block_enabled")
        val SPONSOR_BLOCK_CATEGORIES = stringSetPreferencesKey("sponsor_block_categories")
        val BACKGROUND_PLAY_ENABLED = booleanPreferencesKey("background_play_enabled")
        val PREFER_IPV4 = booleanPreferencesKey("prefer_ipv4")
        val API_INSTANCE_URL = stringPreferencesKey("api_instance_url")
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val AUTO_PLAY_NEXT = booleanPreferencesKey("auto_play_next")
        val ACCOUNT_SIGNED_IN = booleanPreferencesKey("yt_account_signed_in")
        val ACCOUNT_DISPLAY_NAME = stringPreferencesKey("yt_account_display_name")
        val ACCOUNT_EMAIL_HANDLE = stringPreferencesKey("yt_account_email_handle")
        val ACCOUNT_AVATAR_URL = stringPreferencesKey("yt_account_avatar_url")
        val ACCOUNT_VERIFIED_AT = longPreferencesKey("yt_account_verified_at")
    }

    val settingsFlow: Flow<UserSettings> = context.dataStore.data.map { prefs ->
        UserSettings(
            defaultResolution = prefs[Keys.DEFAULT_RESOLUTION]
                ?.let { runCatching { PreferredResolution.valueOf(it) }.getOrNull() }
                ?: PreferredResolution.RES_720P,
            preferredFormat = prefs[Keys.PREFERRED_FORMAT]
                ?.let { runCatching { PreferredFormat.valueOf(it) }.getOrNull() }
                ?: PreferredFormat.MP4_H264,
            sponsorBlockEnabled = prefs[Keys.SPONSOR_BLOCK_ENABLED] ?: true,
            sponsorBlockCategories = prefs[Keys.SPONSOR_BLOCK_CATEGORIES] ?: UserSettings().sponsorBlockCategories,
            backgroundPlayEnabled = prefs[Keys.BACKGROUND_PLAY_ENABLED] ?: true,
            preferIpv4 = prefs[Keys.PREFER_IPV4] ?: true,
            apiInstanceUrl = prefs[Keys.API_INSTANCE_URL]?.takeIf { it.isNotBlank() }
                ?: UserSettings.DEFAULT_PIPED_INSTANCES.first(),
            themeMode = prefs[Keys.THEME_MODE]
                ?.let { runCatching { ThemeMode.valueOf(it) }.getOrNull() }
                ?: ThemeMode.DARK,
            autoPlayNext = prefs[Keys.AUTO_PLAY_NEXT] ?: false
        )
    }

    suspend fun current(): UserSettings = settingsFlow.first()

    suspend fun setDefaultResolution(res: PreferredResolution) {
        context.dataStore.edit { it[Keys.DEFAULT_RESOLUTION] = res.name }
    }

    suspend fun setPreferredFormat(format: PreferredFormat) {
        context.dataStore.edit { it[Keys.PREFERRED_FORMAT] = format.name }
    }

    suspend fun setSponsorBlockEnabled(enabled: Boolean) {
        context.dataStore.edit { it[Keys.SPONSOR_BLOCK_ENABLED] = enabled }
    }

    suspend fun toggleSponsorCategory(categoryKey: String) {
        context.dataStore.edit { prefs ->
            val current = prefs[Keys.SPONSOR_BLOCK_CATEGORIES] ?: UserSettings().sponsorBlockCategories
            prefs[Keys.SPONSOR_BLOCK_CATEGORIES] = if (current.contains(categoryKey)) {
                current - categoryKey
            } else {
                current + categoryKey
            }
        }
    }

    suspend fun setBackgroundPlayEnabled(enabled: Boolean) {
        context.dataStore.edit { it[Keys.BACKGROUND_PLAY_ENABLED] = enabled }
    }

    suspend fun setPreferIpv4(enabled: Boolean) {
        context.dataStore.edit { it[Keys.PREFER_IPV4] = enabled }
    }

    suspend fun setApiInstanceUrl(url: String) {
        val cleaned = url.trim().trimEnd('/')
        if (cleaned.startsWith("https://")) {
            context.dataStore.edit { it[Keys.API_INSTANCE_URL] = cleaned }
        }
    }

    suspend fun setThemeMode(mode: ThemeMode) {
        context.dataStore.edit { it[Keys.THEME_MODE] = mode.name }
    }

    suspend fun setAutoPlayNext(enabled: Boolean) {
        context.dataStore.edit { it[Keys.AUTO_PLAY_NEXT] = enabled }
    }

    suspend fun restoreFromBackup(
        resolutionName: String?,
        formatName: String?,
        sponsorEnabled: Boolean?,
        sponsorCategories: Set<String>?,
        backgroundPlay: Boolean?,
        preferIpv4: Boolean?,
        apiInstanceUrl: String?
    ) {
        context.dataStore.edit { prefs ->
            resolutionName?.let { runCatching { PreferredResolution.valueOf(it) }.getOrNull() }
                ?.let { prefs[Keys.DEFAULT_RESOLUTION] = it.name }
            formatName?.let { runCatching { PreferredFormat.valueOf(it) }.getOrNull() }
                ?.let { prefs[Keys.PREFERRED_FORMAT] = it.name }
            sponsorEnabled?.let { prefs[Keys.SPONSOR_BLOCK_ENABLED] = it }
            sponsorCategories?.let { prefs[Keys.SPONSOR_BLOCK_CATEGORIES] = it }
            backgroundPlay?.let { prefs[Keys.BACKGROUND_PLAY_ENABLED] = it }
            preferIpv4?.let { prefs[Keys.PREFER_IPV4] = it }
            apiInstanceUrl?.takeIf { it.startsWith("https://") }
                ?.let { prefs[Keys.API_INSTANCE_URL] = it }
        }
    }

    suspend fun currentAccountProfile(): YouTubeAccountProfile {
        val prefs = context.dataStore.data.first()
        return YouTubeAccountProfile(
            isSignedIn = prefs[Keys.ACCOUNT_SIGNED_IN] ?: false,
            displayName = prefs[Keys.ACCOUNT_DISPLAY_NAME].orEmpty(),
            emailOrHandle = prefs[Keys.ACCOUNT_EMAIL_HANDLE].orEmpty(),
            avatarUrl = prefs[Keys.ACCOUNT_AVATAR_URL].orEmpty(),
            lastVerifiedAtMs = prefs[Keys.ACCOUNT_VERIFIED_AT] ?: 0L
        )
    }

    suspend fun saveAccountProfile(profile: YouTubeAccountProfile) {
        context.dataStore.edit { prefs ->
            prefs[Keys.ACCOUNT_SIGNED_IN] = profile.isSignedIn
            prefs[Keys.ACCOUNT_DISPLAY_NAME] = profile.displayName
            prefs[Keys.ACCOUNT_EMAIL_HANDLE] = profile.emailOrHandle
            prefs[Keys.ACCOUNT_AVATAR_URL] = profile.avatarUrl.takeIf { it.startsWith("https://") }.orEmpty()
            prefs[Keys.ACCOUNT_VERIFIED_AT] = profile.lastVerifiedAtMs
        }
    }

    suspend fun clearAccountProfile() {
        context.dataStore.edit { prefs ->
            prefs.remove(Keys.ACCOUNT_SIGNED_IN)
            prefs.remove(Keys.ACCOUNT_DISPLAY_NAME)
            prefs.remove(Keys.ACCOUNT_EMAIL_HANDLE)
            prefs.remove(Keys.ACCOUNT_AVATAR_URL)
            prefs.remove(Keys.ACCOUNT_VERIFIED_AT)
        }
    }
}
