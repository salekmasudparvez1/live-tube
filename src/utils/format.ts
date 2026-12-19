export function formatCompactNumber(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '';
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(Math.floor(count));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function formatRelativeDate(timestampMs: number): string {
  if (!timestampMs || timestampMs <= 0) return '';
  const diff = Date.now() - timestampMs;
  if (diff < 0) return 'Just now';
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

export function buildStreamProxyUrl(rawUrl: string, clientType?: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/')) return rawUrl;
  const params = new URLSearchParams({ url: rawUrl });
  if (clientType) params.set('client', clientType);
  return `/api/stream-proxy?${params.toString()}`;
}

export function extractVideoChapters(description: string): Array<{ label: string; seconds: number; timeText: string }> {
  if (!description) return [];
  const chapters: Array<{ label: string; seconds: number; timeText: string }> = [];
  const regex = /(?:^|\n)\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+[-–—|]?\s*([^\n]{2,80})/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(description)) !== null && chapters.length < 24) {
    const timeText = m[1];
    const parts = timeText.split(':').map((p) => parseInt(p, 10));
    const seconds =
      parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    const label = m[2].trim();
    if (Number.isFinite(seconds) && label) {
      chapters.push({ label, seconds, timeText });
    }
  }
  return chapters;
}

export function extractChannelIdFromUrl(url: string): string | null {
  const m = url.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,})/);
  return m ? m[1] : null;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
