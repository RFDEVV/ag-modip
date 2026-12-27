# Antigravity Android Build (minSdk 30 / Android 11)

## Struktur
- `app/` — proyek Android (Kotlin + Gradle)
- `scan/security_scan.py` — statik analisis keamanan
- `.github/workflows/build-scan.yml` — CI di GitHub Actions (cloud, bukan PC lokal)

## Apa yang dilakukan workflow GitHub Actions
1. Checkout repositori
2. Setup JDK 17 + Android SDK
3. Build APK debug dan release
4. Tanda tangan release APK (jika `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` diset di GitHub Secrets)
5. Scan keamanan statis pada APK (string mencurigakan, izin berbahaya, cleartext traffic, allowBackup)
6. Upload APK dan laporan keamanan sebagai artifact

## Syarat build tidak error
- `minSdk = 30` (Android 11) — sudah ditetapkan
- `targetSdk = 34`
- Network security: cleartext traffic dimatikan, hanya domain Google diizinkan
- `allowBackup = false`

## Syarat instalasi tidak error
- APK harus ditandatangani dengan kunci yang konsisten. Jika APK lama dengan tanda tangan berbeda sudah terinstal, **hapus dulu** sebelum memasang APK baru.
- Untuk release yang ditandatangani, tambahkan 3 secret di GitHub (Settings → Secrets and variables → Actions):
  - `KEYSTORE_PASSWORD`
  - `KEY_ALIAS`
  - `KEY_PASSWORD`

## Catatan
Source code asli Antigravity (Google) tidak tersedia di sini — ini adalah proyek baru dengan `minSdk 30` yang dibangun dari nol berdasarkan analisis APK asli. Jika Anda memiliki source code asli, ganti isi `app/` dengan source tersebut dan workflow akan tetap bekerja.
