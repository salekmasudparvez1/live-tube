@echo off
title LiveTube Local yt-dlp Bridge
echo Starting LiveTube Local yt-dlp Bridge...
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js 18+ is required. Install from https://nodejs.org
  pause
  exit /b 1
)
if not exist "%~dp0livetube-local-bridge.mjs" (
  echo Place livetube-local-bridge.mjs in the same folder as start-bridge.bat
  pause
  exit /b 1
)
node "%~dp0livetube-local-bridge.mjs"
pause
