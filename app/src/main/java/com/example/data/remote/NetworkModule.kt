package com.example.data.remote

import android.os.Build
import com.example.data.model.TlsDiagnostics
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.ConnectionSpec
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.TlsVersion
import org.conscrypt.Conscrypt
import java.net.Inet4Address
import java.net.InetAddress
import java.security.KeyStore
import java.security.Security
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class NetworkModule(
    private val preferIpv4Provider: () -> Boolean
) {
    val conscryptInstalled: Boolean
    val activeProviderName: String

    init {
        var installed = false
        var providerName = "AndroidOpenSSL (System)"
        try {
            val provider = Conscrypt.newProvider()
            val existing = Security.getProvider(provider.name)
            if (existing == null) {
                Security.insertProviderAt(provider, 1)
            }
            installed = true
            providerName = "${provider.name} (Bundled Modern TLS)"
        } catch (_: Throwable) {
            installed = false
        }
        conscryptInstalled = installed
        activeProviderName = providerName
    }

    private val ipv4AwareDns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            val all = Dns.SYSTEM.lookup(hostname)
            if (!preferIpv4Provider()) return all
            val ipv4 = all.filterIsInstance<Inet4Address>()
            return if (ipv4.isNotEmpty()) ipv4 + all.filterNot { it is Inet4Address } else all
        }
    }

    val httpClient: OkHttpClient by lazy {
        buildOkHttpClient(readTimeoutSeconds = 18L)
    }

    val downloadClient: OkHttpClient by lazy {
        buildOkHttpClient(readTimeoutSeconds = 60L)
    }

    private fun buildOkHttpClient(readTimeoutSeconds: Long): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .dns(ipv4AwareDns)
            .connectTimeout(14, TimeUnit.SECONDS)
            .readTimeout(readTimeoutSeconds, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .followRedirects(true)
            .addInterceptor { chain ->
                val req = chain.request().newBuilder()
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}; NovaPipe) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
                    )
                    .header("Accept-Language", "en-US,en;q=0.9")
                    .build()
                chain.proceed(req)
            }

        try {
            val trustFactory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
            trustFactory.init(null as KeyStore?)
            val trustManager = trustFactory.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
            if (trustManager != null) {
                val sslContext = if (conscryptInstalled) {
                    SSLContext.getInstance("TLS", "Conscrypt")
                } else {
                    SSLContext.getInstance("TLSv1.2")
                }
                sslContext.init(null, arrayOf(trustManager), null)
                builder.sslSocketFactory(sslContext.socketFactory, trustManager)
            }
            val modernSpec = ConnectionSpec.Builder(ConnectionSpec.MODERN_TLS)
                .tlsVersions(TlsVersion.TLS_1_3, TlsVersion.TLS_1_2)
                .build()
            builder.connectionSpecs(listOf(modernSpec, ConnectionSpec.COMPATIBLE_TLS))
        } catch (_: Throwable) {
            // Fall back to default OkHttp TLS configuration if Conscrypt SSLContext fails
        }

        return builder.build()
    }

    suspend fun fetchString(url: String): String = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(url).get().build()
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
        val protocols = try {
            val ctx = if (conscryptInstalled) {
                SSLContext.getInstance("TLS", "Conscrypt")
            } else {
                SSLContext.getInstance("TLS")
            }
            ctx.init(null, null, null)
            ctx.supportedSSLParameters.protocols.toList()
        } catch (_: Throwable) {
            listOf("TLSv1.2")
        }
        return TlsDiagnostics(
            conscryptInstalled = conscryptInstalled,
            activeProviderName = activeProviderName,
            supportedProtocols = protocols,
            androidVersionLabel = "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})"
        )
    }
}
