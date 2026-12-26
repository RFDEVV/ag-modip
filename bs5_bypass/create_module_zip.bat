@echo off
:: Creates Magisk module zip from magisk_module folder
:: Run from bs5_bypass directory

cd /d "%~dp0"

if not exist "magisk_module\module.prop" (
    echo [-] magisk_module folder not found
    pause
    exit /b 1
)

echo [+] Creating bs5_ff_bypass.zip...

powershell -Command "
    Compress-Archive -Path 'magisk_module\*' -DestinationPath 'bs5_ff_bypass.zip' -Force
"

if exist "bs5_ff_bypass.zip" (
    echo [+] Done: bs5_ff_bypass.zip created
    echo [+] Install in Magisk App: Modules -> Install from storage -> Select zip
) else (
    echo [-] Failed to create zip
)

pause