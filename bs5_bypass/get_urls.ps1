$ProgressPreference = 'SilentlyContinue'
$h = @{'User-Agent'='ps'}
try {
    $r = Invoke-RestMethod -Uri 'https://api.github.com/repos/LSPosed/LSPosed/releases' -Headers $h
    foreach ($a in $r[0].assets) {
        Write-Output ($a.name + ' | ' + $a.browser_download_url)
    }
} catch {
    Write-Output ('ERR:' + $_.Exception.Message)
}
try {
    $r2 = Invoke-RestMethod -Uri 'https://api.github.com/repos/chiteroman/PlayIntegrityFix/releases' -Headers $h
    foreach ($a in $r2[0].assets) {
        Write-Output ($a.name + ' | ' + $a.browser_download_url)
    }
} catch {
    Write-Output ('ERR2:' + $_.Exception.Message)
}