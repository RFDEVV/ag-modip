#!/system/bin/sh
# BS5 Free Fire Bypass - Late boot service
# Runs after boot complete

MODDIR=${0%/*}

# Wait for boot complete
while [ "$(getprop sys.boot_completed)" != "1" ]; do
    sleep 1
done

# Additional delay for services
sleep 5

# --- Ensure props persist after Zygote restart ---
resetprop -n ro.product.manufacturer samsung
resetprop -n ro.product.brand samsung
resetprop -n ro.product.model SM-G998B
resetprop -n ro.product.device o1q
resetprop -n ro.build.fingerprint "samsung/o1qxxx/o1q:11/RP1A.200720.012/G998BXXU5CUKB:user/release-keys"
resetprop -n ro.kernel.qemu 0
resetprop -n ro.kernel.android.qemud 0
resetprop -n qemu.hw.mainkeys 0

# --- Hide Magisk from app detection (Shamiko handles this, but backup) ---
# MagiskHide removed in v26+, use Shamiko + Zygisk

# --- Free Fire specific: spoof package installer ---
resetprop -n ro.boot.vendor.overlay.theme com.samsung.android.theme.OneUI

# --- Disable debugger detection ---
setprop ro.debuggable 0
setprop ro.secure 1
setprop ro.adb.secure 1

# --- Network spoofing (Telkomsel Indonesia) ---
resetprop -n gsm.sim.operator.numeric 51010
resetprop -n gsm.sim.operator.iso-country id
resetprop -n gsm.sim.operator.alpha "Telkomsel"
resetprop -n gsm.operator.numeric 51010
resetprop -n gsm.operator.iso-country id
resetprop -n gsm.operator.alpha "Telkomsel"
resetprop -n gsm.operator.numeric 51010

log -t "BS5_FF_BYPASS" "Late boot service applied"

exit 0