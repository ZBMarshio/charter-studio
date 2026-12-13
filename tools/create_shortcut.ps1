param(
  [string]$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
  [switch]$Desktop,
  [switch]$Quiet
)

$ErrorActionPreference = 'Stop'

$root = (Resolve-Path $RootDir).Path.TrimEnd('\')
$desktopDir = Join-Path $root 'desktop'
$electronExe = Join-Path $desktopDir 'node_modules\electron\dist\electron.exe'
$iconPath = Join-Path $root 'assets\charter_studio.ico'

if (-not (Test-Path $electronExe)) {
  throw "Electron executable not found: $electronExe"
}

$shell = New-Object -ComObject WScript.Shell
$argsStr = '"' + $desktopDir + '"'
$iconLoc = if (Test-Path $iconPath) { "$iconPath,0" } else { "$electronExe,0" }

function Ensure-Shortcut([string]$ShortcutPath) {
  $parentDir = Split-Path -Parent $ShortcutPath
  if ($parentDir -and -not (Test-Path $parentDir)) {
    return
  }
  $shortcut = $shell.CreateShortcut($ShortcutPath)
  $needsSave = (
    -not (Test-Path $ShortcutPath) -or
    $shortcut.TargetPath -ne $electronExe -or
    $shortcut.Arguments -ne $argsStr -or
    $shortcut.WorkingDirectory -ne $root -or
    $shortcut.IconLocation -ne $iconLoc
  )
  if ($needsSave) {
    $shortcut.TargetPath = $electronExe
    $shortcut.Arguments = $argsStr
    $shortcut.WorkingDirectory = $root
    $shortcut.IconLocation = $iconLoc
    $shortcut.WindowStyle = 1
    $shortcut.Description = 'Charter Studio'
    $shortcut.Save()
    if (-not $Quiet) {
      Write-Host "[Charter Studio] Shortcut ready: $ShortcutPath"
    }
  }
}

$rootShortcut = Join-Path $root 'Charter Studio.lnk'
Ensure-Shortcut $rootShortcut

if ($Desktop) {
  $desktopFolder = [Environment]::GetFolderPath('Desktop')
  if ($desktopFolder) {
    $desktopShortcut = Join-Path $desktopFolder 'Charter Studio.lnk'
    Ensure-Shortcut $desktopShortcut
  }
}
