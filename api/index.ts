import express from 'express';
import { Readable } from 'stream';


const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YOUTUBE_CONSENT_COOKIE = 'CONSENT=YES+cb.20210328-17-p0.en+FX+417; SOCS=CAI';
const WEB_CLIENT_VERSION = '2.20250401.01.00';
const ANDROID_VR_VERSION = '1.60.19';
const ANDROID_CLIENT_VERSION = '20.10.38';
const IOS_CLIENT_VERSION = '20.10.4';
const TV_EMBED_VERSION = '2.0';
const ANDROID_VR_USER_AGENT = `com.google.android.apps.youtube.vr.oculus/${ANDROID_VR_VERSION} (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip`;

const DEFAULT_PIPED_INSTANCES = [
  'https://api.piped.private.coffee'
];

const HOME_CATEGORY_QUERIES: Record<string, string> = {
  ALL: 'popular videos today',
  LIVE: 'live stream now news music',
  MUSIC: 'official music video 2026',
  GAMING: 'gaming highlights walkthrough',
  TECH: 'tech review smartphone coding',
  NEWS: 'world news live update',
  PODCASTS: 'tech science podcast full episode',
  TRENDING: 'trending videos today'
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const feedCache = new Map<string, CacheEntry<any>>();
const suggestionCache = new Map<string, CacheEntry<string[]>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number) {
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function parseCompactCount(text: string | undefined | null): number {
  if (!text) return -1;
  const clean = text.trim().toUpperCase();
  if (!clean) return -1;
  const match = clean.match(/([0-9][0-9.,]*)\s*([KMB])?/);
  if (!match) return -1;
  const numPart = match[1];
  const suffix = match[2];
  if (!suffix) {
    const val = parseInt(numPart.replace(/,/g, '').split('.')[0], 10);
    return Number.isFinite(val) ? val : -1;
  }
  const num = parseFloat(numPart.replace(/,/g, ''));
  if (!Number.isFinite(num)) return -1;
  const mult = suffix === 'B' ? 1_000_000_000 : suffix === 'M' ? 1_000_000 : 1_000;
  return Math.floor(num * mult);
}

function parseDurationString(text: string | undefined | null): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => parseInt(p.trim(), 10))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function extractText(el: any): string {
  if (!el || typeof el !== 'object') return '';
  if (typeof el.simpleText === 'string' && el.simpleText.trim()) return el.simpleText.trim();
  if (typeof el.content === 'string' && el.content.trim()) return el.content.trim();
  if (Array.isArray(el.runs)) {
    return el.runs
      .map((r: any) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function extractBrowseId(el: any): string {
  return (
    el?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? ''
  );
}

function normalizeUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function formatRelativeDate(timestampMs: number): string {
  if (timestampMs <= 0) return '';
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

function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  const m = trimmed.match(
    /(?:youtube\.com\/watch\?.*?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/
  );
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  return null;
}

function extractChannelId(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.startsWith('UC') && trimmed.length >= 20 && trimmed.length <= 30 && !trimmed.includes(' ')) {
    return trimmed;
  }
  const m = trimmed.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,})/);
  return m ? m[1] : null;
}

function extractHandle(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.startsWith('@') && !trimmed.includes(' ')) return trimmed;
  const m = trimmed.match(/youtube\.com\/(@[a-zA-Z0-9_.-]+)/);
  return m ? m[1] : null;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function webHeaders(): Record<string, string> {
  return {
    'User-Agent': DESKTOP_USER_AGENT,
    Origin: 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/',
    'X-YouTube-Client-Name': '1',
    'X-YouTube-Client-Version': WEB_CLIENT_VERSION,
    Cookie: YOUTUBE_CONSENT_COOKIE,
    'Content-Type': 'application/json',
    'Accept-Language': 'en-US,en;q=0.9'
  };
}

function buildSearchParams(typeFilter: string, sortFilter: string): string | undefined {
  switch (typeFilter) {
    case 'VIDEOS':
      if (sortFilter === 'UPLOAD_DATE') return 'CAISAhAB';
      if (sortFilter === 'VIEW_COUNT') return 'CAMSAhAB';
      if (sortFilter === 'RATING') return 'CAESAhAB';
      return 'EgIQAQ==';
    case 'CHANNELS':
      return 'EgIQAg==';
    case 'PLAYLISTS':
      return 'EgIQAw==';
    default:
      if (sortFilter === 'UPLOAD_DATE') return 'CAI=';
      if (sortFilter === 'VIEW_COUNT') return 'CAM=';
      if (sortFilter === 'RATING') return 'CAE=';
      return undefined;
  }
}

function parseVideoRenderer(obj: any) {
  const videoId = typeof obj?.videoId === 'string' && obj.videoId.length === 11 ? obj.videoId : null;
  if (!videoId) return null;
  const title = extractText(obj.title);
  if (!title) return null;
  const channelName =
    extractText(obj.ownerText) ||
    extractText(obj.longBylineText) ||
    extractText(obj.shortBylineText) ||
    'YouTube';
  const channelId =
    extractBrowseId(obj.ownerText) ||
    extractBrowseId(obj.longBylineText) ||
    extractBrowseId(obj.shortBylineText) ||
    '';
  const lengthText = extractText(obj.lengthText);
  const publishedText = extractText(obj.publishedTimeText);
  const viewCountText = extractText(obj.viewCountText) || extractText(obj.shortViewCountText);
  const badgesStr = obj.badges ? JSON.stringify(obj.badges) : '';
  const isLive =
    !lengthText &&
    (/watching/i.test(viewCountText) ||
      badgesStr.includes('BADGE_STYLE_TYPE_LIVE_NOW') ||
      badgesStr.includes('"LIVE"'));
  const rawAvatar =
    obj.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ||
    obj.channelThumbnail?.thumbnails?.[0]?.url ||
    '';
  return {
    id: videoId,
    title,
    channelName,
    channelId,
    channelAvatarUrl: normalizeUrl(rawAvatar),
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSeconds: parseDurationString(lengthText),
    viewsCount: parseCompactCount(viewCountText),
    publishedText: isLive && !publishedText ? 'Live now' : publishedText,
    publishedTimestampMs: 0,
    isLive
  };
}

function parseChannelRenderer(obj: any) {
  const id = typeof obj?.channelId === 'string' ? obj.channelId : null;
  const name = extractText(obj?.title);
  if (!id || !name) return null;
  const thumbs = obj?.thumbnail?.thumbnails;
  const rawAvatar = Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : '';
  const subText = extractText(obj?.subscriberCountText) || extractText(obj?.videoCountText);
  const desc = extractText(obj?.descriptionSnippet);
  return {
    kind: 'channel' as const,
    id,
    name,
    avatarUrl: normalizeUrl(rawAvatar),
    subscriberText: subText,
    description: desc
  };
}

function parsePlaylistRenderer(obj: any) {
  const id = typeof obj?.playlistId === 'string' ? obj.playlistId : null;
  const title = extractText(obj?.title);
  if (!id || !title) return null;
  const uploader = extractText(obj?.longBylineText) || extractText(obj?.shortBylineText) || 'Playlist';
  const rawThumbs = obj?.thumbnails?.[0]?.thumbnails;
  const thumb = Array.isArray(rawThumbs) && rawThumbs.length > 0 ? rawThumbs[rawThumbs.length - 1]?.url : '';
  const countStr = typeof obj?.videoCount === 'string' ? obj.videoCount.replace(/\D/g, '') : '';
  return {
    kind: 'playlist' as const,
    id,
    title,
    uploaderName: uploader,
    thumbnailUrl: normalizeUrl(thumb),
    videoCount: parseInt(countStr || '0', 10) || 0
  };
}

function parseLockupVideoViewModel(lv: any) {
  if (!lv || typeof lv !== 'object') return null;
  const contentType = String(lv.contentType || '');
  if (contentType && contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;

  const command = lv?.rendererContext?.commandContext?.onTap?.innertubeCommand;
  const webUrl = String(command?.commandMetadata?.webCommandMetadata?.url || '');
  const idCandidate =
    (typeof lv.contentId === 'string' ? lv.contentId : '') ||
    (typeof command?.watchEndpoint?.videoId === 'string' ? command.watchEndpoint.videoId : '') ||
    (typeof command?.reelWatchEndpoint?.videoId === 'string' ? command.reelWatchEndpoint.videoId : '');
  const videoId = /^[a-zA-Z0-9_-]{11}$/.test(idCandidate) ? idCandidate : null;
  if (!videoId) return null;

  const title =
    String(lv?.metadata?.lockupMetadataViewModel?.title?.content || '').trim() ||
    extractText(lv?.metadata?.lockupMetadataViewModel?.title) ||
    '';
  if (!title) return null;

  const thumbVm = lv?.contentImage?.thumbnailViewModel;
  const sources = thumbVm?.image?.sources;
  const thumbnailUrl =
    pickLargestSourceUrl(sources) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const overlays = Array.isArray(thumbVm?.overlays) ? thumbVm.overlays : [];
  let durationText = '';
  let isLive = false;
  let isShort = /\/shorts\//i.test(webUrl) || Boolean(command?.reelWatchEndpoint);

  for (const ov of overlays) {
    const badges = [
      ...(Array.isArray(ov?.thumbnailBottomOverlayViewModel?.badges)
        ? ov.thumbnailBottomOverlayViewModel.badges
        : []),
      ...(Array.isArray(ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges)
        ? ov.thumbnailOverlayBadgeViewModel.thumbnailBadges
        : [])
    ];
    for (const b of badges) {
      const bvm = b?.thumbnailBadgeViewModel;
      const text = String(bvm?.text || '').trim();
      const style = String(bvm?.badgeStyle || '').toUpperCase();
      if (/SHORTS/i.test(style) || /^SHORTS$/i.test(text)) {
        isShort = true;
      } else if (/LIVE/i.test(style) || /^LIVE(\s+NOW)?$/i.test(text)) {
        isLive = true;
      } else if (!durationText && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(text)) {
        durationText = text;
      }
    }
  }

  const metaRows = lv?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows;
  const partTexts: string[] = [];
  let channelName = '';
  let channelId = '';
  let viewCountText = '';
  let publishedText = '';
  let isMetaLive = isLive;

  if (Array.isArray(metaRows)) {
    metaRows.forEach((row: any, rowIdx: number) => {
      const parts = Array.isArray(row?.metadataParts) ? row.metadataParts : [];
      parts.forEach((part: any, partIdx: number) => {
        const txt = String(part?.text?.content || '').trim();
        const a11y = String(part?.accessibilityLabel || '').trim();
        if (txt) partTexts.push(txt);
        const browseId =
          part?.text?.commandRuns?.[0]?.onTap?.innertubeCommand?.browseEndpoint?.browseId || '';
        if (browseId && !channelId) {
          channelId = browseId;
          if (txt && !channelName) channelName = txt;
        }
        // In modern related lockupViewModel, row 0 part 0 is the channel name (even without commandRuns)
        if (
          rowIdx === 0 &&
          partIdx === 0 &&
          metaRows.length >= 2 &&
          !channelName &&
          txt &&
          !/\bviews?\b|\bwatching\b|\bago\b/i.test(txt) &&
          !/\bviews?\b/i.test(a11y)
        ) {
          channelName = txt;
        }
        if (/watching/i.test(txt) || /watching/i.test(a11y)) {
          viewCountText = a11y || txt;
          isMetaLive = true;
        } else if (!viewCountText && (/\bviews?\b/i.test(txt) || /\bviews?\b/i.test(a11y))) {
          viewCountText = /\bviews?\b/i.test(txt) ? txt : a11y;
        } else if (
          !publishedText &&
          (/\bago\b/i.test(txt) || /\bago\b/i.test(a11y) || /streamed|premiered|scheduled/i.test(txt))
        ) {
          publishedText = /\bago\b/i.test(a11y) && txt.length <= 8 ? a11y : txt;
        }
      });
    });
  }
  isLive = isMetaLive;

  const durationSeconds = durationText ? parseDurationString(durationText) : 0;
  const rawAvatar =
    lv?.metadata?.lockupMetadataViewModel?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources?.[0]?.url ||
    '';

  return {
    id: videoId,
    title,
    channelName: channelName || '',
    channelId: channelId || '',
    channelAvatarUrl: normalizeUrl(rawAvatar),
    thumbnailUrl,
    durationSeconds,
    viewsCount: viewCountText ? parseCompactCount(viewCountText) : -1,
    publishedText: isLive && !publishedText ? 'Live now' : publishedText,
    publishedTimestampMs: 0,
    isLive,
    isShort
  };
}

function collectSearchRenderers(element: any, out: any[], seen: Set<string>, maxItems: number) {
  if (out.length >= maxItems || !element || typeof element !== 'object') return;
  if (Array.isArray(element)) {
    for (const item of element) {
      if (out.length >= maxItems) return;
      collectSearchRenderers(item, out, seen, maxItems);
    }
    return;
  }
  if (element.videoRenderer) {
    const v = parseVideoRenderer(element.videoRenderer);
    if (v && !seen.has(`v:${v.id}`)) {
      seen.add(`v:${v.id}`);
      out.push({ kind: 'video', video: v });
    }
    return;
  }
  if (element.compactVideoRenderer) {
    const v = parseVideoRenderer(element.compactVideoRenderer);
    if (v && !seen.has(`v:${v.id}`)) {
      seen.add(`v:${v.id}`);
      out.push({ kind: 'video', video: v });
    }
    return;
  }
  if (element.lockupViewModel) {
    const v = parseLockupVideoViewModel(element.lockupViewModel);
    if (v && !seen.has(`v:${v.id}`)) {
      seen.add(`v:${v.id}`);
      out.push({ kind: 'video', video: { ...v, channelName: v.channelName || 'YouTube' } });
    }
    return;
  }
  if (element.channelRenderer) {
    const c = parseChannelRenderer(element.channelRenderer);
    if (c && !seen.has(`c:${c.id}`)) {
      seen.add(`c:${c.id}`);
      out.push(c);
    }
    return;
  }
  if (element.playlistRenderer) {
    const p = parsePlaylistRenderer(element.playlistRenderer);
    if (p && !seen.has(`p:${p.id}`)) {
      seen.add(`p:${p.id}`);
      out.push(p);
    }
    return;
  }
  for (const val of Object.values(element)) {
    if (out.length >= maxItems) return;
    if (val && typeof val === 'object') {
      collectSearchRenderers(val, out, seen, maxItems);
    }
  }
}

function extractContinuationToken(element: any): string | null {
  if (!element || typeof element !== 'object') return null;
  if (Array.isArray(element)) {
    for (let i = element.length - 1; i >= 0; i--) {
      const tok = extractContinuationToken(element[i]);
      if (tok) return tok;
    }
    return null;
  }
  const direct = element?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
  if (typeof direct === 'string' && direct.length > 10) return direct;
  const vals = Object.values(element);
  for (let i = vals.length - 1; i >= 0; i--) {
    const val = vals[i];
    if (val && typeof val === 'object') {
      const tok = extractContinuationToken(val);
      if (tok) return tok;
    }
  }
  return null;
}

async function innerTubeSearch(
  query: string,
  typeFilter = 'ALL',
  sortFilter = 'RELEVANCE',
  maxItems = 25,
  continuation?: string
): Promise<{ items: any[]; continuationToken: string | null }> {
  const payload: Record<string, any> = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: WEB_CLIENT_VERSION,
        hl: 'en',
        gl: 'US'
      }
    }
  };
  if (continuation) {
    payload.continuation = continuation;
  } else {
    payload.query = query;
    const params = buildSearchParams(typeFilter, sortFilter);
    if (params) payload.params = params;
  }

  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      headers: webHeaders(),
      body: JSON.stringify(payload)
    },
    7000
  );
  if (!res.ok) throw new Error(`InnerTube search HTTP ${res.status}`);
  const root = await res.json();
  const out: any[] = [];
  collectSearchRenderers(root, out, new Set(), maxItems);
  const continuationToken = extractContinuationToken(root);
  if (!continuation && sortFilter === 'VIEW_COUNT') {
    out.sort((a, b) => {
      const av = a.kind === 'video' ? a.video.viewsCount : -1;
      const bv = b.kind === 'video' ? b.video.viewsCount : -1;
      return bv - av;
    });
  }
  return { items: out, continuationToken };
}

async function fetchPipedJson(instance: string, route: string, timeoutMs = 4500) {
  const cleaned = instance.trim().replace(/\/+$/, '');
  const order = Array.from(
    new Set([cleaned === 'self' ? '' : cleaned, ...DEFAULT_PIPED_INSTANCES])
  )
    .filter((u) => u.startsWith('https://'))
    .slice(0, 2);

  let lastErr: Error | null = null;
  for (const base of order) {
    try {
      const res = await fetchWithTimeout(
        `${base}${route}`,
        { headers: { 'User-Agent': DESKTOP_USER_AGENT, Accept: 'application/json' } },
        timeoutMs
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) {
        throw new Error('Upstream returned non-JSON response');
      }
      return { data: JSON.parse(text), instance: base };
    } catch (e: any) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastErr || new Error('All backup Piped instances failed');
}

function parsePipedVideoItem(obj: any, fallbackChannelId = '', fallbackChannelName = '', fallbackAvatar = '') {
  const rawUrl = typeof obj?.url === 'string' ? obj.url : '';
  if (!rawUrl) return null;
  const videoId = extractVideoId(`https://www.youtube.com${rawUrl}`) || null;
  if (!videoId || typeof obj?.title !== 'string') return null;
  const uploaderUrl = typeof obj?.uploaderUrl === 'string' ? obj.uploaderUrl : '';
  const channelId = uploaderUrl.replace('/channel/', '').split('?')[0] || fallbackChannelId;
  const duration = typeof obj?.duration === 'number' ? obj.duration : 0;
  return {
    id: videoId,
    title: obj.title,
    channelName: obj.uploaderName || fallbackChannelName || 'YouTube',
    channelId,
    channelAvatarUrl: obj.uploaderAvatar || fallbackAvatar || '',
    thumbnailUrl: obj.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSeconds: Math.max(0, duration),
    viewsCount: typeof obj?.views === 'number' ? obj.views : -1,
    publishedText: obj.uploadedDate || '',
    publishedTimestampMs: typeof obj?.uploaded === 'number' ? obj.uploaded : 0,
    isShort: Boolean(obj?.isShort),
    isLive: duration < 0
  };
}

function parseRssXml(xml: string, fallbackChannelId: string, fallbackAvatarUrl = '') {
  const feedTitleMatch = xml.match(/<feed[\s\S]*?<title>([\s\S]*?)<\/title>/);
  const feedChannelTitle = feedTitleMatch ? decodeXmlEntities(feedTitleMatch[1].trim()) : '';
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const items: any[] = [];
  for (const entry of entries) {
    const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() || '';
    const titleRaw = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() || '';
    if (!videoId || !titleRaw) continue;
    const channelId = entry.match(/<yt:channelId>([^<]+)<\/yt:channelId>/)?.[1]?.trim() || fallbackChannelId;
    const authorName = entry.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/)?.[1]?.trim() || '';
    const published = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || '';
    const thumbnail = entry.match(/<media:thumbnail[^>]*url="([^"]+)"/)?.[1] || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const desc = entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]?.trim() || '';
    const viewsStr = entry.match(/<media:statistics[^>]*views="(\d+)"/)?.[1];
    const linkHref = entry.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/)?.[1] || entry.match(/<link[^>]*href="([^"]+)"/)?.[1] || '';
    const isShort = /\/shorts\//i.test(linkHref);
    const ts = published ? Date.parse(published) || 0 : 0;
    items.push({
      id: videoId,
      title: decodeXmlEntities(titleRaw),
      channelName: decodeXmlEntities(authorName || feedChannelTitle || 'YouTube Channel'),
      channelId,
      channelAvatarUrl: fallbackAvatarUrl,
      thumbnailUrl: thumbnail,
      durationSeconds: 0,
      viewsCount: viewsStr ? parseInt(viewsStr, 10) : -1,
      publishedText: formatRelativeDate(ts),
      publishedTimestampMs: ts,
      description: decodeXmlEntities(desc),
      isLive: false,
      isShort
    });
  }
  return items;
}

async function fetchVideoOEmbed(videoId: string) {
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`,
      { headers: { 'User-Agent': DESKTOP_USER_AGENT } },
      4500
    );
    if (!res.ok) return null;
    const obj = await res.json();
    const authorUrl = typeof obj.author_url === 'string' ? obj.author_url : '';
    const resolvedChannelId = extractChannelId(authorUrl) || '';
    return {
      id: videoId,
      title: obj.title || 'YouTube Video',
      channelName: obj.author_name || 'YouTube Channel',
      channelId: resolvedChannelId,
      channelAvatarUrl: '',
      thumbnailUrl: obj.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSeconds: 0,
      viewsCount: -1,
      publishedText: '',
      isLive: false
    };
  } catch {
    return null;
  }
}

async function fetchInnerTubeNext(videoId: string) {
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/next?prettyPrint=false',
    {
      method: 'POST',
      headers: webHeaders(),
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: WEB_CLIENT_VERSION,
            hl: 'en',
            gl: 'US'
          }
        },
        videoId
      })
    },
    6000
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const root = await res.json();

  const relatedRaw: any[] = [];
  const secondary = root?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults;
  if (secondary) collectSearchRenderers(secondary, relatedRaw, new Set(), 20);
  const relatedVideos = relatedRaw
    .filter((i) => i.kind === 'video' && i.video.id !== videoId)
    .map((i) => i.video);

  const primaryContents = root?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
  let title = '';
  let viewsCount = -1;
  let uploadDate = '';
  let likesCount = -1;
  let channelName = '';
  let channelId = '';
  let avatarUrl = '';
  let subCount = -1;
  let description = '';

  for (const entry of primaryContents) {
    const primary = entry?.videoPrimaryInfoRenderer;
    if (primary) {
      if (!title) title = extractText(primary.title);
      const viewText =
        extractText(primary.viewCount?.videoViewCountRenderer?.viewCount) ||
        extractText(primary.viewCount?.videoViewCountRenderer?.shortViewCount);
      if (viewText) viewsCount = parseCompactCount(viewText);
      if (!uploadDate) uploadDate = extractText(primary.dateText) || extractText(primary.relativeDateText);
      if (likesCount < 0) {
        const buttons = primary.videoActions?.menuRenderer?.topLevelButtons || [];
        for (const btn of buttons) {
          const vmText =
            btn?.segmentedLikeDislikeButtonViewModel?.likeButtonViewModel?.likeButtonViewModel
              ?.toggleButtonViewModel?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel
              ?.title;
          if (vmText) {
            const p = parseCompactCount(vmText);
            if (p >= 0) likesCount = p;
          }
          if (likesCount < 0) {
            const legacy = btn?.segmentedLikeDislikeButtonRenderer?.likeButton?.toggleButtonRenderer;
            const lt = extractText(legacy?.defaultText);
            if (lt) {
              const p = parseCompactCount(lt);
              if (p >= 0) likesCount = p;
            }
          }
        }
      }
    }
    const secondaryInfo = entry?.videoSecondaryInfoRenderer;
    if (secondaryInfo) {
      const owner = secondaryInfo.owner?.videoOwnerRenderer;
      if (owner) {
        if (!channelName) channelName = extractText(owner.title);
        if (!channelId) channelId = extractBrowseId(owner.title);
        if (!avatarUrl) {
          const thumbs = owner.thumbnail?.thumbnails;
          if (Array.isArray(thumbs) && thumbs.length > 0) {
            avatarUrl = normalizeUrl(thumbs[thumbs.length - 1]?.url);
          }
        }
        const subText = extractText(owner.subscriberCountText);
        if (subText) subCount = parseCompactCount(subText);
      }
      if (!description) {
        description = extractText(secondaryInfo.attributedDescription) || extractText(secondaryInfo.description);
      }
    }
  }

  if (!title && relatedVideos.length === 0) return null;
  return {
    videoId,
    title: title || 'YouTube Video',
    description,
    channelName: channelName || 'YouTube',
    channelId,
    channelAvatarUrl: avatarUrl,
    subscriberCount: subCount,
    viewsCount,
    likesCount,
    durationSeconds: 0,
    uploadDate,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    hlsUrl: null,
    dashUrl: null,
    videoStreams: [],
    audioStreams: [],
    relatedVideos,
    sourceInstance: 'YouTube InnerTube',
    requiresSignIn: false
  };
}

const MAX_USER_COOKIE_BYTES = 64 * 1024;

export function parseIncomingYtCookiesHeader(headerValue: unknown): string | undefined {
  const rawB64 = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof rawB64 !== 'string') return undefined;
  const compact = rawB64.trim().replace(/\s+/g, '');
  if (!compact || compact.length > MAX_USER_COOKIE_BYTES * 2) return undefined;
  let decoded = '';
  try {
    decoded = Buffer.from(compact, 'base64').toString('utf8').trim();
  } catch {
    return undefined;
  }
  if (!decoded || Buffer.byteLength(decoded, 'utf8') > MAX_USER_COOKIE_BYTES) return undefined;

  const ytPairs = new Map<string, string>();
  const googleFallback = new Map<string, string>();
  const authFallbackNames = new Set([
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
    for (const rawLine of decoded.split(/\r?\n/)) {
      const line = rawLine.replace(/^#HttpOnly_/, '');
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const cols = line.split('\t');
      if (cols.length < 7) continue;
      const domain = cols[0].toLowerCase().trim();
      const name = cols[5].replace(/[\r\n;=]/g, '').trim();
      const val = cols[6].replace(/[\r\n;]/g, '').trim();
      if (!name || !val || !/^[a-zA-Z0-9._-]+$/.test(name)) continue;
      if (
        domain === '.youtube.com' ||
        domain === 'youtube.com' ||
        domain === 'www.youtube.com' ||
        domain === 'm.youtube.com'
      ) {
        ytPairs.set(name, val);
      } else if ((domain === '.google.com' || domain === 'google.com') && authFallbackNames.has(name)) {
        googleFallback.set(name, val);
      }
    }
  } else {
    const clean = decoded.replace(/^cookie:\s*/i, '');
    for (const part of clean.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const name = part.slice(0, idx).replace(/[\r\n]/g, '').trim();
      const val = part.slice(idx + 1).replace(/[\r\n;]/g, '').trim();
      if (name && val && /^[a-zA-Z0-9._-]+$/.test(name)) {
        ytPairs.set(name, val);
      }
    }
  }
  for (const [k, v] of googleFallback.entries()) {
    if (!ytPairs.has(k)) ytPairs.set(k, v);
  }
  if (ytPairs.size === 0) return undefined;
  return Array.from(ytPairs.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function getCookieValue(cookieHeader: string, targetName: string): string | undefined {
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (name === targetName) return part.slice(eq + 1).trim();
  }
  return undefined;
}

async function sha1Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function buildSapisidHashAuth(cookieHeader: string | undefined): Promise<string | undefined> {
  if (!cookieHeader || !globalThis.crypto?.subtle) return undefined;
  const sapisid = getCookieValue(cookieHeader, 'SAPISID');
  const sapisid1p = getCookieValue(cookieHeader, '__Secure-1PAPISID');
  const sapisid3p = getCookieValue(cookieHeader, '__Secure-3PAPISID');
  if (!sapisid && !sapisid1p && !sapisid3p) return undefined;
  try {
    const ts = Math.floor(Date.now() / 1000);
    const origin = 'https://www.youtube.com';
    const tokens: string[] = [];
    // YouTube requires each cookie to use its exact matching hash scheme
    if (sapisid) {
      tokens.push(`SAPISIDHASH ${ts}_${await sha1Hex(`${ts} ${sapisid} ${origin}`)}`);
    } else if (sapisid3p) {
      tokens.push(`SAPISIDHASH ${ts}_${await sha1Hex(`${ts} ${sapisid3p} ${origin}`)}`);
    }
    if (sapisid1p) {
      tokens.push(`SAPISID1PHASH ${ts}_${await sha1Hex(`${ts} ${sapisid1p} ${origin}`)}`);
    }
    if (sapisid3p) {
      tokens.push(`SAPISID3PHASH ${ts}_${await sha1Hex(`${ts} ${sapisid3p} ${origin}`)}`);
    }
    return tokens.length > 0 ? tokens.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

interface AnonYouTubeSession {
  cookieHeader: string;
  visitorData: string;
  cookieNames: string[];
  expiresAt: number;
}

let cachedAnonYtSession: AnonYouTubeSession | null = null;
let inflightAnonYtSession: Promise<AnonYouTubeSession> | null = null;

async function getAnonymousYouTubeSession(forceRefresh = false): Promise<AnonYouTubeSession> {
  const now = Date.now();
  if (!forceRefresh && cachedAnonYtSession && cachedAnonYtSession.expiresAt > now) {
    return cachedAnonYtSession;
  }
  if (inflightAnonYtSession) return inflightAnonYtSession;

  inflightAnonYtSession = (async () => {
    try {
      const res = await fetchWithTimeout(
        'https://www.youtube.com/sw.js_data',
        {
          headers: {
            'User-Agent': DESKTOP_USER_AGENT,
            Accept: 'application/json, text/plain, */*',
            Cookie: YOUTUBE_CONSENT_COOKIE
          }
        },
        4500
      );
      if (res.ok) {
        const setCookies =
          typeof (res.headers as any).getSetCookie === 'function'
            ? ((res.headers as any).getSetCookie() as string[])
            : [];
        const cookieMap = new Map<string, string>();
        for (const pair of YOUTUBE_CONSENT_COOKIE.split(';')) {
          const eq = pair.indexOf('=');
          if (eq > 0) cookieMap.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
        for (const raw of setCookies) {
          const first = raw.split(';')[0] || '';
          const eq = first.indexOf('=');
          if (eq > 0) {
            const name = first.slice(0, eq).trim();
            const val = first.slice(eq + 1).trim();
            if (name && val) cookieMap.set(name, val);
          }
        }
        const txt = (await res.text()).replace(/^\)\]\}'\n?/, '');
        let visitorData = '';
        try {
          const json = JSON.parse(txt);
          const candidate = json?.[0]?.[2]?.[0]?.[0]?.[13];
          if (typeof candidate === 'string' && candidate.length > 10) {
            visitorData = candidate;
          }
        } catch {
          // ignore malformed sw.js_data body
        }
        const cookieHeader = Array.from(cookieMap.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
        const session: AnonYouTubeSession = {
          cookieHeader: cookieHeader || YOUTUBE_CONSENT_COOKIE,
          visitorData,
          cookieNames: Array.from(cookieMap.keys()),
          expiresAt: Date.now() + 30 * 60 * 1000
        };
        cachedAnonYtSession = session;
        return session;
      }
    } catch {
      // fall through to consent-only session
    } finally {
      inflightAnonYtSession = null;
    }
    return {
      cookieHeader: YOUTUBE_CONSENT_COOKIE,
      visitorData: '',
      cookieNames: ['CONSENT'],
      expiresAt: Date.now() + 5 * 60 * 1000
    };
  })();

  return inflightAnonYtSession;
}

export async function fetchInnerTubePlayer(videoId: string, userCookieHeader?: string) {
  const sapisidAuth = await buildSapisidHashAuth(userCookieHeader);
  const anonSession = userCookieHeader ? null : await getAnonymousYouTubeSession();
  const baseClients = [
    {
      name: 'ANDROID_VR',
      version: ANDROID_VR_VERSION,
      id: '28',
      ua: ANDROID_VR_USER_AGENT,
      extra: { deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L' }
    },
    {
      name: 'ANDROID',
      version: ANDROID_CLIENT_VERSION,
      id: '3',
      ua: `com.google.android.youtube/${ANDROID_CLIENT_VERSION} (Linux; U; Android 15) gzip`,
      extra: { androidSdkVersion: 35 }
    },
    {
      name: 'IOS',
      version: IOS_CLIENT_VERSION,
      id: '5',
      ua: `com.google.ios.youtube/${IOS_CLIENT_VERSION} (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)`,
      extra: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }
    },
    {
      name: 'MWEB',
      version: '2.20250115.01.00',
      id: '2',
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
      extra: {}
    }
  ];
  // When user supplied authenticated YouTube session cookies, prioritize WEB & TVHTML5 & MWEB
  // with exact SAPISIDHASH/1PHASH/3PHASH + X-Goog-AuthUser so age-restricted videos unlock cleanly.
  const clients = userCookieHeader
    ? [
        {
          name: 'WEB',
          version: WEB_CLIENT_VERSION,
          id: '1',
          ua: DESKTOP_USER_AGENT,
          extra: {}
        },
        {
          name: 'TVHTML5',
          version: '7.20250115.01.00',
          id: '7',
          ua: 'Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          extra: {}
        },
        ...baseClients
      ]
    : baseClients;

  let sawLoginRequired = false;
  let playabilityReason: 'AGE_RESTRICTED' | 'BOT_CHECK' | 'LOGIN_REQUIRED' | 'UNAVAILABLE' | null = null;
  let playabilityMessage: string | null = null;
  const fetchOne = async (c: (typeof clients)[number]) => {
    const payload: Record<string, any> = {
      context: {
        client: {
          clientName: c.name,
          clientVersion: c.version,
          hl: 'en',
          gl: 'US',
          ...(anonSession?.visitorData ? { visitorData: anonSession.visitorData } : {}),
          ...c.extra
        }
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true
    };
    const isWebLike = c.name === 'WEB' || c.name === 'MWEB' || c.name === 'TVHTML5';
    const headers: Record<string, string> = {
      'User-Agent': c.ua,
      'X-YouTube-Client-Name': c.id,
      'X-YouTube-Client-Version': c.version,
      Cookie: userCookieHeader || anonSession?.cookieHeader || YOUTUBE_CONSENT_COOKIE,
      'Content-Type': 'application/json'
    };
    if (!userCookieHeader && anonSession?.visitorData) {
      headers['X-Goog-Visitor-Id'] = anonSession.visitorData;
    }
    if (isWebLike) {
      headers.Origin = 'https://www.youtube.com';
      headers.Referer = c.name === 'MWEB' ? 'https://m.youtube.com/' : 'https://www.youtube.com/';
      if (sapisidAuth) {
        headers.Authorization = sapisidAuth;
        headers['X-Origin'] = 'https://www.youtube.com';
        headers['X-Goog-AuthUser'] = '0';
      }
    }
    const res = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      },
      4200
    );
    if (!res.ok) throw new Error(`${c.name} HTTP ${res.status}`);
    const root = await res.json();
    const ps = root?.playabilityStatus;
    const status = ps?.status;
    if (status === 'LOGIN_REQUIRED') {
      sawLoginRequired = true;
      const reasonText = String(ps?.reason || '').trim();
      if (/age|inappropriate/i.test(reasonText) || ps?.desktopLegacyAgeGateReason) {
        playabilityReason = 'AGE_RESTRICTED';
        playabilityMessage =
          reasonText || 'This video is age-restricted by YouTube and requires a signed-in YouTube session.';
      } else if (/not a bot/i.test(reasonText)) {
        if (!playabilityReason) {
          playabilityReason = 'BOT_CHECK';
          playabilityMessage = 'YouTube requested sign-in verification for this server IP.';
        }
      } else if (!playabilityReason) {
        playabilityReason = 'LOGIN_REQUIRED';
        playabilityMessage = reasonText || 'YouTube requires sign-in to play this video.';
      }
      throw new Error(`${c.name} LOGIN_REQUIRED`);
    }
    if (status && status !== 'OK') {
      if (!playabilityReason && status === 'ERROR') {
        playabilityReason = 'UNAVAILABLE';
        playabilityMessage = String(ps?.reason || 'This video is unavailable on YouTube.');
      }
      throw new Error(`${c.name} ${status}`);
    }
    const streaming = root?.streamingData;
    if (!streaming) throw new Error(`${c.name} no streamingData`);
    const vd = root?.videoDetails || {};
    const videoStreams: any[] = [];
    const audioStreams: any[] = [];

    const parseList = (list: any[] | undefined, adaptive: boolean) => {
      if (!Array.isArray(list)) return;
      for (const f of list) {
        const directUrl = f?.url;
        const mime = f?.mimeType;
        if (!directUrl || !mime) continue;
        const codecMatch = mime.match(/codecs="([^"]+)"/);
        const codec = codecMatch ? codecMatch[1] : '';
        const bitrate = Number(f.bitrate) || 0;
        const length = Number(f.contentLength) || -1;
        if (mime.startsWith('video/')) {
          const height = Number(f.height) || 360;
          videoStreams.push({
            url: directUrl,
            qualityLabel: f.qualityLabel || `${height}p`,
            height,
            mimeType: mime.split(';')[0],
            codec,
            fps: Number(f.fps) || 30,
            bitrate,
            isVideoOnly: adaptive,
            contentLength: length,
            clientType: c.name
          });
        } else if (mime.startsWith('audio/')) {
          const rawQual = typeof f.audioQuality === 'string'
            ? f.audioQuality.replace('AUDIO_QUALITY_', '').toLowerCase()
            : '';
          const label = rawQual
            ? rawQual.charAt(0).toUpperCase() + rawQual.slice(1)
            : `${Math.round(bitrate / 1000)} kbps`;
          audioStreams.push({
            url: directUrl,
            qualityLabel: label,
            bitrate,
            mimeType: mime.split(';')[0],
            codec,
            contentLength: length,
            clientType: c.name
          });
        }
      }
    };

    parseList(streaming.formats, false);
    parseList(streaming.adaptiveFormats, true);
    const hlsUrl = streaming.hlsManifestUrl || null;
    if (videoStreams.length > 0 || audioStreams.length > 0 || hlsUrl) {
      const thumbs = vd.thumbnail?.thumbnails;
      return {
        videoId,
        title: vd.title || '',
        description: vd.shortDescription || '',
        channelName: vd.author || '',
        channelId: vd.channelId || '',
        channelAvatarUrl: '',
        subscriberCount: -1,
        viewsCount: Number(vd.viewCount) >= 0 ? Number(vd.viewCount) : -1,
        likesCount: -1,
        durationSeconds: Number(vd.lengthSeconds) || 0,
        uploadDate: '',
        thumbnailUrl: (Array.isArray(thumbs) && thumbs[thumbs.length - 1]?.url) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        hlsUrl,
        dashUrl: streaming.dashManifestUrl || null,
        videoStreams,
        audioStreams,
        relatedVideos: [],
        sourceInstance: `YouTube (${c.name})`,
        requiresSignIn: false
      };
    }
    throw new Error(`${c.name} empty streams`);
  };

  // Query all InnerTube clients in parallel and merge audioStreams across winners
  // so audio/mp4 (universally decodable on iOS Safari + Android Chrome) is never lost in a race!
  const settled = await Promise.allSettled(clients.map((c) => fetchOne(c)));
  const successes = settled
    .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled' && Boolean(r.value))
    .map((r) => r.value);

  if (successes.length === 0) {
    return sawLoginRequired || playabilityReason
      ? {
          videoId,
          videoStreams: [],
          audioStreams: [],
          hlsUrl: null,
          requiresSignIn: sawLoginRequired,
          playabilityReason,
          playabilityMessage
        }
      : null;
  }

  // Pick best primary response: prefer muxed video + audio/mp4, then IOS/ANDROID_VR
  const scoreSource = (src: any) => {
    const hasMuxed = src.videoStreams.some((s: any) => !s.isVideoOnly);
    const hasMp4Audio = src.audioStreams.some((s: any) => /mp4/i.test(s.mimeType));
    const hasAnyAudio = src.audioStreams.length > 0;
    const isIos = String(src.sourceInstance || '').includes('(IOS)');
    return (hasMuxed ? 100 : 0) + (hasMp4Audio ? 50 : 0) + (hasAnyAudio ? 20 : 0) + (src.hlsUrl ? 10 : 0) + (isIos ? 5 : 0);
  };
  successes.sort((a, b) => scoreSource(b) - scoreSource(a));
  const best = successes[0];

  // Merge and deduplicate audioStreams across all successful clients
  const audioSeen = new Set<string>();
  const mergedAudio: any[] = [];
  for (const src of successes) {
    for (const a of src.audioStreams || []) {
      if (!a?.url || audioSeen.has(a.url)) continue;
      audioSeen.add(a.url);
      mergedAudio.push(a);
    }
  }
  mergedAudio.sort((a, b) => {
    const aMp4 = /mp4/i.test(a.mimeType || '') ? 1 : 0;
    const bMp4 = /mp4/i.test(b.mimeType || '') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    const aClientBonus = a.clientType === 'IOS' ? 3 : a.clientType === 'ANDROID_VR' ? 2 : a.clientType === 'ANDROID' ? 1 : 0;
    const bClientBonus = b.clientType === 'IOS' ? 3 : b.clientType === 'ANDROID_VR' ? 2 : b.clientType === 'ANDROID' ? 1 : 0;
    if (aClientBonus !== bClientBonus) return bClientBonus - aClientBonus;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });

  // Also grab hlsUrl fallback if primary lacked it
  const bestHls = best.hlsUrl || successes.find((s) => s.hlsUrl)?.hlsUrl || null;

  return {
    ...best,
    hlsUrl: bestHls,
    audioStreams: mergedAudio
  };
}

function pickLargestSourceUrl(sources: any): string {
  if (!Array.isArray(sources) || sources.length === 0) return '';
  return normalizeUrl(sources[sources.length - 1]?.url || '');
}

function collectShortsRenderers(element: any, out: any[], seen: Set<string>, fallbackChannelId: string, fallbackChannelName: string, fallbackAvatar: string, maxItems = 30) {
  if (out.length >= maxItems || !element || typeof element !== 'object') return;
  if (Array.isArray(element)) {
    for (const item of element) {
      if (out.length >= maxItems) return;
      collectShortsRenderers(item, out, seen, fallbackChannelId, fallbackChannelName, fallbackAvatar, maxItems);
    }
    return;
  }

  // Legacy reelItemRenderer
  if (element.reelItemRenderer) {
    const r = element.reelItemRenderer;
    const id = typeof r?.videoId === 'string' ? r.videoId : null;
    if (id && !seen.has(id)) {
      seen.add(id);
      const thumbs = r?.thumbnail?.thumbnails;
      out.push({
        id,
        title: extractText(r?.headline) || 'Short',
        channelName: fallbackChannelName,
        channelId: fallbackChannelId,
        channelAvatarUrl: fallbackAvatar,
        thumbnailUrl: normalizeUrl(Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
        durationSeconds: 0,
        viewsCount: parseCompactCount(extractText(r?.viewCountText)),
        publishedText: extractText(r?.viewCountText) || '',
        isShort: true,
        isLive: false
      });
    }
    return;
  }

  // Modern shortsLockupViewModel
  if (element.shortsLockupViewModel) {
    const m = element.shortsLockupViewModel;
    const id =
      m?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
      (typeof m?.entityId === 'string' ? m.entityId.replace(/^shorts-shelf-item-/, '') : null);
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      const title =
        m?.overlayMetadata?.primaryText?.content ||
        m?.accessibilityText?.split(',')?.[0] ||
        'Short';
      const viewsText = m?.overlayMetadata?.secondaryText?.content || '';
      const thumbUrl =
        pickLargestSourceUrl(m?.thumbnail?.sources) ||
        pickLargestSourceUrl(m?.thumbnailViewModel?.thumbnailViewModel?.image?.sources) ||
        `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
      out.push({
        id,
        title,
        channelName: fallbackChannelName,
        channelId: fallbackChannelId,
        channelAvatarUrl: fallbackAvatar,
        thumbnailUrl: thumbUrl,
        durationSeconds: 0,
        viewsCount: parseCompactCount(viewsText),
        publishedText: viewsText,
        isShort: true,
        isLive: false
      });
    }
    return;
  }

  for (const val of Object.values(element)) {
    if (out.length >= maxItems) return;
    if (val && typeof val === 'object') {
      collectShortsRenderers(val, out, seen, fallbackChannelId, fallbackChannelName, fallbackAvatar, maxItems);
    }
  }
}

function collectChannelPlaylists(element: any, out: any[], seen: Set<string>, maxItems = 30) {
  if (out.length >= maxItems || !element || typeof element !== 'object') return;
  if (Array.isArray(element)) {
    for (const item of element) {
      if (out.length >= maxItems) return;
      collectChannelPlaylists(item, out, seen, maxItems);
    }
    return;
  }

  if (element.gridPlaylistRenderer || element.playlistRenderer) {
    const p = element.gridPlaylistRenderer || element.playlistRenderer;
    const id = typeof p?.playlistId === 'string' ? p.playlistId : null;
    const title = extractText(p?.title);
    if (id && title && !seen.has(id)) {
      seen.add(id);
      const rawThumbs =
        p?.thumbnail?.thumbnails ||
        p?.thumbnailRenderer?.playlistVideoThumbnailRenderer?.thumbnail?.thumbnails ||
        p?.thumbnails?.[0]?.thumbnails;
      const thumb = normalizeUrl(Array.isArray(rawThumbs) && rawThumbs.length > 0 ? rawThumbs[rawThumbs.length - 1]?.url : '');
      const countText = extractText(p?.videoCountShortText) || extractText(p?.videoCountText) || String(p?.videoCount || '');
      const countNum = parseInt(countText.replace(/\D/g, '') || '0', 10) || 0;
      const updatedText = extractText(p?.publishedTimeText) || extractText(p?.shortBylineText) || '';
      out.push({
        id,
        title,
        thumbnailUrl: thumb,
        videoCount: countNum,
        videoCountText: countText || (countNum > 0 ? `${countNum} videos` : ''),
        updatedText
      });
    }
    return;
  }

  // Modern YouTube lockupViewModel for playlists
  if (element.lockupViewModel && element.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
    const lv = element.lockupViewModel;
    const id = typeof lv?.contentId === 'string' ? lv.contentId : null;
    const title = lv?.metadata?.lockupMetadataViewModel?.title?.content || '';
    if (id && title && !seen.has(id)) {
      seen.add(id);
      const sources =
        lv?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources ||
        lv?.contentImage?.thumbnailViewModel?.image?.sources;
      const overlays =
        lv?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays || [];
      let countText = '';
      for (const ov of overlays) {
        const badgeText = ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text;
        if (badgeText) {
          countText = String(badgeText);
          break;
        }
      }
      const metaRows = lv?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
      const updatedText =
        metaRows
          .flatMap((r: any) => (Array.isArray(r?.metadataParts) ? r.metadataParts : []))
          .map((p: any) => p?.text?.content)
          .filter((t: any) => typeof t === 'string' && !/view full playlist/i.test(t))[0] || '';
      out.push({
        id,
        title,
        thumbnailUrl: pickLargestSourceUrl(sources),
        videoCount: parseInt(countText.replace(/\D/g, '') || '0', 10) || 0,
        videoCountText: countText,
        updatedText
      });
    }
    return;
  }

  for (const val of Object.values(element)) {
    if (out.length >= maxItems) return;
    if (val && typeof val === 'object') {
      collectChannelPlaylists(val, out, seen, maxItems);
    }
  }
}

function parsePlaylistVideoRenderer(obj: any, fallbackChannelId = '', fallbackChannelName = '') {
  const id = typeof obj?.videoId === 'string' ? obj.videoId : null;
  if (!id) return null;
  const title = extractText(obj?.title) || 'YouTube Video';
  const thumbs = obj?.thumbnail?.thumbnails;
  const thumb = normalizeUrl(Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  const durationStr = extractText(obj?.lengthText) || '';
  const durationSec = durationStr ? parseDurationString(durationStr) : (parseInt(obj?.lengthSeconds || '0', 10) || 0);
  const channelRun = obj?.shortBylineText?.runs?.[0];
  const channelName = channelRun?.text || fallbackChannelName || 'YouTube';
  const channelId = channelRun?.navigationEndpoint?.browseEndpoint?.browseId || fallbackChannelId;
  const videoInfo = extractText(obj?.videoInfo);
  const parts = videoInfo ? videoInfo.split('•').map((s) => s.trim()) : [];
  const viewsText = parts[0] || '';
  const publishedText = parts[1] || '';
  return {
    id,
    title,
    channelName,
    channelId,
    channelAvatarUrl: '',
    thumbnailUrl: thumb,
    durationSeconds: durationSec,
    viewsCount: viewsText ? parseCompactCount(viewsText) : -1,
    publishedText,
    isShort: false,
    isLive: false
  };
}

function collectPlaylistVideos(element: any, out: any[], seen: Set<string>, fallbackChannelId: string, fallbackChannelName: string, maxItems = 60) {
  if (out.length >= maxItems || !element || typeof element !== 'object') return;
  if (Array.isArray(element)) {
    for (const item of element) {
      if (out.length >= maxItems) return;
      collectPlaylistVideos(item, out, seen, fallbackChannelId, fallbackChannelName, maxItems);
    }
    return;
  }
  if (element.playlistVideoRenderer) {
    const v = parsePlaylistVideoRenderer(element.playlistVideoRenderer, fallbackChannelId, fallbackChannelName);
    if (v && !seen.has(v.id)) {
      seen.add(v.id);
      out.push(v);
    }
    return;
  }
  for (const val of Object.values(element)) {
    if (out.length >= maxItems) return;
    if (val && typeof val === 'object') {
      collectPlaylistVideos(val, out, seen, fallbackChannelId, fallbackChannelName, maxItems);
    }
  }
}

const CHANNEL_TAB_PARAMS: Record<string, string> = {
  videos: 'EgZ2aWRlb3PyBgQKAjoA',
  shorts: 'EgZzaG9ydHPyBgUKA5oBAA==',
  live: 'EgdzdHJlYW1z8gYECgJ6AA==',
  playlists: 'EglwbGF5bGlzdHPyBgQKAkIA'
};

async function resolveChannelBrowseId(channelIdOrHandle: string): Promise<string> {
  const raw = channelIdOrHandle.trim();
  if (/^UC[a-zA-Z0-9_-]{18,}$/.test(raw)) return raw;
  const targetUrl = raw.startsWith('@')
    ? `https://www.youtube.com/${encodeURIComponent(raw).replace('%40', '@')}`
    : `https://www.youtube.com/c/${encodeURIComponent(raw)}`;
  try {
    const res = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/navigation/resolve_url?prettyPrint=false',
      {
        method: 'POST',
        headers: webHeaders(),
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: WEB_CLIENT_VERSION,
              hl: 'en',
              gl: 'US'
            }
          },
          url: targetUrl
        })
      },
      5500
    );
    if (res.ok) {
      const json = await res.json();
      const bid = json?.endpoint?.browseEndpoint?.browseId;
      if (typeof bid === 'string' && /^UC[a-zA-Z0-9_-]{18,}$/.test(bid)) {
        return bid;
      }
    }
  } catch {
    // fallback below
  }
  return raw;
}

async function fetchChannelFromInnerTube(channelIdOrHandle: string, tab = 'videos') {
  const safeTab = CHANNEL_TAB_PARAMS[tab] ? tab : 'videos';
  const channelId = await resolveChannelBrowseId(channelIdOrHandle);
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
    {
      method: 'POST',
      headers: webHeaders(),
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: WEB_CLIENT_VERSION,
            hl: 'en',
            gl: 'US'
          }
        },
        browseId: channelId,
        params: CHANNEL_TAB_PARAMS[safeTab]
      })
    },
    7500
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const root = await res.json();
  const meta = root?.metadata?.channelMetadataRenderer;
  const pageHeader = root?.header?.pageHeaderRenderer;
  const vm = pageHeader?.content?.pageHeaderViewModel;
  const c4 = root?.header?.c4TabbedHeaderRenderer;

  const resolvedChannelId =
    (typeof meta?.externalId === 'string' && meta.externalId.startsWith('UC') ? meta.externalId : '') ||
    channelId;

  const name =
    meta?.title ||
    vm?.title?.dynamicTextViewModel?.text?.content ||
    extractText(pageHeader?.pageTitle) ||
    extractText(c4?.title) ||
    'YouTube Channel';
  const description = meta?.description || '';
  const vanityUrl = String(meta?.vanityChannelUrl || '');
  const handleMatch = vanityUrl.match(/(@[A-Za-z0-9._-]+)/);
  let handle = handleMatch ? handleMatch[1] : '';

  const avatar =
    pickLargestSourceUrl(meta?.avatar?.thumbnails) ||
    pickLargestSourceUrl(vm?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources) ||
    pickLargestSourceUrl(c4?.avatar?.thumbnails);
  const banner =
    pickLargestSourceUrl(vm?.banner?.imageBannerViewModel?.image?.sources) ||
    pickLargestSourceUrl(c4?.banner?.thumbnails);

  let subText = extractText(c4?.subscriberCountText);
  let videoCountText = extractText(c4?.videosCountText);
  let verified = false;

  // Extract handle, subscribers, video count & verified badge from modern pageHeaderViewModel
  const metaRows = vm?.metadata?.contentMetadataViewModel?.metadataRows || [];
  for (const row of metaRows) {
    const parts = Array.isArray(row?.metadataParts) ? row.metadataParts : [];
    for (const part of parts) {
      const txt = String(part?.text?.content || '').trim();
      if (!txt) continue;
      if (txt.startsWith('@') && !handle) handle = txt;
      else if (/subscriber/i.test(txt) && !subText) subText = txt;
      else if (/\bvideo/i.test(txt) && !videoCountText) videoCountText = txt;
    }
  }
  const headerStr = JSON.stringify(vm?.title || c4?.badges || '');
  if (/BADGE_STYLE_TYPE_VERIFIED|CHECK_CIRCLE_FILLED/i.test(headerStr)) {
    verified = true;
  }

  const subCount = subText ? parseCompactCount(subText) : -1;

  // Scope extraction to the selected tab so preview shelves from other tabs never mix in
  const allTabs = root?.contents?.twoColumnBrowseResultsRenderer?.tabs;
  const selectedTabContent = Array.isArray(allTabs)
    ? allTabs.find((t: any) => t?.tabRenderer?.selected)?.tabRenderer?.content || null
    : null;
  const tabScope = selectedTabContent || root?.contents;

  // Tab-specific extraction
  let videos: any[] = [];
  let shorts: any[] = [];
  let liveVideos: any[] = [];
  let playlists: any[] = [];

  if (safeTab === 'shorts') {
    collectShortsRenderers(tabScope, shorts, new Set(), resolvedChannelId, name, avatar, 36);
  } else if (safeTab === 'playlists') {
    collectChannelPlaylists(tabScope, playlists, new Set(), 36);
  } else {
    const collected: any[] = [];
    if (tabScope) collectSearchRenderers(tabScope, collected, new Set(), 40);
    const parsedVideos = collected
      .filter((i) => i.kind === 'video')
      .map((i) => ({
        ...i.video,
        channelId: i.video.channelId || resolvedChannelId,
        channelName:
          i.video.channelName && i.video.channelName !== 'YouTube'
            ? i.video.channelName
            : name,
        channelAvatarUrl: i.video.channelAvatarUrl || avatar,
        isLive: Boolean(i.video.isLive)
      }));
    if (safeTab === 'live') {
      liveVideos = parsedVideos.filter((v) => !v.isShort);
    } else {
      videos = parsedVideos.filter((v) => !v.isShort);
    }
  }

  if (
    safeTab === 'videos' &&
    videos.length === 0 &&
    name === 'YouTube Channel'
  ) {
    return null;
  }

  return {
    id: resolvedChannelId,
    name,
    handle,
    avatarUrl: avatar,
    bannerUrl: banner,
    description,
    subscriberCount: subCount,
    subscriberCountText: subText,
    videoCountText,
    verified,
    videos,
    shorts,
    liveVideos,
    playlists
  };
}

async function fetchPlaylistFromInnerTube(playlistId: string) {
  const browseId = playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`;
  const cleanId = playlistId.replace(/^VL/, '');
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
    {
      method: 'POST',
      headers: webHeaders(),
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: WEB_CLIENT_VERSION,
            hl: 'en',
            gl: 'US'
          }
        },
        browseId
      })
    },
    7500
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const root = await res.json();
  const meta = root?.metadata?.playlistMetadataRenderer;
  const header = root?.header?.playlistHeaderRenderer || root?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  const title =
    meta?.title ||
    extractText(header?.title) ||
    header?.title?.dynamicTextViewModel?.text?.content ||
    'Playlist';
  const description = meta?.description || extractText(header?.descriptionText) || '';
  const channelName = extractText(header?.ownerText) || 'YouTube';
  const channelId = header?.ownerEndpoint?.browseEndpoint?.browseId || '';
  const viewsText = extractText(header?.viewCountText) || '';
  const numVideosText = extractText(header?.numVideosText) || '';
  const videos: any[] = [];
  if (root?.contents) {
    collectPlaylistVideos(root.contents, videos, new Set(), channelId, channelName, 60);
  }
  const thumb =
    videos[0]?.thumbnailUrl ||
    pickLargestSourceUrl(header?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer?.thumbnail?.thumbnails) ||
    `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg`;
  return {
    id: cleanId,
    title,
    description,
    channelName,
    channelId,
    thumbnailUrl: thumb,
    videoCount: parseInt(numVideosText.replace(/\D/g, '') || '0', 10) || videos.length,
    viewsText,
    videos
  };
}

async function fetchPlaylistFromNext(playlistId: string, userCookieHeader?: string) {
  const cleanId = playlistId.replace(/^VL/, '');
  const sapisidAuth = await buildSapisidHashAuth(userCookieHeader);
  const headers: Record<string, string> = {
    ...webHeaders(),
    ...(userCookieHeader ? { Cookie: userCookieHeader } : {}),
    ...(sapisidAuth ? { Authorization: sapisidAuth, 'X-Origin': 'https://www.youtube.com' } : {})
  };
  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/next?prettyPrint=false',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: WEB_CLIENT_VERSION,
            hl: 'en',
            gl: 'US'
          }
        },
        playlistId: cleanId
      })
    },
    7500
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const root = await res.json();
  const pl = root?.contents?.twoColumnWatchNextResults?.playlist?.playlist;
  if (!pl || !Array.isArray(pl.contents)) return null;

  const seen = new Set<string>();
  const videos: any[] = [];
  for (const item of pl.contents) {
    const r = item?.playlistPanelVideoRenderer;
    const vid = r?.videoId;
    if (!vid || typeof vid !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
    seen.add(vid);
    const channelRun = r?.shortBylineText?.runs?.[0] || r?.longBylineText?.runs?.[0];
    const thumb =
      pickLargestSourceUrl(r?.thumbnail?.thumbnails) ||
      `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    videos.push({
      id: vid,
      title: extractText(r?.title) || 'YouTube Video',
      channelName: channelRun?.text || extractText(r?.shortBylineText) || 'YouTube',
      channelId: channelRun?.navigationEndpoint?.browseEndpoint?.browseId || '',
      thumbnailUrl: thumb,
      durationSeconds: parseDurationString(extractText(r?.lengthText)),
      viewsCount: -1,
      publishedText: ''
    });
  }

  if (videos.length === 0) return null;
  return {
    id: cleanId,
    title: pl.title || extractText(pl.titleText) || 'Playlist',
    description: '',
    channelName: extractText(pl.ownerName) || 'YouTube',
    channelId: pl.ownerName?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
    thumbnailUrl: videos[0]?.thumbnailUrl || `https://i.ytimg.com/vi/${videos[0].id}/hqdefault.jpg`,
    videoCount: Number(pl.totalVideos) || videos.length,
    viewsText: '',
    videos
  };
}

async function resolveChannelHtml(urlOrHandle: string) {
  let targetUrl = '';
  if (urlOrHandle.startsWith('http://') || urlOrHandle.startsWith('https://')) {
    const u = new URL(urlOrHandle);
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    targetUrl = urlOrHandle;
  } else if (urlOrHandle.startsWith('@')) {
    targetUrl = `https://www.youtube.com/${encodeURIComponent(urlOrHandle).replace('%40', '@')}`;
  } else if (urlOrHandle.startsWith('UC')) {
    targetUrl = `https://www.youtube.com/channel/${encodeURIComponent(urlOrHandle)}`;
  } else {
    return null;
  }
  const res = await fetchWithTimeout(
    targetUrl,
    {
      headers: {
        'User-Agent': DESKTOP_USER_AGENT,
        Cookie: YOUTUBE_CONSENT_COOKIE,
        'Accept-Language': 'en-US,en;q=0.9'
      }
    },
    6500
  );
  if (!res.ok) return null;
  const html = await res.text();
  const channelId =
    html.match(/"externalId":"(UC[a-zA-Z0-9_-]{18,})"/)?.[1] ||
    html.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,})/)?.[1] ||
    null;
  if (!channelId) return null;
  const title = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || 'YouTube Channel';
  const avatar = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || '';
  const desc = html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] || '';
  let videos: any[] = [];
  let shorts: any[] = [];
  try {
    const rssRes = await fetchWithTimeout(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
      { headers: { 'User-Agent': DESKTOP_USER_AGENT } },
      5000
    );
    if (rssRes.ok) {
      const parsed = parseRssXml(await rssRes.text(), channelId, avatar);
      videos = parsed.filter((v) => !v.isShort);
      shorts = parsed.filter((v) => v.isShort);
    }
  } catch {
    // ignore RSS error
  }
  return {
    id: channelId,
    name: decodeXmlEntities(title),
    avatarUrl: avatar,
    bannerUrl: '',
    description: decodeXmlEntities(desc),
    subscriberCount: -1,
    verified: false,
    videos,
    shorts
  };
}

function isAllowedMediaHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h.endsWith('.googlevideo.com') ||
      h.endsWith('.youtube.com') ||
      h.endsWith('.ytimg.com') ||
      h.endsWith('.kavin.rocks') ||
      h.endsWith('.adminforge.de') ||
      h.endsWith('.private.coffee') ||
      h.endsWith('.projectsegfau.lt')
    );
  } catch {
    return false;
  }
}

function isAllowedInstanceUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local') || h.startsWith('10.') || h.startsWith('192.168.') || h.startsWith('172.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface CreateApiAppOptions {
  resolveStreamFallback?: (
    videoId: string,
    userCookieHeader?: string
  ) => Promise<{
    videoStreams: any[];
    audioStreams: any[];
    title?: string;
    description?: string;
    channelName?: string;
    channelId?: string;
    viewsCount?: number;
    durationSeconds?: number;
    thumbnailUrl?: string;
    sourceInstance?: string;
  } | null>;
  getInstanceOverrides?: () => Promise<{
    mode: 'self-hosted' | 'serverless';
    ytDlpAvailable: boolean;
    ytDlpVersion?: string;
    ffmpegAvailable: boolean;
    hasServerCookies: boolean;
    hasProxy: boolean;
  }>;
}

export function createApiApp(options?: CreateApiAppOptions) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, X-LiveTube-Client');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Self-hosted YouTube instance status & endpoint directory
  app.get('/api/instance/info', async (req, res) => {
    try {
      const [anon, overrides] = await Promise.all([
        getAnonymousYouTubeSession(false),
        options?.getInstanceOverrides
          ? options.getInstanceOverrides()
          : Promise.resolve({
              mode: 'serverless' as const,
              ytDlpAvailable: false,
              ytDlpVersion: undefined,
              ffmpegAvailable: false,
              hasServerCookies: false,
              hasProxy: false
            })
      ]);
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const baseOrigin = host ? `${proto}://${host}` : '';
      return res.json({
        name: 'LiveTube Self-Instance',
        mode: overrides.mode,
        ytDlpAvailable: overrides.ytDlpAvailable,
        ytDlpVersion: overrides.ytDlpVersion || null,
        ffmpegAvailable: overrides.ffmpegAvailable,
        hasServerCookies: overrides.hasServerCookies,
        hasProxy: overrides.hasProxy,
        visitorSessionReady: Boolean(anon.visitorData),
        pipedCompatUrl: baseOrigin ? `${baseOrigin}/api/piped` : '/api/piped',
        backupInstances: DEFAULT_PIPED_INSTANCES,
        endpoints: {
          feed: '/api/feed',
          search: '/api/search',
          stream: '/api/stream/:videoId',
          proxy: '/api/stream-proxy',
          channel: '/api/channel/:channelId',
          playlist: '/api/playlist/:playlistId',
          pipedTrending: '/api/piped/trending',
          pipedSearch: '/api/piped/search',
          pipedStreams: '/api/piped/streams/:videoId'
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Unable to read instance status.' });
    }
  });

  app.get('/api/apk-release', (_req, res) => {
    return res.json({
      appName: 'LiveTube',
      versionName: '1.0',
      webVersion: '1.1.0',
      packageId: 'com.aistudio.novapipe.mrxqzp',
      minSdk: 24,
      apkSizeApprox: '~27 MB',
      sha256: '963590c154a0fdfbcf4e6d81f17bd34fc2c4e7b78a3df65115714368b1056fce',
      downloadUrl: '/downloads/LiveTube-v1.0.apk',
      checksumUrl: '/downloads/SHA256SUMS.txt',
      metadataUrl: '/downloads/version.json',
      pwaInstallable: true
    });
  });

  app.get('/api/feed', async (req, res) => {
    const category = String(req.query.category || 'ALL').toUpperCase();
    const force = req.query.force === 'true';
    const continuation = String(req.query.continuation || '').trim() || undefined;
    const instance = String(req.query.instance || DEFAULT_PIPED_INSTANCES[0]);
    const cacheKey = `feed:${category}`;

    if (!force && !continuation) {
      const cached = getCached(feedCache, cacheKey);
      if (cached) return res.json(cached);
    }

    const query = HOME_CATEGORY_QUERIES[category] || HOME_CATEGORY_QUERIES.ALL;
    let lastError = '';

    try {
      const { items, continuationToken } = await innerTubeSearch(
        query,
        'VIDEOS',
        'RELEVANCE',
        24,
        continuation
      );
      const videos = items.filter((i) => i.kind === 'video').map((i) => i.video);
      if (videos.length > 0 || continuation) {
        const payload = { videos, continuationToken };
        if (!continuation && videos.length > 0) {
          setCached(feedCache, cacheKey, payload, 5 * 60_000);
        }
        return res.json(payload);
      }
    } catch (e: any) {
      lastError = e?.message || 'InnerTube feed error';
    }

    if (continuation) {
      return res.json({ videos: [], continuationToken: null });
    }

    try {
      const safeInstance = isAllowedInstanceUrl(instance) ? instance : DEFAULT_PIPED_INSTANCES[0];
      if (category === 'TRENDING' || category === 'ALL') {
        const { data } = await fetchPipedJson(safeInstance, '/trending?region=US');
        if (Array.isArray(data)) {
          const videos = data.map((item) => parsePipedVideoItem(item)).filter(Boolean);
          if (videos.length > 0) {
            const payload = { videos, continuationToken: null };
            setCached(feedCache, cacheKey, payload, 5 * 60_000);
            return res.json(payload);
          }
        }
      } else {
        const { data } = await fetchPipedJson(
          safeInstance,
          `/search?q=${encodeURIComponent(query)}&filter=videos`
        );
        const videos = (data?.items || []).map((item: any) => parsePipedVideoItem(item)).filter(Boolean);
        if (videos.length > 0) {
          const payload = { videos, continuationToken: null };
          setCached(feedCache, cacheKey, payload, 5 * 60_000);
          return res.json(payload);
        }
      }
    } catch (e: any) {
      lastError = e?.message || lastError;
    }

    return res.status(502).json({
      error: lastError || "Couldn't reach YouTube right now. Check your connection and tap Retry."
    });
  });

  app.get('/api/suggestions', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ suggestions: [] });
    const key = q.toLowerCase();
    const cached = getCached(suggestionCache, key);
    if (cached) return res.json({ suggestions: cached });

    const encoded = encodeURIComponent(q);
    const urls = [
      `https://suggestqueries-clients6.youtube.com/complete/search?client=firefox&ds=yt&hl=en&q=${encoded}`,
      `https://clients1.google.com/complete/search?client=firefox&ds=yt&hl=en&q=${encoded}`,
      `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=en&q=${encoded}`
    ];

    for (const url of urls) {
      try {
        const r = await fetchWithTimeout(url, { headers: { 'User-Agent': DESKTOP_USER_AGENT } }, 3000);
        if (!r.ok) continue;
        const text = (await r.text()).trim();
        const start = text.indexOf('[');
        const end = text.lastIndexOf(']');
        if (start < 0 || end <= start) continue;
        const parsed = JSON.parse(text.slice(start, end + 1));
        if (Array.isArray(parsed) && Array.isArray(parsed[1])) {
          const suggestions: string[] = Array.from(
            new Set(
              parsed[1]
                .map((item: any) => (Array.isArray(item) ? String(item[0] || '') : String(item || '')))
                .filter((s: string) => s.trim().length > 0)
            )
          ).slice(0, 10) as string[];
          if (suggestions.length > 0) {
            setCached(suggestionCache, key, suggestions, 10 * 60_000);
            return res.json({ suggestions });
          }
        }
      } catch {
        // try next endpoint
      }
    }
    return res.json({ suggestions: [] });
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const typeFilter = String(req.query.type || 'ALL').toUpperCase();
    const sortFilter = String(req.query.sort || 'RELEVANCE').toUpperCase();
    const continuation = String(req.query.continuation || '').trim() || undefined;
    const instance = String(req.query.instance || DEFAULT_PIPED_INSTANCES[0]);
    if (!q && !continuation) return res.json({ results: [], continuationToken: null });

    let lastError = '';
    try {
      const { items: results, continuationToken } = await innerTubeSearch(
        q,
        typeFilter,
        sortFilter,
        26,
        continuation
      );
      if (results.length > 0 || continuation) {
        return res.json({ results, continuationToken });
      }
    } catch (e: any) {
      lastError = e?.message || 'InnerTube search failed';
    }

    if (continuation) {
      return res.json({ results: [], continuationToken: null });
    }

    try {
      const safeInstance = isAllowedInstanceUrl(instance) ? instance : DEFAULT_PIPED_INSTANCES[0];
      const pipedFilter =
        typeFilter === 'VIDEOS' ? 'videos' : typeFilter === 'CHANNELS' ? 'channels' : typeFilter === 'PLAYLISTS' ? 'playlists' : 'all';
      const { data } = await fetchPipedJson(
        safeInstance,
        `/search?q=${encodeURIComponent(q)}&filter=${pipedFilter}`
      );
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const results: any[] = [];
      for (const item of rawItems) {
        const url = String(item?.url || '');
        if (item?.type === 'channel' || url.startsWith('/channel/')) {
          const id = url.replace('/channel/', '').split('?')[0];
          if (id && item.name) {
            results.push({
              kind: 'channel',
              id,
              name: item.name,
              avatarUrl: item.thumbnail || '',
              subscriberText: typeof item.subscribers === 'number' && item.subscribers >= 0 ? `${item.subscribers} subscribers` : '',
              description: item.description || ''
            });
          }
        } else if (item?.type === 'playlist' || url.startsWith('/playlist')) {
          const m = url.match(/list=([^&]+)/);
          if (m && item.name) {
            results.push({
              kind: 'playlist',
              id: m[1],
              title: item.name,
              uploaderName: item.uploaderName || '',
              thumbnailUrl: item.thumbnail || '',
              videoCount: Number(item.videos) || 0
            });
          }
        } else {
          const v = parsePipedVideoItem(item);
          if (v) results.push({ kind: 'video', video: v });
        }
      }
      if (results.length > 0) return res.json({ results });
    } catch (e: any) {
      lastError = e?.message || lastError;
    }

    if (lastError) {
      return res.status(502).json({ error: lastError });
    }
    return res.json({ results: [] });
  });

  app.get('/api/resolve', async (req, res) => {
    const input = String(req.query.input || '').trim();
    if (!input) return res.json({ type: 'none' });

    const videoId = extractVideoId(input);
    if (videoId) {
      const oembed = await fetchVideoOEmbed(videoId);
      return res.json({
        type: 'video',
        video: oembed || {
          id: videoId,
          title: `YouTube Video (${videoId})`,
          channelName: 'YouTube',
          channelId: '',
          channelAvatarUrl: '',
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSeconds: 0,
          viewsCount: -1,
          publishedText: '',
          isLive: false
        }
      });
    }

    const channelId = extractChannelId(input);
    if (channelId) {
      try {
        const info = await fetchChannelFromInnerTube(channelId);
        if (info) return res.json({ type: 'channel', channel: info });
      } catch {
        // fallback below
      }
      const htmlInfo = await resolveChannelHtml(channelId);
      if (htmlInfo) return res.json({ type: 'channel', channel: htmlInfo });
      return res.json({
        type: 'channel',
        channel: {
          id: channelId,
          name: 'YouTube Channel',
          avatarUrl: '',
          bannerUrl: '',
          description: '',
          subscriberCount: -1,
          videos: []
        }
      });
    }

    const handle = extractHandle(input);
    if (handle) {
      const info = await resolveChannelHtml(handle);
      if (info) return res.json({ type: 'channel', channel: info });
      return res.status(404).json({ error: `Could not resolve YouTube channel ${handle}` });
    }

    return res.json({ type: 'none' });
  });

  app.get('/api/stream/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID' });
    }
    const rawInstance = String(req.query.instance || 'self').trim();
    const useExternalBackup = rawInstance !== 'self' && isAllowedInstanceUrl(rawInstance);
    const safeInstance = useExternalBackup ? rawInstance : DEFAULT_PIPED_INSTANCES[0];
    const userCookieHeader = parseIncomingYtCookiesHeader(req.headers['x-youtube-cookies']);
    if (userCookieHeader) {
      res.setHeader('Cache-Control', 'private, no-store');
    }

    const [nextRes, playerRes, pipedRes] = await Promise.allSettled([
      fetchInnerTubeNext(videoId),
      fetchInnerTubePlayer(videoId, userCookieHeader),
      useExternalBackup
        ? fetchPipedJson(safeInstance, `/streams/${videoId}`, 4500)
        : Promise.resolve(null)
    ]);

    const nextMeta = nextRes.status === 'fulfilled' ? nextRes.value : null;
    const playerStreams = playerRes.status === 'fulfilled' ? playerRes.value : null;
    let piped: any = null;
    if (pipedRes.status === 'fulfilled' && pipedRes.value?.data) {
      const obj = pipedRes.value.data;
      const uploaderUrl = String(obj.uploaderUrl || '');
      piped = {
        videoId,
        title: obj.title || '',
        description: obj.description || '',
        channelName: obj.uploader || '',
        channelId: uploaderUrl.replace('/channel/', '').split('?')[0],
        channelAvatarUrl: obj.uploaderAvatar || '',
        subscriberCount: typeof obj.uploaderSubscriberCount === 'number' ? obj.uploaderSubscriberCount : -1,
        viewsCount: typeof obj.views === 'number' ? obj.views : -1,
        likesCount: typeof obj.likes === 'number' ? obj.likes : -1,
        durationSeconds: typeof obj.duration === 'number' ? obj.duration : 0,
        uploadDate: obj.uploadDate || '',
        thumbnailUrl: obj.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        hlsUrl: obj.hls || null,
        dashUrl: obj.dash || null,
        videoStreams: Array.isArray(obj.videoStreams)
          ? obj.videoStreams
              .filter((s: any) => s?.url)
              .map((s: any) => ({
                url: s.url,
                qualityLabel: s.quality || `${s.height || 360}p`,
                height: Number(s.height) || 360,
                mimeType: s.mimeType || 'video/mp4',
                codec: s.codec || '',
                fps: Number(s.fps) || 30,
                bitrate: Number(s.bitrate) || 0,
                isVideoOnly: Boolean(s.videoOnly),
                contentLength: Number(s.contentLength) || -1
              }))
          : [],
        audioStreams: Array.isArray(obj.audioStreams)
          ? obj.audioStreams
              .filter((s: any) => s?.url)
              .map((s: any) => ({
                url: s.url,
                qualityLabel: s.quality || `${Math.round((Number(s.bitrate) || 0) / 1000)} kbps`,
                bitrate: Number(s.bitrate) || 0,
                mimeType: s.mimeType || 'audio/mp4',
                codec: s.codec || '',
                contentLength: Number(s.contentLength) || -1
              }))
          : [],
        relatedVideos: Array.isArray(obj.relatedStreams)
          ? obj.relatedStreams.map((r: any) => parsePipedVideoItem(r)).filter(Boolean)
          : [],
        sourceInstance: pipedRes.value.instance,
        requiresSignIn: false
      };
    }

    let bestStreamSource: any =
      playerStreams && (playerStreams.videoStreams.length > 0 || playerStreams.audioStreams.length > 0 || playerStreams.hlsUrl)
        ? playerStreams
        : piped && (piped.videoStreams.length > 0 || piped.audioStreams.length > 0 || piped.hlsUrl)
        ? piped
        : null;

    // Self-instance fallback: if InnerTube returned no streams and we haven't queried the live backup Piped instance yet, try it once.
    if (!bestStreamSource && !useExternalBackup && !userCookieHeader) {
      try {
        const backupRes = await fetchPipedJson(DEFAULT_PIPED_INSTANCES[0], `/streams/${videoId}`, 4500);
        const obj = backupRes?.data;
        if (obj && (Array.isArray(obj.videoStreams) || Array.isArray(obj.audioStreams))) {
          const bVideos = Array.isArray(obj.videoStreams)
            ? obj.videoStreams
                .filter((s: any) => s?.url)
                .map((s: any) => ({
                  url: s.url,
                  qualityLabel: s.quality || `${s.height || 360}p`,
                  height: Number(s.height) || 360,
                  mimeType: s.mimeType || 'video/mp4',
                  codec: s.codec || '',
                  fps: Number(s.fps) || 30,
                  bitrate: Number(s.bitrate) || 0,
                  isVideoOnly: Boolean(s.videoOnly),
                  contentLength: Number(s.contentLength) || -1
                }))
            : [];
          const bAudios = Array.isArray(obj.audioStreams)
            ? obj.audioStreams
                .filter((s: any) => s?.url)
                .map((s: any) => ({
                  url: s.url,
                  qualityLabel: s.quality || `${Math.round((Number(s.bitrate) || 0) / 1000)} kbps`,
                  bitrate: Number(s.bitrate) || 0,
                  mimeType: s.mimeType || 'audio/mp4',
                  codec: s.codec || '',
                  contentLength: Number(s.contentLength) || -1
                }))
            : [];
          if (bVideos.length > 0 || bAudios.length > 0) {
            piped = {
              videoId,
              title: obj.title || '',
              description: obj.description || '',
              channelName: obj.uploader || '',
              channelId: String(obj.uploaderUrl || '').replace('/channel/', '').split('?')[0],
              channelAvatarUrl: obj.uploaderAvatar || '',
              subscriberCount: typeof obj.uploaderSubscriberCount === 'number' ? obj.uploaderSubscriberCount : -1,
              viewsCount: typeof obj.views === 'number' ? obj.views : -1,
              likesCount: typeof obj.likes === 'number' ? obj.likes : -1,
              durationSeconds: typeof obj.duration === 'number' ? obj.duration : 0,
              uploadDate: obj.uploadDate || '',
              thumbnailUrl: obj.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              hlsUrl: obj.hls || null,
              dashUrl: obj.dash || null,
              videoStreams: bVideos,
              audioStreams: bAudios,
              relatedVideos: Array.isArray(obj.relatedStreams)
                ? obj.relatedStreams.map((r: any) => parsePipedVideoItem(r)).filter(Boolean)
                : [],
              sourceInstance: backupRes.instance,
              requiresSignIn: false
            };
            bestStreamSource = piped;
          }
        }
      } catch {
        // continue to local yt-dlp fallback below if available
      }
    }

    // Self-hosted server.ts fallback: use local yt-dlp (with server/user cookies or proxy) when InnerTube + backup fail.
    if (!bestStreamSource && options?.resolveStreamFallback) {
      try {
        const ytdlpResolved = await options.resolveStreamFallback(videoId, userCookieHeader);
        if (
          ytdlpResolved &&
          (ytdlpResolved.videoStreams.length > 0 || ytdlpResolved.audioStreams.length > 0)
        ) {
          bestStreamSource = {
            ...ytdlpResolved,
            sourceInstance: ytdlpResolved.sourceInstance || 'Self-Hosted (yt-dlp)',
            hlsUrl: null,
            dashUrl: null,
            requiresSignIn: false
          };
          playerStreams && (playerStreams.videoStreams = ytdlpResolved.videoStreams);
          playerStreams && (playerStreams.audioStreams = ytdlpResolved.audioStreams);
        }
      } catch {
        // leave playabilityReason from InnerTube intact
      }
    }

    // Keep muxed candidates when one extractor only returns video-only tracks.
    const combinedVideoMap = new Map<string, any>();
    for (const stream of [
      ...(bestStreamSource?.videoStreams || []),
      ...(playerStreams?.videoStreams || []),
      ...(piped?.videoStreams || [])
    ]) {
      if (stream?.url && !combinedVideoMap.has(stream.url)) {
        combinedVideoMap.set(stream.url, stream);
      }
    }
    const mergedVideoStreams = Array.from(combinedVideoMap.values());

    // Merge audioStreams across InnerTube, yt-dlp, and Piped so background play always has maximum candidates
    const combinedAudioMap = new Map<string, any>();
    for (const a of [
      ...(bestStreamSource?.audioStreams || []),
      ...(playerStreams?.audioStreams || []),
      ...(piped?.audioStreams || [])
    ]) {
      if (a?.url && !combinedAudioMap.has(a.url)) {
        combinedAudioMap.set(a.url, a);
      }
    }
    const mergedAudioStreams = Array.from(combinedAudioMap.values()).sort((a, b) => {
      const aMp4 = /mp4/i.test(a.mimeType || '') ? 1 : 0;
      const bMp4 = /mp4/i.test(b.mimeType || '') ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      const aClientBonus = a.clientType === 'IOS' ? 3 : a.clientType === 'ANDROID_VR' ? 2 : a.clientType === 'ANDROID' ? 1 : 0;
      const bClientBonus = b.clientType === 'IOS' ? 3 : b.clientType === 'ANDROID_VR' ? 2 : b.clientType === 'ANDROID' ? 1 : 0;
      if (aClientBonus !== bClientBonus) return bClientBonus - aClientBonus;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });

    const fallbackOEmbed = !nextMeta && !bestStreamSource ? await fetchVideoOEmbed(videoId) : null;

    const relatedMap = new Map<string, any>();
    for (const v of [...(nextMeta?.relatedVideos || []), ...(piped?.relatedVideos || [])]) {
      if (v && v.id && v.id !== videoId && !relatedMap.has(v.id)) {
        relatedMap.set(v.id, v);
      }
    }

    return res.json({
      videoId,
      title: nextMeta?.title || bestStreamSource?.title || fallbackOEmbed?.title || 'YouTube Video',
      description: nextMeta?.description || bestStreamSource?.description || piped?.description || '',
      channelName: nextMeta?.channelName || bestStreamSource?.channelName || fallbackOEmbed?.channelName || 'YouTube',
      channelId: nextMeta?.channelId || bestStreamSource?.channelId || fallbackOEmbed?.channelId || '',
      channelAvatarUrl: nextMeta?.channelAvatarUrl || piped?.channelAvatarUrl || '',
      subscriberCount:
        nextMeta?.subscriberCount && nextMeta.subscriberCount > 0
          ? nextMeta.subscriberCount
          : piped?.subscriberCount || -1,
      viewsCount:
        nextMeta?.viewsCount !== undefined && nextMeta.viewsCount >= 0
          ? nextMeta.viewsCount
          : bestStreamSource?.viewsCount !== undefined && bestStreamSource.viewsCount >= 0
          ? bestStreamSource.viewsCount
          : -1,
      likesCount:
        nextMeta?.likesCount !== undefined && nextMeta.likesCount >= 0
          ? nextMeta.likesCount
          : piped?.likesCount !== undefined && piped.likesCount >= 0
          ? piped.likesCount
          : -1,
      durationSeconds:
        bestStreamSource?.durationSeconds > 0
          ? bestStreamSource.durationSeconds
          : piped?.durationSeconds > 0
          ? piped.durationSeconds
          : 0,
      uploadDate: nextMeta?.uploadDate || piped?.uploadDate || '',
      thumbnailUrl:
        bestStreamSource?.thumbnailUrl ||
        fallbackOEmbed?.thumbnailUrl ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      hlsUrl: bestStreamSource?.hlsUrl || piped?.hlsUrl || null,
      dashUrl: bestStreamSource?.dashUrl || piped?.dashUrl || null,
      videoStreams: mergedVideoStreams,
      audioStreams: mergedAudioStreams,
      relatedVideos: Array.from(relatedMap.values()),
      sourceInstance: bestStreamSource?.sourceInstance || 'YouTube Live Embed',
      requiresSignIn:
        !bestStreamSource &&
        mergedAudioStreams.length === 0 &&
        Boolean(playerStreams?.requiresSignIn) &&
        playerStreams?.playabilityReason !== 'BOT_CHECK',
      playabilityReason: !bestStreamSource && mergedAudioStreams.length === 0 ? playerStreams?.playabilityReason || null : null,
      playabilityMessage: !bestStreamSource && mergedAudioStreams.length === 0 ? playerStreams?.playabilityMessage || null : null
    });
  });

  const parseCommentsResponse = (cj: any) => {
    const entityMap = new Map<string, any>();
    const toolbarStateMap = new Map<string, any>();
    const surfaceMap = new Map<string, any>();
    const muts = cj?.frameworkUpdates?.entityBatchUpdate?.mutations;
    if (Array.isArray(muts)) {
      for (const m of muts) {
        const key = m?.entityKey;
        const p = m?.payload;
        if (!key || !p) continue;
        if (p.commentEntityPayload) entityMap.set(key, p.commentEntityPayload);
        else if (p.engagementToolbarStateEntityPayload) toolbarStateMap.set(key, p.engagementToolbarStateEntityPayload);
        else if (p.commentSurfaceEntityPayload) surfaceMap.set(key, p.commentSurfaceEntityPayload);
      }
    }

    const endpoints = Array.isArray(cj?.onResponseReceivedEndpoints) ? cj.onResponseReceivedEndpoints : [];
    let commentCountText = '';
    const sortTokens: { top?: string | null; newest?: string | null } = {};
    const rawItems: any[] = [];

    for (const ep of endpoints) {
      const items =
        ep?.reloadContinuationItemsCommand?.continuationItems ||
        ep?.appendContinuationItemsAction?.continuationItems;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (item?.commentsHeaderRenderer) {
          const hdr = item.commentsHeaderRenderer;
          commentCountText = extractText(hdr?.countText) || extractText(hdr?.commentsCount) || commentCountText;
          const menuItems = hdr?.sortMenu?.sortFilterSubMenuRenderer?.subMenuItems;
          if (Array.isArray(menuItems)) {
            for (const mi of menuItems) {
              const title = String(mi?.title || '').toLowerCase();
              const tok = mi?.serviceEndpoint?.continuationCommand?.token || null;
              if (tok && title.includes('top')) sortTokens.top = tok;
              if (tok && title.includes('newest')) sortTokens.newest = tok;
            }
          }
        } else {
          rawItems.push(item);
        }
      }
    }

    let nextContinuation: string | null = null;
    const comments: any[] = [];
    const seen = new Set<string>();

    const pushCommentFromEntity = (vm: any, replyContinuation: string | null, pinnedText = '') => {
      const entity = entityMap.get(vm?.commentKey);
      if (!entity) return;
      const id = String(entity?.properties?.commentId || vm?.commentId || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const tState = toolbarStateMap.get(entity?.properties?.toolbarStateKey || vm?.toolbarStateKey);
      const surface = surfaceMap.get(vm?.commentSurfaceKey);
      const author = entity?.author || {};
      const toolbar = entity?.toolbar || {};
      const likeText = String(toolbar?.likeCountNotliked || toolbar?.likeCountLiked || '').trim();
      const replyText = String(toolbar?.replyCount || '').trim();
      const isHearted = tState?.heartState === 'TOOLBAR_HEART_STATE_HEARTED';
      const isPinned = Boolean(pinnedText || surface?.pinnedText);
      comments.push({
        id,
        authorName: String(author?.displayName || 'YouTube User'),
        authorChannelId: String(author?.channelId || ''),
        authorAvatarUrl: normalizeUrl(String(author?.avatarThumbnailUrl || '')),
        isVerified: Boolean(author?.isVerified || author?.isArtist),
        isCreator: Boolean(author?.isCreator),
        isPinned,
        isHearted,
        heartTooltip: isHearted ? String(toolbar?.heartActiveTooltip || 'Hearted by creator') : '',
        text: String(entity?.properties?.content?.content || ''),
        publishedText: String(entity?.properties?.publishedTime || ''),
        likeCountText: likeText === '0' ? '' : likeText,
        replyCountText: replyText === '0' ? '' : replyText,
        replyContinuation
      });
    };

    const pushLegacyComment = (r: any, replyContinuation: string | null) => {
      const id = String(r?.commentId || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const thumbs = r?.authorThumbnail?.thumbnails;
      const avatar = Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url || '' : '';
      const likeText = extractText(r?.voteCount) || '';
      const replyCount = typeof r?.replyCount === 'number' && r.replyCount > 0 ? String(r.replyCount) : '';
      comments.push({
        id,
        authorName: extractText(r?.authorText) || 'YouTube User',
        authorChannelId: String(r?.authorEndpoint?.browseEndpoint?.browseId || ''),
        authorAvatarUrl: normalizeUrl(avatar),
        isVerified: Boolean(r?.authorCommentBadge?.authorCommentBadgeRenderer?.icon?.iconType?.includes('CHECK')),
        isCreator: Boolean(r?.authorIsChannelOwner),
        isPinned: Boolean(r?.pinnedCommentBadge),
        isHearted: Boolean(r?.actionButtons?.commentActionButtonsRenderer?.creatorHeart?.creatorHeartRenderer?.isHearted),
        heartTooltip: '',
        text: extractText(r?.contentText) || '',
        publishedText: extractText(r?.publishedTimeText) || '',
        likeCountText: likeText === '0' ? '' : likeText,
        replyCountText: replyCount,
        replyContinuation
      });
    };

    for (const item of rawItems) {
      if (item?.continuationItemRenderer) {
        const tok =
          item.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token ||
          item.continuationItemRenderer?.button?.buttonRenderer?.command?.continuationCommand?.token ||
          null;
        if (tok && !nextContinuation) nextContinuation = tok;
        continue;
      }
      if (item?.commentThreadRenderer) {
        const th = item.commentThreadRenderer;
        const repContents = th?.replies?.commentRepliesRenderer?.contents;
        let replyCont: string | null = null;
        if (Array.isArray(repContents)) {
          for (const rc of repContents) {
            const tok = rc?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
            if (tok) {
              replyCont = tok;
              break;
            }
          }
        }
        const pinnedText = extractText(th?.comment?.commentRenderer?.pinnedCommentBadge?.pinnedCommentBadgeRenderer?.label) || '';
        if (th?.commentViewModel?.commentViewModel) {
          pushCommentFromEntity(th.commentViewModel.commentViewModel, replyCont, pinnedText);
        } else if (th?.comment?.commentRenderer) {
          pushLegacyComment(th.comment.commentRenderer, replyCont);
        }
        continue;
      }
      if (item?.commentViewModel) {
        const vm = item.commentViewModel?.commentViewModel || item.commentViewModel;
        pushCommentFromEntity(vm, null);
      } else if (item?.commentRenderer) {
        pushLegacyComment(item.commentRenderer, null);
      }
    }

    return { comments, commentCountText, nextContinuation, sortTokens };
  };

  const postInnerTubeNext = async (payload: Record<string, any>) => {
    const res = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/next?prettyPrint=false',
      {
        method: 'POST',
        headers: webHeaders(),
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: WEB_CLIENT_VERSION,
              hl: 'en',
              gl: 'US'
            }
          },
          ...payload
        })
      },
      7500
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  app.get('/api/comments/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    const sort = String(req.query.sort || 'top').toLowerCase() === 'newest' ? 'newest' : 'top';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    try {
      const next = await postInnerTubeNext({ videoId });
      const sections = next?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
      let token: string | null = null;
      let disabled = false;

      for (const s of sections) {
        const isr = s?.itemSectionRenderer;
        if (!isr) continue;
        const isComments =
          isr.targetId === 'comments-section' ||
          isr.sectionIdentifier === 'comment-item-section';
        if (!isComments) continue;
        const items = isr.contents || [];
        for (const it of items) {
          if (it?.messageRenderer && /turned off|disabled/i.test(JSON.stringify(it.messageRenderer))) {
            disabled = true;
          }
          const t = it?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
          if (t) token = t;
        }
      }

      if (!token) {
        return res.json({
          comments: [],
          commentCountText: disabled ? 'Comments are turned off' : '',
          nextContinuation: null,
          disabled
        });
      }

      const firstPage = await postInnerTubeNext({ continuation: token });
      let parsed = parseCommentsResponse(firstPage);

      if (sort === 'newest' && parsed.sortTokens.newest) {
        const newestPage = await postInnerTubeNext({ continuation: parsed.sortTokens.newest });
        const newestParsed = parseCommentsResponse(newestPage);
        parsed = {
          ...newestParsed,
          commentCountText: newestParsed.commentCountText || parsed.commentCountText,
          sortTokens: parsed.sortTokens
        };
      }

      return res.json({
        comments: parsed.comments,
        commentCountText: parsed.commentCountText,
        nextContinuation: parsed.nextContinuation,
        disabled: false,
        sortTokens: parsed.sortTokens
      });
    } catch {
      return res.status(502).json({ error: 'Unable to load comments right now.' });
    }
  });

  app.post('/api/comments/continuation', async (req, res) => {
    const continuation = String(req.body?.continuation || '').trim();
    if (!continuation || continuation.length > 10000) {
      return res.status(400).json({ error: 'Invalid continuation token' });
    }
    try {
      const page = await postInnerTubeNext({ continuation });
      const parsed = parseCommentsResponse(page);
      return res.json({
        comments: parsed.comments,
        commentCountText: parsed.commentCountText,
        nextContinuation: parsed.nextContinuation,
        disabled: false
      });
    } catch {
      return res.status(502).json({ error: 'Unable to load more comments.' });
    }
  });

  app.get('/api/channel/:channelId', async (req, res) => {
    const channelId = String(req.params.channelId || '').trim();
    const tab = String(req.query.tab || 'videos').toLowerCase();
    const fallbackName = String(req.query.name || '');
    const fallbackAvatar = String(req.query.avatar || '');
    const instance = String(req.query.instance || DEFAULT_PIPED_INSTANCES[0]);

    if (!channelId || channelId.length > 80) {
      return res.status(400).json({ error: 'Invalid channel ID' });
    }

    try {
      const info = await fetchChannelFromInnerTube(channelId, tab);
      if (info) {
        if (tab !== 'videos') return res.json(info);
        if (info.videos.length > 0) return res.json(info);
        // Channel resolved cleanly via InnerTube (e.g. Shorts-only or new channel); return its header & try non-short RSS supplement
        if (info.name && info.name !== 'YouTube Channel') {
          try {
            const rssRes = await fetchWithTimeout(
              `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(info.id)}`,
              { headers: { 'User-Agent': DESKTOP_USER_AGENT } },
              4000
            );
            if (rssRes.ok) {
              const rssItems = parseRssXml(await rssRes.text(), info.id, info.avatarUrl);
              info.videos = rssItems.filter((v) => !v.isShort);
              if (info.shorts.length === 0) info.shorts = rssItems.filter((v) => v.isShort);
            }
          } catch {
            // keep InnerTube response with empty videos list
          }
          return res.json(info);
        }
      }
    } catch {
      // fallback
    }

    // For non-videos tab, return empty tab gracefully instead of failing entire page
    if (tab !== 'videos') {
      return res.json({
        id: channelId,
        name: fallbackName || 'YouTube Channel',
        avatarUrl: fallbackAvatar,
        bannerUrl: '',
        description: '',
        subscriberCount: -1,
        videos: [],
        shorts: [],
        liveVideos: [],
        playlists: []
      });
    }

    try {
      const htmlInfo = await resolveChannelHtml(channelId);
      if (htmlInfo) return res.json(htmlInfo);
    } catch {
      // fallback
    }

    try {
      const safeInstance = isAllowedInstanceUrl(instance) ? instance : DEFAULT_PIPED_INSTANCES[0];
      const { data } = await fetchPipedJson(safeInstance, `/channel/${encodeURIComponent(channelId)}`, 5000);
      if (data && data.name) {
        const avatar = data.avatarUrl || fallbackAvatar;
        const parsed = (data.relatedStreams || [])
          .map((item: any) => {
            const rawUrl = String(item?.url || '');
            const v = parsePipedVideoItem(item, channelId, data.name, avatar);
            if (!v) return null;
            return { ...v, isShort: Boolean(item?.isShort) || /\/shorts\//i.test(rawUrl) };
          })
          .filter(Boolean);
        return res.json({
          id: data.id || channelId,
          name: data.name,
          avatarUrl: avatar,
          bannerUrl: data.bannerUrl || '',
          description: data.description || '',
          subscriberCount: typeof data.subscriberCount === 'number' ? data.subscriberCount : -1,
          verified: Boolean(data.verified),
          videos: parsed.filter((v: any) => !v.isShort),
          shorts: parsed.filter((v: any) => v.isShort)
        });
      }
    } catch {
      // fallback to RSS
    }

    try {
      const rssRes = await fetchWithTimeout(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
        { headers: { 'User-Agent': DESKTOP_USER_AGENT } },
        5000
      );
      if (rssRes.ok) {
        const rssItems = parseRssXml(await rssRes.text(), channelId, fallbackAvatar);
        return res.json({
          id: channelId,
          name: rssItems[0]?.channelName || fallbackName || 'YouTube Channel',
          avatarUrl: fallbackAvatar,
          bannerUrl: '',
          description: '',
          subscriberCount: -1,
          verified: false,
          videos: rssItems.filter((v) => !v.isShort),
          shorts: rssItems.filter((v) => v.isShort)
        });
      }
    } catch {
      // return minimal info
    }

    return res.status(502).json({ error: 'Unable to load channel right now.' });
  });

  app.get('/api/playlist/:playlistId', async (req, res) => {
    const playlistId = String(req.params.playlistId || '').trim();
    const instance = String(req.query.instance || DEFAULT_PIPED_INSTANCES[0]);
    if (!playlistId || playlistId.length > 100 || !/^[A-Za-z0-9_-]+$/.test(playlistId)) {
      return res.status(400).json({ error: 'Invalid playlist ID' });
    }
    const userCookieHeader = parseIncomingYtCookiesHeader(req.headers['x-youtube-cookies']);
    if (userCookieHeader) {
      res.setHeader('Cache-Control', 'private, no-store');
    }
    try {
      const nextDetail = await fetchPlaylistFromNext(playlistId, userCookieHeader);
      if (nextDetail && nextDetail.videos.length > 0) return res.json(nextDetail);
    } catch {
      // fall through to browse
    }
    try {
      const detail = await fetchPlaylistFromInnerTube(playlistId);
      if (detail && detail.videos.length > 0) return res.json(detail);
    } catch {
      // fallback to Piped
    }
    try {
      const safeInstance = isAllowedInstanceUrl(instance) ? instance : DEFAULT_PIPED_INSTANCES[0];
      const { data } = await fetchPipedJson(safeInstance, `/playlists/${encodeURIComponent(playlistId)}`, 6000);
      if (data && Array.isArray(data.relatedStreams)) {
        const videos = data.relatedStreams
          .map((item: any) => parsePipedVideoItem(item, '', data.uploader || '', data.uploaderAvatar || ''))
          .filter(Boolean);
        if (videos.length > 0) {
          return res.json({
            id: playlistId,
            title: data.name || 'Playlist',
            description: data.description || '',
            channelName: data.uploader || 'YouTube',
            channelId: String(data.uploaderUrl || '').replace('/channel/', ''),
            thumbnailUrl: data.thumbnailUrl || videos[0]?.thumbnailUrl || '',
            videoCount: data.videos || videos.length,
            videos
          });
        }
      }
    } catch {
      // fall through
    }
    return res.status(502).json({ error: 'Unable to load playlist videos right now.' });
  });

  const PERSONALIZATION_STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was', 'were',
    'have', 'has', 'had', 'not', 'but', 'all', 'can', 'will', 'just', 'more', 'about', 'into',
    'how', 'what', 'why', 'when', 'where', 'who', 'which', 'out', 'get', 'got', 'one', 'two',
    'new', 'top', 'best', 'official', 'video', 'videos', 'full', 'episode', 'episodes', 'ep',
    'part', 'hd', '4k', '8k', 'live', 'stream', 'watch', 'free', 'music', 'song', 'songs',
    'lyrics', 'audio', 'trailer', 'teaser', 'review', 'vs', 'feat', 'ft', 'shorts', 'short',
    'reel', 'reels', 'viral', 'trending', 'today', 'latest', 'channel', 'subscribe', 'show',
    '2023', '2024', '2025', '2026', '2027',
    'এর', 'এবং', 'করে', 'করা', 'হয়', 'এই', 'ওই', 'সেই', 'একটি', 'জন্য', 'থেকে', 'সাথে', 'নিয়ে',
    'কি', 'কী', 'না', 'ও', 'আর', 'তো', 'যায়', 'হবে', 'ছিল', 'সব', 'নতুন', 'পর্ব', 'ফুল', 'ভিডিও'
  ]);

  const tokenizeInterestText = (text: string): string[] => {
    const cleaned = String(text || '').toLowerCase().replace(/[#|•·\-—–_()[\]{}:;,.!?/\\+"'`~]/g, ' ');
    const matches = cleaned.match(/\p{L}[\p{L}\p{M}\p{N}']*/gu) || [];
    return matches.filter((tok) => tok.length >= 2 && !PERSONALIZATION_STOPWORDS.has(tok) && !/^\d+$/.test(tok));
  };

  const interleaveByChannel = (channelBuckets: any[][], maxTotal = 40): any[] => {
    const out: any[] = [];
    const seen = new Set<string>();
    let round = 0;
    let added = true;
    while (added && out.length < maxTotal) {
      added = false;
      for (const bucket of channelBuckets) {
        if (round < bucket.length) {
          const item = bucket[round];
          if (item && item.id && !seen.has(item.id) && !item.isShort) {
            seen.add(item.id);
            out.push(item);
            if (out.length >= maxTotal) break;
          }
          added = true;
        }
      }
      round += 1;
    }
    return out;
  };

  const fetchSubscribedChannelVideos = async (
    subs: Array<{ channelId: string; name?: string; avatarUrl?: string }>,
    maxChannels = 12,
    perChannel = 6
  ): Promise<{ buckets: any[][]; flat: any[] }> => {
    const validSubs = subs
      .filter((s) => s?.channelId && /^UC[a-zA-Z0-9_-]{18,}$/.test(s.channelId))
      .slice(0, maxChannels);
    if (validSubs.length === 0) return { buckets: [], flat: [] };

    const results = await Promise.allSettled(
      validSubs.map(async (sub) => {
        try {
          const info = await fetchChannelFromInnerTube(sub.channelId, 'videos');
          if (info && Array.isArray(info.videos) && info.videos.length > 0) {
            return info.videos
              .filter((v: any) => !v.isShort)
              .slice(0, perChannel)
              .map((v: any) => ({
                ...v,
                channelId: v.channelId || sub.channelId,
                channelName: v.channelName || info.name || sub.name || 'YouTube Channel',
                channelAvatarUrl: v.channelAvatarUrl || info.avatarUrl || sub.avatarUrl || ''
              }));
          }
        } catch {
          // fallback to non-Short RSS below
        }
        try {
          const rssRes = await fetchWithTimeout(
            `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(sub.channelId)}`,
            { headers: { 'User-Agent': DESKTOP_USER_AGENT } },
            4500
          );
          if (!rssRes.ok) return [];
          return parseRssXml(await rssRes.text(), sub.channelId, sub.avatarUrl || '')
            .filter((v: any) => !v.isShort)
            .slice(0, perChannel);
        } catch {
          return [];
        }
      })
    );

    const buckets: any[][] = [];
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.length > 0) {
        buckets.push(r.value);
      }
    }
    return { buckets, flat: interleaveByChannel(buckets, 48) };
  };

  app.post('/api/subscriptions/feed', async (req, res) => {
    const subs: Array<{ channelId: string; name?: string; avatarUrl?: string }> = Array.isArray(req.body?.subscriptions)
      ? req.body.subscriptions.slice(0, 40)
      : [];
    if (subs.length === 0) return res.json({ videos: [] });

    const { flat } = await fetchSubscribedChannelVideos(subs, 20, 8);
    // Prefer newest timestamp when available (RSS), keeping interleaved order otherwise
    const hasTimestamps = flat.some((v) => (v.publishedTimestampMs || 0) > 0);
    const videos = hasTimestamps
      ? [...flat].sort((a, b) => (b.publishedTimestampMs || 0) - (a.publishedTimestampMs || 0))
      : flat;
    return res.json({ videos });
  });

  app.post('/api/feed/personalized', async (req, res) => {
    const subs: Array<{ channelId: string; name?: string; avatarUrl?: string }> = Array.isArray(req.body?.subscriptions)
      ? req.body.subscriptions.slice(0, 40)
      : [];
    const watchHistory: Array<{
      videoId: string;
      title?: string;
      channelName?: string;
      channelId?: string;
      durationSeconds?: number;
      positionMs?: number;
      watchedAt?: number;
    }> = Array.isArray(req.body?.watchHistory) ? req.body.watchHistory.slice(0, 30) : [];
    const searchHistory: Array<{ query?: string; searchedAt?: number }> = Array.isArray(req.body?.searchHistory)
      ? req.body.searchHistory.slice(0, 12)
      : [];
    const excludeSet = new Set<string>(
      Array.isArray(req.body?.excludeIds) ? req.body.excludeIds.map((x: any) => String(x || '')) : []
    );

    const hasPersonalization = subs.length > 0 || watchHistory.length > 0 || searchHistory.length > 0;
    if (!hasPersonalization) {
      return res.json({
        subscribedVideos: [],
        videos: [],
        topics: [],
        hasPersonalization: false
      });
    }

    // 1. Build Watch-History & Search Taste Profile (recency x engagement weighted)
    const now = Date.now();
    const channelAffinity = new Map<string, { score: number; name: string }>();
    const unigramScores = new Map<string, number>();
    const bigramScores = new Map<string, number>();
    const searchTokenSet = new Set<string>();
    const completedIds = new Set<string>();
    const partialWatchedIds = new Set<string>();
    const subChannelIds = new Set(subs.map((s) => s.channelId).filter(Boolean));

    const weightedWatches = watchHistory
      .filter((w) => w && typeof w.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(w.videoId))
      .map((w, idx) => {
        const ageHours = w.watchedAt ? Math.max(0, (now - w.watchedAt) / 3600000) : idx * 6;
        const recency = 1 / (1 + ageHours / 48); // gentle 2-day half-life
        const durSec = Number(w.durationSeconds) || 0;
        const posSec = (Number(w.positionMs) || 0) / 1000;
        const completion = durSec > 0 ? Math.min(1, posSec / durSec) : 0.4;
        if (durSec > 30 && completion >= 0.85) completedIds.add(w.videoId);
        else if (durSec > 30 && completion >= 0.5) partialWatchedIds.add(w.videoId);
        const engagement = completion >= 0.2 || posSec >= 45 ? 1 + completion * 0.8 : 0.45;
        return { ...w, weight: recency * engagement };
      })
      .sort((a, b) => b.weight - a.weight);

    for (const w of weightedWatches) {
      if (w.channelId) {
        const prev = channelAffinity.get(w.channelId) || { score: 0, name: w.channelName || '' };
        channelAffinity.set(w.channelId, {
          score: prev.score + w.weight,
          name: prev.name || w.channelName || ''
        });
      }
      const tokens = tokenizeInterestText(w.title || '');
      const seenTok = new Set<string>();
      for (const tok of tokens) {
        if (!seenTok.has(tok)) {
          seenTok.add(tok);
          unigramScores.set(tok, (unigramScores.get(tok) || 0) + w.weight);
        }
      }
      for (let i = 0; i < tokens.length - 1; i++) {
        const bg = `${tokens[i]} ${tokens[i + 1]}`;
        bigramScores.set(bg, (bigramScores.get(bg) || 0) + w.weight * 1.4);
      }
    }

    const recentQueries = searchHistory
      .map((s) => String(s?.query || '').trim())
      .filter((q) => q.length >= 2)
      .slice(0, 6);
    for (const q of recentQueries) {
      for (const tok of tokenizeInterestText(q)) {
        searchTokenSet.add(tok);
      }
    }

    // Derive crisp search queries representing the user's real watch taste
    const topBigrams = Array.from(bigramScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([phrase]) => phrase);
    const topUnigrams = Array.from(unigramScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18)
      .map(([tok]) => tok);
    const topWatchedChannels = Array.from(channelAffinity.entries())
      .filter(([cid, info]) => Boolean(info.name) && !subChannelIds.has(cid))
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 3)
      .map(([, info]) => info.name);

    const querySet = new Set<string>();
    const addQuery = (q: string) => {
      const norm = q.trim();
      if (norm.length >= 2 && querySet.size < 4) querySet.add(norm);
    };

    for (const bg of topBigrams.slice(0, 2)) addQuery(bg);
    for (const ch of topWatchedChannels.slice(0, 2)) addQuery(ch);
    for (const rq of recentQueries.slice(0, 2)) addQuery(rq);
    // If user ONLY subscribed (no watch history yet), fetch similar videos to their subscribed channels
    if (querySet.size === 0 && subs.length > 0) {
      for (const s of subs.slice(0, 2)) {
        if (s.name) addQuery(s.name);
      }
    }
    const interestQueries = Array.from(querySet);

    const topicLabels: string[] = [];
    for (const label of [...topWatchedChannels.slice(0, 2), ...topBigrams.slice(0, 2), ...recentQueries.slice(0, 1)]) {
      if (label && !topicLabels.some((t) => t.toLowerCase() === label.toLowerCase())) {
        topicLabels.push(label);
      }
      if (topicLabels.length >= 3) break;
    }

    // 2. Parallel Candidate Generation: (A) Subscribed channels, (B) YouTube Next graph, (C) Interest searches
    const subPromise = fetchSubscribedChannelVideos(subs, 12, 6);
    const watchGraphVideos = weightedWatches.slice(0, 3);
    const nextPromise = Promise.allSettled(
      watchGraphVideos.map((w) => fetchInnerTubeNext(w.videoId))
    );
    const searchPromise = Promise.allSettled(
      interestQueries.map((q) => innerTubeSearch(q, 'VIDEOS', 'RELEVANCE', 18))
    );

    const [subResult, nextResults, searchResults] = await Promise.all([
      subPromise,
      nextPromise,
      searchPromise
    ]);

    const subscribedVideos = subResult.flat.filter((v) => !excludeSet.has(v.id));
    const subscribedVideoIds = new Set(subscribedVideos.map((v) => v.id));

    // 3. Score & Rank Tier-2 Personalized Discovery Candidates
    const candidateMap = new Map<string, { video: any; fromNext: boolean; fromSearch: boolean; score: number }>();

    const registerCandidate = (video: any, fromNext: boolean, fromSearch: boolean) => {
      if (!video || !video.id || video.isShort) return;
      if (excludeSet.has(video.id) || subscribedVideoIds.has(video.id)) return;
      if (subChannelIds.has(video.channelId)) return; // subscribed channels stay cleanly in Tier 1 first!
      const existing = candidateMap.get(video.id);
      if (existing) {
        existing.fromNext = existing.fromNext || fromNext;
        existing.fromSearch = existing.fromSearch || fromSearch;
        return;
      }
      candidateMap.set(video.id, { video, fromNext, fromSearch, score: 0 });
    };

    for (const r of nextResults) {
      if (r.status === 'fulfilled' && r.value?.relatedVideos) {
        for (const v of r.value.relatedVideos) registerCandidate(v, true, false);
      }
    }
    for (const r of searchResults) {
      if (r.status === 'fulfilled' && Array.isArray(r.value?.items)) {
        for (const it of r.value.items) {
          if (it.kind === 'video') registerCandidate(it.video, false, true);
        }
      }
    }

    const unigramRankSet = new Set(topUnigrams);
    const scoredList: Array<{ video: any; score: number }> = [];

    for (const entry of candidateMap.values()) {
      const { video, fromNext, fromSearch } = entry;
      let score = 0;

      if (fromNext) score += 180; // Direct YouTube watch-graph recommendation
      if (fromSearch) score += 60;

      const chAff = video.channelId ? channelAffinity.get(video.channelId) : undefined;
      if (chAff) score += 220 + Math.min(180, chAff.score * 40);

      const titleLower = String(video.title || '').toLowerCase();
      const titleTokens = tokenizeInterestText(video.title || '');
      let kwMatches = 0;
      for (const tok of new Set(titleTokens)) {
        if (unigramRankSet.has(tok)) {
          score += 85;
          kwMatches += 1;
        }
        if (searchTokenSet.has(tok)) {
          score += 65;
        }
      }
      for (const bg of topBigrams) {
        if (titleLower.includes(bg)) score += 180;
      }

      // Strongly prefer fresh videos similar to watched content; demote already-watched videos
      if (completedIds.has(video.id)) {
        score -= 450;
      } else if (partialWatchedIds.has(video.id)) {
        score -= 260;
      }

      // Small tie-breaker bonus for matched keyword density
      if (kwMatches > 0) score += Math.min(120, kwMatches * 25);

      scoredList.push({ video, score });
    }

    scoredList.sort((a, b) => b.score - a.score);

    // Filter out unrelated noise when watch/search taste signals exist
    const hasTasteSignals = watchHistory.length > 0 || searchHistory.length > 0;
    const strongMatches = hasTasteSignals
      ? scoredList.filter((x) => x.score >= 80)
      : scoredList;
    const finalDiscovery = (strongMatches.length >= 8 ? strongMatches : scoredList)
      .slice(0, 36)
      .map((x) => x.video);

    return res.json({
      subscribedVideos,
      videos: finalDiscovery,
      topics: topicLabels,
      hasPersonalization: true
    });
  });

  app.get('/api/sponsorblock/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    const rawCats = String(req.query.categories || 'sponsor,selfpromo,intro,outro');
    const cats = rawCats
      .split(',')
      .map((c) => c.trim())
      .filter((c) => ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'].includes(c));
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || cats.length === 0) {
      return res.json({ segments: [] });
    }
    try {
      const encodedCats = encodeURIComponent(JSON.stringify(cats));
      const r = await fetchWithTimeout(
        `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${encodedCats}`,
        { headers: { 'User-Agent': 'LiveTube-Web/1.0' } },
        3500
      );
      if (!r.ok) return res.json({ segments: [] });
      const data = await r.json();
      if (!Array.isArray(data)) return res.json({ segments: [] });
      const segments = data
        .map((obj: any) => {
          if (!Array.isArray(obj?.segment) || obj.segment.length < 2) return null;
          return {
            uuid: String(obj.UUID || `${obj.category}-${obj.segment[0]}`),
            categoryKey: String(obj.category || 'sponsor'),
            startSeconds: Number(obj.segment[0]) || 0,
            endSeconds: Number(obj.segment[1]) || 0
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => a.startSeconds - b.startSeconds);
      return res.json({ segments });
    } catch {
      return res.json({ segments: [] });
    }
  });

  // Built-in Piped-compatible self-instance API endpoints (/api/piped/*)
  const toPipedStreamItem = (v: any) => ({
    url: `/watch?v=${v.id}`,
    type: 'stream',
    title: v.title || '',
    thumbnail: v.thumbnailUrl || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    uploaderName: v.channelName || '',
    uploaderUrl: v.channelId ? `/channel/${v.channelId}` : '',
    uploaderAvatar: v.channelAvatarUrl || '',
    uploadedDate: v.publishedText || '',
    duration: Number(v.durationSeconds) || -1,
    views: Number(v.viewsCount) || -1,
    isShort: false
  });

  app.get('/api/piped/trending', async (_req, res) => {
    try {
      const { items } = await innerTubeSearch(HOME_CATEGORY_QUERIES.TRENDING, 'VIDEOS', 'RELEVANCE', 24);
      return res.json(items.filter((i) => i.kind === 'video').map((i) => toPipedStreamItem(i.video)));
    } catch (e: any) {
      return res.status(502).json({ error: e?.message || 'Unable to load trending videos.' });
    }
  });

  app.get('/api/piped/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const filter = String(req.query.filter || 'all').toLowerCase();
    const typeFilter =
      filter === 'videos' ? 'VIDEOS' : filter === 'channels' ? 'CHANNELS' : filter === 'playlists' ? 'PLAYLISTS' : 'ALL';
    if (!q) return res.json({ items: [], nextpage: null });
    try {
      const { items, continuationToken } = await innerTubeSearch(q, typeFilter, 'RELEVANCE', 24);
      const out = items.map((item) => {
        if (item.kind === 'channel') {
          return {
            url: `/channel/${item.id}`,
            type: 'channel',
            name: item.name,
            thumbnail: item.avatarUrl || '',
            description: item.description || '',
            subscribers: -1
          };
        }
        if (item.kind === 'playlist') {
          return {
            url: `/playlist?list=${item.id}`,
            type: 'playlist',
            name: item.title,
            thumbnail: item.thumbnailUrl || '',
            uploaderName: item.uploaderName || '',
            videos: item.videoCount || 0
          };
        }
        return toPipedStreamItem(item.video);
      });
      return res.json({ items: out, nextpage: continuationToken || null });
    } catch (e: any) {
      return res.status(502).json({ error: e?.message || 'Search failed.' });
    }
  });

  app.get('/api/piped/streams/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID' });
    }
    const userCookieHeader = parseIncomingYtCookiesHeader(req.headers['x-youtube-cookies']);
    try {
      const [nextRes, playerRes] = await Promise.allSettled([
        fetchInnerTubeNext(videoId),
        fetchInnerTubePlayer(videoId, userCookieHeader)
      ]);
      const nextMeta = nextRes.status === 'fulfilled' ? nextRes.value : null;
      const player = playerRes.status === 'fulfilled' ? playerRes.value : null;
      let vStreams = player?.videoStreams || [];
      let aStreams = player?.audioStreams || [];
      if (vStreams.length === 0 && aStreams.length === 0 && options?.resolveStreamFallback) {
        const ytdlpResolved = await options.resolveStreamFallback(videoId, userCookieHeader).catch(() => null);
        if (ytdlpResolved) {
          vStreams = ytdlpResolved.videoStreams;
          aStreams = ytdlpResolved.audioStreams;
        }
      }
      const proxyUrl = (u: string, c?: string) =>
        `/api/stream-proxy?url=${encodeURIComponent(u)}${c ? `&client=${encodeURIComponent(c)}` : ''}`;
      return res.json({
        title: nextMeta?.title || player?.title || 'YouTube Video',
        description: nextMeta?.description || player?.description || '',
        uploader: nextMeta?.channelName || player?.channelName || '',
        uploaderUrl: nextMeta?.channelId ? `/channel/${nextMeta.channelId}` : '',
        uploaderAvatar: nextMeta?.channelAvatarUrl || '',
        thumbnailUrl: player?.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        duration: player?.durationSeconds || 0,
        views: nextMeta?.viewsCount ?? player?.viewsCount ?? -1,
        likes: nextMeta?.likesCount ?? -1,
        videoStreams: vStreams.map((s: any) => ({
          url: proxyUrl(s.url, s.clientType),
          quality: s.qualityLabel,
          height: s.height,
          mimeType: s.mimeType,
          codec: s.codec,
          fps: s.fps,
          bitrate: s.bitrate,
          videoOnly: Boolean(s.isVideoOnly),
          contentLength: s.contentLength
        })),
        audioStreams: aStreams.map((s: any) => ({
          url: proxyUrl(s.url, s.clientType),
          quality: s.qualityLabel,
          bitrate: s.bitrate,
          mimeType: s.mimeType,
          codec: s.codec,
          contentLength: s.contentLength
        })),
        relatedStreams: (nextMeta?.relatedVideos || []).map(toPipedStreamItem)
      });
    } catch (e: any) {
      return res.status(502).json({ error: e?.message || 'Stream resolution failed.' });
    }
  });

  app.get('/api/diagnostics', async (req, res) => {
    const rawInstance = String(req.query.instance || 'self').trim().replace(/\/+$/, '');
    const probe = async (url: string, checkJson = false) => {
      const t0 = Date.now();
      try {
        const r = await fetchWithTimeout(url, { headers: { 'User-Agent': DESKTOP_USER_AGENT } }, 5000);
        if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
        if (checkJson) {
          const text = await r.text();
          if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) {
            return { ok: false, error: 'Non-JSON response' };
          }
        }
        return { ok: true, latencyMs: Date.now() - t0 };
      } catch (e: any) {
        return { ok: false, error: e?.message || 'Connection failed' };
      }
    };

    const ytResult = await probe(
      'https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&format=json',
      true
    );
    const instResult =
      rawInstance === 'self' || !rawInstance
        ? ytResult
        : isAllowedInstanceUrl(rawInstance)
        ? await probe(`${rawInstance}/trending?region=US`, true)
        : { ok: false, error: 'Instance URL must be "self" or a public HTTPS endpoint' };

    return res.json({
      youtube: ytResult,
      instance: instResult,
      mode: rawInstance === 'self' || !rawInstance ? 'self-instance' : 'custom-backup',
      runtime: `Node.js ${process.version}`,
      protocols: ['TLS 1.3', 'TLS 1.2', 'HTTPS']
    });
  });

  const inferMediaContentType = (targetUrl: string, upstreamType: string | null): string | null => {
    const clean = (upstreamType || '').split(';')[0].trim().toLowerCase();
    if (clean && clean !== 'application/octet-stream' && clean !== 'binary/octet-stream') {
      return upstreamType;
    }
    try {
      const parsed = new URL(targetUrl);
      const mimeParam = parsed.searchParams.get('mime');
      if (mimeParam) return decodeURIComponent(mimeParam);
      const itag = parsed.searchParams.get('itag');
      if (itag === '139' || itag === '140' || itag === '141') return 'audio/mp4';
      if (itag === '171' || itag === '249' || itag === '250' || itag === '251') return 'audio/webm';
    } catch {
      // ignore malformed URL
    }
    return upstreamType;
  };

  const handleStreamProxy = async (req: express.Request, res: express.Response, isHead: boolean) => {
    const target = String(req.query.url || '');
    const clientType = String(req.query.client || '').toUpperCase();
    if (!isAllowedMediaHost(target)) {
      return res.status(400).json({ error: 'Unsupported media host' });
    }
    const clientUaMap: Record<string, string> = {
      ANDROID_VR: ANDROID_VR_USER_AGENT,
      ANDROID: `com.google.android.youtube/${ANDROID_CLIENT_VERSION} (Linux; U; Android 15) gzip`,
      IOS: `com.google.ios.youtube/${IOS_CLIENT_VERSION} (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)`,
      TVHTML5_SIMPLY_EMBEDDED_PLAYER:
        'Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      WEB: DESKTOP_USER_AGENT
    };
    const isMobileInnerTube =
      clientType === 'IOS' || clientType === 'ANDROID' || clientType === 'ANDROID_VR';

    const buildHeaders = (includeWebOrigin: boolean): Record<string, string> => {
      const h: Record<string, string> = {
        'User-Agent': clientUaMap[clientType] || DESKTOP_USER_AGENT,
        Accept: '*/*',
        'Accept-Encoding': 'identity'
      };
      if (includeWebOrigin) {
        h.Referer = 'https://www.youtube.com/';
        h.Origin = 'https://www.youtube.com';
      }
      const range = req.headers.range;
      if (range && typeof range === 'string') {
        // On Vercel serverless, clamp open-ended "bytes=START-" to 3.5 MB chunks so HD video never hits the 4.5 MB body limit
        const openMatch = process.env.VERCEL === '1' ? range.match(/^bytes=(\d+)-$/i) : null;
        if (openMatch) {
          const start = parseInt(openMatch[1], 10);
          if (Number.isFinite(start) && start >= 0) {
            const chunkBytes = 3_670_016; // 3.5 MiB
            h.Range = `bytes=${start}-${start + chunkBytes - 1}`;
          } else {
            h.Range = range;
          }
        } else {
          h.Range = range;
        }
      } else if (!isHead && process.env.VERCEL === '1') {
        h.Range = 'bytes=0-3670015';
      }
      return h;
    };

    try {
      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });

      const method = isHead ? 'HEAD' : 'GET';
      const firstSendOrigin = !isMobileInnerTube;
      let upstream = await fetch(target, {
        method,
        headers: buildHeaders(firstSendOrigin),
        signal: controller.signal
      });

      // Retry once with flipped Origin/Referer headers if Google CDN 403s
      if (upstream.status === 403) {
        upstream = await fetch(target, {
          method,
          headers: buildHeaders(!firstSendOrigin),
          signal: controller.signal
        });
      }

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status || 502).json({ error: `Upstream HTTP ${upstream.status}` });
      }

      res.status(upstream.status);
      const inferredType = inferMediaContentType(target, upstream.headers.get('content-type'));
      if (inferredType) res.setHeader('Content-Type', inferredType);

      const passHeaders = ['content-length', 'content-range', 'accept-ranges', 'cache-control'];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length, X-LiveTube-Client');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (clientType) res.setHeader('X-LiveTube-Client', clientType);

      if (isHead || !upstream.body) {
        return res.end();
      }
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      if (!res.headersSent) {
        res.status(502).json({ error: e?.message || 'Stream proxy error' });
      }
    }
  };

  app.head('/api/stream-proxy', (req, res) => {
    void handleStreamProxy(req, res, true);
  });

  app.get('/api/stream-proxy', (req, res) => {
    void handleStreamProxy(req, res, false);
  });

  app.get('/api/session/self', async (req, res) => {
    try {
      const force = String(req.query.refresh || '') === '1';
      const session = await getAnonymousYouTubeSession(force);
      const rawCookieHeader = String(req.headers.cookie || '');
      if (!/(?:^|;\s*)lt_session=/.test(rawCookieHeader)) {
        const bytes = new Uint8Array(18);
        globalThis.crypto.getRandomValues(bytes);
        const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        res.setHeader(
          'Set-Cookie',
          `lt_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`
        );
      }
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        active: true,
        mode: 'anonymous-visitor',
        hasVisitorData: Boolean(session.visitorData),
        cookieNames: session.cookieNames,
        canUnlockAgeRestricted: false,
        expiresAt: session.expiresAt
      });
    } catch {
      return res.status(500).json({ active: false, error: 'Unable to initialize session.' });
    }
  });

  app.get('/api/ytdlp/status', (_req, res) => {
    return res.json({
      available: true,
      ytDlpAvailable: false,
      ffmpegAvailable: false,
      version: 'Serverless',
      mode: 'serverless',
      message: 'Using Vercel serverless stream downloader (self-host with server.ts to enable yt-dlp + ffmpeg HD muxing).'
    });
  });

  // Pure serverless stream download fallback for Vercel (self-hosted server.ts overrides these with yt-dlp + ffmpeg)
  const handleServerlessDownload = async (req: express.Request, res: express.Response) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID.' });
    }
    const audioOnly = String(req.query.audioOnly || '0') === '1';
    const rawQuality = String(req.query.quality || (audioOnly ? 'audio_m4a' : '720')).trim();
    const ext = audioOnly ? (rawQuality === 'audio_opus' ? 'webm' : 'm4a') : 'mp4';
    const maxHeight =
      rawQuality === '360' ? 360 : rawQuality === '480' ? 480 : rawQuality === '720' ? 720 : rawQuality === '1080' ? 1080 : 1080;
    const rawName = String(req.query.filename || `${videoId}.${ext}`);
    const safeBase = rawName
      .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 70);
    const safeFilename = `${safeBase || videoId}.${ext}`;

    res.setHeader('Cache-Control', 'private, no-store');
    const userCookieHeader = parseIncomingYtCookiesHeader(req.headers['x-youtube-cookies']);
    try {
      const resolved = await fetchInnerTubePlayer(videoId, userCookieHeader);
      if (!resolved || (!resolved.videoStreams?.length && !resolved.audioStreams?.length)) {
        if (resolved?.requiresSignIn) {
          return res.status(403).json({
            error:
              resolved.playabilityReason === 'AGE_RESTRICTED'
                ? 'This video is age-restricted by YouTube and cannot be downloaded without verification.'
                : 'YouTube temporarily blocked anonymous downloads for this video.',
            code: 'YT_BOT_CHECK'
          });
        }
        return res.status(502).json({ error: 'Unable to resolve downloadable streams for this video right now.' });
      }

      let chosen: any = null;
      if (audioOnly) {
        const audioPool = (resolved.audioStreams || []).filter((a: any) => a?.url);
        const match = audioPool.filter((a: any) =>
          ext === 'webm' ? /webm|opus/i.test(a.mimeType || '') : /mp4|m4a/i.test(a.mimeType || '')
        );
        chosen = (match.length > 0 ? match : audioPool).sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      } else {
        const vidPool = (resolved.videoStreams || []).filter((v: any) => v?.url);
        const muxed = vidPool
          .filter((v: any) => !v.isVideoOnly && /mp4/i.test(v.mimeType || '') && v.height <= maxHeight)
          .sort((a: any, b: any) => b.height - a.height || (b.bitrate || 0) - (a.bitrate || 0));
        const anyMuxed = vidPool
          .filter((v: any) => !v.isVideoOnly && /mp4/i.test(v.mimeType || ''))
          .sort((a: any, b: any) => b.height - a.height || (b.bitrate || 0) - (a.bitrate || 0));
        chosen = muxed[0] || anyMuxed[0] || null;
      }

      if (!chosen?.url || !isAllowedMediaHost(chosen.url)) {
        return res.status(404).json({ error: 'No directly streamable format available on serverless runtime.' });
      }

      const clientType = String(chosen.clientType || '').toUpperCase();
      const clientUaMap: Record<string, string> = {
        ANDROID_VR: ANDROID_VR_USER_AGENT,
        ANDROID: `com.google.android.youtube/${ANDROID_CLIENT_VERSION} (Linux; U; Android 15) gzip`,
        IOS: `com.google.ios.youtube/${IOS_CLIENT_VERSION} (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)`,
        TVHTML5_SIMPLY_EMBEDDED_PLAYER:
          'Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        WEB: DESKTOP_USER_AGENT
      };
      const isMobile = clientType === 'IOS' || clientType === 'ANDROID' || clientType === 'ANDROID_VR';
      const buildHeaders = (withOrigin: boolean): Record<string, string> => {
        const h: Record<string, string> = {
          'User-Agent': clientUaMap[clientType] || DESKTOP_USER_AGENT,
          Accept: '*/*',
          'Accept-Encoding': 'identity'
        };
        if (withOrigin) {
          h.Referer = 'https://www.youtube.com/';
          h.Origin = 'https://www.youtube.com';
        }
        return h;
      };

      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      let upstream = await fetch(chosen.url, { headers: buildHeaders(!isMobile), signal: controller.signal });
      if (upstream.status === 403) {
        upstream = await fetch(chosen.url, { headers: buildHeaders(isMobile), signal: controller.signal });
      }
      if (!upstream.ok || !upstream.body) {
        return res.status(upstream.status || 502).json({ error: `Upstream HTTP ${upstream.status}` });
      }
      const ct =
        inferMediaContentType(chosen.url, upstream.headers.get('content-type')) ||
        (audioOnly ? (ext === 'webm' ? 'audio/webm' : 'audio/mp4') : 'video/mp4');
      const len = upstream.headers.get('content-length');
      res.setHeader('Content-Type', ct);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-LiveTube-Engine', 'vercel-serverless');
      if (len) res.setHeader('Content-Length', len);
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      if (!res.headersSent) {
        res.status(502).json({ error: e?.message || 'Download stream failed.' });
      }
    }
  };

  app.get('/api/download-hd', (req, res) => {
    void handleServerlessDownload(req, res);
  });

  app.get('/api/ytdlp/download', (req, res) => {
    void handleServerlessDownload(req, res);
  });

  app.get('/api/proxy-download', async (req, res) => {
    const target = String(req.query.url || '');
    const clientType = String(req.query.client || '').toUpperCase();
    const filename = String(req.query.filename || 'livetube_media.mp4').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    if (!isAllowedMediaHost(target)) {
      return res.status(400).json({ error: 'Unsupported media host' });
    }
    const clientUaMap: Record<string, string> = {
      ANDROID_VR: ANDROID_VR_USER_AGENT,
      ANDROID: `com.google.android.youtube/${ANDROID_CLIENT_VERSION} (Linux; U; Android 15) gzip`,
      IOS: `com.google.ios.youtube/${IOS_CLIENT_VERSION} (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)`,
      TVHTML5_SIMPLY_EMBEDDED_PLAYER:
        'Mozilla/5.0 (Cobalt/23.lts.2.309559-gold) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      WEB: DESKTOP_USER_AGENT
    };
    const isMobileInnerTube =
      clientType === 'IOS' || clientType === 'ANDROID' || clientType === 'ANDROID_VR';
    const buildHeaders = (withOrigin: boolean): Record<string, string> => {
      const h: Record<string, string> = {
        'User-Agent': clientUaMap[clientType] || DESKTOP_USER_AGENT,
        Accept: '*/*',
        'Accept-Encoding': 'identity'
      };
      if (withOrigin) {
        h.Referer = 'https://www.youtube.com/';
        h.Origin = 'https://www.youtube.com';
      }
      return h;
    };
    try {
      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      const sendOrigin = !isMobileInnerTube;
      let upstream = await fetch(target, { headers: buildHeaders(sendOrigin), signal: controller.signal });
      if (upstream.status === 403) {
        upstream = await fetch(target, { headers: buildHeaders(!sendOrigin), signal: controller.signal });
      }
      if (!upstream.ok || !upstream.body) {
        return res.status(upstream.status || 502).json({ error: `Upstream HTTP ${upstream.status}` });
      }
      const contentType = inferMediaContentType(target, upstream.headers.get('content-type')) || 'application/octet-stream';
      const contentLength = upstream.headers.get('content-length');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      if (!res.headersSent) {
        res.status(502).json({ error: e?.message || 'Download stream failed' });
      }
    }
  });

  return app;
}

const vercelApp = createApiApp();
export default vercelApp;
