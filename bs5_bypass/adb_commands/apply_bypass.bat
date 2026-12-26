@echo off
:: ============================================
:: BS5 Free Fire Bypass - ADB Manual Apply
:: Run as Administrator
:: BlueStacks 5.22 (MSI) Pie 64-bit
:: ============================================

set ADB="%ProgramFiles%\BlueStacks_nxt\HD-Adb.exe"
if not exist %ADB% set ADB=adb

echo [+] Connecting to BlueStacks ADB...
%ADB% kill-server
%ADB% start-server
timeout /t 2 >nul
%ADB% connect 127.0.0.1:5555
timeout /t 3 >nul

echo [+] Checking root access...
%ADB% shell su -c "id"
if %errorlevel% neq 0 (
    echo [-] Root NOT enabled! Enable in BlueStacks Settings > Device > Root Access
    pause
    exit /b 1
)

echo [+] Root OK. Applying build.prop spoof (requires Magisk resetprop)...
echo.

:: --- Core Identity (Samsung Galaxy S21 Ultra SM-G998B Android 11) ---
%ADB% shell su -c "resetprop ro.product.manufacturer samsung"
%ADB% shell su -c "resetprop ro.product.brand samsung"
%ADB% shell su -c "resetprop ro.product.model SM-G998B"
%ADB% shell su -c "resetprop ro.product.device o1q"
%ADB% shell su -c "resetprop ro.product.name o1qxxx"
%ADB% shell su -c "resetprop ro.build.product o1q"
%ADB% shell su -c "resetprop ro.build.description 'o1qxxx-user 11 RP1A.200720.012 G998BXXU5CUKB release-keys'"
%ADB% shell su -c "resetprop ro.build.fingerprint 'samsung/o1qxxx/o1q:11/RP1A.200720.012/G998BXXU5CUKB:user/release-keys'"
%ADB% shell su -c "resetprop ro.bootimage.build.fingerprint 'samsung/o1qxxx/o1q:11/RP1A.200720.012/G998BXXU5CUKB:user/release-keys'"
%ADB% shell su -c "resetprop ro.odm.build.fingerprint 'samsung/o1qxxx/o1q:11/RP1A.200720.012/G998BXXU5CUKB:user/release-keys'"
%ADB% shell su -c "resetprop ro.vendor.build.fingerprint 'samsung/o1qxxx/o1q:11/RP1A.200720.012/G998BXXU5CUKB:user/release-keys'"

:: --- Hardware Platform ---
%ADB% shell su -c "resetprop ro.hardware qcom"
%ADB% shell su -c "resetprop ro.board.platform lahaina"
%ADB% shell su -c "resetprop ro.product.board lahaina"
%ADB% shell su -c "resetprop ro.boot.hardware qcom"
%ADB% shell su -c "resetprop ro.chipname sm8350"
%ADB% shell su -c "resetprop ro.vendor.chipname sm8350"

:: --- CPU ABI ---
%ADB% shell su -c "resetprop ro.product.cpu.abi arm64-v8a"
%ADB% shell su -c "resetprop ro.product.cpu.abi2 armeabi-v7a"

:: --- Build Version ---
%ADB% shell su -c "resetprop ro.build.version.sdk 30"
%ADB% shell su -c "resetprop ro.build.version.release 11"
%ADB% shell su -c "resetprop ro.build.version.incremental G998BXXU5CUKB"
%ADB% shell su -c "resetprop ro.build.version.security_patch 2021-11-01"
%ADB% shell su -c "resetprop ro.build.type user"
%ADB% shell su -c "resetprop ro.build.tags release-keys"
%ADB% shell su -c "resetprop ro.build.flavor o1qxxx-user"
%ADB% shell su -c "resetprop ro.build.id RP1A.200720.012"

:: --- Hide Emulator Traces ---
%ADB% shell su -c "resetprop ro.kernel.qemu 0"
%ADB% shell su -c "resetprop ro.kernel.android.qemud 0"
%ADB% shell su -c "resetprop qemu.hw.mainkeys 0"
%ADB% shell su -c "resetprop ro.qemu.gles 0"

:: --- Samsung Specific ---
%ADB% shell su -c "resetprop ro.build.scafe capuccino"
%ADB% shell su -c "resetprop ro.build.scafe.version 2021A"
%ADB% shell su -c "resetprop ro.config.knox v30"
%ADB% shell su -c "resetprop ro.knox.region GLB"
%ADB% shell su -c "resetprop ro.warranty_bit 0"
%ADB% shell su -c "resetprop ro.boot.warranty_bit 0"
%ADB% shell su -c "resetprop vendor.boot.warranty_bit 0"
%ADB% shell su -c "resetprop ro.com.google.clientidbase android-samsung"
%ADB% shell su -c "resetprop ro.com.google.clientidbase.ms android-samsung"
%ADB% shell su -c "resetprop ro.com.google.clientidbase.am android-samsung"
%ADB% shell su -c "resetprop ro.com.google.clientidbase.gmm android-samsung"

:: --- Network (Telkomsel Indonesia) ---
%ADB% shell su -c "resetprop gsm.sim.operator.numeric 51010"
%ADB% shell su -c "resetprop gsm.sim.operator.iso-country id"
%ADB% shell su -c "resetprop gsm.sim.operator.alpha 'Telkomsel'"
%ADB% shell su -c "resetprop gsm.operator.numeric 51010"
%ADB% shell su -c "resetprop gsm.operator.iso-country id"
%ADB% shell su -c "resetprop gsm.operator.alpha 'Telkomsel'"
%ADB% shell su -c "resetprop ro.telephony.default_network 22,22"
%ADB% shell su -c "resetprop persist.radio.multisim.config dsds"

:: --- DRM / Widevine ---
%ADB% shell su -c "resetprop drm.service.enabled true"
%ADB% shell su -c "resetprop ro.vendor.widevine.cdm.supported 1"
%ADB% shell su -c "resetprop media.drm.widevine.cdm.supported 1"

:: --- Remove BlueStacks Props ---
%ADB% shell su -c "resetprop --delete ro.bluestacks.version"
%ADB% shell su -c "resetprop --delete ro.bluestacks.build"
%ADB% shell su -c "resetprop --delete ro.bluestacks.sku"
%ADB% shell su -c "resetprop --delete ro.bluestacks.hypervisor"
%ADB% shell su -c "resetprop --delete ro.boot.bluestacks"

echo.
echo [+] Build.prop spoof applied. Now generating hardware IDs...

:: --- Generate IMEI (Samsung TAC 35667809) ---
:: Using simple random for demo - use proper Luhn in production
set IMEI1=35667809%RANDOM%%RANDOM%
set IMEI1=%IMEI1:~0,15%
%ADB% shell su -c "resetprop ro.ril.imei %IMEI1%"
%ADB% shell su -c "resetprop ro.ril.imei2 35667809%RANDOM%%RANDOM%"
%ADB% shell su -c "resetprop ril.imei %IMEI1%"
%ADB% shell su -c "resetprop persist.radio.imei %IMEI1%"

:: --- Android ID ---
set ANDROID_ID=%RANDOM%%RANDOM%%RANDOM%%RANDOM%
set ANDROID_ID=%ANDROID_ID:~0,16%
%ADB% shell su -c "settings put secure android_id %ANDROID_ID%"

:: --- MAC Address (Samsung OUI 28:6C:07) ---
set MAC=28:6C:07:%RANDOM:~0,2%:%RANDOM:~0,2%:%RANDOM:~0,2%
%ADB% shell su -c "resetprop ro.wifi.mac %MAC%"

echo.
echo [+] Hardware IDs applied.
echo [+] REBOOT BLUESTACKS NOW (right-click tray > Restart)
echo.
pause