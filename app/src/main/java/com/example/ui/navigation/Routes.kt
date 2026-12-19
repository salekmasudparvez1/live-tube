package com.example.ui.navigation

import kotlinx.serialization.Serializable

@Serializable
data object FeedRoute

@Serializable
data object SubscriptionsRoute

@Serializable
data object SearchRoute

@Serializable
data object LibraryRoute

@Serializable
data object SettingsRoute

@Serializable
data class ChannelRoute(
    val channelId: String,
    val channelName: String = "",
    val channelAvatarUrl: String = ""
)

@Serializable
data object AuthRoute
