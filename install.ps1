<#
  AI Hub Extras - installer for Windows (PowerShell 5.1 or later, nothing else needed).

  Install:    double-click install.cmd
              or: powershell -ExecutionPolicy Bypass -File install.ps1
  Uninstall:  double-click uninstall.cmd
              or: powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
  Options:    -FerdiumPath "D:\Apps\Ferdium"   (if Ferdium is not in a usual place; no backslash at the end)
              -NoRestart                      (do not reopen Ferdium at the end)

  What it does:
    1. Checks the files, then closes Ferdium if it is open.
       If the Ferdium folder needs administrator rights (Program Files), it asks for them.
    2. Keeps a copy of the original files (app.asar.hx-backup, and Ferdium.exe.hx-backup when needed).
    3. Adds one <script> line to index.html inside app.asar, which loads resources\hub-extras\index.js.
       The file keeps its exact size (indentation is removed to make room), so nothing else moves.
    4. Updates the integrity hashes (asar header and Ferdium.exe), as Ferdium checks them at start.
    5. Copies the extras folder to resources\hub-extras and reopens Ferdium.
  Every file is written to a temporary file first, then moved into place. If a step fails, the steps
  already done are undone.
  Uninstall puts the original files back and deletes resources\hub-extras. If Ferdium was updated
  since the install, its new files are kept and the old backups are deleted.
#>
param([string]$FerdiumPath, [switch]$Uninstall, [switch]$NoRestart, [switch]$Elevated)
$ErrorActionPreference = 'Stop'
# install.cmd -FerdiumPath "D:\Ferdium\" : the final \" turns into a quote that glues the next options to the path.
# Those options are read back here; anything else stops the script, so nothing unexpected is done.
if ($FerdiumPath -and $FerdiumPath.Contains('"')) {
  $i = $FerdiumPath.IndexOf('"'); $rest = $FerdiumPath.Substring($i + 1); $FerdiumPath = $FerdiumPath.Substring(0, $i)
  foreach ($word in ($rest.Trim('"', ' ', "`t") -split '\s+')) {
    if (-not $word) { continue }
    $names = @(@('Uninstall', 'NoRestart', 'Elevated') | Where-Object { $word.Length -gt 1 -and $word.StartsWith('-') -and $_.StartsWith($word.Substring(1), [StringComparison]::OrdinalIgnoreCase) })
    if ($names.Count -ne 1) {
      Write-Host "Could not read the options after the folder ($word). Write the folder without a backslash at the end, for example: -FerdiumPath `"D:\Apps\Ferdium`"" -ForegroundColor Red
      exit 1
    }
    switch ($names[0]) { 'Uninstall' { $Uninstall = [switch]$true } 'NoRestart' { $NoRestart = [switch]$true } 'Elevated' { $Elevated = [switch]$true } }
  }
}
$Latin1 = [Text.Encoding]::GetEncoding(28591)
$Mark = 'hub-extras'
$Loader = '<script>try{require(process.resourcesPath+"/hub-extras/index.js")}catch(e){console.warn("hub-extras",e)}</script>'
$OnWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
$script:wasOpen = $false
$script:fromProcess = $false

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Finish([int]$code) {
  if ($Elevated) { Read-Host 'Press Enter to close this window' | Out-Null }
  exit $code
}
function Fail($text) {
  Say $text 'Red'
  if ($script:wasOpen -and -not $NoRestart) { Start-Ferdium }
  Finish 1
}

function Find-Ferdium {
  if ($FerdiumPath) {
    # A path given by hand is the only one used. A quote can stick to it when it ends with \" in install.cmd.
    $d = $FerdiumPath.Trim().Trim('"').TrimEnd('\', '/')
    if (-not $d -or -not (Test-Path -LiteralPath (Join-Path (Join-Path $d 'resources') 'app.asar'))) {
      Fail "No resources\app.asar in $FerdiumPath. Give the folder that contains Ferdium.exe."
    }
    return (Resolve-Path -LiteralPath $d).ProviderPath
  }
  $guesses = @()
  foreach ($base in @($env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
    if ($base) { $guesses += (Join-Path $base 'Programs\ferdium'); $guesses += (Join-Path $base 'Ferdium') }
  }
  foreach ($d in $guesses) {
    if (Test-Path -LiteralPath (Join-Path (Join-Path $d 'resources') 'app.asar')) { return (Resolve-Path -LiteralPath $d).ProviderPath }
  }
  $p = Get-Process -Name ferdium -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1
  if ($p) { $script:fromProcess = $true; return (Split-Path -LiteralPath $p.Path) }
  Fail 'Ferdium was not found. Run again with -FerdiumPath "the folder that contains Ferdium.exe".'
}

function Sha256Hex([byte[]]$bytes, [int]$offset, [int]$count) {
  $h = [Security.Cryptography.SHA256]::Create()
  try { return (($h.ComputeHash($bytes, $offset, $count) | ForEach-Object { $_.ToString('x2') }) -join '') } finally { $h.Dispose() }
}

# SHA-256 of the asar header text: the value Ferdium.exe checks at start.
function Header-Hash([byte[]]$data) { return Sha256Hex $data 16 ([BitConverter]::ToUInt32($data, 12)) }

# Finds the main window's index.html in app.asar. Returns header text, regex match, absolute offset and size.
function Find-MainHtml([byte[]]$data) {
  $pickle = [BitConverter]::ToUInt32($data, 4); $jlen = [BitConverter]::ToUInt32($data, 12)
  $text = $Latin1.GetString($data, 16, $jlen); $base = 8 + $pickle
  $rx = '"index\.html":\{"size":(\d+),"offset":"(\d+)","integrity":\{"algorithm":"SHA256","hash":"([0-9a-f]{64})","blockSize":(\d+),"blocks":\[([^\]]*)\]\}\}'
  foreach ($m in [regex]::Matches($text, $rx)) {
    $size = [int]$m.Groups[1].Value; $off = [long]$base + [long]$m.Groups[2].Value
    $html = $Latin1.GetString($data, $off, $size)
    if ($html.Contains('require("./app.js")') -and $html.Contains('id="root"')) {
      return @{ Text = $text; Match = $m; Offset = [int]$off; Size = $size; Html = $html }
    }
  }
  Fail 'The main index.html was not found in app.asar: this Ferdium version is not supported.'
}

function Patch-Asar([byte[]]$data) {
  $f = Find-MainHtml $data
  if ($f.Html.Contains($Mark)) { Fail 'The backup app.asar is already patched. Reinstall Ferdium, then run this again.' }
  $compact = [regex]::Replace($f.Html, "\n[ \t]+", "`n")
  $pad = $f.Size - $compact.Length - $Loader.Length
  if ($pad -lt 0 -or -not $compact.Contains('</body>')) { Fail 'No room in index.html: this Ferdium version is not supported.' }
  $idx = $compact.IndexOf('</body>', [StringComparison]::Ordinal)
  $newHtml = $compact.Substring(0, $idx) + $Loader + (' ' * $pad) + $compact.Substring($idx)
  $newBytes = $Latin1.GetBytes($newHtml)
  if ($newBytes.Length -ne $f.Size) { Fail 'Internal error: size changed.' }
  $m = $f.Match; $bs = [int]$m.Groups[4].Value
  $blocks = @(); for ($i = 0; $i -lt $f.Size; $i += $bs) { $blocks += '"' + (Sha256Hex $newBytes $i ([Math]::Min($bs, $f.Size - $i))) + '"' }
  $entry = $m.Value.Replace($m.Groups[3].Value, (Sha256Hex $newBytes 0 $f.Size)).Replace($m.Groups[5].Value, ($blocks -join ','))
  $newText = $f.Text.Substring(0, $m.Index) + $entry + $f.Text.Substring($m.Index + $m.Length)
  if ($newText.Length -ne $f.Text.Length) { Fail 'Internal error: header size changed.' }
  $out = [byte[]]$data.Clone()
  [Array]::Copy($newBytes, 0, $out, $f.Offset, $f.Size)
  $headerBytes = $Latin1.GetBytes($newText)
  [Array]::Copy($headerBytes, 0, $out, 16, $headerBytes.Length)
  return @{ Bytes = $out }
}

function Count-Text([string]$text, [string]$s) {
  $n = 0; $i = $text.IndexOf($s, [StringComparison]::Ordinal)
  while ($i -ge 0) { $n++; $i = $text.IndexOf($s, $i + 1, [StringComparison]::Ordinal) }
  return $n
}

# True if Ferdium.exe carries an asar integrity hash ("alg":"SHA256" next to "resources\\app.asar").
function Has-Integrity([string]$exeText) {
  $key = 'resources\\app.asar'
  $i = $exeText.IndexOf($key, [StringComparison]::Ordinal)
  while ($i -ge 0) {
    $from = [Math]::Max(0, $i - 200); $len = [Math]::Min($exeText.Length - $from, 400 + $key.Length)
    if ($exeText.Substring($from, $len).Contains('"alg":"SHA256"')) { return $true }
    $i = $exeText.IndexOf($key, $i + 1, [StringComparison]::Ordinal)
  }
  return $false
}

# Writes to a temporary file next to the target, then moves it into place.
function Write-Safe([string]$path, [byte[]]$bytes) {
  $tmp = $path + '.hx-tmp'
  try {
    [IO.File]::WriteAllBytes($tmp, $bytes)
    if ([IO.File]::Exists($path)) { [IO.File]::Replace($tmp, $path, [NullString]::Value) } else { [IO.File]::Move($tmp, $path) }
  } finally {
    if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
  }
}

# Steps done so far, with how to undo each one (newest first).
$script:undo = New-Object System.Collections.ArrayList
function Do-Step([scriptblock]$do, [scriptblock]$un) { & $do; [void]$script:undo.Insert(0, $un) }
function Undo-Steps {
  foreach ($un in $script:undo) {
    try { & $un } catch { Say ('Could not undo a step: ' + $_.Exception.Message) 'Yellow' }
  }
  $script:undo.Clear()
}

function Get-Extras {
  $dir = $null
  if ($PSScriptRoot) { $dir = Join-Path $PSScriptRoot 'extras' }
  if (-not $dir -or -not (Test-Path -LiteralPath (Join-Path $dir 'index.js'))) { Fail 'The extras folder was not found next to install.ps1. Unzip the whole pack, then run install.cmd from it.' }
  return $dir
}

function Test-Writable([string]$dir) {
  $probe = Join-Path $dir ('hx-probe-' + [Guid]::NewGuid().ToString('N'))
  try { [IO.File]::WriteAllBytes($probe, [byte[]]@()); [IO.File]::Delete($probe); return $true } catch { return $false }
}

function Test-Admin {
  if (-not $OnWindows) { return $false }
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Ferdium folders such as Program Files need administrator rights: start again as administrator.
function Ensure-Writable([string]$folder) {
  if ((Test-Writable $folder) -and (Test-Writable (Join-Path $folder 'resources'))) { return }
  if (-not $OnWindows) { Fail "Cannot write in $folder`: permission denied. Run it again with sudo." }
  if ($Elevated -or (Test-Admin)) { Fail "Cannot write in $folder, even as administrator. Close Ferdium and any program using its files, then try again." }
  Say 'Ferdium is in a protected folder: Windows will ask for administrator rights.' 'Yellow'
  # The administrator copy does the work but does not reopen Ferdium: this window does, without administrator rights.
  $running = (Get-FerdiumProcs $folder).Count -gt 0
  # No backslash before the closing quote (it would escape it): "D:\" is passed as "D:\.".
  $arg = $folder.TrimEnd('\'); if ($arg -match '^[A-Za-z]:$') { $arg += '\.' }
  $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-FerdiumPath', ('"' + $arg + '"'), '-Elevated', '-NoRestart')
  if ($Uninstall) { $a += '-Uninstall' }
  try { $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $a -Wait -PassThru }
  catch { Fail 'Administrator rights were not given. Run install.cmd again and click Yes, or right-click it > Run as administrator.' }
  if ($p.ExitCode -eq 0) { Say 'Done.' 'Green' } else { Say 'It did not work: see the administrator window for the reason.' 'Red' }
  if ((-not $NoRestart) -and ($running -or ($p.ExitCode -eq 0 -and -not $Uninstall))) { Start-Ferdium }
  exit $p.ExitCode
}

# Ferdium processes started from this folder only.
function Get-FerdiumProcs([string]$folder) {
  $prefix = $folder.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  return @(Get-Process -Name ferdium -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) })
}

function Stop-Ferdium([string]$folder) {
  $procs = Get-FerdiumProcs $folder
  if ($procs.Count -eq 0) { return $false }
  Say 'Closing Ferdium...'
  foreach ($p in $procs) { try { $p.CloseMainWindow() | Out-Null } catch {} }
  Start-Sleep -Seconds 3
  foreach ($p in (Get-FerdiumProcs $folder)) {
    try { Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch {}
  }
  Start-Sleep -Seconds 1
  if ((Get-FerdiumProcs $folder).Count -gt 0) {
    Say 'Ferdium could not be closed. Close it yourself (also from the system tray), then run this again.' 'Red'
    Finish 1
  }
  return $true
}

function Start-Ferdium {
  if ($exe -and (Test-Path -LiteralPath $exe)) { try { Start-Process -FilePath $exe } catch {} }
}

$folder = Find-Ferdium
$res = Join-Path $folder 'resources'
$asar = Join-Path $res 'app.asar'; $asarBackup = $asar + '.hx-backup'
$exe = Join-Path $folder 'Ferdium.exe'; $exeBackup = $exe + '.hx-backup'
$dest = Join-Path $res 'hub-extras'; $staged = $dest + '.hx-tmp'; $oldDest = $dest + '.hx-old'
Say "Ferdium found in $folder"
if ($script:fromProcess) {
  # Found only through a running Ferdium: make sure it is the right one before closing it.
  $answer = Read-Host 'This Ferdium is open and will be closed. Continue? (Y/N)'
  if ($answer -notmatch '^\s*(y|yes|o|oui)\s*$') { Say 'Nothing was changed.' 'Yellow'; Finish 1 }
}
$extras = $null
if (-not $Uninstall) { $extras = Get-Extras }
Ensure-Writable $folder
$script:wasOpen = Stop-Ferdium $folder
$ok = $false

try {
  $current = [IO.File]::ReadAllBytes($asar)
  $isPatched = (Find-MainHtml $current).Html.Contains($Mark)
  $hasExe = Test-Path -LiteralPath $exe
  if ($Uninstall) {
    if (-not $isPatched) {
      # Ferdium was updated (or never patched): its files are newer than the backups. Keep them.
      $hadExtras = Test-Path -LiteralPath $dest
      $stale = $false
      foreach ($b in @($asarBackup, $exeBackup)) { if (Test-Path -LiteralPath $b) { Remove-Item -LiteralPath $b -Force; $stale = $true } }
      if ($hadExtras) { Remove-Item -LiteralPath $dest -Recurse -Force }
      if ($stale) { Say 'Ferdium was updated since the install: its files are kept as they are. Old backups deleted.' 'Yellow' }
      if ($hadExtras) { Say 'AI Hub Extras removed.' 'Green' } else { Say 'AI Hub Extras was not installed.' 'Green' }
    } else {
      if (-not (Test-Path -LiteralPath $asarBackup)) { Fail 'app.asar is patched but its backup is missing. Reinstall Ferdium to get its original files back.' }
      $original = [IO.File]::ReadAllBytes($asarBackup)
      $exeOriginal = $null
      if ($hasExe -and (Test-Path -LiteralPath $exeBackup)) { $exeOriginal = [IO.File]::ReadAllBytes($exeBackup) }
      $exeData = $null
      if ($hasExe) { $exeData = [IO.File]::ReadAllBytes($exe) }
      if ($hasExe -and $null -eq $exeOriginal -and (Has-Integrity $Latin1.GetString($exeData))) {
        Fail 'Ferdium.exe is patched but its backup is missing. Reinstall Ferdium to get its original files back.'
      }
      if ($null -ne $exeOriginal -and (Count-Text $Latin1.GetString($exeOriginal) (Header-Hash $original)) -ne 1) {
        Fail 'The backups do not match each other. Reinstall Ferdium to get its original files back.'
      }
      Do-Step { Write-Safe $asar $original } { Write-Safe $asar $current }
      if ($null -ne $exeOriginal) { Do-Step { Write-Safe $exe $exeOriginal } { Write-Safe $exe $exeData } }
      # Check: the restored Ferdium.exe must know the restored app.asar.
      if ($hasExe) {
        $t = $Latin1.GetString([IO.File]::ReadAllBytes($exe))
        if ((Has-Integrity $t) -and (Count-Text $t (Header-Hash $original)) -ne 1) { throw 'the restored Ferdium.exe does not match the restored app.asar' }
        $t = $null
      }
      $script:undo.Clear(); $exeData = $null; $exeOriginal = $null
      foreach ($b in @($asarBackup, $exeBackup)) { if (Test-Path -LiteralPath $b) { Remove-Item -LiteralPath $b -Force } }
      if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
      Say 'AI Hub Extras removed. The original Ferdium files were put back.' 'Green'
    }
  } else {
    $exeData = $null
    if ($hasExe) { $exeData = [IO.File]::ReadAllBytes($exe) }
    $exeOriginal = $null
    if (-not $isPatched) {
      # First install, or Ferdium was updated since: this is the new original.
      $original = $current
      if ($hasExe) {
        $t = $Latin1.GetString($exeData)
        $n = Count-Text $t (Header-Hash $current)
        if ($n -eq 1) { $exeOriginal = $exeData }
        elseif (Has-Integrity $t) { Fail 'Ferdium.exe does not match app.asar: this Ferdium version is not supported. Nothing was changed.' }
        $t = $null
      }
    } else {
      if (-not (Test-Path -LiteralPath $asarBackup)) { Fail 'app.asar is patched but its backup is missing. Reinstall Ferdium, then run this again.' }
      $original = [IO.File]::ReadAllBytes($asarBackup)
      if ($hasExe -and (Test-Path -LiteralPath $exeBackup)) { $exeOriginal = [IO.File]::ReadAllBytes($exeBackup) }
      if ($hasExe -and $null -eq $exeOriginal -and (Has-Integrity $Latin1.GetString($exeData))) {
        Fail 'Ferdium.exe is patched but its backup is missing. Reinstall Ferdium, then run this again.'
      }
    }
    $p = Patch-Asar $original
    $newExe = $null
    if ($null -ne $exeOriginal) {
      $oldHash = Header-Hash $original; $newHash = Header-Hash $p.Bytes
      $t = $Latin1.GetString($exeOriginal)
      if ((Count-Text $t $oldHash) -ne 1) { Fail 'Ferdium.exe does not match app.asar: this Ferdium version is not supported. Nothing was changed.' }
      $i = $t.IndexOf($oldHash, [StringComparison]::Ordinal); $t = $null
      $newExe = [byte[]]$exeOriginal.Clone()
      $nb = $Latin1.GetBytes($newHash); [Array]::Copy($nb, 0, $newExe, $i, $nb.Length)
    }

    if (-not $isPatched) {
      # New backups. An older backup (from before a Ferdium update) is set aside until the end.
      foreach ($b in @($asarBackup, $exeBackup)) {
        if (Test-Path -LiteralPath ($b + '.hx-old')) { Remove-Item -LiteralPath ($b + '.hx-old') -Force }
      }
      if (Test-Path -LiteralPath $asarBackup) { Do-Step { Move-Item -LiteralPath $asarBackup -Destination ($asarBackup + '.hx-old') } { Move-Item -LiteralPath ($asarBackup + '.hx-old') -Destination $asarBackup -Force } }
      if (Test-Path -LiteralPath $exeBackup) { Do-Step { Move-Item -LiteralPath $exeBackup -Destination ($exeBackup + '.hx-old') } { Move-Item -LiteralPath ($exeBackup + '.hx-old') -Destination $exeBackup -Force } }
      Do-Step { Write-Safe $asarBackup $original } { Remove-Item -LiteralPath $asarBackup -Force }
      if ($null -ne $exeOriginal) { Do-Step { Write-Safe $exeBackup $exeOriginal } { Remove-Item -LiteralPath $exeBackup -Force } }
    }
    if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Recurse -Force }
    Do-Step { Copy-Item -LiteralPath $extras -Destination $staged -Recurse } { if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Recurse -Force } }
    Do-Step { Write-Safe $asar $p.Bytes } { Write-Safe $asar $current }
    if ($null -ne $newExe) { Do-Step { Write-Safe $exe $newExe } { Write-Safe $exe $exeData } }
    if (Test-Path -LiteralPath $oldDest) { Remove-Item -LiteralPath $oldDest -Recurse -Force }
    if (Test-Path -LiteralPath $dest) { Do-Step { Move-Item -LiteralPath $dest -Destination $oldDest } { Move-Item -LiteralPath $oldDest -Destination $dest } }
    Do-Step { Move-Item -LiteralPath $staged -Destination $dest } { Move-Item -LiteralPath $dest -Destination $staged }
    $script:undo.Clear()
    foreach ($old in @($oldDest, ($asarBackup + '.hx-old'), ($exeBackup + '.hx-old'))) {
      if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
    }
    Say 'AI Hub Extras installed.' 'Green'
  }
  $ok = $true
} catch {
  $e = $_.Exception
  if ($e -is [UnauthorizedAccessException] -or $e.InnerException -is [UnauthorizedAccessException]) {
    if ($Elevated -or (Test-Admin)) {
      Say 'A Ferdium file is in use or locked. Close Ferdium (also from the system tray), pause your antivirus if needed, then try again.' 'Red'
    } else {
      Say 'Access denied to the Ferdium files. Run install.cmd as administrator (right-click > Run as administrator).' 'Red'
    }
  } else {
    Say ('Something went wrong: ' + $e.Message) 'Red'
  }
  if ($script:undo.Count -gt 0) { Undo-Steps; Say 'The changes made were undone.' 'Yellow' }
  if (Test-Path -LiteralPath $staged) { try { Remove-Item -LiteralPath $staged -Recurse -Force } catch {} }
}

# Reopen Ferdium: always if it was open; after a successful install even if it was not.
if ((-not $NoRestart) -and ($script:wasOpen -or ($ok -and -not $Uninstall))) { Start-Ferdium }
if ($ok) { Finish 0 } else { Finish 1 }
