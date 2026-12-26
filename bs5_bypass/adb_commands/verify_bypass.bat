@echo off
:: ============================================
:: BS5 Free Fire Bypass - Verification
:: Check if spoof is applied correctly
:: ============================================

set ADB="%ProgramFiles%\BlueStacks_nxt\HD-Adb.exe"
if not exist %ADB% set ADB=adb

echo [+] Verifying bypass props...
echo.

echo === CORE IDENTITY ===
%ADB% shell su -c "getprop ro.product.manufacturer"
%ADB% shell su -c "getprop ro.product.brand"
%ADB% shell su -c "getprop ro.product.model"
%ADB% shell su -c "getprop ro.product.device"
%ADB% shell su -c "getprop ro.build.fingerprint"

echo.
echo === HARDWARE ===
%ADB% shell su -c "getprop ro.hardware"
%ADB% shell su -c "getprop ro.board.platform"
%ADB% shell su -c "getprop ro.chipname"

echo.
echo === BUILD ===
%ADB% shell su -c "getprop ro.build.version.sdk"
%ADB% shell su -c "getprop ro.build.version.release"
%ADB% shell su -c "getprop ro.build.version.incremental"
%ADB% shell su -c "getprop ro.build.type"
%ADB% shell su -c "getprop ro.build.tags"

echo.
echo === EMULATOR TRACES (should be 0/empty) ===
%ADB% shell su -c "getprop ro.kernel.qemu"
%ADB% shell su -c "getprop ro.kernel.android.qemud"
%ADB% shell su -c "getprop qemu.hw.mainkeys"
%ADB% shell su -c "getprop ro.bluestacks.version"
%ADB% shell su -c "getprop ro.boot.bluestacks"

echo.
echo === HARDWARE IDs ===
%ADB% shell su -c "getprop ro.ril.imei"
%ADB% shell su -c "getprop ro.ril.imei2"
%ADB% shell su -c "settings get secure android_id"
%ADB% shell su -c "getprop ro.wifi.mac"

echo.
echo === NETWORK ===
%ADB% shell su -c "getprop gsm.sim.operator.numeric"
%ADB% shell su -c "getprop gsm.operator.alpha"

echo.
echo === SAMSUNG SPECIFIC ===
%ADB% shell su -c "getprop ro.build.scafe"
%ADB% shell su -c "getprop ro.config.knox"
%ADB% shell su -c "getprop ro.warranty_bit"

echo.
echo === WIDEVINE / DRM ===
%ADB% shell su -c "getprop drm.service.enabled"
%ADB% shell su -c "getprop ro.vendor.widevine.cdm.supported"

echo.
echo [+] Verification complete.
echo [+] All props should show Samsung values, NOT BlueStacks.
pause