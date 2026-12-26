# Android 11 (Rvc64) — Root + Bypass FF

## Status sekarang
- Instance: `Rvc64` / "MSI App Player 1", Android 11 (SDK 30), profil Samsung `SM-S908E` (`b0q`, `samsung/b0qxxx/b0q:11/...`) sudah nempel di image.
- ABI: `x86,x64,arm,arm64` (4 kotak, jangan diubah).
- `bst.feature.rooting="1"`, `bst.instance.Rvc64.enable_root_access="1"` sudah ditulis di `bluestacks.conf`.
- `android_id` + `android_google_ad_id` sudah di-random.
- `/dev/qemu_pipe`, `/dev/socket/qemud`, `/dev/goldfish_pipe`: tidak ada (bagus).
- `com.dts.freefireth` sudah terpasang.

## Yang masih blocker
`su` belum ada di guest. Root BlueStacks cuma aktif kalikali di-toggle lewat GUI Settings (proses BstkSVC jalan elevated, shell kita non-admin). Setelah di-toggle + Restart, `Root.vhd` ke-mount dan `su` muncul.

## Langkah manual (1 kali, ~30 detik)
1. Buka **MSI App Player 1** (Android 11).
2. Klik ikon **Settings** (kanan atas) → tab **Device**.
3. **Root access**: pilih **Turn on** → klik **Restart** / **Save & restart**.
4. Tunggu sampai instance hidup kembali.

Setelah itu kabari, lanjut otomatis:
- cek `su -c id`
- install `Magisk-v25.2.apk`, aktifkan Zygisk + DenyList
- flash `Shamiko-release.zip`, `bs5_ff_bypass.zip`
- DenyList: `com.dts.freefireth`
- matikan `ro.debuggable=1` → `0`, `ro.secure=0` → `1`, ganti operator T-Mobile US → Telkomsel `51010`, `gsm.version.baseband` dari `1.0.0.0`, matikan `init.svc.bstsvcmgrtest`
- verifikasi semua prop, baru login FF pakai akun alt

## Catatan
Tidak ada jaminan 100% anti-ban. Tes pakai akun alt dulu, tanpa cheat.
