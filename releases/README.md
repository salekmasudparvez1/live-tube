# LiveTube APK Releases

This folder stores versioned APK builds of **LiveTube** alongside release metadata and SHA-256 checksums.

## Current Release

| Field | Value |
| --- | --- |
| **Version** | `v1.0` (versionCode `1`) |
| **APK File** | [`releases/v1.0/LiveTube-v1.0.apk`](./v1.0/LiveTube-v1.0.apk) |
| **Size** | ~26 MB |
| **Min Android** | Android 7.0 (API 24) |
| **Target SDK** | Android API 37 |
| **Package ID** | `com.aistudio.novapipe.mrxqzp` |
| **SHA-256** | `e0430fae3d9124bd85471969be3a9868a16813caa5463a01a50165e974eba2e8` |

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
