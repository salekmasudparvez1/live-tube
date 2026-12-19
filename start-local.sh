#!/usr/bin/env bash
set -euo pipefail
echo "=== LiveTube Local Server (with yt-dlp) ==="
if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install
fi
npm run setup
npm run build
echo "Open http://localhost:3000 in your browser"
exec npm start
