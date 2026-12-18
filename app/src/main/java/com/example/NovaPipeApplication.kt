package com.example

import android.app.Application
import com.example.data.download.VideoDownloadManager
import com.example.data.local.AppPreferences
import com.example.data.local.LocalLibraryRepository
import com.example.data.local.NovaPipeDatabase
import com.example.data.remote.NetworkModule
import com.example.data.remote.PipedApiClient
import com.example.data.remote.SponsorBlockClient
import com.example.data.remote.YouTubeHtmlFallback
import com.example.data.remote.YouTubeRepository
import com.example.player.PlayerController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch

class AppContainer(application: Application) {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val preferences = AppPreferences(application)

    @Volatile
    private var preferIpv4Flag = true

    val networkModule = NetworkModule(preferIpv4Provider = { preferIpv4Flag })

    val database = NovaPipeDatabase.build(application)
    val libraryRepository = LocalLibraryRepository(database, preferences)

    private val pipedClient = PipedApiClient(networkModule)
    private val htmlFallback = YouTubeHtmlFallback(networkModule)
    private val sponsorBlockClient = SponsorBlockClient(networkModule)

    val youtubeRepository = YouTubeRepository(
        networkModule = networkModule,
        pipedClient = pipedClient,
        htmlFallback = htmlFallback,
        sponsorBlockClient = sponsorBlockClient,
        preferences = preferences
    )

    val downloadManager = VideoDownloadManager(
        context = application,
        networkModule = networkModule,
        libraryRepository = libraryRepository
    )

    val playerController = PlayerController(
        context = application,
        youtubeRepository = youtubeRepository,
        libraryRepository = libraryRepository,
        preferences = preferences
    )

    init {
        preferences.settingsFlow
            .onEach { settings -> preferIpv4Flag = settings.preferIpv4 }
            .launchIn(appScope)

        appScope.launch {
            libraryRepository.ensureWatchLaterExists()
        }
    }
}

class NovaPipeApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
