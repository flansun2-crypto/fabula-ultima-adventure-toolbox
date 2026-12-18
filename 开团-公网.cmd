@echo off
setlocal
cd /d "%~dp0"
title Fabula Ultima Toolbox - Public Room

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Download: https://nodejs.org/
  echo After installing, double-click this file again.
  pause
  exit /b 1
)

rem Remote friends: start a Cloudflare Quick Tunnel automatically.
node "%~dp0launcher.js" --tunnel %*
if errorlevel 1 (
  echo.
  echo The room process exited unexpectedly. See the messages above.
  pause
)
endlocal