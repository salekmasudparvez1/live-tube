#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ is required. Install from https://nodejs.org"
  exit 1
fi

if [ ! -f "$SCRIPT_DIR/livetube-local-bridge.mjs" ]; then
  echo "Place livetube-local-bridge.mjs in the same folder as start-bridge.sh"
  exit 1
fi

echo "Starting LiveTube Local yt-dlp Bridge..."
exec node "$SCRIPT_DIR/livetube-local-bridge.mjs"
