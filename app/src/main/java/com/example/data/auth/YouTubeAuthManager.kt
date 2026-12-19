package com.example.data.auth

import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebStorage
import com.example.data.local.AppPreferences
import com.example.data.remote.NetworkModule
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.security.MessageDigest

data class YouTubeAccountProfile(
    val isSignedIn: Boolean = false,
    val displayName: String = "",
    val emailOrHandle: String = "",
    val avatarUrl: String = "",
    val lastVerifiedAtMs: Long = 0L
)

/**
 * Manages real Google/YouTube WebView session cookies securely inside Android's
 * app-private CookieManager. Raw passwords are never handled or stored by LiveTube,
 * and session cookies are strictly scoped to HTTPS requests sent to youtube.com.
 */
class YouTubeAuthManager(
    private val preferences: AppPreferences
) {
    private val json = Json { ignoreUnknownKeys = true }

    private val _profile = MutableStateFlow(YouTubeAccountProfile())
    val profile: StateFlow<YouTubeAccountProfile> = _profile.asStateFlow()

    companion object {
        const val GOOGLE_SIGN_IN_URL =
            "https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=https%3A%2F%2Fm.youtube.com%2F%3Fapp%3Dm&hl=en"
        const val YOUTUBE_ORIGIN = "https://www.youtube.com"
        private const val WEB_CLIENT_VERSION = "2.20250401.01.00"

        private val GOOGLE_CCTLDS =
            Regex("^accounts\\.google\\.[a-z]{2,3}(\\.[a-z]{2})?$")

        private val SESSION_COOKIE_KEYS = listOf(
            "LOGIN_INFO",
            "SAPISID",
            "__Secure-3PAPISID",
            "__Secure-1PAPISID",
            "SID"
        )

        private val SAPISID_COOKIE_KEYS = listOf(
            "SAPISID",
            "__Secure-3PAPISID",
            "__Secure-1PAPISID"
        )

        fun isSafeAuthUrl(rawUrl: String): Boolean {
            val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
            if (!uri.scheme.equals("https", ignoreCase = true)) return false
            val host = uri.host?.lowercase() ?: return false
            return isAllowedGoogleOrYouTubeHost(host)
        }

        fun isSafePlayerWebUrl(rawUrl: String): Boolean {
            val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
            if (!uri.scheme.equals("https", ignoreCase = true)) return false
            val host = uri.host?.lowercase() ?: return false
            return host == "youtube.com" ||
                host.endsWith(".youtube.com") ||
                host == "youtube-nocookie.com" ||
                host.endsWith(".youtube-nocookie.com") ||
                host == "googlevideo.com" ||
                host.endsWith(".googlevideo.com") ||
                host == "ytimg.com" ||
                host.endsWith(".ytimg.com") ||
                host == "ggpht.com" ||
                host.endsWith(".ggpht.com") ||
                host == "googleapis.com" ||
                host.endsWith(".googleapis.com") ||
                host == "gstatic.com" ||
                host.endsWith(".gstatic.com") ||
                host == "googleusercontent.com" ||
                host.endsWith(".googleusercontent.com")
        }

        fun isGoogleSignInUrl(rawUrl: String): Boolean {
            val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
            val host = uri.host?.lowercase().orEmpty()
            val path = uri.path?.lowercase().orEmpty()
            if (host == "accounts.google.com" || host == "accounts.youtube.com" || GOOGLE_CCTLDS.matches(host)) {
                return true
            }
            if ((host.endsWith("youtube.com") || host == "youtube.com") &&
                (path.contains("/signin") || path.contains("servicelogin"))
            ) {
                return true
            }
            return false
        }

        fun isYouTubeHomeAfterLogin(rawUrl: String): Boolean {
            val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
            if (!uri.scheme.equals("https", ignoreCase = true)) return false
            val host = uri.host?.lowercase().orEmpty()
            val path = uri.path?.lowercase().orEmpty()
            val isYtHost = host == "m.youtube.com" || host == "www.youtube.com" || host == "youtube.com"
            return isYtHost && !path.contains("/signin") && !path.contains("servicelogin")
        }

        private fun isAllowedGoogleOrYouTubeHost(host: String): Boolean {
            return host == "google.com" ||
                host.endsWith(".google.com") ||
                host == "youtube.com" ||
                host.endsWith(".youtube.com") ||
                host == "youtube-nocookie.com" ||
                host.endsWith(".youtube-nocookie.com") ||
                host == "gstatic.com" ||
                host.endsWith(".gstatic.com") ||
                host == "googleusercontent.com" ||
                host.endsWith(".googleusercontent.com") ||
                host == "googleapis.com" ||
                host.endsWith(".googleapis.com") ||
                host == "ggpht.com" ||
                host.endsWith(".ggpht.com") ||
                host == "ytimg.com" ||
                host.endsWith(".ytimg.com") ||
                GOOGLE_CCTLDS.matches(host)
        }
    }

    suspend fun loadSavedProfile() {
        val saved = runCatching { preferences.currentAccountProfile() }.getOrNull()
        val hasCookies = hasActiveYouTubeSession()
        if (hasCookies) {
            _profile.value = if (saved != null && saved.isSignedIn) {
                saved
            } else {
                YouTubeAccountProfile(
                    isSignedIn = true,
                    displayName = "YouTube Account",
                    lastVerifiedAtMs = System.currentTimeMillis()
                )
            }
        } else {
            _profile.value = YouTubeAccountProfile(isSignedIn = false)
            if (saved != null && saved.isSignedIn) {
                runCatching { preferences.clearAccountProfile() }
            }
        }
    }

    fun getYouTubeCookieHeader(): String? {
        return runCatching {
            val cm = CookieManager.getInstance()
            val www = cm.getCookie("https://www.youtube.com").orEmpty()
            val mob = cm.getCookie("https://m.youtube.com").orEmpty()
            val merged = mergeCookies(www, mob)
            merged.takeIf { it.isNotBlank() }
        }.getOrNull()
    }

    fun hasActiveYouTubeSession(): Boolean {
        val cookies = parseCookieMap(getYouTubeCookieHeader().orEmpty())
        val hasLoginInfo = !cookies["LOGIN_INFO"].isNullOrBlank()
        val hasSapisid = SAPISID_COOKIE_KEYS.any { !cookies[it].isNullOrBlank() }
        val hasSid = !cookies["SID"].isNullOrBlank() || !cookies["__Secure-3PSID"].isNullOrBlank()
        return hasLoginInfo || (hasSapisid && hasSid) || hasSapisid
    }

    /**
     * Builds Cookie + SAPISIDHASH Authorization headers strictly for youtube.com requests.
     * Falls back to consent cookie when signed out.
     */
    fun buildYouTubeAuthHeaders(origin: String = YOUTUBE_ORIGIN): Map<String, String> {
        val cookieHeader = getYouTubeCookieHeader()
        if (cookieHeader.isNullOrBlank() || !hasActiveYouTubeSession()) {
            return mapOf("Cookie" to NetworkModule.YOUTUBE_CONSENT_COOKIE)
        }
        val map = parseCookieMap(cookieHeader)
        val sapisid = SAPISID_COOKIE_KEYS.firstNotNullOfOrNull { map[it]?.takeIf(String::isNotBlank) }
        val headers = mutableMapOf(
            "Cookie" to cookieHeader,
            "X-Origin" to origin,
            "X-Goog-AuthUser" to "0"
        )
        if (sapisid != null) {
            headers["Authorization"] = computeSapisidHash(sapisid, origin)
        }
        return headers
    }

    suspend fun syncSessionFromCookies(networkModule: NetworkModule): Result<YouTubeAccountProfile> =
        withContext(Dispatchers.IO) {
            runCatching {
                runCatching { CookieManager.getInstance().flush() }
                if (!hasActiveYouTubeSession()) {
                    throw IllegalStateException("No active Google/YouTube session found yet. Please complete sign-in.")
                }

                // Attempt to fetch real account name, handle/email, and avatar via InnerTube account_menu
                val fetched = runCatching { fetchAccountMenuProfile(networkModule) }.getOrNull()
                val profile = YouTubeAccountProfile(
                    isSignedIn = true,
                    displayName = fetched?.displayName?.ifBlank { "YouTube Account" } ?: "YouTube Account",
                    emailOrHandle = fetched?.emailOrHandle.orEmpty(),
                    avatarUrl = fetched?.avatarUrl?.takeIf { it.startsWith("https://") }.orEmpty(),
                    lastVerifiedAtMs = System.currentTimeMillis()
                )
                preferences.saveAccountProfile(profile)
                _profile.value = profile
                profile
            }
        }

    suspend fun signOut() {
        withContext(Dispatchers.Main) {
            runCatching {
                val cm = CookieManager.getInstance()
                cm.removeAllCookies(null)
                cm.removeSessionCookies(null)
                cm.flush()
            }
            runCatching {
                WebStorage.getInstance().deleteAllData()
            }
        }
        runCatching { preferences.clearAccountProfile() }
        _profile.value = YouTubeAccountProfile(isSignedIn = false)
    }

    private suspend fun fetchAccountMenuProfile(networkModule: NetworkModule): YouTubeAccountProfile? {
        val body = buildJsonObject {
            putJsonObject("context") {
                putJsonObject("client") {
                    put("clientName", "WEB")
                    put("clientVersion", WEB_CLIENT_VERSION)
                    put("hl", "en")
                    put("gl", "US")
                }
            }
        }.toString()

        val headers = buildMap {
            put("User-Agent", NetworkModule.DESKTOP_USER_AGENT)
            put("Origin", YOUTUBE_ORIGIN)
            put("Referer", "$YOUTUBE_ORIGIN/")
            put("X-YouTube-Client-Name", "1")
            put("X-YouTube-Client-Version", WEB_CLIENT_VERSION)
            putAll(buildYouTubeAuthHeaders(YOUTUBE_ORIGIN))
        }

        val raw = networkModule.postJson(
            url = "https://www.youtube.com/youtubei/v1/account/account_menu?prettyPrint=false",
            jsonBody = body,
            headers = headers
        )
        val root = json.parseToJsonElement(raw).jsonObject
        val headerObj = findFirstObjectByKey(root, "activeAccountHeaderRenderer") ?: return null
        val displayName = extractText(headerObj["accountName"]).orEmpty()
        val emailOrHandle = extractText(headerObj["channelHandle"])
            ?: extractText(headerObj["email"])
            ?: ""
        val rawAvatar = headerObj["accountPhoto"]?.jsonObject
            ?.get("thumbnails")?.jsonArray
            ?.lastOrNull()?.jsonObject
            ?.get("url")?.strOrNull()
            .orEmpty()
        val avatarUrl = when {
            rawAvatar.startsWith("//") -> "https:$rawAvatar"
            rawAvatar.startsWith("https://") -> rawAvatar
            else -> ""
        }
        if (displayName.isBlank() && emailOrHandle.isBlank() && avatarUrl.isBlank()) return null
        return YouTubeAccountProfile(
            isSignedIn = true,
            displayName = displayName.ifBlank { "YouTube Account" },
            emailOrHandle = emailOrHandle,
            avatarUrl = avatarUrl,
            lastVerifiedAtMs = System.currentTimeMillis()
        )
    }

    private fun computeSapisidHash(sapisid: String, origin: String): String {
        val timestamp = System.currentTimeMillis() / 1000L
        val input = "$timestamp $sapisid $origin"
        val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        return "SAPISIDHASH ${timestamp}_$hex"
    }

    private fun mergeCookies(first: String, second: String): String {
        val map = LinkedHashMap<String, String>()
        listOf(first, second).forEach { header ->
            header.split(";").forEach { pair ->
                val idx = pair.indexOf('=')
                if (idx > 0) {
                    val k = pair.substring(0, idx).trim()
                    val v = pair.substring(idx + 1).trim()
                    if (k.isNotEmpty()) map[k] = v
                }
            }
        }
        return map.entries.joinToString("; ") { "${it.key}=${it.value}" }
    }

    private fun parseCookieMap(header: String): Map<String, String> {
        val map = HashMap<String, String>()
        header.split(";").forEach { pair ->
            val idx = pair.indexOf('=')
            if (idx > 0) {
                val k = pair.substring(0, idx).trim()
                val v = pair.substring(idx + 1).trim()
                if (k.isNotEmpty() && (SESSION_COOKIE_KEYS.contains(k) || k == "__Secure-3PSID")) {
                    map[k] = v
                }
            }
        }
        return map
    }

    private fun findFirstObjectByKey(element: JsonElement, key: String): JsonObject? {
        when (element) {
            is JsonObject -> {
                element[key]?.let { if (it is JsonObject) return it }
                for ((_, value) in element) {
                    val found = findFirstObjectByKey(value, key)
                    if (found != null) return found
                }
            }
            is JsonArray -> {
                for (item in element) {
                    val found = findFirstObjectByKey(item, key)
                    if (found != null) return found
                }
            }
            else -> Unit
        }
        return null
    }

    private fun extractText(el: JsonElement?): String? {
        val obj = el as? JsonObject ?: return el?.strOrNull()
        obj["simpleText"]?.strOrNull()?.let { if (it.isNotBlank()) return it }
        val runs = obj["runs"] as? JsonArray ?: return null
        val joined = runs.mapNotNull { (it as? JsonObject)?.get("text")?.strOrNull() }.joinToString("")
        return joined.takeIf { it.isNotBlank() }
    }

    private fun JsonElement.strOrNull(): String? = runCatching {
        val p = this.jsonPrimitive
        if (p.isString) p.content else p.content
    }.getOrNull()
}
