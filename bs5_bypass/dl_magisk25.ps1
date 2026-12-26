$ProgressPreference = 'SilentlyContinue'
$url = 'https://github.com/topjohnwu/Magisk/releases/download/v25.2/Magisk-v25.2.apk'
$out = 'C:\Users\RFDEVV\Documents\Default Project\bs5_bypass\Magisk-v25.2.apk'
Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
Write-Output ('Downloaded: ' + (Get-Item $out).Length + ' bytes')