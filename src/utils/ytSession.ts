const STORAGE_KEY = 'livetube_yt_session_v1';
const MAX_COOKIE_BYTES = 64 * 1024;
const AUTH_COOKIE_NAMES = new Set([
  'SAPISID',
  '__Secure-3PAPISID',
  '__Secure-1PAPISID',
  'SID',
  '__Secure-3PSID',
  '__Secure-1PSID',
  'LOGIN_INFO'
]);

export interface YtSessionSummary {
  active: boolean;
  format: 'netscape' | 'header' | 'none';
  cookieCount: number;
  hasAuthCookie: boolean;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function isNetscapeCookieText(raw: string): boolean {
  return (
    raw.includes('# Netscape HTTP Cookie File') ||
    raw.split(/\r?\n/).some((line) => {
      const normalized = line.replace(/^#HttpOnly_/, '');
      const t = normalized.trim();
      if (!t || t.startsWith('#')) return false;
      const parts = normalized.split('\t');
      return parts.length >= 7 && (parts[1] === 'TRUE' || parts[1] === 'FALSE');
    })
  );
}

export function parseCookiePairs(raw: string): Array<{ name: string; value: string }> {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const pairs: Array<{ name: string; value: string }> = [];

  if (isNetscapeCookieText(trimmed)) {
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const line = rawLine.replace(/^#HttpOnly_/, '');
      const cleanLine = line.trim();
      if (!cleanLine || cleanLine.startsWith('#')) continue;
      const parts = line.split('\t');
      if (parts.length < 7) continue;
      const domain = parts[0].toLowerCase();
      if (domain && !domain.includes('youtube.com') && !domain.includes('google.com')) continue;
      const name = parts[5].replace(/[\r\n;=]/g, '').trim();
      const value = parts[6].replace(/[\r\n]/g, '').trim();
      if (name && value) {
        pairs.push({ name, value });
      }
    }
    return pairs;
  }

  const withoutPrefix = trimmed.replace(/^cookie:\s*/i, '');
  for (const part of withoutPrefix.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).replace(/[\r\n]/g, '').trim();
    const value = part.slice(idx + 1).replace(/[\r\n]/g, '').trim();
    if (name && value && /^[a-zA-Z0-9._-]+$/.test(name)) {
      pairs.push({ name, value });
    }
  }
  return pairs;
}

export function getStoredYtCookiesRaw(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveStoredYtCookies(raw: string): YtSessionSummary {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Please paste your cookies.txt content or select a file.');
  }
  const byteLen = new TextEncoder().encode(trimmed).byteLength;
  if (byteLen > MAX_COOKIE_BYTES) {
    throw new Error('Cookie file is too large (max 64 KB). Export only youtube.com cookies.');
  }
  const pairs = parseCookiePairs(trimmed);
  if (pairs.length === 0) {
    throw new Error(
      'No valid YouTube cookies found. Export youtube.com cookies in Netscape cookies.txt format or paste a Cookie header.'
    );
  }
  try {
    localStorage.setItem(STORAGE_KEY, trimmed);
  } catch {
    throw new Error('Could not save session cookies in browser storage.');
  }
  return summarizeYtCookies(trimmed);
}

export function clearStoredYtCookies(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function summarizeYtCookies(raw: string): YtSessionSummary {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { active: false, format: 'none', cookieCount: 0, hasAuthCookie: false };
  }
  const pairs = parseCookiePairs(trimmed);
  if (pairs.length === 0) {
    return { active: false, format: 'none', cookieCount: 0, hasAuthCookie: false };
  }
  const hasAuthCookie = pairs.some((p) => AUTH_COOKIE_NAMES.has(p.name));
  return {
    active: true,
    format: isNetscapeCookieText(trimmed) ? 'netscape' : 'header',
    cookieCount: pairs.length,
    hasAuthCookie
  };
}

export function getYtSessionSummary(): YtSessionSummary {
  return summarizeYtCookies(getStoredYtCookiesRaw());
}

/**
 * Returns the custom request header for same-origin /api/* calls only.
 * Cookies are base64-encoded so HTTP header restrictions never fail and
 * never appear in URL query strings or access logs.
 */
export function getYtCookieRequestHeaders(targetUrl?: string): Record<string, string> {
  if (targetUrl && !targetUrl.startsWith('/api/')) {
    return {};
  }
  const raw = getStoredYtCookiesRaw().trim();
  if (!raw) return {};
  try {
    const encoded = utf8ToBase64(raw);
    if (encoded.length > MAX_COOKIE_BYTES * 2) return {};
    return { 'X-YouTube-Cookies': encoded };
  } catch {
    return {};
  }
}
