/**
 * Offline media storage for LiveTube PWA (IndexedDB with automatic Cache API fallback).
 * Stores real video/audio Blobs persistently inside the browser so downloaded media
 * plays back cleanly offline with full seeking and background controls.
 */

import { getYtCookieRequestHeaders } from '../utils/ytSession';

const DB_NAME = 'livetube_offline_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';
const CACHE_NAME = 'livetube_offline_cache_v1';
const CACHE_PREFIX = '/__livetube_offline__/';

export interface StoredOfflineBlob {
  id: string;
  videoId: string;
  blob: Blob;
  mimeType: string;
  isAudioOnly: boolean;
  sizeBytes: number;
  savedAt: number;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  offlineCount: number;
  offlineBytes: number;
  storageEngine?: 'indexeddb' | 'cache';
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as any).name || '');
  const code = (err as any).code;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    let settled = false;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('videoId', 'videoId', { unique: false });
      }
    };
    req.onblocked = () => {
      if (!settled) {
        settled = true;
        reject(new Error('Offline storage is busy in another tab. Please close extra tabs and retry.'));
      }
    };
    req.onsuccess = () => {
      if (settled) {
        req.result.close();
        return;
      }
      settled = true;
      resolve(req.result);
    };
    req.onerror = () => {
      if (!settled) {
        settled = true;
        reject(req.error || new Error('Failed to open offline storage.'));
      }
    };
  });
}

function cacheUrlForId(id: string): string {
  return `${CACHE_PREFIX}${encodeURIComponent(id)}`;
}

async function saveToCacheFallback(entry: StoredOfflineBlob): Promise<void> {
  if (typeof caches === 'undefined') {
    throw new Error('Offline storage is unavailable in this browser context. Try Save to device instead.');
  }
  const cache = await caches.open(CACHE_NAME);
  const headers = new Headers({
    'Content-Type': entry.mimeType || entry.blob.type || 'application/octet-stream',
    'X-LT-Id': encodeURIComponent(entry.id),
    'X-LT-VideoId': entry.videoId,
    'X-LT-Audio': entry.isAudioOnly ? '1' : '0',
    'X-LT-Size': String(entry.sizeBytes || entry.blob.size || 0),
    'X-LT-SavedAt': String(entry.savedAt)
  });
  await cache.put(cacheUrlForId(entry.id), new Response(entry.blob, { headers }));
}

async function readFromCacheFallback(id: string): Promise<StoredOfflineBlob | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(cacheUrlForId(id));
    if (!res) return null;
    const blob = await res.blob();
    const mimeType = res.headers.get('Content-Type') || blob.type || 'video/mp4';
    return {
      id: decodeURIComponent(res.headers.get('X-LT-Id') || id),
      videoId: res.headers.get('X-LT-VideoId') || '',
      blob,
      mimeType,
      isAudioOnly: res.headers.get('X-LT-Audio') === '1',
      sizeBytes: Number(res.headers.get('X-LT-Size')) || blob.size,
      savedAt: Number(res.headers.get('X-LT-SavedAt')) || Date.now()
    };
  } catch {
    return null;
  }
}

async function listCacheFallbackEntries(): Promise<
  Array<{ id: string; videoId: string; sizeBytes: number; isAudioOnly: boolean; savedAt: number }>
> {
  if (typeof caches === 'undefined') return [];
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    const rows: Array<{ id: string; videoId: string; sizeBytes: number; isAudioOnly: boolean; savedAt: number }> = [];
    for (const req of keys) {
      const res = await cache.match(req);
      if (!res) continue;
      rows.push({
        id: decodeURIComponent(res.headers.get('X-LT-Id') || ''),
        videoId: res.headers.get('X-LT-VideoId') || '',
        sizeBytes: Number(res.headers.get('X-LT-Size')) || 0,
        isAudioOnly: res.headers.get('X-LT-Audio') === '1',
        savedAt: Number(res.headers.get('X-LT-SavedAt')) || 0
      });
    }
    return rows.filter((r) => Boolean(r.id));
  } catch {
    return [];
  }
}

export async function saveOfflineBlob(entry: StoredOfflineBlob): Promise<void> {
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to save offline media.'));
        tx.onabort = () => reject(tx.error || new Error('Offline storage write was aborted.'));
      });
      return;
    } finally {
      db.close();
    }
  } catch (err) {
    if (isQuotaError(err)) {
      throw new Error('Device storage is full. Remove old downloads or use Save to device.');
    }
    // Fallback to Cache API in strict private tabs / iframe contexts where IndexedDB fails
    try {
      await saveToCacheFallback(entry);
    } catch (cacheErr) {
      if (isQuotaError(cacheErr)) {
        throw new Error('Device storage is full. Remove old downloads or use Save to device.');
      }
      throw new Error(
        (err instanceof Error && err.message) ||
          'Browser blocked offline storage. Use Save to device instead.'
      );
    }
  }
}

export async function getOfflineBlob(id: string): Promise<StoredOfflineBlob | null> {
  try {
    const db = await openOfflineDb();
    try {
      const found = await new Promise<StoredOfflineBlob | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve((req.result as StoredOfflineBlob) || null);
        req.onerror = () => reject(req.error);
      });
      if (found) return found;
    } finally {
      db.close();
    }
  } catch {
    // fall through to Cache API
  }
  return readFromCacheFallback(id);
}

export async function getOfflineBlobByVideoId(
  videoId: string,
  preferAudioOnly?: boolean
): Promise<StoredOfflineBlob | null> {
  const pickBest = (matches: StoredOfflineBlob[]) => {
    if (matches.length === 0) return null;
    if (preferAudioOnly !== undefined) {
      const exact = matches.find((m) => m.isAudioOnly === preferAudioOnly);
      if (exact) return exact;
    }
    return matches.sort((a, b) => b.savedAt - a.savedAt)[0];
  };

  try {
    const db = await openOfflineDb();
    try {
      const matches: StoredOfflineBlob[] = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const idx = tx.objectStore(STORE_NAME).index('videoId');
        const req = idx.getAll(videoId);
        req.onsuccess = () => resolve((req.result as StoredOfflineBlob[]) || []);
        req.onerror = () => reject(req.error);
      });
      const hit = pickBest(matches);
      if (hit) return hit;
    } finally {
      db.close();
    }
  } catch {
    // fall through to Cache API
  }

  const cachedMeta = (await listCacheFallbackEntries()).filter((m) => m.videoId === videoId);
  if (cachedMeta.length === 0) return null;
  cachedMeta.sort((a, b) => b.savedAt - a.savedAt);
  const chosen =
    (preferAudioOnly !== undefined && cachedMeta.find((m) => m.isAudioOnly === preferAudioOnly)) ||
    cachedMeta[0];
  return readFromCacheFallback(chosen.id);
}

export async function deleteOfflineBlob(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore cleanup failures
  }
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.delete(cacheUrlForId(id));
    } catch {
      // ignore cleanup failures
    }
  }
}

export async function clearAllOfflineBlobs(): Promise<void> {
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore cleanup failures
  }
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(CACHE_NAME);
    } catch {
      // ignore cleanup failures
    }
  }
}

export async function listOfflineBlobMeta(): Promise<
  Array<{ id: string; videoId: string; sizeBytes: number; isAudioOnly: boolean }>
> {
  const seen = new Set<string>();
  const combined: Array<{ id: string; videoId: string; sizeBytes: number; isAudioOnly: boolean }> = [];
  try {
    const db = await openOfflineDb();
    try {
      const rows = await new Promise<StoredOfflineBlob[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredOfflineBlob[]) || []);
        req.onerror = () => reject(req.error);
      });
      for (const r of rows) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        combined.push({
          id: r.id,
          videoId: r.videoId,
          sizeBytes: r.sizeBytes || r.blob?.size || 0,
          isAudioOnly: Boolean(r.isAudioOnly)
        });
      }
    } finally {
      db.close();
    }
  } catch {
    // ignore IndexedDB read errors and still read Cache API
  }
  const cacheRows = await listCacheFallbackEntries();
  for (const r of cacheRows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    combined.push({
      id: r.id,
      videoId: r.videoId,
      sizeBytes: r.sizeBytes,
      isAudioOnly: r.isAudioOnly
    });
  }
  return combined;
}

export async function getOfflineStorageEstimate(): Promise<StorageEstimateInfo> {
  const metas = await listOfflineBlobMeta();
  const offlineBytes = metas.reduce((sum, m) => sum + (m.sizeBytes || 0), 0);
  let usageBytes = offlineBytes;
  let quotaBytes = 0;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? offlineBytes;
      quotaBytes = est.quota ?? 0;
    }
  } catch {
    // ignore unsupported estimate API
  }
  return {
    usageBytes,
    quotaBytes,
    offlineCount: metas.length,
    offlineBytes,
    storageEngine: typeof indexedDB !== 'undefined' ? 'indexeddb' : 'cache'
  };
}

export function sanitizeDownloadFilename(title: string, ext: string): string {
  const clean = (title || 'livetube_media')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${clean || 'livetube_media'}.${ext.replace(/^\./, '').toLowerCase()}`;
}

export async function saveBlobToDevice(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface YtDlpStatus {
  available: boolean;
  ytDlpAvailable?: boolean;
  ffmpegAvailable?: boolean;
  version?: string;
  mode: 'local-bridge' | 'local-yt-dlp' | 'serverless' | 'builtin';
  baseUrl?: string;
  hasCookies?: boolean;
  hasProxy?: boolean;
  binarySource?: string;
}

export async function checkLocalBridgeStatus(_bridgeUrl: string): Promise<YtDlpStatus> {
  return checkYtDlpStatus();
}

export async function checkYtDlpStatus(_localBridgeUrl?: string): Promise<YtDlpStatus> {
  try {
    const r = await fetch('/api/ytdlp/status');
    if (!r.ok) return { available: false, mode: 'builtin' };
    const data = await r.json();
    return {
      available: Boolean(data.available || data.ffmpegAvailable),
      ytDlpAvailable: Boolean(data.ytDlpAvailable),
      ffmpegAvailable: Boolean(data.ffmpegAvailable),
      version: typeof data.version === 'string' ? data.version : undefined,
      mode: data.mode || (data.available ? 'local-yt-dlp' : 'builtin'),
      baseUrl: '',
      hasCookies: Boolean(data.hasCookies),
      hasProxy: Boolean(data.hasProxy),
      binarySource: typeof data.binarySource === 'string' ? data.binarySource : undefined
    };
  } catch {
    return { available: false, mode: 'builtin' };
  }
}

export interface DownloadOfflineOptions {
  downloadId: string;
  videoId: string;
  streamUrl: string;
  mimeType: string;
  filename: string;
  isAudioOnly: boolean;
  expectedTotalBytes?: number;
  clientType?: string;
  useYtDlp?: boolean;
  ytdlpBaseUrl?: string;
  quality?: string;
  signal?: AbortSignal;
  onProgress?: (downloadedBytes: number, totalBytes: number) => void;
}

function isErrorContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.startsWith('text/html') ||
    lower.startsWith('text/plain') ||
    lower.startsWith('application/json')
  );
}

async function readErrorFromResponse(res: Response): Promise<string> {
  let detail = `HTTP ${res.status}`;
  try {
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const errJson = await res.json();
      if (typeof errJson?.error === 'string' && errJson.error.trim()) {
        detail = errJson.error.trim();
      }
    } else {
      const txt = (await res.text()).trim();
      if (txt && txt.length < 240 && !txt.startsWith('<')) detail = txt;
    }
  } catch {
    // keep fallback HTTP status
  }
  return detail;
}

async function fetchStreamWithProgress(
  url: string,
  fallbackMime: string,
  expectedTotalBytes: number,
  signal: AbortSignal | undefined,
  onProgress?: (downloadedBytes: number, totalBytes: number) => void
): Promise<{ blob: Blob; mimeType: string; sizeBytes: number }> {
  const res = await fetch(url, {
    signal,
    headers: url.startsWith('/api/') ? getYtCookieRequestHeaders(url) : undefined
  });
  const rawCt = res.headers.get('content-type') || '';
  if (!res.ok || isErrorContentType(rawCt)) {
    const msg = await readErrorFromResponse(res);
    throw new Error(msg || 'Download server returned an invalid media response.');
  }

  const contentType = rawCt || fallbackMime || 'application/octet-stream';
  const headerLen = Number(res.headers.get('content-length')) || 0;
  const totalBytes = headerLen > 0 ? headerLen : Math.max(0, expectedTotalBytes);

  if (!res.body) {
    const blob = await res.blob();
    if (blob.size < 1024) throw new Error('Downloaded file was unexpectedly empty.');
    onProgress?.(blob.size, Math.max(totalBytes, blob.size));
    return { blob, mimeType: blob.type || contentType, sizeBytes: blob.size };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastReport = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const now = Date.now();
      if (now - lastReport > 120) {
        lastReport = now;
        onProgress?.(loaded, Math.max(totalBytes, loaded));
      }
    }
  }

  if (loaded < 1024) {
    throw new Error('Downloaded stream was incomplete.');
  }

  const cleanMime = (contentType || fallbackMime).split(';')[0].trim() || (fallbackMime || 'video/mp4');
  const blob = new Blob(chunks as BlobPart[], { type: cleanMime });
  onProgress?.(blob.size, blob.size);
  return { blob, mimeType: cleanMime, sizeBytes: blob.size };
}

/**
 * Safe browser file download: validates the HTTP response is real media (never saves
 * a 126-byte JSON error page as video.mp4) and streams directly to disk.
 */
export async function downloadFileToDeviceWithFeedback(
  urls: string[],
  filename: string,
  fallbackMime: string,
  signal?: AbortSignal
): Promise<void> {
  let lastErr: Error | null = null;
  for (const url of urls) {
    if (!url) continue;
    try {
      const result = await fetchStreamWithProgress(url, fallbackMime, 0, signal);
      await saveBlobToDevice(result.blob, filename);
      return;
    } catch (e: any) {
      if (e?.name === 'AbortError') throw e;
      lastErr = e instanceof Error ? e : new Error(String(e || 'Download failed'));
    }
  }
  throw lastErr || new Error('Unable to download file right now.');
}

/**
 * 100% self-contained download waterfall:
 * 1. Website server yt-dlp + ffmpeg (/api/ytdlp/download)
 * 2. Website built-in InnerTube + ffmpeg HD muxer (/api/download-hd)
 * 3. Server stream download proxy (/api/proxy-download & /api/stream-proxy)
 * 4. Direct HTTPS stream URL fallback
 * Persists the resulting Blob into IndexedDB (or Cache API fallback) for offline playback.
 */
export async function downloadAndPersistOffline(
  opts: DownloadOfflineOptions
): Promise<{ sizeBytes: number; mimeType: string; engine: 'stream' | 'yt-dlp' }> {
  const attempts: Array<{ url: string; engine: 'stream' | 'yt-dlp' }> = [];

  if (/^[a-zA-Z0-9_-]{11}$/.test(opts.videoId)) {
    const q = new URLSearchParams({
      videoId: opts.videoId,
      audioOnly: opts.isAudioOnly ? '1' : '0',
      filename: opts.filename
    });
    if (opts.quality) q.set('quality', opts.quality);
    if (opts.useYtDlp) {
      attempts.push({
        url: `/api/ytdlp/download?${q.toString()}`,
        engine: 'yt-dlp'
      });
    }
    attempts.push({
      url: `/api/download-hd?${q.toString()}`,
      engine: 'stream'
    });
  }

  if (opts.streamUrl) {
    const proxyParams = new URLSearchParams({
      url: opts.streamUrl,
      filename: opts.filename
    });
    if (opts.clientType) proxyParams.set('client', opts.clientType);
    attempts.push({
      url: `/api/proxy-download?${proxyParams.toString()}`,
      engine: 'stream'
    });
    attempts.push({
      url: `/api/stream-proxy?${proxyParams.toString()}`,
      engine: 'stream'
    });
    if (opts.streamUrl.startsWith('https://')) {
      attempts.push({ url: opts.streamUrl, engine: 'stream' });
    }
  }

  if (attempts.length === 0) {
    throw new Error('No downloadable stream source available for this video.');
  }

  let lastError: Error | null = null;
  let botCheckError: Error | null = null;
  for (const attempt of attempts) {
    if (opts.signal?.aborted) {
      throw new DOMException('Download cancelled', 'AbortError');
    }
    try {
      const result = await fetchStreamWithProgress(
        attempt.url,
        opts.mimeType,
        opts.expectedTotalBytes || 0,
        opts.signal,
        opts.onProgress
      );
      await saveOfflineBlob({
        id: opts.downloadId,
        videoId: opts.videoId,
        blob: result.blob,
        mimeType: result.mimeType,
        isAudioOnly: opts.isAudioOnly,
        sizeBytes: result.sizeBytes,
        savedAt: Date.now()
      });
      return {
        sizeBytes: result.sizeBytes,
        mimeType: result.mimeType,
        engine: attempt.engine
      };
    } catch (e: any) {
      if (e?.name === 'AbortError') throw e;
      const errObj = e instanceof Error ? e : new Error(String(e || 'Download failed'));
      if (/bot check|anonymous downloads|sign in to confirm/i.test(errObj.message)) {
        botCheckError = errObj;
      }
      lastError = errObj;
    }
  }

  throw botCheckError || lastError || new Error('Unable to download media for offline playback.');
}
