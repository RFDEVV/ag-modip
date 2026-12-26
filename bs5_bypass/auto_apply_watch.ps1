$adb = "C:\Program Files\BlueStacks_msi5\HD-Adb.exe"
$lastBoot = ""
while ($true) {
  try {
    $devs = & $adb devices 2>$null
    if ($devs -match "emulator-\d+\s+device") {
      $boot = (& $adb shell "getprop sys.boot_completed; echo ---; getprop ro.boot.bootreason" 2>$null) -join "`n"
      if ($boot -match "(?m)^1\s*$") {
        $bid = (& $adb shell "getprop ro.runtime.firstboot" 2>$null | Out-String).Trim()
        if ($bid -and $bid -ne $lastBoot) {
          & $adb shell "setprop gsm.operator.alpha Telkomsel" 2>$null
          & $adb shell "setprop gsm.sim.operator.alpha Telkomsel" 2>$null
          & $adb shell "setprop gsm.operator.numeric 51010" 2>$null
          & $adb shell "setprop gsm.sim.operator.numeric 51010" 2>$null
          & $adb shell "setprop gsm.operator.iso-country id" 2>$null
          & $adb shell "setprop gsm.sim.operator.iso-country id" 2>$null
          & $adb shell "setprop gsm.sim.bstserial 8951010" 2>$null
          & $adb shell "setprop init.svc.bstsvcmgrtest stopped" 2>$null
          # root path (injected su) or bstk su fallback
          & $adb shell "su -c 'resetprop ro.debuggable 0; resetprop ro.secure 1; setprop ro.debuggable 0; setprop ro.secure 1'" 2>$null
          & $adb shell "/system/xbin/bstk/su 0 sh -c 'setprop ro.debuggable 0; setprop ro.secure 1'" 2>$null
          $lastBoot = $bid
        }
      }
    }
  } catch {}
  Start-Sleep -Seconds 8
}
