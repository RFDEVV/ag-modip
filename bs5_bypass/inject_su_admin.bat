@echo off
setlocal
echo [*] Close MSI App Player first.
pause
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\Users\RFDEVV\AppData\Local\Temp\opencode\bsr_engine.ps1" -Action Root -Vhd "C:\ProgramData\BlueStacks_msi5\Engine\Rvc64\Root.vhd" -SelfPath "C:\Users\RFDEVV\AppData\Local\Temp\opencode\blueStackRoot.cmd"
echo.
echo [*] Done. Start MSI App Player Rvc64, then test: adb shell su -c id
pause
