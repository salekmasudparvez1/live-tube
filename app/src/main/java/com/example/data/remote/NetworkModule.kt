package com.example.data.remote

import android.content.Context
import android.os.Build
import com.example.data.model.TlsDiagnostics
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Cache
import okhttp3.ConnectionPool
import okhttp3.ConnectionSpec
import okhttp3.Dns
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.TlsVersion
import java.io.File
import java.net.Inet4Address
import java.net.InetAddress
import java.net.Socket
import java.security.KeyStore
import java.security.Security
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class NetworkModule(
    private val context: Context,
    private val preferIpv4Provider: () -> Boolean
) {
    companion object {
        const val DESKTOP_USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        const val YOUTUBE_CONSENT_COOKIE =
            "CONSENT=YES+cb.20210328-17-p0.en+FX+417; SOCS=CAI"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }

    val systemTlsProviderName: String = runCatching {
        Security.getProviders().firstOrNull {
            it.name.contains("OpenSSL", ignoreCase = true) ||
                it.name.contains("Conscrypt", ignoreCase = true)
        }?.let { "${it.name} v${it.version}" } ?: "Default Android TLS"
    }.getOrDefault("Default Android TLS")

    private val ipv4AwareDns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            val all = Dns.SYSTEM.lookup(hostname)
            if (!preferIpv4Provider()) return all
            val ipv4 = all.filterIsInstance<Inet4Address>()
            return if (ipv4.isNotEmpty()) ipv4 + all.filterNot { it is Inet4Address } else all
        }
    }

    private val httpCache: Cache by lazy {
        Cache(File(context.cacheDir, "livetube_http_cache"), 24L * 1024L * 1024L)
    }

    private val sharedConnectionPool = ConnectionPool(10, 5, TimeUnit.MINUTES)

    val httpClient: OkHttpClient by lazy {
        buildOkHttpClient(connectTimeoutSec = 8L, readTimeoutSec = 14L, useCache = true)
    }

    val downloadClient: OkHttpClient by lazy {
        buildOkHttpClient(connectTimeoutSec = 12L, readTimeoutSec = 45L, useCache = false)
    }

    private fun buildOkHttpClient(
        connectTimeoutSec: Long,
        readTimeoutSec: Long,
        useCache: Boolean
    ): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .dns(ipv4AwareDns)
            .connectionPool(sharedConnectionPool)
            .connectTimeout(connectTimeoutSec, TimeUnit.SECONDS)
            .readTimeout(readTimeoutSec, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .followRedirects(true)
            .addInterceptor { chain ->
                val original = chain.request()
                val reqBuilder = original.newBuilder()
                if (original.header("User-Agent") == null) {
                    reqBuilder.header("User-Agent", DESKTOP_USER_AGENT)
                }
                if (original.header("Accept-Language") == null) {
                    reqBuilder.header("Accept-Language", "en-US,en;q=0.9")
                }
                chain.proceed(reqBuilder.build())
            }

        if (useCache) {
            builder.cache(httpCache)
        }

        runCatching {
            val trustFactory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
            trustFactory.init(null as KeyStore?)
            val trustManager = trustFactory.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
            if (trustManager != null) {
                val sslContext = SSLContext.getInstance("TLS")
                sslContext.init(null, arrayOf(trustManager), null)
                builder.sslSocketFactory(ModernTlsSocketFactory(sslContext.socketFactory), trustManager)
            }
            val modernSpec = ConnectionSpec.Builder(ConnectionSpec.MODERN_TLS)
                .tlsVersions(TlsVersion.TLS_1_3, TlsVersion.TLS_1_2)
                .build()
            builder.connectionSpecs(listOf(modernSpec, ConnectionSpec.COMPATIBLE_TLS))
        }

        return builder.build()
    }

    suspend fun fetchString(
        url: String,
        headers: Map<String, String> = emptyMap()
    ): String = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url(url).get()
        headers.forEach { (k, v) -> builder.header(k, v) }
        val request = builder.build()
        httpClient.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IllegalStateException("HTTP ${response.code} from ${request.url.host}")
            }
            response.body?.string() ?: throw IllegalStateException("Empty response body")
        }
    }

    suspend fun postJson(
        url: String,
        jsonBody: String,
        headers: Map<String, String> = emptyMap()
    ): String = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url(url)
            .post(jsonBody.toRequestBody(JSON_MEDIA_TYPE))
            .header("Content-Type", "application/json")
        headers.forEach { (k, v) -> builder.header(k, v) }
        val request = builder.build()
        httpClient.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IllegalStateException("HTTP ${response.code} from ${request.url.host}")
            }
            response.body?.string() ?: throw IllegalStateException("Empty response body")
        }
    }

    suspend fun probeUrlLatencyMs(url: String): Result<Long> = withContext(Dispatchers.IO) {
        runCatching {
            val start = System.currentTimeMillis()
            val request = Request.Builder().url(url).get().build()
            httpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    throw IllegalStateException("HTTP ${response.code}")
                }
                response.body?.close()
            }
            System.currentTimeMillis() - start
        }
    }

    fun getTlsDiagnostics(): TlsDiagnostics {
        val protocols = runCatching {
            val ctx = SSLContext.getInstance("TLS")
            ctx.init(null, null, null)
            ctx.supportedSSLParameters.protocols.filter {
                it.contains("TLSv1.2") || it.contains("TLSv1.3")
            }.ifEmpty { listOf("TLSv1.2") }
        }.getOrDefault(listOf("TLSv1.2"))

        return TlsDiagnostics(
            conscryptInstalled = systemTlsProviderName.contains("OpenSSL", true) ||
                systemTlsProviderName.contains("Conscrypt", true),
            activeProviderName = systemTlsProviderName,
            supportedProtocols = protocols,
            androidVersionLabel = "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})"
        )
    }

    private class ModernTlsSocketFactory(
        private val delegate: SSLSocketFactory
    ) : SSLSocketFactory() {
        override fun getDefaultCipherSuites(): Array<String> = delegate.defaultCipherSuites
        override fun getSupportedCipherSuites(): Array<String> = delegate.supportedCipherSuites

        override fun createSocket(s: Socket?, host: String?, port: Int, autoClose: Boolean): Socket =
            patch(delegate.createSocket(s, host, port, autoClose))

        override fun createSocket(host: String?, port: Int): Socket =
            patch(delegate.createSocket(host, port))

        override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket =
            patch(delegate.createSocket(host, port, localHost, localPort))

        override fun createSocket(host: InetAddress?, port: Int): Socket =
            patch(delegate.createSocket(host, port))

        override fun createSocket(address: InetAddress?, port: Int, localAddress: InetAddress?, localPort: Int): Socket =
            patch(delegate.createSocket(address, port, localAddress, localPort))

        private fun patch(socket: Socket): Socket {
            if (socket is SSLSocket) {
                val supported = socket.supportedProtocols.toSet()
                val preferred = listOf("TLSv1.3", "TLSv1.2").filter { it in supported }
                if (preferred.isNotEmpty()) {
                    socket.enabledProtocols = preferred.toTypedArray()
                }
            }
            return socket
        }
    }
}
