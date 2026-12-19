#!/usr/bin/env node
/**
 * LiveTube Local yt-dlp Bridge
 * Runs locally on your own computer (http://127.0.0.1:3847) so LiveTube
 * (even when opened on Vercel or a cloud preview URL) can download YouTube
 * videos and audio using your own home IP via real yt-dlp with zero bot-block.
 *
 * Zero npm dependencies required — Node.js 18+ only!
 * Usage: node livetube-local-bridge.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

const PORT = Number(process.env.PORT || 3847);
const HOST = process.env.HOST || '127.0.0.1';
const IS_WIN = process.platform === 'win32';
const HOME_BIN_DIR = path.join(os.homedir(), '.livetube-ytdlp');
const LOCAL_YTDLP_BIN = path.join(HOME_BIN_DIR, IS_WIN ? 'yt-dlp.exe' : 'yt-dlp');

const QUALITY_MAP = {
  best: { format: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', ext: 'mp4', type: 'video/mp4', merge: true, audio: false },
  '1080': { format: 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/best', ext: 'mp4', type: 'video/mp4', merge: true, audio: false },
  '720': { format: 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/best', ext: 'mp4', type: 'video/mp4', merge: true, audio: false },
  '480': { format: 'bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/bv*[height<=480]+ba/b[height<=480]/best', ext: 'mp4', type: 'video/mp4', merge: true, audio: false },
  '360': { format: 'b[height<=360][ext=mp4]/bv*[height<=360]+ba/b[height<=360]/best', ext: 'mp4', type: 'video/mp4', merge: false, audio: false },
  audio_m4a: { format: 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio', ext: 'm4a', type: 'audio/mp4', merge: false, audio: true },
  audio_opus: { format: 'bestaudio[ext=webm]/bestaudio[acodec=opus]/bestaudio', ext: 'webm', type: 'audio/webm', merge: false, audio: true }
};

function probeVersion(bin) {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 6000 }, (err, stdout) => {
      if (err || !stdout.trim()) return resolve(null);
      resolve(stdout.trim().slice(0, 40));
    });
  });
}

async function ensureYtDlp() {
  for (const bin of [LOCAL_YTDLP_BIN, 'yt-dlp']) {
    const version = await probeVersion(bin);
    if (version) return { bin, version };
  }

  console.log('yt-dlp not found. Downloading official yt-dlp release...');
  fs.mkdirSync(HOME_BIN_DIR, { recursive: true });
  const assetName = IS_WIN
    ? 'yt-dlp.exe'
    : process.platform === 'darwin'
      ? 'yt-dlp_macos'
      : 'yt-dlp';
  const dlUrl = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${assetName}`;
  const res = await fetch(dlUrl, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download yt-dlp (HTTP ${res.status}). Install manually from https://github.com/yt-dlp/yt-dlp`);
  }
  await pipeline(res.body, fs.createWriteStream(LOCAL_YTDLP_BIN));
  if (!IS_WIN) fs.chmodSync(LOCAL_YTDLP_BIN, 0o755);

  const version = await probeVersion(LOCAL_YTDLP_BIN);
  if (!version) {
    throw new Error('Downloaded yt-dlp could not run. Ensure Python 3 is installed (or use the standalone binary).');
  }
  console.log(`yt-dlp ${version} installed to ${LOCAL_YTDLP_BIN}`);
  return { bin: LOCAL_YTDLP_BIN, version };
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, Content-Disposition, X-YtDlp-Engine');
  // Allow HTTPS web apps (like Vercel) to contact localhost bridge in Chromium browsers
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function cleanupPrefix(prefix) {
  try {
    const dir = path.dirname(prefix);
    const base = path.basename(prefix);
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith(base)) fs.rm(path.join(dir, f), { force: true }, () => {});
    }
  } catch {
    // ignore
  }
}

let cached = null;

async function start() {
  cached = await ensureYtDlp();
  const server = http.createServer(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

    if (url.pathname === '/api/ytdlp/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          available: true,
          version: cached.version,
          mode: 'local-bridge',
          platform: process.platform
        })
      );
      return;
    }

    if (url.pathname === '/api/ytdlp/download') {
      const videoId = String(url.searchParams.get('videoId') || '').trim();
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid YouTube video ID.' }));
        return;
      }

      const audioOnly = url.searchParams.get('audioOnly') === '1';
      const qKey = String(url.searchParams.get('quality') || (audioOnly ? 'audio_m4a' : '720')).trim();
      const spec = QUALITY_MAP[qKey] || (audioOnly ? QUALITY_MAP.audio_m4a : QUALITY_MAP['720']);
      const rawName = String(url.searchParams.get('filename') || `${videoId}.${spec.ext}`);
      const safeBase = rawName.replace(/\.[a-zA-Z0-9]{2,5}$/, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 70);
      const safeFilename = `${safeBase || videoId}.${spec.ext}`;

      const tmpPrefix = path.join(os.tmpdir(), `lt_bridge_${crypto.randomBytes(6).toString('hex')}`);
      const args = [
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--js-runtimes',
        `node:${process.execPath}`,
        '-f',
        spec.format
      ];
      if (spec.merge) args.push('--merge-output-format', 'mp4');
      args.push('-o', `${tmpPrefix}.%(ext)s`, `https://www.youtube.com/watch?v=${videoId}`);

      const child = spawn(cached.bin, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4000) stderr += String(chunk);
      });
      res.on('close', () => {
        if (!child.killed && child.exitCode === null) child.kill('SIGTERM');
      });

      child.on('close', (code) => {
        if (res.writableEnded || res.destroyed) {
          cleanupPrefix(tmpPrefix);
          return;
        }
        if (code !== 0) {
          cleanupPrefix(tmpPrefix);
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: stderr.trim().slice(0, 300) || `yt-dlp exited with code ${code}` }));
          return;
        }

        const dir = path.dirname(tmpPrefix);
        const base = path.basename(tmpPrefix);
        const files = fs
          .readdirSync(dir)
          .filter((f) => f.startsWith(base) && !f.endsWith('.part') && !f.endsWith('.ytdl'))
          .map((f) => path.join(dir, f));

        if (!files.length) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'yt-dlp produced no output file.' }));
          return;
        }

        const outputFile = files[0];
        const stat = fs.statSync(outputFile);
        res.writeHead(200, {
          'Content-Type': spec.type,
          'Content-Length': String(stat.size),
          'Content-Disposition': `attachment; filename="${safeFilename}"`,
          'X-Content-Type-Options': 'nosniff',
          'X-YtDlp-Engine': cached.version
        });

        const rs = fs.createReadStream(outputFile);
        rs.on('close', () => cleanupPrefix(tmpPrefix));
        rs.on('error', () => {
          cleanupPrefix(tmpPrefix);
          res.end();
        });
        res.on('close', () => {
          rs.destroy();
          cleanupPrefix(tmpPrefix);
        });
        rs.pipe(res);
      });
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ name: 'LiveTube Local yt-dlp Bridge', version: cached.version, port: PORT }));
  });

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('====================================================');
    console.log(`  LiveTube Local yt-dlp Bridge Ready!`);
    console.log(`  URL:     http://${HOST}:${PORT}`);
    console.log(`  yt-dlp:  ${cached.version}`);
    console.log('  Keep this window open while downloading in LiveTube.');
    console.log('====================================================');
    console.log('');
  });
}

start().catch((err) => {
  console.error('Failed to start LiveTube Local Bridge:', err.message);
  process.exit(1);
});
