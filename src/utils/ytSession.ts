const STORAGE_KEY = 'livetube_yt_session_v1';
const MAX_RAW_IMPORT_BYTES = 2 * 1024 * 1024; // Accept large multi-site browser exports and filter locally
const MAX_COMPACT_COOKIE_BYTES = 8 * 1024; // Keep X-YouTube-Cookies header safely under HTTP 16 KB limits

const AUTH_COOKIE_NAMES = new Set([
  'SAPISID',
  '__Secure-3PAPISID',
  '__Secure-1PAPISID',
  'SID',
  '__Secure-3PSID',
  '__Secure-1PSID',
  'LOGIN_INFO',
  'HSID',
  'SSID',
  'APISID',
  '__Secure-1PSIDTS',
  '__Secure-3PSIDTS',
  'SIDCC',
  '__Secure-1PSIDCC',
  '__Secure-3PSIDCC'
]);

const YOUTUBE_ONLY_PREFERRED_ORDER = [
  'SAPISID',
  '__Secure-3PAPISID',
  '__Secure-1PAPISID',
  'SID',
  '__Secure-3PSID',
  '__Secure-1PSID',
  'LOGIN_INFO',
  '__Secure-1PSIDTS',
  '__Secure-3PSIDTS',
  'SIDCC',
  '__Secure-1PSIDCC',
  '__Secure-3PSIDCC',
  'HSID',
  'SSID',
  'APISID',
  'YSC',
  'PREF',
  'VISITOR_INFO1_LIVE',
  '__Secure-YNID',
  '__Secure-ROLLOUT_TOKEN',
  'CONSENT',
  'SOCS'
];

export interface YtSessionSummary {
  active: boolean;
  format: 'netscape' | 'header' | 'none';
  cookieCount: number;
  hasAuthCookie: boolean;
  removedCount?: number;
  compactBytes?: number;
}

interface ParsedNetscapeCookie {
  httpOnly: boolean;
  domain: string;
  includeSubdomains: 'TRUE' | 'FALSE';
  path: string;
  secure: 'TRUE' | 'FALSE';
  expiry: string;
  name: string;
  value: string;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function isNetscapeCookieText(raw: string): boolean {
  return (
    raw.includes('# Netscape HTTP Cookie File') ||
    raw.split(/\r?\n/).some((rawLine) => {
      const normalized = rawLine.replace(/^#HttpOnly_/, '');
      const t = normalized.trim();
      if (!t || t.startsWith('#')) return false;
      const parts = normalized.split('\t');
      return parts.length >= 7 && (parts[1] === 'TRUE' || parts[1] === 'FALSE');
    })
  );
}

function isYouTubeDomain(domain: string): boolean {
  const d = domain.toLowerCase().trim();
  return d === '.youtube.com' || d === 'youtube.com' || d === 'www.youtube.com' || d === 'm.youtube.com';
}

function isRootGoogleDomain(domain: string): boolean {
  const d = domain.toLowerCase().trim();
  return d === '.google.com' || d === 'google.com';
}

function cleanCookieLines(raw: string): {
  netscapeText: string;
  cookieCount: number;
  removedCount: number;
  hasAuthCookie: boolean;
  sourceFormat: 'netscape' | 'header';
  compactBytes: number;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Please paste your cookies.txt content or select a file.');
  }
  if (byteLength(trimmed) > MAX_RAW_IMPORT_BYTES) {
    throw new Error('Cookie file is too large (max 2 MB). Export only youtube.com cookies.');
  }

  const looksNetscape = isNetscapeCookieText(trimmed);
  const ytCookies = new Map<string, ParsedNetscapeCookie>();
  const googleAuthFallback = new Map<string, ParsedNetscapeCookie>();
  let totalSeen = 0;

  if (looksNetscape) {
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const isHttpOnly = rawLine.startsWith('#HttpOnly_');
      const line = isHttpOnly ? rawLine.slice('#HttpOnly_'.length) : rawLine;
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const cols = line.split('\t');
      if (cols.length < 7) continue;
      totalSeen += 1;

      const domain = cols[0].replace(/[\r\n]/g, '').trim();
      const includeSubdomains: 'TRUE' | 'FALSE' = cols[1].trim() === 'FALSE' ? 'FALSE' : 'TRUE';
      const cookiePath = cols[2].replace(/[\r\n]/g, '').trim() || '/';
      const secure: 'TRUE' | 'FALSE' = cols[3].trim() === 'FALSE' ? 'FALSE' : 'TRUE';
      const expiry = cols[4].replace(/[^0-9]/g, '') || '0';
      const name = cols[5].replace(/[\r\n;=]/g, '').trim();
      const value = cols[6].replace(/[\r\n;]/g, '').trim();
      if (!name || !value || !/^[a-zA-Z0-9._-]+$/.test(name)) continue;

      const entry: ParsedNetscapeCookie = {
        httpOnly: isHttpOnly,
        domain: isYouTubeDomain(domain) ? '.youtube.com' : domain,
        includeSubdomains: isYouTubeDomain(domain) ? 'TRUE' : includeSubdomains,
        path: cookiePath,
        secure,
        expiry,
        name,
        value
      };

      if (isYouTubeDomain(domain)) {
        // Keep the latest value for each cookie name to eliminate duplicates
        ytCookies.set(name, entry);
      } else if (isRootGoogleDomain(domain) && AUTH_COOKIE_NAMES.has(name)) {
        googleAuthFallback.set(name, {
          ...entry,
          domain: '.youtube.com',
          includeSubdomains: 'TRUE'
        });
      }
    }
  } else {
    const withoutPrefix = trimmed.replace(/^cookie:\s*/i, '');
    for (const part of withoutPrefix.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      totalSeen += 1;
      const name = part.slice(0, idx).replace(/[\r\n]/g, '').trim();
      const value = part.slice(idx + 1).replace(/[\r\n;]/g, '').trim();
      if (!name || !value || !/^[a-zA-Z0-9._-]+$/.test(name)) continue;
      ytCookies.set(name, {
        httpOnly: false,
        domain: '.youtube.com',
        includeSubdomains: 'TRUE',
        path: '/',
        secure: 'TRUE',
        expiry: '0',
        name,
        value
      });
    }
  }

  // Merge missing auth cookies from root .google.com if not already present on .youtube.com
  for (const [name, entry] of googleAuthFallback.entries()) {
    if (!ytCookies.has(name)) {
      ytCookies.set(name, entry);
    }
  }

  if (ytCookies.size === 0) {
    throw new Error(
      'No valid youtube.com cookies were found in this file. Make sure you are signed in to youtube.com when exporting.'
    );
  }

  // Prioritize essential YouTube auth/session cookies first so compact header always fits cleanly
  const orderedEntries = Array.from(ytCookies.values()).sort((a, b) => {
    const ai = YOUTUBE_ONLY_PREFERRED_ORDER.indexOf(a.name);
    const bi = YOUTUBE_ONLY_PREFERRED_ORDER.indexOf(b.name);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  const headerLines = ['# Netscape HTTP Cookie File', '# Filtered for youtube.com only'];
  const keptLines: string[] = [];
  let currentBytes = byteLength(headerLines.join('\n') + '\n');
  let keptCount = 0;

  for (const c of orderedEntries) {
    const prefix = c.httpOnly ? '#HttpOnly_' : '';
    const line = `${prefix}${c.domain}\t${c.includeSubdomains}\t${c.path}\t${c.secure}\t${c.expiry}\t${c.name}\t${c.value}`;
    const lineBytes = byteLength(line + '\n');
    // Always include core auth cookies if there's space; drop extras if exceeding safe header budget
    if (currentBytes + lineBytes > MAX_COMPACT_COOKIE_BYTES && keptCount > 0) {
      continue;
    }
    keptLines.push(line);
    currentBytes += lineBytes;
    keptCount += 1;
  }

  const netscapeText = [...headerLines, ...keptLines].join('\n') + '\n';
  const hasAuthCookie = orderedEntries
    .slice(0, keptCount)
    .some((c) => AUTH_COOKIE_NAMES.has(c.name) && (c.name.includes('SID') || c.name === 'LOGIN_INFO'));

  return {
    netscapeText,
    cookieCount: keptCount,
    removedCount: Math.max(0, totalSeen - keptCount),
    hasAuthCookie,
    sourceFormat: looksNetscape ? 'netscape' : 'header',
    compactBytes: byteLength(netscapeText)
  };
}

export function getStoredYtCookiesRaw(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveStoredYtCookies(raw: string): YtSessionSummary {
  const cleaned = cleanCookieLines(raw);
  try {
    localStorage.setItem(STORAGE_KEY, cleaned.netscapeText);
  } catch {
    throw new Error('Could not save session cookies in browser storage.');
  }
  return {
    active: true,
    format: 'netscape',
    cookieCount: cleaned.cookieCount,
    hasAuthCookie: cleaned.hasAuthCookie,
    removedCount: cleaned.removedCount,
    compactBytes: cleaned.compactBytes
  };
}

export function clearStoredYtCookies(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getCleanedCookiesForDownload(): string | null {
  const raw = getStoredYtCookiesRaw().trim();
  if (!raw) return null;
  try {
    return cleanCookieLines(raw).netscapeText;
  } catch {
    return null;
  }
}

export function getYtSessionSummary(): YtSessionSummary {
  const raw = getStoredYtCookiesRaw().trim();
  if (!raw) {
    return { active: false, format: 'none', cookieCount: 0, hasAuthCookie: false };
  }
  try {
    const cleaned = cleanCookieLines(raw);
    return {
      active: true,
      format: cleaned.sourceFormat,
      cookieCount: cleaned.cookieCount,
      hasAuthCookie: cleaned.hasAuthCookie,
      removedCount: cleaned.removedCount,
      compactBytes: cleaned.compactBytes
    };
  } catch {
    return { active: false, format: 'none', cookieCount: 0, hasAuthCookie: false };
  }
}

/**
 * Returns the compact custom request header for same-origin /api/* calls only.
 * Always filters down to youtube.com cookies so unrelated site cookies never leave
 * the browser and the header stays safely below HTTP size limits (avoids HTTP 431).
 */
export function getYtCookieRequestHeaders(targetUrl?: string): Record<string, string> {
  if (targetUrl && !targetUrl.startsWith('/api/')) {
    return {};
  }
  const raw = getStoredYtCookiesRaw().trim();
  if (!raw) return {};
  try {
    const cleaned = cleanCookieLines(raw);
    const encoded = utf8ToBase64(cleaned.netscapeText);
    if (encoded.length > MAX_COMPACT_COOKIE_BYTES * 2) return {};
    return { 'X-YouTube-Cookies': encoded };
  } catch {
    return {};
  }
}
