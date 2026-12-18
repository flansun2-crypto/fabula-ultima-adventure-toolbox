@echo off
setlocal
cd /d "%~dp0"
title Fabula Ultima Toolbox - SakuraFrp Room

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Download: https://nodejs.org/
  echo After installing, double-click this file again.
  pause
  exit /b 1
)

rem Friends in mainland China: paste the SakuraFrp TCP tunnel address when asked.
node "%~dp0launcher.js" --ask-public-url %*
if errorlevel 1 (
  echo.
  echo The room process exited unexpectedly. See the messages above.
  pause
)
endlocal
