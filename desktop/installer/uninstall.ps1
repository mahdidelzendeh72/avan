# Avan per-user uninstaller.
$ErrorActionPreference = "SilentlyContinue"

$dest      = Join-Path $env:LOCALAPPDATA "Programs\Avan"
$startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Avan.lnk"
$desktop   = Join-Path ([Environment]::GetFolderPath("Desktop")) "Avan.lnk"

Get-Process Avan -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 400

Remove-Item $startMenu -Force
Remove-Item $desktop -Force
Remove-Item "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Avan" -Recurse -Force

# remove the install dir from outside it so we can delete everything
$tmp = Join-Path $env:TEMP "avan-uninstall.cmd"
@"
@echo off
timeout /t 1 /nobreak >nul
rmdir /s /q "$dest"
del "%~f0"
"@ | Set-Content -Path $tmp -Encoding ASCII
Start-Process -FilePath "cmd.exe" -ArgumentList "/c `"$tmp`"" -WindowStyle Hidden

Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.MessageBox]::Show("آوان حذف شد.", "حذف آوان", "OK", "Information") | Out-Null
