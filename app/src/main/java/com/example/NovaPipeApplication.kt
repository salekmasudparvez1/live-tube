package com.example

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.disk.DiskCache
import coil.memory.MemoryCache
import com.example.data.auth.YouTubeAuthManager
import com.example.data.download.VideoDownloadManager
import com.example.data.local.AppPreferences
import com.example.data.local.LocalLibraryRepository
import com.example.data.local.NovaPipeDatabase
import com.example.data.remote.NetworkModule
import com.example.data.remote.PipedApiClient
import com.example.data.remote.SponsorBlockClient
import com.example.data.remote.YouTubeHtmlFallback
import com.example.data.remote.YouTubeInnerTubeClient
import com.example.data.remote.YouTubeRepository
import com.example.player.PlayerController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch

class AppContainer(private val application: Application) {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val preferences = AppPreferences(application)
    val authManager = YouTubeAuthManager(preferences)

    @Volatile
    private var preferIpv4Flag = true

    @Volatile
    var backgroundPlayEnabledFlag: Boolean = true
        private set

    val networkModule = NetworkModule(
        context = application,
        preferIpv4Provider = { preferIpv4Flag }
    )

    val database: NovaPipeDatabase by lazy { NovaPipeDatabase.build(application) }
    val libraryRepository: LocalLibraryRepository by lazy { LocalLibraryRepository(database, preferences) }

    private val innerTubeClient by lazy { YouTubeInnerTubeClient(networkModule, authManager) }
    private val pipedClient by lazy { PipedApiClient(networkModule) }
    private val htmlFallback by lazy { YouTubeHtmlFallback(networkModule) }
    private val sponsorBlockClient by lazy { SponsorBlockClient(networkModule) }

    val youtubeRepository: YouTubeRepository by lazy {
        YouTubeRepository(
            networkModule = networkModule,
            innerTubeClient = innerTubeClient,
            pipedClient = pipedClient,
            htmlFallback = htmlFallback,
            sponsorBlockClient = sponsorBlockClient,
            preferences = preferences
        )
    }

    val downloadManager: VideoDownloadManager by lazy {
        VideoDownloadManager(
            context = application,
            networkModule = networkModule,
            libraryRepository = libraryRepository
        )
    }

    val playerController: PlayerController by lazy {
        PlayerController(
            context = application,
            youtubeRepository = youtubeRepository,
            libraryRepository = libraryRepository,
            preferences = preferences
        )
    }

    init {
        preferences.settingsFlow
            .onEach { settings ->
                preferIpv4Flag = settings.preferIpv4
                backgroundPlayEnabledFlag = settings.backgroundPlayEnabled
            }
            .launchIn(appScope)

        appScope.launch {
            runCatching { libraryRepository.ensureWatchLaterExists() }
            runCatching { authManager.loadSavedProfile() }
        }
    }
}

class NovaPipeApplication : Application(), ImageLoaderFactory {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }

    override fun newImageLoader(): ImageLoader {
        return ImageLoader.Builder(this)
            .okHttpClient { container.networkModule.httpClient }
            .memoryCache {
                MemoryCache.Builder(this)
                    .maxSizePercent(0.22)
                    .build()
            }
            .diskCache {
                DiskCache.Builder()
                    .directory(cacheDir.resolve("livetube_image_cache"))
                    .maxSizeBytes(48L * 1024L * 1024L)
                    .build()
            }
            .crossfade(150)
            .build()
    }
}
