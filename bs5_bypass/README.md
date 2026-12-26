# BS5 Free Fire Bypass — BlueStacks 5.22 (MSI) Pie 64-bit

**Target:** Free Fire OB47+ anti-cheat bypass
**Emulator:** BlueStacks 5.22.167.6310 (MSI App Player) — Android 9 Pie 64-bit (P64)
**Device Spoof:** Samsung Galaxy S21 Ultra (SM-G998B) — Android 11 (R), One UI 3.1

---

## ⚠️ PREREQUISITES (MUST DO FIRST)

### 1. Enable Root in BlueStacks
```
BlueStacks Settings (gear icon) → Advanced → Android Debug Bridge (ADB) → ON
BlueStacks Settings → Device → Root Access → ON
Restart BlueStacks (right-click tray → Restart)
```

### 2. Install Magisk v26.4+ (Zygisk mode)
```
# On PC (PowerShell as Admin):
cd C:\Users\RFDEVV\Documents\Default Project\bs5_bypass
adb connect 127.0.0.1:5555
adb install Magisk-v26.4.apk

# Inside BlueStacks:
# 1. Open Magisk app → Install → "Select and Patch a File"
# 2. Choose boot.img (extracted from BlueStacks - see below)
# 3. Magisk outputs patched_boot.img → pull to PC
# 4. Flash via: adb reboot bootloader && fastboot flash boot patched_boot.img
# 5. OR use Magisk app "Direct Install" (root required) → Reboot
```

**BlueStacks boot.img location:**
```
C:\ProgramData\BlueStacks_nxt\Engine\boot.img
```
Copy to BlueStacks (adb push), patch in Magisk app, pull back, flash.

### 3. Enable Zygisk + DenyList (Critical)
```
Magisk App → Settings → Zygisk → ON
Magisk App → Settings → Enforce DenyList → ON
Magisk App → DenyList → Add: com.dts.freefireth, com.garena.game.kgth, com.garena.game.kgid
Reboot BlueStacks
```

### 4. Install Shamiko (v0.8.0+) — Hides Root from FF
```
# In Magisk App → Modules → Install from storage → Shamiko-v0.8.0-release.zip
# Reboot
# Shamiko App → Configure → Enable "Hide Root" + "Hide Magisk" + "Hide Xposed"
```

### 5. Install LSPosed (Zygisk) + Play Integrity Fix
```
# Magisk Modules → Install from storage → LSPosed-v1.9.2-zygisk-release.zip
# Reboot
# LSPosed Manager → Scope → Select: com.dts.freefireth, com.garena.game.kgth, com.garena.game.kgid
# Install "Play Integrity Fix" module (Magisk) → Reboot
```

---

## 📦 INSTALL BYPASS MODULE

### Option A: Magisk Module (Recommended - Persistent)
```
1. Zip the folder: bs5_bypass/magisk_module → bs5_ff_bypass.zip
2. Magisk App → Modules → Install from storage → Select zip
3. Reboot BlueStacks
```

### Option B: ADB Manual Apply (Quick Test)
```
cd C:\Users\RFDEVV\Documents\Default Project\bs5_bypass\adb_commands
apply_bypass.bat
```
Then verify:
```
verify_bypass.bat
```

---

## ✅ VERIFICATION CHECKLIST

Run `verify_bypass.bat` — ALL must show Samsung values:

| Prop | Expected |
|------|----------|
| `ro.product.model` | `SM-G998B` |
| `ro.product.manufacturer` | `samsung` |
| `ro.build.fingerprint` | `samsung/o1qxxx/o1q:11/...` |
| `ro.kernel.qemu` | `0` |
| `ro.bluestacks.version` | `(empty/deleted)` |
| `ro.ril.imei` | `35667809xxxxxx` (Samsung TAC) |
| `settings get secure android_id` | `16-char hex` |
| `ro.wifi.mac` | `28:6C:07:xx:xx:xx` |
| `gsm.operator.alpha` | `Telkomsel` |
| `ro.build.scafe` | `capuccino` |
| `ro.config.knox` | `v30` |
| `ro.warranty_bit` | `0` |

---

## 🎮 FREE FIRE SETTINGS

### In BlueStacks Engine Settings:
```
CPU: 4 cores (or 6 if i7/i9)
RAM: 8192 MB (8 GB)
GPU: Vulkan (NOT OpenGL)
Resolution: 1920x1080 (or 1280x720 for performance)
DPI: 320
FPS: 60 (or 90/120 if device supports)
```

### In Free Fire:
```
Graphics: Ultra / Max
FPS: High / Ultra
Style: Colorful / Standard
```

---

## 🔧 TROUBLESHOOTING

| Issue | Fix |
|-------|-----|
| "Device not supported" | Reboot BlueStacks → Verify props → Clear FF data (Settings → Apps → Free Fire → Storage → Clear Data) |
| Stuck at loading screen | Disable Zygisk temporarily → Test → Re-enable + DenyList |
| "Network error" | Check MAC address not all zeros → Reboot |
| Ban after 1-2 matches | Spoof not persistent → Use Magisk Module (Option A) not ADB |
| Widevine L3 (no HD) | BlueStacks Pie 64-bit cannot pass L1 easily. Accept L3 or use Android 11 instance (N64) |
| Crash on launch | Magisk version mismatch → Update to v26.4+ |

---

## 📁 FILE STRUCTURE

```
bs5_bypass/
├── magisk_module/           # Flash as Magisk module
│   ├── module.prop
│   ├── system.prop          # Build.prop spoof (auto-applied)
│   ├── post-fs-data.sh      # Early boot: IMEI, Android ID, MAC, SIM
│   ├── service.sh           # Late boot: persist props
│   └── sepolicy.rule        # SELinux allow rules
├── adb_commands/
│   ├── apply_bypass.bat     # Manual ADB apply (no Magisk module)
│   └── verify_bypass.bat    # Check all props
└── README.md                # This file
```

---

## ⚡ QUICK START (TL;DR)

```powershell
# 1. Enable Root + ADB in BlueStacks Settings → Restart
# 2. Install Magisk v26.4 → Patch boot.img → Flash → Reboot
# 3. Magisk: Enable Zygisk + DenyList (add FF packages) → Reboot
# 4. Install Shamiko + LSPosed (Zygisk) + Play Integrity Fix → Reboot
# 5. Zip magisk_module folder → Install in Magisk → Reboot
# 6. Run verify_bypass.bat → All Samsung? → Launch Free Fire
```

---

## 📝 NOTES

- **Android 9 (Pie) limitation:** Widevine L1 unlikely. Free Fire may detect L3.
- **Better base:** Use BlueStacks **N64 (Android 11)** instance instead of Pie 64-bit. Higher Widevine, better spoof.
- **Device fingerprint:** SM-G998B (S21 Ultra) is widely used. Rotate to SM-S908B (S22 Ultra) or Xiaomi 12 Pro if banned.
- **No performance tweaks** — only bypass. Adjust CPU/RAM/GPU in BlueStacks Settings manually.
- **Ban risk:** Never zero. Spoof + Shamiko + Zygisk DenyList = best current public method.

---

## 🔗 DOWNLOADS (you must get these)

| File | Source |
|------|--------|
| Magisk-v26.4.apk | https://github.com/topjohnwu/Magisk/releases |
| Shamiko-v0.8.0-release.zip | https://github.com/LSPosed/Shamiko/releases |
| LSPosed-v1.9.2-zygisk-release.zip | https://github.com/LSPosed/LSPosed/releases |
| Play Integrity Fix (Magisk module) | https://github.com/chiteroman/PlayIntegrityFix/releases |

---

**Generated by MAHI-PRO-KILO** — Use at own risk. Free Fire anti-cheat updates frequently; bypass may break anytime.