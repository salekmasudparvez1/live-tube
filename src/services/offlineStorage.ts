/**
 * IndexedDB-backed offline media storage for LiveTube PWA.
 * Stores real video/audio Blobs persistently on the device so downloaded media
 * plays back cleanly in airplane mode / offline with full seeking and lock-screen controls.
 */

const DB_NAME = 'livetube_offline_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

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
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('videoId', 'videoId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline storage.'));
  });
}

export async function saveOfflineBlob(entry: StoredOfflineBlob): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save offline media.'));
  });
}

export async function getOfflineBlob(id: string): Promise<StoredOfflineBlob | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredOfflineBlob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getOfflineBlobByVideoId(
  videoId: string,
  preferAudioOnly?: boolean
): Promise<StoredOfflineBlob | null> {
  try {
    const db = await openOfflineDb();
    const matches: StoredOfflineBlob[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('videoId');
      const req = idx.getAll(videoId);
      req.onsuccess = () => resolve((req.result as StoredOfflineBlob[]) || []);
      req.onerror = () => reject(req.error);
    });
    if (matches.length === 0) return null;
    if (preferAudioOnly !== undefined) {
      const exact = matches.find((m) => m.isAudioOnly === preferAudioOnly);
      if (exact) return exact;
    }
    return matches.sort((a, b) => b.savedAt - a.savedAt)[0];
  } catch {
    return null;
  }
}

export async function deleteOfflineBlob(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function clearAllOfflineBlobs(): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function listOfflineBlobMeta(): Promise<
  Array<{ id: string; videoId: string; sizeBytes: number; isAudioOnly: boolean }>
> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredOfflineBlob[]) || [];
        resolve(
          rows.map((r) => ({
            id: r.id,
            videoId: r.videoId,
            sizeBytes: r.sizeBytes || r.blob?.size || 0,
            isAudioOnly: Boolean(r.isAudioOnly)
          }))
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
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
    offlineBytes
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
  version?: string;
  mode: 'local-bridge' | 'local-yt-dlp' | 'serverless' | 'builtin';
  baseUrl?: string;
  hasCookies?: boolean;
  hasProxy?: boolean;
  binarySource?: string;
}

export async function checkLocalBridgeStatus(bridgeUrl: string): Promise<YtDlpStatus> {
  const clean = (bridgeUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return { available: false, mode: 'builtin' };
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 1600);
  try {
    const r = await fetch(`${clean}/api/ytdlp/status`, { signal: ctrl.signal });
    if (!r.ok) return { available: false, mode: 'builtin' };
    const data = await r.json();
    if (!data?.available) return { available: false, mode: 'builtin' };
    return {
      available: true,
      version: typeof data.version === 'string' ? data.version : undefined,
      mode: 'local-bridge',
      baseUrl: clean
    };
  } catch {
    return { available: false, mode: 'builtin' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkYtDlpStatus(localBridgeUrl?: string): Promise<YtDlpStatus> {
  // Prefer user's own local yt-dlp bridge when running (bypasses cloud IP bot-check!)
  if (localBridgeUrl) {
    const bridge = await checkLocalBridgeStatus(localBridgeUrl);
    if (bridge.available) return bridge;
  }
  try {
    const r = await fetch('/api/ytdlp/status');
    if (!r.ok) return { available: false, mode: 'builtin' };
    const data = await r.json();
    return {
      available: Boolean(data.available),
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

async function fetchStreamWithProgress(
  url: string,
  fallbackMime: string,
  expectedTotalBytes: number,
  signal: AbortSignal | undefined,
  onProgress?: (downloadedBytes: number, totalBytes: number) => void
): Promise<{ blob: Blob; mimeType: string; sizeBytes: number }> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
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
        if (txt && txt.length < 240) detail = txt;
      }
    } catch {
      // keep fallback HTTP status
    }
    throw new Error(detail);
  }
  const contentType = res.headers.get('content-type') || fallbackMime || 'application/octet-stream';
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
 * Downloads media bytes via yt-dlp (if available on local Node host), server stream proxy,
 * or direct browser fetch, then persists the Blob into IndexedDB for true offline playback.
 */
export async function downloadAndPersistOffline(
  opts: DownloadOfflineOptions
): Promise<{ sizeBytes: number; mimeType: string; engine: 'stream' | 'yt-dlp' }> {
  const attempts: Array<{ url: string; engine: 'stream' | 'yt-dlp' }> = [];

  if (opts.useYtDlp && /^[a-zA-Z0-9_-]{11}$/.test(opts.videoId)) {
    const q = new URLSearchParams({
      videoId: opts.videoId,
      audioOnly: opts.isAudioOnly ? '1' : '0',
      filename: opts.filename
    });
    if (opts.quality) q.set('quality', opts.quality);
    const base = (opts.ytdlpBaseUrl || '').trim().replace(/\/+$/, '');
    if (base) {
      attempts.push({
        url: `${base}/api/ytdlp/download?${q.toString()}`,
        engine: 'yt-dlp'
      });
    }
    attempts.push({
      url: `/api/ytdlp/download?${q.toString()}`,
      engine: 'yt-dlp'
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
      lastError = e instanceof Error ? e : new Error(String(e || 'Download failed'));
    }
  }

  throw lastError || new Error('Unable to download media for offline playback.');
}
