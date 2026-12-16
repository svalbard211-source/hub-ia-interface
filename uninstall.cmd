@echo off
rem AI Hub Extras - double-click to uninstall (Windows).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Uninstall %*
pause
