import express from 'express';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createApiApp } from './api/index';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedYtDlp: { checkedAt: number; available: boolean; version?: string } = {
  checkedAt: 0,
  available: false
};

function detectYtDlp(): Promise<{ available: boolean; version?: string }> {
  if (Date.now() - cachedYtDlp.checkedAt < 60_000) {
    return Promise.resolve({ available: cachedYtDlp.available, version: cachedYtDlp.version });
  }
  return new Promise((resolve) => {
    execFile('yt-dlp', ['--version'], { timeout: 3500 }, (err, stdout) => {
      if (err || !stdout.trim()) {
        cachedYtDlp = { checkedAt: Date.now(), available: false };
        resolve({ available: false });
      } else {
        const version = stdout.trim().slice(0, 40);
        cachedYtDlp = { checkedAt: Date.now(), available: true, version };
        resolve({ available: true, version });
      }
    });
  });
}

async function createServer() {
  const app = express();

  // Optional local yt-dlp integration (automatically activates if yt-dlp binary is installed on host).
  // Kept strictly in server.ts so Vercel serverless api/index.ts remains 100% pure.
  app.get('/api/ytdlp/status', async (_req, res) => {
    const info = await detectYtDlp();
    return res.json({
      available: info.available,
      version: info.version,
      mode: info.available ? 'local-yt-dlp' : 'builtin'
    });
  });

  app.get('/api/ytdlp/download', async (req, res) => {
    const info = await detectYtDlp();
    if (!info.available) {
      return res.status(501).json({ error: 'yt-dlp is not installed on this server.' });
    }
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID.' });
    }
    const audioOnly = String(req.query.audioOnly || '0') === '1';
    const rawName = String(req.query.filename || `${videoId}.${audioOnly ? 'm4a' : 'mp4'}`);
    const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);

    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const args = audioOnly
      ? ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '-o', '-', ytUrl]
      : ['-f', 'best[ext=mp4]/best', '--no-playlist', '-o', '-', ytUrl];

    const contentType = audioOnly ? 'audio/mp4' : 'video/mp4';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const child = spawn('yt-dlp', args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrBuf = '';
    child.stderr.on('data', (chunk) => {
      stderrBuf += String(chunk).slice(0, 500);
    });
    child.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to invoke yt-dlp.' });
      } else {
        res.end();
      }
    });
    child.on('close', (code) => {
      if (code !== 0 && !res.headersSent) {
        res.status(502).json({ error: stderrBuf.trim() || `yt-dlp exited with code ${code}` });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    res.on('close', () => {
      if (!child.killed && child.exitCode === null) {
        child.kill('SIGTERM');
      }
    });
    child.stdout.pipe(res);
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
    console.log(`LiveTube server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start LiveTube server:', err);
  process.exit(1);
});
