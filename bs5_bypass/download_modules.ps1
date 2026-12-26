$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$base = "C:\Users\RFDEVV\Documents\Default Project\bs5_bypass"

function Dl($name, $url) {
    $out = Join-Path $base $name
    Write-Host "Downloading $name ..."
    try {
        Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
        $sz = (Get-Item $out).Length
        Write-Host "OK $name ($sz bytes)"
    } catch {
        Write-Host "FAIL $name : $($_.Exception.Message)"
    }
}

# LSPosed (Zygisk) - stable
Dl "LSPosed-v1.9.2-zygisk-release.zip" "https://github.com/LSPosed/LSPosed/releases/download/v1.9.2/LSPosed-v1.9.2-zygisk-release.zip"

# Shamiko - try known releases
$shamikoUrls = @(
    "https://github.com/LSPosed/LSPosed.github.io/releases/download/shamiko-414/Shamiko-v1.2.5-414-release.zip",
    "https://github.com/LSPosed/LSPosed.github.io/releases/download/shamiko-357/Shamiko-v1.1.1-357-release.zip",
    "https://github.com/LSPosed/LSPosed.github.io/releases/download/shamiko-344/Shamiko-v1.0.1-344-release.zip"
)
$shamikoDone = $false
foreach ($u in $shamikoUrls) {
    if ($shamikoDone) { break }
    $out = Join-Path $base "Shamiko-release.zip"
    try {
        Write-Host "Trying $u ..."
        Invoke-WebRequest -Uri $u -OutFile $out -UseBasicParsing
        $sz = (Get-Item $out).Length
        if ($sz -gt 100000) { Write-Host "OK Shamiko ($sz bytes)"; $shamikoDone = $true }
    } catch {
        Write-Host "FAIL: $($_.Exception.Message)"
    }
}
if (-not $shamikoDone) { Write-Host "SHAMIKO_MANUAL_NEEDED" }

# Play Integrity Fix
$pifUrls = @(
    "https://github.com/chiteroman/PlayIntegrityFix/releases/download/v17.4/PlayIntegrityFix_v17.4.zip",
    "https://github.com/chiteroman/PlayIntegrityFix/releases/download/v18.0/PlayIntegrityFix_v18.0.zip",
    "https://github.com/chiteroman/PlayIntegrityFix/releases/latest/download/PlayIntegrityFix.zip"
)
$pifDone = $false
foreach ($u in $pifUrls) {
    if ($pifDone) { break }
    $out = Join-Path $base "PlayIntegrityFix.zip"
    try {
        Write-Host "Trying $u ..."
        Invoke-WebRequest -Uri $u -OutFile $out -UseBasicParsing
        $sz = (Get-Item $out).Length
        if ($sz -gt 10000) { Write-Host "OK PIF ($sz bytes)"; $pifDone = $true }
    } catch {
        Write-Host "FAIL: $($_.Exception.Message)"
    }
}
if (-not $pifDone) { Write-Host "PIF_MANUAL_NEEDED" }

Write-Host "DONE"