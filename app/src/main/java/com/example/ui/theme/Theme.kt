package com.example.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

enum class ThemeMode {
    DARK, LIGHT, SYSTEM
}

private val LiveTubeDarkColorScheme = darkColorScheme(
    primary = LiveTubeRed,
    onPrimary = Color.White,
    primaryContainer = LiveTubeRedContainer,
    onPrimaryContainer = LiveTubeOnRedContainer,
    secondary = LiveTubeAmber,
    onSecondary = YtDarkBg,
    secondaryContainer = LiveTubeAmberContainer,
    onSecondaryContainer = LiveTubeOnAmberContainer,
    tertiary = LiveTubeTeal,
    onTertiary = YtDarkBg,
    tertiaryContainer = LiveTubeTealContainer,
    onTertiaryContainer = Color(0xFFD1E9FF),
    background = YtDarkBg,
    onBackground = YtDarkOnBg,
    surface = YtDarkBg,
    onSurface = YtDarkOnBg,
    surfaceVariant = YtDarkSurfaceHigh,
    onSurfaceVariant = YtDarkOnSurfaceVar,
    surfaceContainerLowest = YtDarkBg,
    surfaceContainerLow = YtDarkSurface,
    surfaceContainer = YtDarkSurfaceHigh,
    surfaceContainerHigh = YtDarkSurfaceHighest,
    outline = YtDarkOutline,
    outlineVariant = Color(0xFF282828),
    error = Color(0xFFFF6B6B),
    onError = Color(0xFF2D0406)
)

private val LiveTubeLightColorScheme = lightColorScheme(
    primary = LiveTubeRedDark,
    onPrimary = Color.White,
    primaryContainer = YtLightRedContainer,
    onPrimaryContainer = YtLightOnRedContainer,
    secondary = Color(0xFFCC7A00),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFFFEDD2),
    onSecondaryContainer = Color(0xFF3E2200),
    tertiary = Color(0xFF065FD4),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFDCEBFF),
    onTertiaryContainer = Color(0xFF001C3B),
    background = YtLightBg,
    onBackground = YtLightOnBg,
    surface = YtLightSurface,
    onSurface = YtLightOnBg,
    surfaceVariant = YtLightSurfaceHigh,
    onSurfaceVariant = YtLightOnSurfaceVar,
    surfaceContainerLowest = YtLightSurface,
    surfaceContainerLow = YtLightSurfaceHigh,
    surfaceContainer = YtLightSurfaceHigh,
    surfaceContainerHigh = YtLightSurfaceHighest,
    outline = YtLightOutline,
    outlineVariant = Color(0xFFE8E8E8),
    error = Color(0xFFC62828),
    onError = Color.White
)

val NovaPipeShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

@Composable
fun NovaPipeTheme(
    themeMode: ThemeMode = ThemeMode.DARK,
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val isDark = when (themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }

    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (isDark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        isDark -> LiveTubeDarkColorScheme
        else -> LiveTubeLightColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = NovaPipeTypography,
        shapes = NovaPipeShapes,
        content = content
    )
}
