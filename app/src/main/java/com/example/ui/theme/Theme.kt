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

private val NovaDarkColorScheme = darkColorScheme(
    primary = NovaCrimson,
    onPrimary = Color.White,
    primaryContainer = NovaCrimsonContainer,
    onPrimaryContainer = NovaOnCrimsonContainer,
    secondary = NovaAmber,
    onSecondary = ObsidianBg,
    secondaryContainer = NovaAmberContainer,
    onSecondaryContainer = NovaOnAmberContainer,
    tertiary = NovaTeal,
    onTertiary = ObsidianBg,
    tertiaryContainer = NovaTealContainer,
    onTertiaryContainer = Color(0xFFBDF5EA),
    background = ObsidianBg,
    onBackground = ObsidianOnBg,
    surface = ObsidianSurface,
    onSurface = ObsidianOnBg,
    surfaceVariant = ObsidianSurfaceHigh,
    onSurfaceVariant = ObsidianOnSurfaceVar,
    surfaceContainerLowest = ObsidianBg,
    surfaceContainerLow = ObsidianSurface,
    surfaceContainer = ObsidianSurfaceHigh,
    surfaceContainerHigh = ObsidianSurfaceHighest,
    outline = ObsidianOutline,
    outlineVariant = Color(0xFF23293A),
    error = Color(0xFFFF6B6B),
    onError = Color(0xFF2D0406)
)

private val NovaLightColorScheme = lightColorScheme(
    primary = NovaCrimsonDark,
    onPrimary = Color.White,
    primaryContainer = StudioCrimsonLightContainer,
    onPrimaryContainer = StudioOnCrimsonLightContainer,
    secondary = Color(0xFFCC7A00),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFFFEDD2),
    onSecondaryContainer = Color(0xFF3E2200),
    tertiary = Color(0xFF008774),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFCBF7EE),
    onTertiaryContainer = Color(0xFF002A23),
    background = StudioLightBg,
    onBackground = StudioLightOnBg,
    surface = StudioLightSurface,
    onSurface = StudioLightOnBg,
    surfaceVariant = StudioLightSurfaceHigh,
    onSurfaceVariant = StudioLightOnSurfaceVar,
    surfaceContainerLowest = StudioLightSurface,
    surfaceContainerLow = StudioLightBg,
    surfaceContainer = StudioLightSurfaceHigh,
    surfaceContainerHigh = StudioLightSurfaceHighest,
    outline = StudioLightOutline,
    outlineVariant = Color(0xFFE0E5F0),
    error = Color(0xFFC62828),
    onError = Color.White
)

val NovaPipeShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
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
        isDark -> NovaDarkColorScheme
        else -> NovaLightColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = NovaPipeTypography,
        shapes = NovaPipeShapes,
        content = content
    )
}
