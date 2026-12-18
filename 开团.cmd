@echo off
setlocal
cd /d "%~dp0"
title Fabula Ultima Toolbox - Room

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Download: https://nodejs.org/
  echo After installing, double-click this file again.
  pause
  exit /b 1
)

node "%~dp0launcher.js" %*
if errorlevel 1 (
  echo.
  echo The room process exited unexpectedly. See the messages above.
  pause
)
endlocal

