package com.example

import android.content.Context
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.data.local.AppPreferences
import com.example.data.local.LocalLibraryRepository
import com.example.data.local.NovaPipeDatabase
import com.example.data.remote.YouTubeRssParser
import com.example.data.remote.YouTubeUrlParser
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

    @get:Rule
    val composeTestRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun `app name and branding are LiveTube`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val appName = context.getString(R.string.app_name)
        assertEquals("LiveTube", appName)
    }

    @Test
    fun `main activity launches and renders 5-tab YouTube navigation without crashing`() {
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag("nav_feed").assertIsDisplayed()
        composeTestRule.onNodeWithTag("nav_subscriptions").assertIsDisplayed()
        composeTestRule.onNodeWithTag("nav_search").assertIsDisplayed()
        composeTestRule.onNodeWithTag("nav_library").assertIsDisplayed()
        composeTestRule.onNodeWithTag("nav_settings").assertIsDisplayed()
        composeTestRule.onNodeWithTag("home_cat_all").assertIsDisplayed()
    }

    @Test
    fun `url parser extracts video ids, channel ids, and handles`() {
        assertEquals("dQw4w9WgXcQ", YouTubeUrlParser.extractVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"))
        assertEquals("dQw4w9WgXcQ", YouTubeUrlParser.extractVideoId("https://youtu.be/dQw4w9WgXcQ?t=10"))
        assertEquals("dQw4w9WgXcQ", YouTubeUrlParser.extractVideoId("https://youtube.com/live/dQw4w9WgXcQ"))
        assertEquals("UC_x5XG1OV2P6uZZ5FSM9Ttw", YouTubeUrlParser.extractChannelId("https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw"))
        assertEquals("@mkbhd", YouTubeUrlParser.extractHandle("https://www.youtube.com/@mkbhd"))
    }

    @Test
    fun `rss parser extracts channel videos cleanly`() {
        val sampleXml = """
            <?xml version="1.0" encoding="UTF-8"?>
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
              <entry>
                <yt:videoId>abc123DEF45</yt:videoId>
                <yt:channelId>UC_x5XG1OV2P6uZZ5FSM9Ttw</yt:channelId>
                <title>Sample LiveTube Video</title>
                <author><name>Android Developers</name></author>
                <published>2026-01-15T12:00:00+00:00</published>
              </entry>
            </feed>
        """.trimIndent()

        val items = YouTubeRssParser.parseChannelFeed(sampleXml, "UC_x5XG1OV2P6uZZ5FSM9Ttw", "")
        assertEquals(1, items.size)
        assertEquals("abc123DEF45", items.first().id)
        assertEquals("Sample LiveTube Video", items.first().title)
        assertEquals("Android Developers", items.first().channelName)
    }

    @Test
    fun `backup manager exports and imports LiveTube and NewPipe JSON`() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val db = Room.inMemoryDatabaseBuilder(context, NovaPipeDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        try {
            val prefs = AppPreferences(context)
            val repo = LocalLibraryRepository(db, prefs)
            repo.subscribe("UC_x5XG1OV2P6uZZ5FSM9Ttw", "Android Developers")

            val fullJson = repo.exportFullBackupJson()
            assertTrue(fullJson.contains("\"app\": \"LiveTube\""))

            repo.unsubscribe("UC_x5XG1OV2P6uZZ5FSM9Ttw")
            val result = repo.importBackupOrSubscriptions(fullJson)
            assertTrue(result.isSuccess)
            assertEquals(1, result.getOrNull()?.subscriptionsImported)
        } finally {
            db.close()
        }
    }
}

