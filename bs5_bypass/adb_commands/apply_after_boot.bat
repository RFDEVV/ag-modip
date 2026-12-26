@echo off
set ADB=C:\Program Files\BlueStacks_msi5\HD-Adb.exe
"%ADB%" start-server >nul 2>&1
"%ADB%" wait-for-device
"%ADB%" shell setprop gsm.operator.alpha Telkomsel
"%ADB%" shell setprop gsm.sim.operator.alpha Telkomsel
"%ADB%" shell setprop gsm.operator.numeric 51010
"%ADB%" shell setprop gsm.sim.operator.numeric 51010
"%ADB%" shell setprop gsm.operator.iso-country id
"%ADB%" shell setprop gsm.sim.operator.iso-country id
"%ADB%" shell setprop gsm.sim.bstserial 8951010
"%ADB%" shell setprop init.svc.bstsvcmgrtest stopped
echo.
echo === VERIFY ===
"%ADB%" shell getprop gsm.operator.alpha
"%ADB%" shell getprop gsm.operator.numeric
"%ADB%" shell getprop gsm.sim.bstserial
"%ADB%" shell getprop init.svc.bstsvcmgrtest
"%ADB%" shell getprop ro.debuggable
"%ADB%" shell getprop ro.secure
"%ADB%" shell getprop ro.product.model
"%ADB%" shell getprop ro.build.fingerprint
echo.
echo Selesai. ro.debuggable/ro.secure butuh root (MSI OEM kunci rooting).
pause
