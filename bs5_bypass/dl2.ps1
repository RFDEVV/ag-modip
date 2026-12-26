$ProgressPreference = 'SilentlyContinue'
$urls = @(
  'https://github.com/JingMatrix/LSPosed/releases/download/v1.10.1/LSPosed-v1.10.1-7115-zygisk-release.zip',
  'https://github.com/JingMatrix/LSPosed/releases/download/v1.9.2/LSPosed-v1.9.2-7024-zygisk-release.zip',
  'https://github.com/LSPosed/LSPosed/releases/download/v1.9.2/LSPosed-v1.9.2-6573-zygisk-release.zip'
)
foreach ($u in $urls) {
  try {
    $out = 'C:\Users\RFDEVV\Documents\Default Project\bs5_bypass\LSPosed-zygisk.zip'
    Invoke-WebRequest -Uri $u -OutFile $out -UseBasicParsing
    $s = (Get-Item $out).Length
    Write-Output ("OK $s $u")
    break
  } catch {
    Write-Output ("NO $u")
  }
}