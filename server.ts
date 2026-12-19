import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createApiApp } from './api/index';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface YtDlpStatusInfo {
  checkedAt: number;
  available: boolean;
  version?: string;
  binaryPath?: string;
  binarySource?: 'env' | 'local-bin' | 'system';
  ffmpegDir?: string;
}

let cachedYtDlp: YtDlpStatusInfo = {
  checkedAt: 0,
  available: false
};

function resolveYtDlpCandidates(): Array<{ bin: string; source: 'env' | 'local-bin' | 'system' }> {
  const candidates: Array<{ bin: string; source: 'env' | 'local-bin' | 'system' }> = [];
  if (process.env.YTDLP_PATH?.trim()) {
    candidates.push({ bin: process.env.YTDLP_PATH.trim(), source: 'env' });
  }
  const localCwd = path.resolve(process.cwd(), 'bin', 'yt-dlp');
  const localDir = path.resolve(__dirname, 'bin', 'yt-dlp');
  if (fs.existsSync(localCwd)) {
    candidates.push({ bin: localCwd, source: 'local-bin' });
  } else if (fs.existsSync(localDir)) {
    candidates.push({ bin: localDir, source: 'local-bin' });
  }
  candidates.push({ bin: 'yt-dlp', source: 'system' });
  return candidates;
}

function findFfmpegDir(): string | undefined {
  const paths = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'];
  for (const p of paths) {
    if (fs.existsSync(p)) return path.dirname(p);
  }
  return undefined;
}

function probeBinary(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout.trim()) return resolve(null);
      resolve(stdout.trim().slice(0, 40));
    });
  });
}

async function detectYtDlp(): Promise<YtDlpStatusInfo> {
  if (Date.now() - cachedYtDlp.checkedAt < 60_000) {
    return cachedYtDlp;
  }
  const ffmpegDir = findFfmpegDir();
  for (const candidate of resolveYtDlpCandidates()) {
    const version = await probeBinary(candidate.bin);
    if (version) {
      cachedYtDlp = {
        checkedAt: Date.now(),
        available: true,
        version,
        binaryPath: candidate.bin,
        binarySource: candidate.source,
        ffmpegDir
      };
      return cachedYtDlp;
    }
  }
  cachedYtDlp = { checkedAt: Date.now(), available: false, ffmpegDir };
  return cachedYtDlp;
}

let tempCookiesFile: string | null = null;

function getOptionalCookiesPath(): string | undefined {
  const p = process.env.YTDLP_COOKIES_PATH?.trim();
  if (p && fs.existsSync(p)) return p;

  if (tempCookiesFile && fs.existsSync(tempCookiesFile)) return tempCookiesFile;
  const b64 = process.env.YTDLP_COOKIES_BASE64?.trim();
  if (b64) {
    try {
      const decoded = Buffer.from(b64, 'base64').toString('utf8');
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
  const p = process.env.YTDLP_PROXY?.trim();
  if (!p) return undefined;
  return p;
}

const QUALITY_MAP: Record<
  string,
  { format: string; ext: string; contentType: string; audioOnly: boolean; mergeToMp4: boolean }
> = {
  best: {
    format: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
    ext: 'mp4',
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '1080': {
    format: 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/best',
    ext: 'mp4',
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '720': {
    format: 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/best',
    ext: 'mp4',
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '480': {
    format: 'bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/bv*[height<=480]+ba/b[height<=480]/best',
    ext: 'mp4',
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: true
  },
  '360': {
    format: 'b[height<=360][ext=mp4]/bv*[height<=360]+ba/b[height<=360]/best',
    ext: 'mp4',
    contentType: 'video/mp4',
    audioOnly: false,
    mergeToMp4: false
  },
  audio_m4a: {
    format: 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio',
    ext: 'm4a',
    contentType: 'audio/mp4',
    audioOnly: true,
    mergeToMp4: false
  },
  audio_opus: {
    format: 'bestaudio[ext=webm]/bestaudio[acodec=opus]/bestaudio',
    ext: 'webm',
    contentType: 'audio/webm',
    audioOnly: true,
    mergeToMp4: false
  }
};

function buildBaseYtDlpArgs(info: YtDlpStatusInfo, client?: string): string[] {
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
  const cookiesPath = getOptionalCookiesPath();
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
      message:
        'YouTube blocked this server IP ("Sign in to confirm you\'re not a bot"). Run LiveTube on your own computer to download with yt-dlp, or configure YTDLP_COOKIES_PATH / YTDLP_PROXY on this server.'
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
    message: (cleanLine || raw || 'yt-dlp failed to download this video.').slice(0, 260)
  };
}

function runYtDlpToFile(
  bin: string,
  args: string[],
  signal: AbortSignal
): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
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

async function createServer() {
  const app = express();

  // Serve downloadable local yt-dlp bridge files as clean attachments in local & preview mode
  app.use('/downloads', (req, res, next) => {
    if (/\.(mjs|bat|sh|apk)$/i.test(req.path)) {
      const base = path.basename(req.path).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${base}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/octet-stream');
    }
    next();
  });

  // Real yt-dlp integration (uses ./bin/yt-dlp, YTDLP_PATH, or system yt-dlp).
  // Kept strictly in server.ts so Vercel serverless api/index.ts remains 100% pure.
  app.get('/api/ytdlp/status', async (_req, res) => {
    const info = await detectYtDlp();
    return res.json({
      available: info.available,
      version: info.version,
      mode: info.available ? 'local-yt-dlp' : 'builtin',
      hasCookies: Boolean(getOptionalCookiesPath()),
      hasProxy: Boolean(getOptionalProxy()),
      binarySource: info.binarySource
    });
  });

  app.get('/api/ytdlp/download', async (req, res) => {
    const info = await detectYtDlp();
    if (!info.available || !info.binaryPath) {
      return res.status(501).json({ error: 'yt-dlp is not installed on this server.' });
    }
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

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const tmpId = crypto.randomBytes(8).toString('hex');
    const tmpPrefix = path.join(os.tmpdir(), `livetube_ytdlp_${tmpId}`);
    const outTemplate = `${tmpPrefix}.%(ext)s`;

    // Use default client first; if blocked with bot-check and no cookies configured,
    // try alternate mobile clients once before failing fast with a clear message.
    const clientsToTry = getOptionalCookiesPath() ? [''] : ['', 'android_vr,ios'];
    let lastStderr = '';
    let succeeded = false;

    try {
      for (const client of clientsToTry) {
        if (controller.signal.aborted) break;
        const args = [...buildBaseYtDlpArgs(info, client || undefined), '-f', spec.format];
        if (spec.mergeToMp4) {
          args.push('--merge-output-format', 'mp4');
        }
        args.push('-o', outTemplate, ytUrl);

        const result = await runYtDlpToFile(info.binaryPath, args, controller.signal);
        if (result.ok) {
          succeeded = true;
          break;
        }
        lastStderr = result.stderr;
        // Don't retry if unavailable or private
        if (/Private video|Video unavailable/i.test(lastStderr)) break;
      }

      if (controller.signal.aborted) {
        return;
      }

      if (!succeeded) {
        const mapped = classifyYtDlpError(lastStderr);
        if (!res.headersSent) {
          return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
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
        return res.status(502).json({ error: 'yt-dlp finished but produced no output file.' });
      }

      const outputFile = createdFiles[0];
      const stat = fs.statSync(outputFile);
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

      res.setHeader('Content-Type', finalContentType);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-YtDlp-Engine', info.version || '1');

      const readStream = fs.createReadStream(outputFile);
      const cleanup = () => cleanupTempFiles(tmpPrefix);
      readStream.on('close', cleanup);
      readStream.on('error', () => {
        cleanup();
        if (!res.headersSent) res.status(500).json({ error: 'Failed reading downloaded file.' });
        else res.end();
      });
      res.on('close', () => {
        readStream.destroy();
        cleanup();
      });
      readStream.pipe(res);
    } catch (err: any) {
      cleanupTempFiles(tmpPrefix);
      if (!res.headersSent) {
        res.status(500).json({ error: err?.message || 'yt-dlp execution failed.' });
      }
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
          info.available ? `${info.version} [${info.binarySource}]` : 'not found'
        })`
      );
    });
  });
}

createServer().catch((err) => {
  console.error('Failed to start LiveTube server:', err);
  process.exit(1);
});
