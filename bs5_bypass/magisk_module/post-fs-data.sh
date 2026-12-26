#!/system/bin/sh
# BS5 Free Fire Bypass - Runtime spoofing
# Runs at post-fs-data (early boot)

MODDIR=${0%/*}

# Wait for boot complete
while [ "$(getprop sys.boot_completed)" != "1" ]; do
    sleep 1
done

# --- Spoof Hardware IDs via resetprop (persist across reboot) ---
resetprop -n ro.serialno "R58M72F0XYZ"
resetprop -n ro.boot.serialno "R58M72F0XYZ"
resetprop -n ro.serialno.boot "R58M72F0XYZ"
resetprop -n vendor.serialno "R58M72F0XYZ"

# --- Android ID (SSAID) - generate once, store ---
ANDROID_ID_FILE="/data/local/tmp/.android_id_ff"
if [ ! -f "$ANDROID_ID_FILE" ]; then
    # Generate 16-char hex
    ANDROID_ID=$(head -c 8 /dev/urandom | xxd -p | tr -d '\n')
    echo "$ANDROID_ID" > "$ANDROID_ID_FILE"
    chmod 644 "$ANDROID_ID_FILE"
else
    ANDROID_ID=$(cat "$ANDROID_ID_FILE")
fi
settings put secure android_id "$ANDROID_ID"

# --- GAID (Advertising ID) - reset ---
settings put secure advertising_id_enabled 0
sleep 0.5
settings put secure advertising_id_enabled 1

# --- MAC Address spoofing (WiFi) ---
# Requires kernel support or WiFi MAC randomization enabled
# BlueStacks uses virtwifi - spoof via system prop
resetprop -n ro.wifi.mac "28:6C:07:$(printf '%02X:%02X:%02X' $((RANDOM%256)) $((RANDOM%256)) $((RANDOM%256)))"

# --- BT MAC ---
resetprop -n ro.bluetooth.mac "28:6C:07:$(printf '%02X:%02X:%02X' $((RANDOM%256)) $((RANDOM%256)) $((RANDOM%256)))"

# --- IMEI (dual SIM) - generate valid TAC + Luhn ---
# Samsung TAC: 35667809 (Galaxy S21 Ultra)
generate_imei() {
    local tac="35667809"
    local snr=$(printf "%06d" $((RANDOM%1000000)))
    local imei15="${tac}${snr}"
    # Luhn check digit
    local sum=0
    local alt=1
    for ((i=${#imei15}-1; i>=0; i--)); do
        local d=${imei15:i:1}
        if [ $alt -eq 1 ]; then
            d=$((d*2))
            [ $d -gt 9 ] && d=$((d-9))
        fi
        sum=$((sum+d))
        alt=$((1-alt))
    done
    local check=$(( (10 - (sum % 10)) % 10 ))
    echo "${imei15}${check}"
}

IMEI1=$(generate_imei)
IMEI2=$(generate_imei)
resetprop -n ro.ril.imei "$IMEI1"
resetprop -n ro.ril.imei2 "$IMEI2"
resetprop -n ril.imei "$IMEI1"
resetprop -n ril.imei2 "$IMEI2"
resetprop -n persist.radio.imei "$IMEI1"
resetprop -n persist.radio.imei2 "$IMEI2"

# --- ICCID / IMSI (Telkomsel: 51010) ---
ICCID="89620151010$(printf "%09d" $((RANDOM%1000000000)))"
IMSI="51010$(printf "%09d" $((RANDOM%1000000000)))"
resetprop -n ro.ril.iccid "$ICCID"
resetprop -n ro.ril.iccid2 "$ICCID"
resetprop -n ril.iccid "$ICCID"
resetprop -n ril.iccid2 "$ICCID"
resetprop -n ro.ril.imsi "$IMSI"
resetprop -n ro.ril.imsi2 "$IMSI"
resetprop -n ril.imsi "$IMSI"
resetprop -n ril.imsi2 "$IMSI"

# --- Hide /dev/kvm, qemu pipes ---
mount -o bind /dev/null /dev/kvm 2>/dev/null
mount -o bind /dev/null /dev/qemu_pipe 2>/dev/null
mount -o bind /dev/null /dev/qemu_pipe_monitor 2>/dev/null

# --- Patch /proc/cpuinfo (hide QEMU) ---
# Requires Magisk hide or kernel patch - placeholder
# Actual implementation needs Magisk's procfs hide feature

# --- Clean BlueStacks props ---
resetprop --delete ro.bluestacks.version 2>/dev/null
resetprop --delete ro.bluestacks.build 2>/dev/null
resetprop --delete ro.bluestacks.sku 2>/dev/null
resetprop --delete ro.bluestacks.hypervisor 2>/dev/null
resetprop --delete ro.boot.bluestacks 2>/dev/null

log -t "BS5_FF_BYPASS" "Applied runtime spoofing: IMEI1=$IMEI1 ANDROID_ID=$ANDROID_ID"

exit 0