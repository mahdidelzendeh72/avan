# Avan per-user installer (runs inside the IExpress self-extractor temp dir).
# Installs to %LOCALAPPDATA%\Programs\Avan, creates Start Menu + Desktop
# shortcuts, and registers an uninstaller under HKCU — no admin rights required.
$ErrorActionPreference = "Stop"

$src      = $PSScriptRoot
$zip      = Join-Path $src "Avan-win-x64-portable.zip"
$programs = Join-Path $env:LOCALAPPDATA "Programs"
$dest     = Join-Path $programs "Avan"

try {
  # fresh install / upgrade: remove previous copy
  if (Test-Path $dest) {
    Get-Process Avan -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
    Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue
  }
  New-Item -ItemType Directory -Force -Path $programs | Out-Null

  # the zip's root folder is "Avan", so this expands straight into $dest
  Expand-Archive -Path $zip -DestinationPath $programs -Force

  $exe = Join-Path $dest "Avan.exe"
  $ico = Join-Path $dest "resources\app\build\icon.ico"
  if (-not (Test-Path $ico)) { $ico = $exe }

  # drop an uninstaller next to the app
  $uninstall = Join-Path $dest "Uninstall.ps1"
  if (Test-Path (Join-Path $src "uninstall.ps1")) {
    Copy-Item (Join-Path $src "uninstall.ps1") $uninstall -Force
  }

  # shortcuts (Start Menu + Desktop)
  $ws = New-Object -ComObject WScript.Shell
  $startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
  $desktop   = [Environment]::GetFolderPath("Desktop")
  foreach ($dir in @($startMenu, $desktop)) {
    $lnk = $ws.CreateShortcut((Join-Path $dir "Avan.lnk"))
    $lnk.TargetPath       = $exe
    $lnk.WorkingDirectory = $dest
    $lnk.IconLocation     = $ico
    $lnk.Description       = "آوان — تبدیل گفتار به متن، آفلاین"
    $lnk.Save()
  }

  # register in Settings > Apps (per-user, no admin)
  $key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Avan"
  New-Item -Path $key -Force | Out-Null
  $size = [int]((Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
  $uninCmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$uninstall`""
  New-ItemProperty -Path $key -Name "DisplayName"     -Value "Avan (آوان)" -Force | Out-Null
  New-ItemProperty -Path $key -Name "DisplayVersion"  -Value "1.0.0" -Force | Out-Null
  New-ItemProperty -Path $key -Name "Publisher"       -Value "Avan" -Force | Out-Null
  New-ItemProperty -Path $key -Name "DisplayIcon"     -Value $ico -Force | Out-Null
  New-ItemProperty -Path $key -Name "InstallLocation" -Value $dest -Force | Out-Null
  New-ItemProperty -Path $key -Name "UninstallString" -Value $uninCmd -Force | Out-Null
  New-ItemProperty -Path $key -Name "EstimatedSize"   -Value $size -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $key -Name "NoModify"        -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $key -Name "NoRepair"        -Value 1 -PropertyType DWord -Force | Out-Null

  # launch the app
  Start-Process -FilePath $exe

  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show(
    "آوان با موفقیت نصب شد.`nمیانبر در منوی استارت و دسکتاپ ساخته شد.",
    "نصب آوان", "OK", "Information") | Out-Null
}
catch {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show(
    "خطا در نصب:`n$($_.Exception.Message)", "نصب آوان", "OK", "Error") | Out-Null
  exit 1
}
