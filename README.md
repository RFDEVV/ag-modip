# Antigravity APKM → APK Converter (Android 11 / API 30+)

Konversi otomatis `antigravity_original.apkm` menjadi satu file `.apk` mandiri untuk **arm64-v8a** dengan **minSdkVersion diturunkan dari 34 (Android 14) ke 30 (Android 11)**, dipindai keamanannya, ditandatangani (APK Signature Scheme v1/v2/v3), dan dirilis otomatis lewat GitHub Actions.

## Pipeline GitHub Actions (`.github/workflows/build-scan.yml`)
1. Ekstrak seluruh split APK dari `antigravity_original.apkm` (`base.apk`, `split_config.arm64_v8a.apk`, bahasa, DPI)
2. Gabungkan menjadi satu APK dengan `REAndroid/APKEditor` (menghapus metadata `splits.required` agar tidak gagal `INSTALL_FAILED_MISSING_SPLIT`)
3. Patch `minSdkVersion` dari `34` ke `30` via `scripts/patch_apkm.py` dan pastikan `resources.arsc` & `.so` tersimpan uncompressed
4. Jalankan `zipalign -p 4` lalu tanda tangan dengan `apksigner` (v1 + v2 + v3 — wajib untuk Android 11+)
5. Verifikasi hasil dengan `zipalign -c`, `apksigner verify`, dan `aapt2 dump badging` (`sdkVersion:'30'`)
6. Jalankan `scan/security_scan.py` (cek malware/C2/izin berbahaya/host eksternal/syarat instalasi Android 11)
7. Upload hasil APK + laporan keamanan langsung ke **GitHub Releases**

## Catatan Instalasi & Kompatibilitas
- Jika versi resmi dari Google Play Store sudah terpasang, **uninstall dulu** sebelum menginstal APK hasil rilis ini (karena tanda tangan kuncinya berbeda).
- Untuk tanda tangan yang konsisten antar rilis, tambahkan secrets di GitHub: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
- Semua library native (`.so`) menargetkan Android API 24 dan DEX menggunakan format `039`/`035` (kompatibel Android 11). Namun karena aplikasi asli dikompilasi untuk `minSdk 34`, fitur yang memanggil API khusus Android 12–14 tanpa pengecekan `SDK_INT` tetap berpotensi force-close saat fitur tersebut dibuka di Android 11.
