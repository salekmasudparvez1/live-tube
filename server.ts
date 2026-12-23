import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';
import { createApiApp, fetchInnerTubePlayer, parseIncomingYtCookiesHeader } from './api/index';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface YtDlpStatusInfo {
  checkedAt: number;
  available: boolean;
  version?: string;
  binaryPath?: string;
  usePython?: boolean;
  binarySource?: 'env' | 'local-bin' | 'system';
  ffmpegPath?: string;
  ffmpegDir?: string;
}

let cachedYtDlp: YtDlpStatusInfo = {
  checkedAt: 0,
  available: false
};

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CLIENT_UA_MAP: Record<string, string> = {
  ANDROID_VR:
    'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
  ANDROID: 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip',
  IOS: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
  TVHTML5_SIMPLY_EMBEDDED_PLAYER:
    'Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  WEB: DESKTOP_UA
};

function resolveYtDlpCandidates(): Array<{ bin: string; source: 'env' | 'local-bin' | 'system'; usePython?: boolean }> {
  const candidates: Array<{ bin: string; source: 'env' | 'local-bin' | 'system'; usePython?: boolean }> = [];
  if (process.env.YTDLP_PATH?.trim()) {
    candidates.push({ bin: process.env.YTDLP_PATH.trim(), source: 'env' });
  }
  const localCwd = path.resolve(process.cwd(), 'bin', 'yt-dlp');
  const localDir = path.resolve(__dirname, 'bin', 'yt-dlp');
  const localBin = fs.existsSync(localCwd) ? localCwd : fs.existsSync(localDir) ? localDir : null;
  if (localBin) {
    // Ensure imported repo binary has execute permission automatically on startup
    try {
      const mode = fs.statSync(localBin).mode;
      if ((mode & 0o111) === 0) {
        fs.chmodSync(localBin, 0o755);
      }
    } catch {
      // Fall back to invoking via python3 below if filesystem disallows chmod
    }
    candidates.push({ bin: localBin, source: 'local-bin' });
    candidates.push({ bin: localBin, source: 'local-bin', usePython: true });
  }
  candidates.push({ bin: 'yt-dlp', source: 'system' });
  return candidates;
}

function findFfmpegPath(): string | undefined {
  const paths = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', 'ffmpeg'];
  for (const p of paths) {
    if (p === 'ffmpeg' || fs.existsSync(p)) {
      if (p !== 'ffmpeg') return p;
    }
  }
  return undefined;
}

function probeBinary(bin: string, usePython = false): Promise<string | null> {
  return new Promise((resolve) => {
    const cmd = usePython ? 'python3' : bin;
    const args = usePython ? [bin, '--version'] : ['--version'];
    execFile(cmd, args, { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout.trim()) return resolve(null);
      resolve(stdout.trim().slice(0, 40));
    });
  });
}

async function detectYtDlp(): Promise<YtDlpStatusInfo> {
  if (Date.now() - cachedYtDlp.checkedAt < 60_000) {
    return cachedYtDlp;
  }
  const ffmpegPath = findFfmpegPath();
  const ffmpegDir = ffmpegPath ? path.dirname(ffmpegPath) : undefined;
  for (const candidate of resolveYtDlpCandidates()) {
    const version = await probeBinary(candidate.bin, candidate.usePython);
    if (version) {
      cachedYtDlp = {
        checkedAt: Date.now(),
        available: true,
        version,
        binaryPath: candidate.bin,
        usePython: candidate.usePython,
        binarySource: candidate.source,
        ffmpegPath,
        ffmpegDir
      };
      return cachedYtDlp;
    }
  }
  cachedYtDlp = { checkedAt: Date.now(), available: false, ffmpegPath, ffmpegDir };
  return cachedYtDlp;
}

let tempCookiesFile: string | null = null;

function getOptionalCookiesPath(): string | undefined {
  const p = process.env.YTDLP_COOKIES_PATH?.trim();
  if (p && fs.existsSync(p)) return p;

  if (tempCookiesFile && fs.existsSync(tempCookiesFile)) return tempCookiesFile;
  const rawEnv = process.env.YTDLP_COOKIES_BASE64?.trim().replace(/^['"]|['"]$/g, '');
  if (rawEnv) {
    try {
      const looksLikeRawNetscape =
        rawEnv.includes('# Netscape HTTP Cookie File') ||
        /\t(TRUE|FALSE)\t/.test(rawEnv);
      const decoded = looksLikeRawNetscape
        ? rawEnv
        : Buffer.from(rawEnv.replace(/\s+/g, ''), 'base64').toString('utf8');
      if (decoded.trim()) {
        const dest = path.join(os.tmpdir(), `livetube_cookies_${process.pid}.txt`);
        fs.writeFileSync(dest, decoded, { mode: 0o600 });
        tempCookiesFile = dest;
        return dest;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

process.on('exit', () => {
  if (tempCookiesFile) {
    try {
      fs.rmSync(tempCookiesFile, { force: true });
    } catch {
      // ignore
    }
  }
});

function getOptionalProxy(): string | undefined {
  const p = process.env.YTDLP_PROXY?.trim().replace(/^['"]|['"]$/g, '');
  if (!p) return undefined;
  return p;
}

const MAX_REQUEST_COOKIE_BYTES = 64 * 1024;

interface RequestCookieContext {
  filePath?: string;
  cookieHeader?: string;
  cleanup: () => void;
}

function writeRequestCookiesTempFile(headerValue: unknown): RequestCookieContext {
  const noop = () => {};
  const cookieHeader = parseIncomingYtCookiesHeader(headerValue);
  if (!cookieHeader) {
    return { cleanup: noop };
  }
  const rawB64 = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof rawB64 !== 'string') {
    return { cookieHeader, cleanup: noop };
  }
  let decoded = '';
  try {
    decoded = Buffer.from(rawB64.trim().replace(/\s+/g, ''), 'base64').toString('utf8').trim();
  } catch {
    return { cookieHeader, cleanup: noop };
  }
  if (!decoded || Buffer.byteLength(decoded, 'utf8') > MAX_REQUEST_COOKIE_BYTES) {
    return { cleanup: noop };
  }

  let netscapeContent = '';
  const looksNetscape =
    decoded.includes('# Netscape HTTP Cookie File') ||
    decoded.split(/\r?\n/).some((rawLine) => {
      const line = rawLine.replace(/^#HttpOnly_/, '');
      const t = line.trim();
      if (!t || t.startsWith('#')) return false;
      const cols = line.split('\t');
      return cols.length >= 7 && (cols[1] === 'TRUE' || cols[1] === 'FALSE');
    });

  if (looksNetscape) {
    const ytMap = new Map<string, string>();
    const googleAuth = new Map<string, string>();
    const authNames = new Set([
      'SID',
      '__Secure-1PSID',
      '__Secure-3PSID',
      'HSID',
      'SSID',
      'APISID',
      'SAPISID',
      '__Secure-1PAPISID',
      '__Secure-3PAPISID',
      '__Secure-1PSIDTS',
      '__Secure-3PSIDTS',
      'SIDCC',
      '__Secure-1PSIDCC',
      '__Secure-3PSIDCC'
    ]);
    for (const rawLine of decoded.split(/\r?\n/)) {
      const isHttpOnly = rawLine.startsWith('#HttpOnly_');
      const line = isHttpOnly ? rawLine.slice('#HttpOnly_'.length) : rawLine;
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const cols = line.split('\t');
      if (cols.length < 7) continue;
      const domain = cols[0].toLowerCase().trim();
      const name = cols[5].replace(/[\r\n;=]/g, '').trim();
      const val = cols[6].replace(/[\r\n;]/g, '').trim();
      if (!name || !val || !/^[a-zA-Z0-9._-]+$/.test(name)) continue;
      const joined = ['.youtube.com', 'TRUE', cols[2].replace(/[\r\n]/g, '') || '/', cols[3].trim() === 'FALSE' ? 'FALSE' : 'TRUE', cols[4].replace(/[^0-9]/g, '') || '0', name, val].join('\t');
      const formatted = isHttpOnly ? `#HttpOnly_${joined}` : joined;
      if (
        domain === '.youtube.com' ||
        domain === 'youtube.com' ||
        domain === 'www.youtube.com' ||
        domain === 'm.youtube.com'
      ) {
        ytMap.set(name, formatted);
      } else if ((domain === '.google.com' || domain === 'google.com') && authNames.has(name)) {
        googleAuth.set(name, formatted);
      }
    }
    for (const [k, v] of googleAuth.entries()) {
      if (!ytMap.has(k)) ytMap.set(k, v);
    }
    if (ytMap.size === 0) return { cookieHeader, cleanup: noop };
    netscapeContent = ['# Netscape HTTP Cookie File', ...Array.from(ytMap.values())].join('\n') + '\n';
  } else {
    const lines = ['# Netscape HTTP Cookie File'];
    for (const pair of cookieHeader.split(';')) {
      const idx = pair.indexOf('=');
      if (idx <= 0) continue;
      const name = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      if (name && val) {
        lines.push(`.youtube.com\tTRUE\t/\tTRUE\t0\t${name}\t${val}`);
      }
    }
    if (lines.length <= 1) return { cookieHeader, cleanup: noop };
    netscapeContent = lines.join('\n') + '\n';
  }

  const dest = path.join(os.tmpdir(), `livetube_req_cookies_${crypto.randomBytes(10).toString('hex')}.txt`);
  try {
    fs.writeFileSync(dest, netscapeContent, { mode: 0o600 });
    return {
      filePath: dest,
      cookieHeader,
      cleanup: () => {
        try {
          fs.rmSync(dest, { force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    };
  } catch {
    return { cookieHeader, cleanup: noop };
  }
}

const QUALITY_MAP: Record<
  string,
  { format: string; ext: string; maxHeight: number; contentType: string; audioOnly: boolean; mergeToMp4: boolean }
> = {
  best: {
    format: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
    ext: 'mp4',
    maxHeight: 2160,
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '1080': {
    format: 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/best',
    ext: 'mp4',
    maxHeight: 1080,
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '720': {
    format: 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/best',
    ext: 'mp4',
    maxHeight: 720,
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '480': {
    format: 'bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/bv*[height<=480]+ba/b[height<=480]/best',
    ext: 'mp4',
    maxHeight: 480,
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '360': {
    format: 'b[height<=360][ext=mp4]/bv*[height<=360]+ba/b[height<=360]/best',
    ext: 'mp4',
    maxHeight: 360,
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: false
  },
  audio_m4a: {
    format: 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio',
    ext: 'm4a',
    maxHeight: 0,
    contentType: 'audio/mp4',
    audioOnly: true,
    mergeToMp4: false
  },
  audio_opus: {
    format: 'bestaudio[ext=webm]/bestaudio[acodec=opus]/bestaudio',
    ext: 'webm',
    maxHeight: 0,
    contentType: 'audio/webm',
    audioOnly: true,
    mergeToMp4: false
  }
};

function buildBaseYtDlpArgs(
  info: YtDlpStatusInfo,
  client?: string,
  overrideCookiesPath?: string
): string[] {
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--js-runtimes',
    `node:${process.execPath}`
  ];
  if (info.ffmpegDir) {
    args.push('--ffmpeg-location', info.ffmpegDir);
  }
  const cookiesPath = overrideCookiesPath || getOptionalCookiesPath();
  if (cookiesPath) {
    args.push('--cookies', cookiesPath);
  }
  const proxy = getOptionalProxy();
  if (proxy) {
    args.push('--proxy', proxy);
  }
  if (client) {
    args.push('--extractor-args', `youtube:player_client=${client}`);
  }
  return args;
}

function classifyYtDlpError(stderr: string): { status: number; code: string; message: string } {
  const raw = stderr.trim();
  if (/Sign in to confirm you.?re not a bot/i.test(raw)) {
    return {
      status: 403,
      code: 'YT_BOT_CHECK',
      message: 'YouTube temporarily challenged this request. Falling back to the built-in stream downloader.'
    };
  }
  if (/Private video|Video unavailable|This video is unavailable/i.test(raw)) {
    return {
      status: 404,
      code: 'VIDEO_UNAVAILABLE',
      message: 'This video is private or unavailable for download.'
    };
  }
  if (/Requested format is not available/i.test(raw)) {
    return {
      status: 404,
      code: 'FORMAT_UNAVAILABLE',
      message: 'Requested quality is not available for this video. Try another quality.'
    };
  }
  const cleanLine = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('ERROR:'))
    .pop();
  return {
    status: 502,
    code: 'YTDLP_ERROR',
    message: (cleanLine || raw || 'Failed to download this video.').slice(0, 260)
  };
}

function runProcessToNull(
  cmd: string,
  args: string[],
  signal: AbortSignal
): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += String(chunk);
    });
    const onAbort = () => {
      if (!child.killed && child.exitCode === null) {
        child.kill('SIGTERM');
      }
    };
    signal.addEventListener('abort', onAbort, { once: true });
    child.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      resolve({ ok: false, stderr: err.message });
    });
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      resolve({ ok: code === 0, stderr });
    });
  });
}

function cleanupTempFiles(prefix: string) {
  try {
    const dir = path.dirname(prefix);
    const base = path.basename(prefix);
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith(base)) {
        fs.rm(path.join(dir, f), { force: true }, () => {});
      }
    }
  } catch {
    // ignore cleanup failures
  }
}

async function fetchMediaToFile(
  url: string,
  clientType: string | undefined,
  destPath: string,
  signal: AbortSignal
): Promise<boolean> {
  const key = (clientType || '').toUpperCase();
  const isMobile = key === 'IOS' || key === 'ANDROID' || key === 'ANDROID_VR';
  const buildHeaders = (withOrigin: boolean, range?: string): Record<string, string> => {
    const h: Record<string, string> = {
      'User-Agent': CLIENT_UA_MAP[key] || DESKTOP_UA,
      Accept: '*/*',
      'Accept-Encoding': 'identity'
    };
    if (withOrigin) {
      h.Referer = 'https://www.youtube.com/';
      h.Origin = 'https://www.youtube.com';
    }
    if (range) h.Range = range;
    return h;
  };

  // Probe using chunked Range so YouTube serves at full CDN speed instead of ~32KB/s throttling
  const CHUNK_SIZE = 4 * 1024 * 1024;
  let useOrigin = !isMobile;
  let firstRes = await fetch(url, {
    headers: buildHeaders(useOrigin, `bytes=0-${CHUNK_SIZE - 1}`),
    signal
  });
  if (firstRes.status === 403) {
    useOrigin = !useOrigin;
    firstRes = await fetch(url, {
      headers: buildHeaders(useOrigin, `bytes=0-${CHUNK_SIZE - 1}`),
      signal
    });
  }
  if (!firstRes.ok || !firstRes.body) {
    throw new Error(`Upstream HTTP ${firstRes.status}`);
  }

  const out = fs.createWriteStream(destPath);
  const contentRange = firstRes.headers.get('content-range');
  const totalMatch = contentRange?.match(/\/(\d+)$/);
  const totalBytes = totalMatch ? Number(totalMatch[1]) : 0;

  if (firstRes.status === 206 && totalBytes > CHUNK_SIZE) {
    const firstBuf = Buffer.from(await firstRes.arrayBuffer());
    out.write(firstBuf);
    let offset = firstBuf.length;
    while (offset < totalBytes) {
      if (signal.aborted) {
        out.destroy();
        throw new Error('Aborted');
      }
      const end = Math.min(offset + CHUNK_SIZE - 1, totalBytes - 1);
      const r = await fetch(url, {
        headers: buildHeaders(useOrigin, `bytes=${offset}-${end}`),
        signal
      });
      if (!r.ok) {
        out.destroy();
        throw new Error(`Chunk HTTP ${r.status}`);
      }
      const buf = Buffer.from(await r.arrayBuffer());
      out.write(buf);
      offset += buf.length;
      if (buf.length === 0) break;
    }
    await new Promise<void>((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
      out.end();
    });
    return true;
  }

  await pipeline(Readable.fromWeb(firstRes.body as any), out, { signal });
  return true;
}

function streamFileToResponse(
  filePath: string,
  contentType: string,
  safeFilename: string,
  engineHeader: string,
  tmpPrefix: string,
  res: express.Response
) {
  const stat = fs.statSync(filePath);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Accept-Ranges', 'none');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-LiveTube-Engine', engineHeader);

  const readStream = fs.createReadStream(filePath);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    cleanupTempFiles(tmpPrefix);
  };
  readStream.on('close', cleanup);
  readStream.on('error', () => {
    cleanup();
    if (!res.headersSent) res.status(500).json({ error: 'Failed reading downloaded file.' });
    else res.end();
  });
  res.on('close', () => {
    if (!res.writableEnded) {
      readStream.destroy();
    }
    cleanup();
  });
  readStream.pipe(res);
}

/**
 * 100% self-contained server-side HD downloader using InnerTube + local ffmpeg stream-copy muxing.
 * Zero external bridges, zero user installs required.
 */
interface HdDownloadOutcome {
  ok: boolean;
  reason?: 'bot_check' | 'unavailable';
}

async function handleSelfContainedHdDownload(
  videoId: string,
  spec: (typeof QUALITY_MAP)[string],
  safeFilename: string,
  ffmpegPath: string | undefined,
  signal: AbortSignal,
  res: express.Response,
  userCookieHeader?: string
): Promise<HdDownloadOutcome> {
  const resolved = await fetchInnerTubePlayer(videoId, userCookieHeader);
  if (!resolved) {
    return { ok: false, reason: 'unavailable' };
  }
  if (!resolved.videoStreams?.length && !resolved.audioStreams?.length) {
    return { ok: false, reason: resolved.requiresSignIn ? 'bot_check' : 'unavailable' };
  }

  const audioPool: any[] = (resolved.audioStreams || []).filter((a: any) => a?.url);
  if (spec.audioOnly) {
    const preferOpus = spec.ext === 'webm';
    const matching = audioPool.filter((a) =>
      preferOpus ? /webm|opus/i.test(a.mimeType || '') : /mp4|m4a/i.test(a.mimeType || '')
    );
    const chosen = (matching.length > 0 ? matching : audioPool).sort(
      (a, b) => (b.bitrate || 0) - (a.bitrate || 0)
    )[0];
    if (!chosen) return { ok: false, reason: 'unavailable' };

    const tmpPrefix = path.join(os.tmpdir(), `livetube_hd_${crypto.randomBytes(8).toString('hex')}`);
    const outFile = `${tmpPrefix}.${spec.ext}`;
    try {
      await fetchMediaToFile(chosen.url, chosen.clientType, outFile, signal);
      if (signal.aborted) {
        cleanupTempFiles(tmpPrefix);
        return { ok: true };
      }
      streamFileToResponse(outFile, spec.contentType, safeFilename, 'builtin-audio', tmpPrefix, res);
      return { ok: true };
    } catch {
      cleanupTempFiles(tmpPrefix);
      return { ok: false, reason: 'unavailable' };
    }
  }

  const videoPool: any[] = (resolved.videoStreams || []).filter((v: any) => v?.url);
  const muxedCandidates = videoPool
    .filter((v) => !v.isVideoOnly && /mp4/i.test(v.mimeType || '') && v.height <= spec.maxHeight)
    .sort((a, b) => b.height - a.height || (b.bitrate || 0) - (a.bitrate || 0));

  // Fast path when 360p muxed is requested or ffmpeg isn't available
  if (muxedCandidates.length > 0 && (spec.maxHeight <= 360 || !ffmpegPath || audioPool.length === 0)) {
    const chosen = muxedCandidates[0];
    const tmpPrefix = path.join(os.tmpdir(), `livetube_hd_${crypto.randomBytes(8).toString('hex')}`);
    const outFile = `${tmpPrefix}.mp4`;
    try {
      await fetchMediaToFile(chosen.url, chosen.clientType, outFile, signal);
      if (signal.aborted) {
        cleanupTempFiles(tmpPrefix);
        return { ok: true };
      }
      streamFileToResponse(outFile, 'video/mp4', safeFilename, 'builtin-muxed', tmpPrefix, res);
      return { ok: true };
    } catch {
      cleanupTempFiles(tmpPrefix);
      return { ok: false, reason: 'unavailable' };
    }
  }

  if (!ffmpegPath || audioPool.length === 0) return { ok: false, reason: 'unavailable' };

  // Prefer H.264 MP4 video-only so stream-copy into MP4 is instantaneous & plays everywhere
  const h264WithinCap = videoPool
    .filter(
      (v) =>
        v.isVideoOnly &&
        /mp4/i.test(v.mimeType || '') &&
        /avc1|h264/i.test(v.codec || '') &&
        v.height <= spec.maxHeight
    )
    .sort((a, b) => b.height - a.height || (b.fps || 0) - (a.fps || 0));
  const anyMp4WithinCap = videoPool
    .filter((v) => v.isVideoOnly && /mp4/i.test(v.mimeType || '') && v.height <= spec.maxHeight)
    .sort((a, b) => b.height - a.height || (b.fps || 0) - (a.fps || 0));
  const bestVid = h264WithinCap[0] || anyMp4WithinCap[0] || muxedCandidates[0];
  const m4aAudios = audioPool
    .filter((a) => /mp4|m4a/i.test(a.mimeType || ''))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const bestAud = m4aAudios[0] || audioPool[0];
  if (!bestVid || !bestAud) return { ok: false, reason: 'unavailable' };

  const tmpPrefix = path.join(os.tmpdir(), `livetube_hd_${crypto.randomBytes(8).toString('hex')}`);
  const vidFile = `${tmpPrefix}_v.mp4`;
  const audFile = `${tmpPrefix}_a.m4a`;
  const outFile = `${tmpPrefix}_out.mp4`;
  try {
    await Promise.all([
      fetchMediaToFile(bestVid.url, bestVid.clientType, vidFile, signal),
      fetchMediaToFile(bestAud.url, bestAud.clientType, audFile, signal)
    ]);
    if (signal.aborted) {
      cleanupTempFiles(tmpPrefix);
      return { ok: true };
    }
    const muxRes = await runProcessToNull(
      ffmpegPath,
      ['-y', '-i', vidFile, '-i', audFile, '-c', 'copy', '-movflags', '+faststart', outFile],
      signal
    );
    if (!muxRes.ok || !fs.existsSync(outFile)) {
      cleanupTempFiles(tmpPrefix);
      return { ok: false, reason: 'unavailable' };
    }
    streamFileToResponse(outFile, 'video/mp4', safeFilename, 'builtin-ffmpeg-hd', tmpPrefix, res);
    return { ok: true };
  } catch {
    cleanupTempFiles(tmpPrefix);
    return { ok: false, reason: 'unavailable' };
  }
}

async function createServer() {
  const app = express();

  app.use('/downloads', (req, res, next) => {
    if (/\.(mjs|bat|sh|apk)$/i.test(req.path)) {
      const base = path.basename(req.path).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${base}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/octet-stream');
    }
    next();
  });

  const ALLOWED_BROWSERS = new Set(['chrome', 'edge', 'firefox', 'brave', 'chromium', 'safari']);

  function detectInstalledBrowsers(): string[] {
    const home = os.homedir();
    const localAppData = process.env.LOCALAPPDATA || '';
    const appData = process.env.APPDATA || '';
    const candidates: Record<string, string[]> = {
      chrome: [
        path.join(home, '.config', 'google-chrome'),
        path.join(home, 'Library', 'Application Support', 'Google', 'Chrome'),
        localAppData ? path.join(localAppData, 'Google', 'Chrome', 'User Data') : ''
      ],
      edge: [
        path.join(home, '.config', 'microsoft-edge'),
        path.join(home, 'Library', 'Application Support', 'Microsoft Edge'),
        localAppData ? path.join(localAppData, 'Microsoft', 'Edge', 'User Data') : ''
      ],
      firefox: [
        path.join(home, '.mozilla', 'firefox'),
        path.join(home, 'Library', 'Application Support', 'Firefox', 'Profiles'),
        appData ? path.join(appData, 'Mozilla', 'Firefox', 'Profiles') : ''
      ],
      brave: [
        path.join(home, '.config', 'BraveSoftware', 'Brave-Browser'),
        path.join(home, 'Library', 'Application Support', 'BraveSoftware', 'Brave-Browser'),
        localAppData ? path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data') : ''
      ],
      chromium: [
        path.join(home, '.config', 'chromium'),
        path.join(home, 'Library', 'Application Support', 'Chromium')
      ],
      safari: [
        path.join(home, 'Library', 'Cookies', 'Cookies.binarycookies'),
        path.join(home, 'Library', 'Containers', 'com.apple.Safari', 'Data', 'Library', 'Cookies')
      ]
    };
    return Object.entries(candidates)
      .filter(([, dirs]) => dirs.some((d) => d && fs.existsSync(d)))
      .map(([name]) => name);
  }

  app.get('/api/auth/browsers', async (req, res) => {
    const remoteIp = String(req.socket.remoteAddress || '');
    const isLoopback =
      remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1';
    if (!isLoopback) {
      return res.json({ localAvailable: false, browsers: [], mode: 'remote' });
    }
    const info = await detectYtDlp();
    const browsers = info.available ? detectInstalledBrowsers() : [];
    return res.json({
      localAvailable: info.available && browsers.length > 0,
      ytDlpAvailable: info.available,
      browsers,
      mode: 'local'
    });
  });

  // Loopback-only one-click YouTube browser login sync (no .txt file export required when self-hosting locally)
  app.post('/api/auth/browser-sync', async (req, res) => {
    const remoteIp = String(req.socket.remoteAddress || '');
    const isLoopback =
      remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1';
    if (!isLoopback) {
      return res.status(403).json({
        error: 'One-click browser sign-in is only available when running LiveTube locally on your own computer.',
        code: 'LOCAL_ONLY'
      });
    }

    const browser = String(req.query.browser || '').trim().toLowerCase();
    if (!ALLOWED_BROWSERS.has(browser)) {
      return res.status(400).json({ error: 'Unsupported browser selected.' });
    }

    const info = await detectYtDlp();
    if (!info.available || !info.binaryPath) {
      return res.status(501).json({
        error: 'yt-dlp is not available on this server yet.',
        code: 'NO_YTDLP'
      });
    }

    const installed = detectInstalledBrowsers();
    if (!installed.includes(browser)) {
      return res.status(404).json({
        error: `${browser} is not installed on this server (${installed.length > 0 ? `found: ${installed.join(', ')}` : 'no desktop browser profiles found — run LiveTube on your PC for direct browser sign-in'}).`,
        code: 'NO_BROWSER_PROFILE'
      });
    }

    const tmpCookiesPath = path.join(
      os.tmpdir(),
      `lt-browser-sync-${crypto.randomBytes(10).toString('hex')}.txt`
    );
    try {
      const baseArgs = info.usePython ? ['-m', 'yt_dlp'] : [];
      const args = [
        ...baseArgs,
        '--quiet',
        '--no-warnings',
        '--simulate',
        '--flat-playlist',
        '--cookies-from-browser',
        browser,
        '--cookies',
        tmpCookiesPath,
        'https://www.youtube.com/feed/subscriptions'
      ];
      await new Promise<void>((resolve) => {
        execFile(
          info.binaryPath!,
          args,
          { timeout: 20000, maxBuffer: 4 * 1024 * 1024 },
          () => {
            // yt-dlp writes the cookie jar even if the target URL reports login-required/exit 1
            resolve();
          }
        );
      });

      if (!fs.existsSync(tmpCookiesPath)) {
        return res.status(404).json({
          error: `No YouTube cookies found in ${browser}. Sign in to youtube.com in ${browser} first, then try again.`
        });
      }

      const raw = fs.readFileSync(tmpCookiesPath, 'utf8');
      const filteredLines: string[] = ['# Netscape HTTP Cookie File'];
      const seen = new Set<string>();
      let hasAuthCookie = false;
      const YT_AUTH_NAMES = new Set([
        'SAPISID',
        '__Secure-3PAPISID',
        '__Secure-1PAPISID',
        'SID',
        '__Secure-1PSID',
        '__Secure-3PSID',
        'LOGIN_INFO'
      ]);
      for (const line of raw.split(/\r?\n/)) {
        if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
        const clean = line.startsWith('#HttpOnly_') ? line.slice('#HttpOnly_'.length) : line;
        const parts = clean.split('\t');
        if (parts.length < 7) continue;
        const domain = parts[0].toLowerCase().trim();
        const name = parts[5].trim();
        const value = parts[6].trim();
        const isYt = domain === 'youtube.com' || domain.endsWith('.youtube.com');
        const isGoogleAuthFallback =
          (domain === 'google.com' || domain === '.google.com') && YT_AUTH_NAMES.has(name);
        if (!isYt && !isGoogleAuthFallback) continue;
        const key = `${domain}:${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (YT_AUTH_NAMES.has(name) && value.length > 0) hasAuthCookie = true;
        filteredLines.push(line);
      }

      const cookieCount = filteredLines.length - 1;
      if (cookieCount === 0) {
        return res.status(404).json({
          error: `No YouTube session found in ${browser}. Sign in to youtube.com in ${browser} first.`
        });
      }

      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        ok: true,
        browser,
        cookieCount,
        hasAuthCookie,
        cookiesText: filteredLines.join('\n')
      });
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (/could not find .* cookies|database|not found|failed to decrypt/i.test(msg)) {
        return res.status(400).json({
          error: `Could not read ${browser} cookies. Close ${browser} (if locked) and confirm you are signed in to youtube.com.`
        });
      }
      return res.status(500).json({
        error: msg.slice(0, 220) || `Unable to sync session from ${browser}.`
      });
    } finally {
      try {
        if (fs.existsSync(tmpCookiesPath)) fs.unlinkSync(tmpCookiesPath);
      } catch {
        // ignore cleanup error
      }
    }
  });

  // Self-contained download engine status (reports ready if yt-dlp OR built-in ffmpeg muxer is available)
  app.get('/api/ytdlp/status', async (_req, res) => {
    const info = await detectYtDlp();
    const builtInReady = Boolean(info.ffmpegPath);
    return res.json({
      available: info.available || builtInReady,
      ytDlpAvailable: info.available,
      ffmpegAvailable: builtInReady,
      version: info.version || (builtInReady ? 'HD Built-in' : undefined),
      mode: info.available ? 'local-yt-dlp' : builtInReady ? 'builtin' : 'builtin',
      hasCookies: Boolean(getOptionalCookiesPath()),
      hasProxy: Boolean(getOptionalProxy()),
      binarySource: info.binarySource || (builtInReady ? 'ffmpeg-muxer' : undefined)
    });
  });

  // Direct self-contained InnerTube + ffmpeg HD muxing endpoint
  app.get('/api/download-hd', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID.' });
    }
    const audioOnlyQuery = String(req.query.audioOnly || '0') === '1';
    const rawQuality = String(req.query.quality || (audioOnlyQuery ? 'audio_m4a' : '720')).trim();
    const spec =
      QUALITY_MAP[rawQuality] || (audioOnlyQuery ? QUALITY_MAP.audio_m4a : QUALITY_MAP['720']);
    const rawName = String(req.query.filename || `${videoId}.${spec.ext}`);
    const safeBase = rawName
      .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 70);
    const safeFilename = `${safeBase || videoId}.${spec.ext}`;

    const info = await detectYtDlp();
    const userCookieHeader = parseIncomingYtCookiesHeader(req.headers['x-youtube-cookies']);
    res.setHeader('Cache-Control', 'private, no-store');
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const outcome = await handleSelfContainedHdDownload(
      videoId,
      spec,
      safeFilename,
      info.ffmpegPath,
      controller.signal,
      res,
      userCookieHeader
    );
    if (!outcome.ok && !res.headersSent && !controller.signal.aborted) {
      if (outcome.reason === 'bot_check') {
        return res.status(403).json({
          error: 'YouTube requested sign-in verification for this video or server IP. Add your YouTube session cookies in Sign In / Profile, or configure YTDLP_COOKIES_BASE64 / YTDLP_PROXY on your server.',
          code: 'YT_BOT_CHECK'
        });
      }
      return res.status(502).json({ error: 'Unable to prepare this video for download right now.' });
    }
  });

  // Primary self-contained HD downloader: yt-dlp (+ ffmpeg) with automatic built-in InnerTube + ffmpeg fallback!
  app.get('/api/ytdlp/download', async (req, res) => {
    const info = await detectYtDlp();
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID.' });
    }
    const audioOnlyQuery = String(req.query.audioOnly || '0') === '1';
    const rawQuality = String(req.query.quality || (audioOnlyQuery ? 'audio_m4a' : '720')).trim();
    const spec =
      QUALITY_MAP[rawQuality] || (audioOnlyQuery ? QUALITY_MAP.audio_m4a : QUALITY_MAP['720']);

    const rawName = String(req.query.filename || `${videoId}.${spec.ext}`);
    const safeBase = rawName
      .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 70);
    const safeFilename = `${safeBase || videoId}.${spec.ext}`;
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

    res.setHeader('Cache-Control', 'private, no-store');
    const reqCookies = writeRequestCookiesTempFile(req.headers['x-youtube-cookies']);
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    // If yt-dlp binary is missing on this host, go straight to the built-in InnerTube + ffmpeg muxer
    if (!info.available || !info.binaryPath) {
      try {
        const outcome = await handleSelfContainedHdDownload(
          videoId,
          spec,
          safeFilename,
          info.ffmpegPath,
          controller.signal,
          res,
          reqCookies.cookieHeader
        );
        if (!outcome.ok && !res.headersSent && !controller.signal.aborted) {
          if (outcome.reason === 'bot_check') {
            return res.status(403).json({
              error: 'YouTube requested sign-in verification for this video or server IP. Add your YouTube session cookies in Sign In / Profile, or configure YTDLP_COOKIES_BASE64 / YTDLP_PROXY on your server.',
              code: 'YT_BOT_CHECK'
            });
          }
          return res.status(502).json({ error: 'Download failed for this video.' });
        }
      } finally {
        reqCookies.cleanup();
      }
      return;
    }

    const tmpId = crypto.randomBytes(8).toString('hex');
    const tmpPrefix = path.join(os.tmpdir(), `livetube_ytdlp_${tmpId}`);
    const outTemplate = `${tmpPrefix}.%(ext)s`;
    const activeCookiesPath = reqCookies.filePath || getOptionalCookiesPath();
    const clientsToTry = activeCookiesPath ? [''] : ['', 'android_vr,ios'];
    let lastStderr = '';
    let succeeded = false;

    try {
      for (const client of clientsToTry) {
        if (controller.signal.aborted) break;
        const baseArgs = [...buildBaseYtDlpArgs(info, client || undefined, reqCookies.filePath), '-f', spec.format];
        if (spec.mergeToMp4) {
          baseArgs.push('--merge-output-format', 'mp4');
        }
        baseArgs.push('-o', outTemplate, ytUrl);

        const cmd = info.usePython ? 'python3' : info.binaryPath;
        const args = info.usePython ? [info.binaryPath, ...baseArgs] : baseArgs;
        const result = await runProcessToNull(cmd, args, controller.signal);
        if (result.ok) {
          succeeded = true;
          break;
        }
        lastStderr = result.stderr;
        if (/Private video|Video unavailable/i.test(lastStderr)) break;
      }

      if (controller.signal.aborted) {
        cleanupTempFiles(tmpPrefix);
        return;
      }

      // Automatic seamless fallback to built-in InnerTube + ffmpeg HD muxer if yt-dlp hits any error!
      if (!succeeded) {
        cleanupTempFiles(tmpPrefix);
        const fallbackOutcome = await handleSelfContainedHdDownload(
          videoId,
          spec,
          safeFilename,
          info.ffmpegPath,
          controller.signal,
          res,
          reqCookies.cookieHeader
        );
        if (fallbackOutcome.ok) return;
        const mapped = classifyYtDlpError(lastStderr);
        const message =
          mapped.code === 'YT_BOT_CHECK' || fallbackOutcome.reason === 'bot_check'
            ? 'YouTube is blocking anonymous downloads from this server IP (bot check or age-restricted). Add your YouTube session cookies in Sign In / Profile, or set YTDLP_COOKIES_BASE64 / YTDLP_PROXY on your server.'
            : mapped.message;
        if (!res.headersSent) {
          return res.status(mapped.status).json({ error: message, code: mapped.code });
        }
        return;
      }

      const tmpDir = path.dirname(tmpPrefix);
      const tmpBase = path.basename(tmpPrefix);
      const createdFiles = fs
        .readdirSync(tmpDir)
        .filter((f) => f.startsWith(tmpBase) && !f.endsWith('.part') && !f.endsWith('.ytdl'))
        .map((f) => path.join(tmpDir, f));

      if (createdFiles.length === 0) {
        const fallbackOutcome = await handleSelfContainedHdDownload(
          videoId,
          spec,
          safeFilename,
          info.ffmpegPath,
          controller.signal,
          res
        );
        if (fallbackOutcome.ok) return;
        return res.status(502).json({ error: 'Download produced no output file.' });
      }

      const outputFile = createdFiles[0];
      const ext = path.extname(outputFile).replace('.', '').toLowerCase() || spec.ext;
      const finalContentType =
        ext === 'mp4'
          ? 'video/mp4'
          : ext === 'm4a'
            ? 'audio/mp4'
            : ext === 'webm'
              ? spec.audioOnly
                ? 'audio/webm'
                : 'video/webm'
              : ext === 'mp3'
                ? 'audio/mpeg'
                : spec.contentType;

      streamFileToResponse(
        outputFile,
        finalContentType,
        safeFilename,
        info.version || 'yt-dlp',
        tmpPrefix,
        res
      );
    } catch (err: any) {
      cleanupTempFiles(tmpPrefix);
      if (!res.headersSent) {
        res.status(500).json({ error: err?.message || 'Download execution failed.' });
      }
    } finally {
      reqCookies.cleanup();
    }
  });

  app.use(createApiApp());
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', port: 3000 },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'client');
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    void detectYtDlp().then((info) => {
      console.log(
        `LiveTube server running on http://0.0.0.0:${port} (yt-dlp: ${
          info.available ? `${info.version} [${info.binarySource}${info.usePython ? '+python3' : ''}]` : 'not found'
        }, ffmpeg: ${info.ffmpegPath ? 'ready' : 'not found'})`
      );
    });
  });
}

createServer().catch((err) => {
  console.error('Failed to start LiveTube server:', err);
  process.exit(1);
});
