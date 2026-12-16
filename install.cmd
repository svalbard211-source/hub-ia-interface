@echo off
rem AI Hub Extras - double-click to install (Windows).
rem Options are passed on, for example: install.cmd -FerdiumPath "D:\Apps\Ferdium" (no \ at the end of the path).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
pause
