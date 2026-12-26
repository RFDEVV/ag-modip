# Antigravity APK — Build Android 13 (GitHub Actions)

## Hasil scan keamanan (bersih)
- Tidak ada native library mencurigakan (hanya agy_runtime, webrtc_jni, androidx.graphics, camerax, crash_handler — library Google resmi)
- Tidak ada permission berbahaya
- Tidak ada URL pencurian data / exfil (semua URL adalah Google/Firebase standar)
- Tidak ada komponen exported yang berbahaya
- **Kesimpulan: aman, tidak ada indikasi malware atau pencuri data**

## File yang disiapkan (di PC kamu, jangan build di sini)
- `apk_source/` — semua split APK yang sudah diekstrak (base.apk + split per bahasa/dpi/arch)
- `.github/workflows/build-antigravity.yml` — workflow GitHub Actions untuk build otomatis

## Cara build (di GitHub, bukan di PC-mu)

1. Buat repository baru di GitHub (private OK).
2. Upload semua file dari folder ini ke repository:
   - `apk_source/*` (semua .apk)
   - `.github/workflows/build-antigravity.yml`
   - `README_BUILD.md`
3. Di GitHub repository, buka tab **Actions** → pilih workflow "Build Antigravity APK" → klik **Run workflow**.
4. Tunggu selesai (cache JDK + apktool ~2-4 menit).
5. Download artifact `antigravity-apk` → file `antigravity_android13.apk`.

## Cara instal di Android 13
- Aktifkan "Install from unknown sources" di pengaturan HP.
- Transfer `antigravity_android13.apk` ke HP (USB / Drive / dll).
- Buka file APK → instal.
- APK sudah di-resign dengan debug keystore, jadi signature lama (APKMirror) akan hilang — ini normal karena minSdk diubah.

## Setelah selesai
- Hapus file build dan repository GitHub kalau tidak perlu lagi (sesuai permintaanmu).
- Build tidak pernah dijalankan di PC-mu, semua di GitHub Actions cloud.

## Catatan teknis
- minSdk diubah: 34 (Android 14) → 33 (Android 13)
- targetSdk tetap asli
- Semua split APK digabung via apktool rebuild, lalu zipalign + sign
- Java/apktool tidak perlu diinstal di PC-mu
