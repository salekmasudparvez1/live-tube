@echo off
title LiveTube Local Server
echo === LiveTube Local Server (with yt-dlp) ===
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
call npm run setup
call npm run build
start "" http://localhost:3000
call npm start
