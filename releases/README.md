# LiveTube APK Releases

This folder stores versioned APK builds of **LiveTube** alongside release metadata and SHA-256 checksums.

## Current Release

| Field | Value |
| --- | --- |
| **Version** | `v1.0` (versionCode `1`) |
| **APK Slot (Hosted by Project)** | `/downloads/LiveTube-v1.0.apk` (place compiled APK at `public/downloads/LiveTube-v1.0.apk`) |
| **Checksum File** | `/downloads/SHA256SUMS.txt` |
| **Metadata File** | `/downloads/version.json` |
| **Web App Install (PWA)** | Open the deployed LiveTube site and click **Install App** (Android, iOS & Desktop) |
| **Size** | ~27 MB |
| **Min Android** | Android 7.0 (API 24) |
| **Target SDK** | Android API 37 |
| **Package ID** | `com.aistudio.novapipe.mrxqzp` |
| **SHA-256** | `963590c154a0fdfbcf4e6d81f17bd34fc2c4e7b78a3df65115714368b1056fce` |

## Verify Checksum

On Linux / macOS:
```bash
sha256sum -c releases/v1.0/SHA256SUMS.txt
```

On Windows PowerShell:
```powershell
Get-FileHash .\releases\v1.0\LiveTube-v1.0.apk -Algorithm SHA256
```

## Notes

- The default Gradle debug APK output remains at `app/build/outputs/apk/debug/app-debug.apk`.
- When publishing a new version, update `versionCode` and `versionName` in `app/build.gradle.kts`, build the APK, and copy it into `releases/v<version>/LiveTube-v<version>.apk` with an updated `SHA256SUMS.txt` and `version.json`.
