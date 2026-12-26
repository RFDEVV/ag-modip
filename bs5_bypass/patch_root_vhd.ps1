param(
  [string]$VhdPath = 'C:\ProgramData\BlueStacks_msi5\Engine\Rvc64\Root.vhd',
  [string]$CmdPath = 'C:\Users\RFDEVV\AppData\Local\Temp\opencode\blueStackRoot.cmd',
  [string]$DebugfsPath = 'C:\Users\RFDEVV\AppData\Local\Temp\opencode\debugfs\debugfs.exe',
  [switch]$Remove
)
$ErrorActionPreference = 'Stop'
function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function BE32([byte[]]$b, [int]$o) { return [uint32]($b[$o] * 16777216 + $b[$o+1] * 65536 + $b[$o+2] * 256 + $b[$o+3]) }
function BE64([byte[]]$b, [int]$o) { return [uint64]([uint64](BE32 $b $o) * 4294967296 + [uint64](BE32 $b ($o+4))) }
function WBE32([byte[]]$b, [int]$o, [uint32]$v) { $b[$o] = [byte](($v -shr 24) -band 0xFF); $b[$o+1] = [byte](($v -shr 16) -band 0xFF); $b[$o+2] = [byte](($v -shr 8) -band 0xFF); $b[$o+3] = [byte]($v -band 0xFF) }
function ReadAll([IO.Stream]$s, [int]$n) { $buf = New-Object byte[]($n); $pos = 0; while ($pos -lt $n) { $r = $s.Read($buf, $pos, $n - $pos); if ($r -le 0) { throw 'EOF' }; $pos += $r }; return , $buf }
function SumN([byte[]]$b, [int]$len) { $sum = [uint64]0; for ($i = 0; $i -lt $len; $i++) { $sum += $b[$i] }; return [uint32]($sum -band 0xFFFFFFFF) }
$MD5 = [Security.Cryptography.MD5]::Create()
function Md5Hex([byte[]]$b, [int]$len) { return [BitConverter]::ToString($MD5.ComputeHash($b, 0, $len)) }

if (-not (Test-Path -LiteralPath $VhdPath)) { throw "VHD not found: $VhdPath" }
if (-not (Test-Path -LiteralPath $CmdPath)) { throw "CMD not found: $CmdPath" }
if (-not (Test-Path -LiteralPath $DebugfsPath)) { throw "debugfs not found: $DebugfsPath" }

# --- extract BSRSU ---
$cmdText = [IO.File]::ReadAllText($CmdPath)
$beg = '__BSR_BSRSU_' + 'BEGIN__'; $end = '__BSR_BSRSU_' + 'END__'
$i = $cmdText.IndexOf($beg); $j = $cmdText.IndexOf($end)
if ($i -lt 0 -or $j -le $i) { throw 'BSRSU markers not found' }
$gz = [Convert]::FromBase64String($cmdText.Substring($i + $beg.Length, $j - ($i + $beg.Length)).Trim())
$ms = New-Object IO.MemoryStream(, $gz)
$gzs = New-Object IO.Compression.GzipStream($ms, [IO.Compression.CompressionMode]::Decompress)
$out = New-Object IO.MemoryStream; $gzs.CopyTo($out); $suBytes = $out.ToArray()
if ($suBytes.Length -lt 1000) { throw "BSRSU too small: $($suBytes.Length)" }
Say "[*] BSRSU: $($suBytes.Length) bytes" Cyan

# --- backup once ---
$bak = "$VhdPath.bsrbak"
if (-not (Test-Path -LiteralPath $bak)) { Say "[*] Backup -> $bak" Yellow; Copy-Item -LiteralPath $VhdPath -Destination $bak }
else { Say '[*] Backup exists' DarkGray }

$fs = [IO.File]::Open($VhdPath, 'Open', 'ReadWrite', 'None')
$bat = $null; $batBytes = $null; $batDirty = $false
try {
  $fs.Position = 0; $footer = ReadAll $fs 512
  if ([Text.Encoding]::ASCII.GetString($footer, 0, 8) -ne 'conectix') { throw 'Bad footer cookie at 0' }
  $fs.Position = 512; $dyn = ReadAll $fs 1024
  if ([Text.Encoding]::ASCII.GetString($dyn, 0, 8) -ne 'cxsparse') { throw 'Bad dyn cookie' }
  $tableOffset = BE64 $dyn 16; $maxTable = BE32 $dyn 28; $blockSize = BE32 $dyn 32
  $sectorsPerBlock = [int]($blockSize / 512)
  Say "[*] tableOffset=$tableOffset maxTable=$maxTable blockSize=$blockSize spb=$sectorsPerBlock" Cyan

  $fs.Position = [int64]$tableOffset
  $batBytes = ReadAll $fs ([int]($maxTable * 4))
  $bat = New-Object uint32[]($maxTable)
  for ($k = 0; $k -lt $maxTable; $k++) { $bat[$k] = BE32 $batBytes ($k * 4) }

  $SPB = $sectorsPerBlock; $MAXT = $maxTable

  function ReadSector([uint64]$lba) {
    $bi = [int][math]::Floor($lba / $SPB); $si = [int]($lba % $SPB)
    if ($bi -ge $MAXT) { return , (New-Object byte[](512)) }
    $bv = $bat[$bi]
    if ($bv -eq [uint32]::MaxValue) { return , (New-Object byte[](512)) }
    $fs.Position = [int64]$bv * 512 + 512 + ([int64]$si * 512); return , (ReadAll $fs 512)
  }
  # bulk contiguous read of disk LBAs into one buffer (handles block boundaries)
  function ReadDiskRange([uint64]$startLba, [int]$count) {
    $buf = New-Object byte[]($count * 512); $done = 0
    while ($done -lt $count) {
      $lba = $startLba + [uint64]$done
      $bi = [int][math]::Floor($lba / $SPB); $si = [int]($lba % $SPB)
      $avail = $SPB - $si
      $run = [Math]::Min($avail, $count - $done)
      if ($bi -ge $MAXT -or $bat[$bi] -eq [uint32]::MaxValue) {
        # unallocated -> zeros; skip ahead
        $done += $run; continue
      }
      $fs.Position = [int64]$bat[$bi] * 512 + 512 + ([int64]$si * 512)
      $chunk = $run * 512; $tmp = ReadAll $fs $chunk
      [Array]::Copy($tmp, 0, $buf, $done * 512, $chunk)
      $done += $run
    }
    return , $buf
  }
  function ReadBytesAt([uint64]$offset, [int]$count) {
    $outBuf = New-Object byte[]($count); $done = 0
    while ($done -lt $count) {
      $lba = [uint64][math]::Floor(($offset + $done) / 512); $inse = [int](($offset + $done) % 512)
      $sec = ReadSector $lba; $take = [Math]::Min(512 - $inse, $count - $done)
      [Array]::Copy($sec, $inse, $outBuf, $done, $take); $done += $take
    }
    return , $outBuf
  }

  # --- partition ---
  $mbr = ReadSector 0
  if ($mbr[510] -ne 0x55 -or $mbr[511] -ne 0xAA) { throw 'Bad MBR sig' }
  $partStart = 0; $partSectors = 0
  for ($pi = 0; $pi -lt 4; $pi++) {
    $o = 446 + $pi * 16; $t = $mbr[$o+4]; $st = [BitConverter]::ToUInt32($mbr, $o+8); $sz = [BitConverter]::ToUInt32($mbr, $o+12)
    if ($t -eq 0x83 -and $sz -gt 0) { $partStart = $st; $partSectors = $sz; break }
  }
  if ($partSectors -eq 0) { throw 'No Linux partition' }
  $partStartBytes = [int64]$partStart * 512; $partSizeBytes = [int64]$partSectors * 512
  Say "[*] Partition start=$partStart sectors=$partSectors size=$partSizeBytes" Cyan
  $sb = ReadBytesAt ($partStartBytes + 1024) 256
  if ([BitConverter]::ToUInt16($sb, 0x38) -ne 0xEF53) { throw 'Not ext4' }
  Say '[*] ext4 OK' Green

  # --- carve allocated partition blocks to sparse temp img ---
  $tmpDir = Join-Path $env:TEMP 'bsr_vhdpatch'
  New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
  $imgPath = Join-Path $tmpDir 'rootfs_ext4.img'
  if (Test-Path -LiteralPath $imgPath) { Remove-Item -LiteralPath $imgPath -Force }
  $img = [IO.File]::Open($imgPath, 'Create', 'ReadWrite', 'None')
  try {
    $img.SetLength($partSizeBytes)
    $partStartLba = [uint64]$partStart; $partEndLba = [uint64]($partStart + $partSectors)
    $copied = 0
    for ($bi = 0; $bi -lt $maxTable; $bi++) {
      $bv = $bat[$bi]; if ($bv -eq [uint32]::MaxValue) { continue }
      $blockFirstLba = [uint64]$bi * [uint64]$sectorsPerBlock
      $blockLastLba = $blockFirstLba + [uint64]$sectorsPerBlock
      if ($blockLastLba -le $partStartLba -or $blockFirstLba -ge $partEndLba) { continue }
      $srcLba = [Math]::Max($blockFirstLba, $partStartLba)
      $endLba = [Math]::Min($blockLastLba, $partEndLba)
      $countSectors = [int]($endLba - $srcLba)
      $srcOff = [int64]$bv * 512 + 512 + [int64](($srcLba - $blockFirstLba) * 512)
      $buf = New-Object byte[]($countSectors * 512)
      $fs.Position = $srcOff
      $rb = ReadAll $fs $buf.Length
      [Array]::Copy($rb, 0, $buf, 0, $buf.Length)
      $img.Position = [int64]($srcLba - $partStartLba) * 512; $img.Write($buf, 0, $buf.Length)
      $copied++
    }
    $img.Flush()
    Say "[*] Carved $copied blocks -> $imgPath" Green
  } finally { if ($img) { $img.Dispose(); $img = $null } }

  # max allocated sector (for new block placement)
  $maxAllocatedSector = [uint64]0
  for ($bi = 0; $bi -lt $maxTable; $bi++) { $bv = $bat[$bi]; if ($bv -ne [uint32]::MaxValue) { $e = [uint64]$bv + 1 + [uint64]$sectorsPerBlock; if ($e -gt $maxAllocatedSector) { $maxAllocatedSector = $e } } }

  # --- run debugfs (img closed) ---
  $pinfo = New-Object Diagnostics.ProcessStartInfo
  $pinfo.FileName = $DebugfsPath; $pinfo.Arguments = "-w -f - `"$imgPath`""
  $pinfo.RedirectStandardInput = $true; $pinfo.RedirectStandardOutput = $true; $pinfo.RedirectStandardError = $true
  $pinfo.UseShellExecute = $false; $pinfo.CreateNoWindow = $true
  $proc = [Diagnostics.Process]::Start($pinfo)
  if ($Remove) {
    $cmds = @('rm /android/system/xbin/su', 'stat /android/system/xbin/su', 'quit')
  } else {
    $suTmp = Join-Path $tmpDir 'su.bin'; [IO.File]::WriteAllBytes($suTmp, $suBytes)
    $suD = ($suTmp -replace '\\', '/')
    $cmds = @('mkdir /android', 'mkdir /android/system', 'mkdir /android/system/xbin', 'cd /android/system/xbin',
      'rm su', "write $suD su", 'sif su mode 0106755', 'sif su uid 0', 'sif su gid 0', 'sif su links_count 1',
      'stat /android/system/xbin/su', 'quit')
  }
  foreach ($c in $cmds) { $proc.StandardInput.WriteLine($c) }
  $proc.StandardInput.Close()
  $stdout = $proc.StandardOutput.ReadToEnd(); $stderr = $proc.StandardError.ReadToEnd(); $proc.WaitForExit()
  Say "[*] debugfs exit=$($proc.ExitCode)" Cyan
  ($stdout -split "`n") | Where-Object { $_ -match 'Inode|Mode|Size|User|Links|File not found' } | ForEach-Object { Say "  $_" DarkGray }
  if ($stderr -match 'Filesystem not open|Device or resource busy') { throw "debugfs failed: $stderr" }
  if (-not $Remove) {
    if ($stdout -notmatch 'Inode:\s*\d+' -or $stdout -notmatch 'Size:\s*4968\b') { throw "su verify failed:`n$stdout" }
    Say '[+] su written (uid0 gid0 mode 06755)' Green
  }

  # --- diff img vs disk in 2MB chunks; write changed sectors back ---
  $img = [IO.File]::Open($imgPath, 'Open', 'Read', 'ReadWrite')
  try {
    $chunkSec = 4096                      # 2 MB
    $numChunks = [int][math]::Ceiling([double]$partSectors / $chunkSec)
    $nextAlloc = [uint64]([int64]([math]::Floor($fs.Length / 512)) - 1)
    if ($nextAlloc -lt $maxAllocatedSector) { $nextAlloc = $maxAllocatedSector }
    $changed = 0; $newBlocks = 0
    $dHeaderSector = [int64]$tableOffset   # we patch BAT in memory then write once at end

    $imgBuf = New-Object byte[]($chunkSec * 512)
    for ($ci = 0; $ci -lt $numChunks; $ci++) {
      $chunkStartSec = [int64]$ci * $chunkSec
      $cs = [int][Math]::Min($chunkSec, $partSectors - $chunkStartSec)
      $clen = $cs * 512
      # read img chunk
      $img.Position = [int64]$chunkStartSec * 512
      $rd = 0; while ($rd -lt $clen) { $r = $img.Read($imgBuf, $rd, $clen - $rd); if ($r -le 0) { break }; $rd += $r }
      if ($rd -lt $clen) { for ($q = $rd; $q -lt $clen; $q++) { $imgBuf[$q] = 0 } }
      # read disk chunk
      $diskLba = [uint64]$partStart + [uint64]$chunkStartSec
      $diskBuf = ReadDiskRange $diskLba $cs
      # fast compare
      $h1 = Md5Hex $imgBuf $clen; $h2 = Md5Hex $diskBuf $clen
      if ($h1 -eq $h2) { continue }
      # per-sector within chunk
      for ($s = 0; $s -lt $cs; $s++) {
        $base = $s * 512; $same = $true
        for ($x = 0; $x -lt 512; $x++) { if ($imgBuf[$base + $x] -ne $diskBuf[$base + $x]) { $same = $false; break } }
        if ($same) { continue }
        $lba = $diskLba + [uint64]$s
        $bi2 = [int][math]::Floor($lba / $sectorsPerBlock); $si2 = [int]($lba % $sectorsPerBlock)
        $bv = $bat[$bi2]
        if ($bv -eq [uint32]::MaxValue) {
          # allocate new block
          $bmSec = [uint32]$nextAlloc
          $needEnd = [int64]($bmSec + 1 + $sectorsPerBlock) * 512 + 512
          if ($fs.Length -lt $needEnd) { $fs.SetLength($needEnd) }
          $zero = New-Object byte[](512)
          $fs.Position = [int64]$bmSec * 512
          for ($z = 0; $z -lt (1 + $sectorsPerBlock); $z++) { $fs.Write($zero, 0, 512) }
          $bitmap = New-Object byte[](512); for ($bb = 0; $bb -lt 512; $bb++) { $bitmap[$bb] = 0xFF }
          $fs.Position = [int64]$bmSec * 512; $fs.Write($bitmap, 0, 512)
          $bat[$bi2] = $bmSec; WBE32 $batBytes ($bi2 * 4) $bmSec; $batDirty = $true
          $nextAlloc = [uint64]($bmSec + 1 + $sectorsPerBlock); $newBlocks++
          $bv = $bmSec
          Say "  [+] alloc block $bi2 @ $bmSec" DarkYellow
        }
        $fs.Position = [int64]$bv * 512 + 512 + ([int64]$si2 * 512)
        $fs.Write($imgBuf, $base, 512)
        $bmByte = [int][math]::Floor($si2 / 8); $bmBit = 7 - ($si2 % 8)
        $fs.Position = [int64]$bv * 512 + $bmByte; $bm1 = ReadAll $fs 1
        $nb = [byte]($bm1[0] -bor ([byte](1 -shl $bmBit)))
        if ($nb -ne $bm1[0]) { $fs.Position = [int64]$bv * 512 + $bmByte; $fs.WriteByte($nb) }
        $changed++
      }
    }
  } finally { if ($img) { $img.Dispose(); $img = $null } }

  Say "[*] Changed sectors=$changed newBlocks=$newBlocks" Cyan
  if ($batDirty) { $fs.Position = [int64]$tableOffset; $fs.Write($batBytes, 0, $batBytes.Length); Say '[*] BAT written' DarkGray }

  # dyn checksum
  $dyn[36] = 0; $dyn[37] = 0; $dyn[38] = 0; $dyn[39] = 0
  WBE32 $dyn 36 ([uint32](-bnot (SumN $dyn 1024))); $fs.Position = 512; $fs.Write($dyn, 0, 1024)
  # footer checksum both copies
  $footer[64] = 0; $footer[65] = 0; $footer[66] = 0; $footer[67] = 0
  WBE32 $footer 64 ([uint32](-bnot (SumN $footer 512)))
  $fs.Position = 0; $fs.Write($footer, 0, 512)
  $fs.Position = $fs.Length - 512; $fs.Write($footer, 0, 512)
  $fs.Flush()
  Say '[+] checksums updated' Green
}
finally { if ($MD5) { $MD5.Dispose() }; $fs.Close() }

# --- validate ---
$vfs = [IO.File]::Open($VhdPath, 'Open', 'Read', 'ReadWrite')
try {
  $vfs.Position = 0; $f = ReadAll $vfs 512
  $stored = BE32 $f 64; $f[64] = 0; $f[65] = 0; $f[66] = 0; $f[67] = 0
  if ($stored -ne [uint32](-bnot (SumN $f 512))) { throw 'Footer csum mismatch' }
  $vfs.Position = 512; $d = ReadAll $vfs 1024
  $ds = BE32 $d 36; $d[36] = 0; $d[37] = 0; $d[38] = 0; $d[39] = 0
  if ($ds -ne [uint32](-bnot (SumN $d 1024))) { throw 'Dyn csum mismatch' }
  Say '[+] VHD checksums valid' Green
} finally { $vfs.Close() }
Say '[+] Done. Reboot Rvc64 to activate su.' Green
