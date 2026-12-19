#!/usr/bin/env node
/**
 * Cross-platform setup helper for running the full LiveTube server locally.
 * Downloads official yt-dlp into ./bin/yt-dlp(.exe) if not already available.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

const IS_WIN = process.platform === 'win32';
const BIN_DIR = path.resolve(process.cwd(), 'bin');
const TARGET = path.join(BIN_DIR, IS_WIN ? 'yt-dlp.exe' : 'yt-dlp');

function hasVersion(cmd) {
  return new Promise((resolve) => {
    execFile(cmd, ['--version'], { timeout: 5000 }, (err, stdout) => {
      resolve(err ? null : stdout.trim());
    });
  });
}

async function main() {
  const existingLocal = await hasVersion(TARGET);
  if (existingLocal) {
    console.log(`[setup] Local yt-dlp ready: ${existingLocal} (${TARGET})`);
    return;
  }
  const existingGlobal = await hasVersion('yt-dlp');
  if (existingGlobal) {
    console.log(`[setup] System yt-dlp found: ${existingGlobal}`);
    return;
  }

  fs.mkdirSync(BIN_DIR, { recursive: true });
  const asset = IS_WIN ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp';
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`;
  console.log(`[setup] Downloading ${url} -> ${TARGET}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} downloading yt-dlp`);
  }
  await pipeline(res.body, fs.createWriteStream(TARGET));
  if (!IS_WIN) fs.chmodSync(TARGET, 0o755);

  const ver = await hasVersion(TARGET);
  if (!ver) {
    console.warn('[setup] Downloaded yt-dlp, but it failed to run. Make sure Python 3 is installed on Linux.');
  } else {
    console.log(`[setup] Installed yt-dlp ${ver} successfully.`);
  }
}

main().catch((err) => {
  console.error('[setup] Error:', err.message);
  process.exit(1);
});
