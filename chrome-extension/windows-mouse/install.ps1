# Sets up the Hand Remote mouse helper for Chrome on this Windows account. Run install.bat.
# It copies the helper to your AppData folder and tells Chrome where it is. Nothing runs at startup:
# Chrome starts the helper only while Hand Remote is on.
$ErrorActionPreference = 'Stop'
$name = 'com.handremote.mouse'
$ext = Split-Path -Parent $PSScriptRoot  # the chrome-extension folder

# Chrome names a folder-loaded extension after its folder: the first half of the folder path's SHA-256, written with a-p.
function Get-FolderId([string]$path) {
  $p = $path.TrimEnd('\', '/')
  if ($p.Length -ge 2 -and $p[1] -eq ':') { $p = $p.Substring(0, 1).ToUpper() + $p.Substring(1) }
  $bytes = if ([IO.Path]::DirectorySeparatorChar -eq '\') { [Text.Encoding]::Unicode.GetBytes($p) } else { [Text.Encoding]::UTF8.GetBytes($p) }
  $hash = [Security.Cryptography.SHA256]::Create().ComputeHash($bytes)
  -join ($hash[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) })
}
function Test-HandRemote([string]$dir) {
  try { (Get-Content -Raw -LiteralPath (Join-Path $dir 'manifest.json') | ConvertFrom-Json).name -eq 'Hand Remote' } catch { $false }
}

$ids = New-Object System.Collections.Generic.List[string]
if (Test-HandRemote $ext) { $ids.Add((Get-FolderId $ext)) }

# Also look in Chrome's own records for every folder Hand Remote was loaded from, in every Chrome profile.
$found = 0
$userData = if ($env:HR_CHROME_DATA) { $env:HR_CHROME_DATA } else { Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data' }
if (Test-Path -LiteralPath $userData) {
  foreach ($prefs in Get-ChildItem -LiteralPath $userData -Recurse -Depth 1 -File -Include 'Preferences', 'Secure Preferences' -ErrorAction SilentlyContinue) {
    $text = Get-Content -Raw -LiteralPath $prefs.FullName -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    # Each extension's record: "<id>":{ ... "path":"<folder>" ... }
    foreach ($m in [regex]::Matches($text, '"([a-p]{32})":\{')) {
      $rest = $text.Substring($m.Index, [Math]::Min(20000, $text.Length - $m.Index))
      $next = [regex]::Match($rest.Substring(40), '"[a-p]{32}":\{')
      if ($next.Success) { $rest = $rest.Substring(0, $next.Index + 40) }
      $pm = [regex]::Match($rest, '"path":"((?:[^"\\]|\\.)*)"')
      if (-not $pm.Success) { continue }
      $dir = [regex]::Unescape($pm.Groups[1].Value)
      if (-not [IO.Path]::IsPathRooted($dir) -or -not (Test-HandRemote $dir)) { continue }
      foreach ($id in @($m.Groups[1].Value, (Get-FolderId $dir))) { if (-not $ids.Contains($id)) { $ids.Add($id) } }
      $found++
    }
  }
}
if ($found -eq 0) {
  Write-Host ''
  Write-Host 'I could not find Hand Remote in Chrome. Open Hand Remote''s settings ("Camera and moves...")'
  Write-Host 'and copy the ID shown under "Mouse for the whole computer".'
  $typed = (Read-Host 'Paste the ID here and press Enter (or just press Enter to skip)').Trim()
  if ($typed -match '^[a-p]{32}$' -and -not $ids.Contains($typed)) { $ids.Add($typed) }
}
if ($ids.Count -eq 0) { throw 'No Hand Remote extension to connect to. Run this from inside the chrome-extension folder.' }

# Copy the helper where it can stay, even if you move or update the download.
$home2 = if ($env:HR_INSTALL_DIR) { $env:HR_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'HandRemote' }
New-Item -ItemType Directory -Force -Path $home2 | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'host.ps1') -Destination (Join-Path $home2 'host.ps1') -Force
try { Unblock-File -LiteralPath (Join-Path $home2 'host.ps1') } catch {}
Set-Content -LiteralPath (Join-Path $home2 'host.bat') -Encoding ASCII -Value "@echo off`r`npowershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"%~dp0host.ps1`""
$manifest = [ordered]@{
  name = $name; description = 'Hand Remote mouse helper'; path = (Join-Path $home2 'host.bat'); type = 'stdio'
  allowed_origins = @($ids | ForEach-Object { "chrome-extension://$_/" })
}
$json = Join-Path $home2 "$name.json"
Set-Content -LiteralPath $json -Encoding UTF8 -Value (ConvertTo-Json $manifest)

if (-not $env:HR_INSTALL_DIR) {
  & reg.exe add "HKCU\Software\Google\Chrome\NativeMessagingHosts\$name" /ve /t REG_SZ /d $json /f | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not tell Chrome about the helper (registry).' }
}
Write-Host ''
Write-Host 'Done! The Hand Remote mouse helper is set up.'
Write-Host ("Connected to: " + ($ids -join ', '))
Write-Host 'Now open Hand Remote''s settings and click "Check again", or turn Hand Remote off and on.'
