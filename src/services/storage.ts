import {
  AudioStreamOption,
  ChannelInfo,
  CommentsResponse,
  DEFAULT_PIPED_INSTANCES,
  DirectInputResolution,
  DownloadEntity,
  HomeCategory,
  ImportSummary,
  PlaylistDetail,
  PlaylistEntity,
  PlaylistItemEntity,
  PreferredFormat,
  PreferredResolution,
  SearchHistoryEntity,
  SearchResultItem,
  SearchSortFilter,
  SearchTypeFilter,
  SponsorSegment,
  StreamDetails,
  SubscriptionEntity,
  ThemeMode,
  UserSettings,
  VideoItem,
  WatchHistoryEntity,
  YouTubeAccountProfile
} from '../types/models';
import { extractChannelIdFromUrl } from '../utils/format';

export const APP_VERSION = '1.1.0';
export const APP_VERSION_LABEL = 'v1.1';

export const APK_RELEASE_INFO = {
  appName: 'LiveTube',
  versionName: '1.0',
  apkFileName: 'LiveTube-v1.0.apk',
  sizeApprox: '~27 MB',
  minAndroid: 'Android 7.0 (API 24)+',
  packageId: 'com.aistudio.novapipe.mrxqzp',
  sha256: '963590c154a0fdfbcf4e6d81f17bd34fc2c4e7b78a3df65115714368b1056fce',
  downloadUrl: '/downloads/LiveTube-v1.0.apk',
  checksumUrl: '/downloads/SHA256SUMS.txt',
  metadataUrl: '/downloads/version.json',
  dropInPath: 'public/downloads/LiveTube-v1.0.apk'
};

const KEYS = {
  SUBSCRIPTIONS: 'livetube_subscriptions_v1',
  PLAYLISTS: 'livetube_playlists_v1',
  PLAYLIST_ITEMS: 'livetube_playlist_items_v1',
  WATCH_HISTORY: 'livetube_watch_history_v1',
  DOWNLOADS: 'livetube_downloads_v1',
  SEARCH_HISTORY: 'livetube_search_history_v1',
  SETTINGS: 'livetube_settings_v1',
  ACCOUNT: 'livetube_account_v1'
};

export const DEFAULT_SETTINGS: UserSettings = {
  defaultResolution: 'RES_720P',
  preferredFormat: 'MP4_H264',
  sponsorBlockEnabled: true,
  sponsorBlockCategories: ['sponsor', 'selfpromo', 'intro', 'outro'],
  backgroundPlayEnabled: true,
  preferIpv4: true,
  apiInstanceUrl: DEFAULT_PIPED_INSTANCES[0],
  localBridgeUrl: 'http://127.0.0.1:3847',
  themeMode: 'DARK',
  autoPlayNext: true
};

export const DEFAULT_ACCOUNT: YouTubeAccountProfile = {
  isSignedIn: false,
  displayName: '',
  emailOrHandle: '',
  avatarUrl: '',
  lastVerifiedAtMs: 0
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export interface LibrarySnapshot {
  subscriptions: SubscriptionEntity[];
  playlists: PlaylistEntity[];
  playlistItems: PlaylistItemEntity[];
  watchHistory: WatchHistoryEntity[];
  downloads: DownloadEntity[];
  searchHistory: SearchHistoryEntity[];
  settings: UserSettings;
  account: YouTubeAccountProfile;
}

export function loadLibrarySnapshot(): LibrarySnapshot {
  let playlists = readJson<PlaylistEntity[]>(KEYS.PLAYLISTS, []);
  if (!playlists.some((p) => p.isDefaultWatchLater)) {
    playlists = [
      { id: 1, name: 'Watch Later', isDefaultWatchLater: true, createdAt: Date.now() },
      ...playlists
    ];
    writeJson(KEYS.PLAYLISTS, playlists);
  }
  const savedSettings = readJson<Partial<UserSettings>>(KEYS.SETTINGS, {});
  const migratedInstance =
    typeof savedSettings.apiInstanceUrl === 'string' &&
    savedSettings.apiInstanceUrl &&
    !/pipedapi\.(kavin\.rocks|adminforge\.de|in\.projectsegfau\.lt)/i.test(
      savedSettings.apiInstanceUrl
    )
      ? savedSettings.apiInstanceUrl
      : 'self';
  return {
    subscriptions: readJson<SubscriptionEntity[]>(KEYS.SUBSCRIPTIONS, []),
    playlists,
    playlistItems: readJson<PlaylistItemEntity[]>(KEYS.PLAYLIST_ITEMS, []),
    watchHistory: readJson<WatchHistoryEntity[]>(KEYS.WATCH_HISTORY, []),
    downloads: readJson<DownloadEntity[]>(KEYS.DOWNLOADS, []),
    searchHistory: readJson<SearchHistoryEntity[]>(KEYS.SEARCH_HISTORY, []),
    settings: { ...DEFAULT_SETTINGS, ...savedSettings, apiInstanceUrl: migratedInstance },
    account: { ...DEFAULT_ACCOUNT, ...readJson<Partial<YouTubeAccountProfile>>(KEYS.ACCOUNT, {}) }
  };
}

export function saveSubscriptions(list: SubscriptionEntity[]) {
  writeJson(KEYS.SUBSCRIPTIONS, list);
}
export function savePlaylists(list: PlaylistEntity[]) {
  writeJson(KEYS.PLAYLISTS, list);
}
export function savePlaylistItems(list: PlaylistItemEntity[]) {
  writeJson(KEYS.PLAYLIST_ITEMS, list);
}
export function saveWatchHistory(list: WatchHistoryEntity[]) {
  writeJson(KEYS.WATCH_HISTORY, list);
}
export function saveDownloads(list: DownloadEntity[]) {
  writeJson(KEYS.DOWNLOADS, list);
}
export function saveSearchHistory(list: SearchHistoryEntity[]) {
  writeJson(KEYS.SEARCH_HISTORY, list);
}
export function saveSettings(settings: UserSettings) {
  writeJson(KEYS.SETTINGS, settings);
}
export function saveAccount(account: YouTubeAccountProfile) {
  writeJson(KEYS.ACCOUNT, account);
}

export function buildFullBackupJson(snapshot: LibrarySnapshot): string {
  const backup = {
    app: 'LiveTube',
    version: APP_VERSION,
    schemaVersion: 1,
    exportedAt: Date.now(),
    subscriptions: snapshot.subscriptions,
    playlists: snapshot.playlists.map((pl) => ({
      name: pl.name,
      isDefaultWatchLater: pl.isDefaultWatchLater,
      items: snapshot.playlistItems
        .filter((i) => i.playlistId === pl.id)
        .map(({ playlistId: _, ...rest }) => rest)
    })),
    history: snapshot.watchHistory,
    settings: {
      defaultResolution: snapshot.settings.defaultResolution,
      preferredFormat: snapshot.settings.preferredFormat,
      sponsorBlockEnabled: snapshot.settings.sponsorBlockEnabled,
      sponsorBlockCategories: snapshot.settings.sponsorBlockCategories,
      backgroundPlayEnabled: snapshot.settings.backgroundPlayEnabled,
      preferIpv4: snapshot.settings.preferIpv4,
      apiInstanceUrl:
        snapshot.settings.apiInstanceUrl &&
        !/pipedapi\.(kavin\.rocks|adminforge\.de|in\.projectsegfau\.lt)/i.test(
          snapshot.settings.apiInstanceUrl
        )
          ? snapshot.settings.apiInstanceUrl
          : 'self'
    }
  };
  return JSON.stringify(backup, null, 2);
}

export function buildNewPipeSubscriptionsJson(subscriptions: SubscriptionEntity[]): string {
  return JSON.stringify(
    {
      app_version: '0.28.0',
      app_version_int: 1000,
      subscriptions: subscriptions.map((s) => ({
        service_id: 0,
        url: `https://www.youtube.com/channel/${s.channelId}`,
        name: s.name
      }))
    },
    null,
    2
  );
}

export function parseImportBackupOrSubscriptions(
  rawText: string,
  current: LibrarySnapshot
): { snapshot: LibrarySnapshot; summary: ImportSummary } {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error('File is empty.');

  // CSV (YouTube Takeout subscriptions.csv)
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    const lines = trimmed.split(/\r?\n/).slice(1);
    const imported: SubscriptionEntity[] = [];
    for (const line of lines) {
      const parts = line.split(',');
      if (parts.length >= 3) {
        const id = parts[0].trim().replace(/^"|"$/g, '');
        const title = parts.slice(2).join(',').trim().replace(/^"|"$/g, '');
        if (id.startsWith('UC') && id.length >= 20) {
          imported.push({
            channelId: id,
            name: title || id,
            avatarUrl: '',
            subscriberCountText: '',
            subscribedAt: Date.now()
          });
        }
      }
    }
    if (imported.length === 0) {
      throw new Error('No valid YouTube channel entries found in CSV file.');
    }
    const map = new Map(current.subscriptions.map((s) => [s.channelId, s]));
    for (const s of imported) map.set(s.channelId, s);
    return {
      snapshot: { ...current, subscriptions: Array.from(map.values()) },
      summary: {
        subscriptionsImported: imported.length,
        playlistsImported: 0,
        historyImported: 0,
        sourceFormat: 'YouTube CSV'
      }
    };
  }

  const root = JSON.parse(trimmed);
  if (root?.app === 'NovaPipe' || root?.app === 'LiveTube') {
    const subMap = new Map(current.subscriptions.map((s) => [s.channelId, s]));
    const importedSubs: SubscriptionEntity[] = Array.isArray(root.subscriptions)
      ? root.subscriptions
          .filter((s: any) => s?.channelId)
          .map((s: any) => ({
            channelId: String(s.channelId),
            name: String(s.name || 'YouTube Channel'),
            avatarUrl: String(s.avatarUrl || ''),
            subscriberCountText: String(s.subscriberCountText || ''),
            subscribedAt: Number(s.subscribedAt) > 0 ? Number(s.subscribedAt) : Date.now()
          }))
      : [];
    for (const s of importedSubs) subMap.set(s.channelId, s);

    let nextPlaylists = [...current.playlists];
    let nextItems = [...current.playlistItems];
    let nextId = nextPlaylists.reduce((max, p) => Math.max(max, p.id), 1) + 1;
    let playlistsImported = 0;

    if (Array.isArray(root.playlists)) {
      for (const pl of root.playlists) {
        if (!pl?.name) continue;
        let targetId: number;
        if (pl.isDefaultWatchLater) {
          const wl = nextPlaylists.find((p) => p.isDefaultWatchLater);
          if (wl) {
            targetId = wl.id;
          } else {
            targetId = nextId++;
            nextPlaylists.push({ id: targetId, name: 'Watch Later', isDefaultWatchLater: true, createdAt: Date.now() });
          }
        } else {
          targetId = nextId++;
          nextPlaylists.push({ id: targetId, name: String(pl.name), isDefaultWatchLater: false, createdAt: Date.now() });
        }
        playlistsImported++;
        if (Array.isArray(pl.items)) {
          for (const item of pl.items) {
            if (!item?.videoId) continue;
            nextItems = nextItems.filter((x) => !(x.playlistId === targetId && x.videoId === item.videoId));
            nextItems.push({
              playlistId: targetId,
              videoId: String(item.videoId),
              title: String(item.title || 'YouTube Video'),
              channelName: String(item.channelName || 'YouTube'),
              channelId: String(item.channelId || ''),
              thumbnailUrl: String(item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`),
              durationSeconds: Number(item.durationSeconds) || 0,
              addedAt: Number(item.addedAt) > 0 ? Number(item.addedAt) : Date.now()
            });
          }
        }
      }
    }

    const histMap = new Map(current.watchHistory.map((h) => [h.videoId, h]));
    const importedHist: WatchHistoryEntity[] = Array.isArray(root.history)
      ? root.history
          .filter((h: any) => h?.videoId)
          .map((h: any) => ({
            videoId: String(h.videoId),
            title: String(h.title || 'YouTube Video'),
            channelName: String(h.channelName || 'YouTube'),
            channelId: String(h.channelId || ''),
            thumbnailUrl: String(h.thumbnailUrl || `https://i.ytimg.com/vi/${h.videoId}/hqdefault.jpg`),
            durationSeconds: Number(h.durationSeconds) || 0,
            positionMs: Number(h.positionMs) || 0,
            watchedAt: Number(h.watchedAt) > 0 ? Number(h.watchedAt) : Date.now()
          }))
      : [];
    for (const h of importedHist) histMap.set(h.videoId, h);

    const nextSettings: UserSettings = { ...current.settings };
    if (root.settings && typeof root.settings === 'object') {
      const s = root.settings;
      if (['RES_360P', 'RES_480P', 'RES_720P', 'RES_1080P'].includes(s.defaultResolution)) {
        nextSettings.defaultResolution = s.defaultResolution as PreferredResolution;
      }
      if (['MP4_H264', 'WEBM_VP9', 'AUTO'].includes(s.preferredFormat)) {
        nextSettings.preferredFormat = s.preferredFormat as PreferredFormat;
      }
      if (typeof s.sponsorBlockEnabled === 'boolean') nextSettings.sponsorBlockEnabled = s.sponsorBlockEnabled;
      if (Array.isArray(s.sponsorBlockCategories)) nextSettings.sponsorBlockCategories = s.sponsorBlockCategories.map(String);
      if (typeof s.backgroundPlayEnabled === 'boolean') nextSettings.backgroundPlayEnabled = s.backgroundPlayEnabled;
      if (typeof s.preferIpv4 === 'boolean') nextSettings.preferIpv4 = s.preferIpv4;
      if (typeof s.apiInstanceUrl === 'string' && s.apiInstanceUrl.startsWith('https://')) {
        nextSettings.apiInstanceUrl = s.apiInstanceUrl;
      }
      if (['DARK', 'LIGHT', 'SYSTEM'].includes(s.themeMode)) {
        nextSettings.themeMode = s.themeMode as ThemeMode;
      }
    }

    return {
      snapshot: {
        ...current,
        subscriptions: Array.from(subMap.values()),
        playlists: nextPlaylists,
        playlistItems: nextItems,
        watchHistory: Array.from(histMap.values()).sort((a, b) => b.watchedAt - a.watchedAt),
        settings: nextSettings
      },
      summary: {
        subscriptionsImported: importedSubs.length,
        playlistsImported,
        historyImported: importedHist.length,
        sourceFormat: 'LiveTube Full Backup'
      }
    };
  }

  // NewPipe / BravePipe subscriptions JSON
  if (!Array.isArray(root?.subscriptions)) {
    throw new Error('Unrecognized JSON backup format.');
  }
  const imported: SubscriptionEntity[] = [];
  for (const elem of root.subscriptions) {
    if (elem?.service_id !== undefined && Number(elem.service_id) !== 0) continue;
    const url = String(elem?.url || '');
    const channelId = extractChannelIdFromUrl(url);
    if (!channelId) continue;
    imported.push({
      channelId,
      name: String(elem?.name || 'YouTube Channel'),
      avatarUrl: '',
      subscriberCountText: '',
      subscribedAt: Date.now()
    });
  }
  if (imported.length === 0) {
    throw new Error('No YouTube subscriptions found in JSON.');
  }
  const map = new Map(current.subscriptions.map((s) => [s.channelId, s]));
  for (const s of imported) map.set(s.channelId, s);
  return {
    snapshot: { ...current, subscriptions: Array.from(map.values()) },
    summary: {
      subscriptionsImported: imported.length,
      playlistsImported: 0,
      historyImported: 0,
      sourceFormat: 'NewPipe / BravePipe JSON'
    }
  };
}

// API calls to Express backend proxy
export interface FeedPageResponse {
  videos: VideoItem[];
  continuationToken: string | null;
}

function parseClientPipedVideo(item: any): VideoItem | null {
  const url = String(item?.url || '');
  const m = url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (!m || !item?.title) return null;
  const id = m[1];
  const uploaderUrl = String(item?.uploaderUrl || '');
  const duration = Number(item?.duration) || 0;
  return {
    id,
    title: String(item.title),
    channelName: String(item.uploaderName || 'YouTube'),
    channelId: uploaderUrl.replace('/channel/', '').split('?')[0],
    channelAvatarUrl: String(item.uploaderAvatar || ''),
    thumbnailUrl: String(item.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
    durationSeconds: Math.max(0, duration),
    viewsCount: typeof item.views === 'number' ? item.views : -1,
    publishedText: String(item.uploadedDate || ''),
    isShort: Boolean(item.isShort),
    isLive: duration < 0
  };
}

async function clientFallbackPipedFeed(category: HomeCategory, instance: string): Promise<VideoItem[]> {
  const queryMap: Record<HomeCategory, string> = {
    ALL: 'popular videos today',
    LIVE: 'live stream now',
    MUSIC: 'official music video',
    GAMING: 'gaming highlights',
    TECH: 'tech review',
    NEWS: 'world news live',
    PODCASTS: 'podcast full episode',
    TRENDING: 'trending'
  };
  const candidates = Array.from(new Set([instance, ...DEFAULT_PIPED_INSTANCES])).filter((u) =>
    u.startsWith('https://') &&
    !/pipedapi\.(kavin\.rocks|adminforge\.de|in\.projectsegfau\.lt)/i.test(u)
  );
  for (const base of candidates) {
    try {
      const endpoint =
        category === 'TRENDING' || category === 'ALL'
          ? `${base.replace(/\/+$/, '')}/trending?region=US`
          : `${base.replace(/\/+$/, '')}/search?q=${encodeURIComponent(queryMap[category])}&filter=videos`;
      const r = await fetch(endpoint);
      if (!r.ok) continue;
      const data = await r.json();
      const raw = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      const videos = raw.map(parseClientPipedVideo).filter(Boolean) as VideoItem[];
      if (videos.length > 0) return videos;
    } catch {
      // try next instance
    }
  }
  return [];
}

async function clientFallbackPipedSearch(query: string, typeFilter: SearchTypeFilter, instance: string): Promise<SearchResultItem[]> {
  const pipedFilter =
    typeFilter === 'VIDEOS' ? 'videos' : typeFilter === 'CHANNELS' ? 'channels' : typeFilter === 'PLAYLISTS' ? 'playlists' : 'all';
  const candidates = Array.from(new Set([instance, ...DEFAULT_PIPED_INSTANCES])).filter((u) =>
    u.startsWith('https://') &&
    !/pipedapi\.(kavin\.rocks|adminforge\.de|in\.projectsegfau\.lt)/i.test(u)
  );
  for (const base of candidates) {
    try {
      const r = await fetch(`${base.replace(/\/+$/, '')}/search?q=${encodeURIComponent(query)}&filter=${pipedFilter}`);
      if (!r.ok) continue;
      const data = await r.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const out: SearchResultItem[] = [];
      for (const item of items) {
        const v = parseClientPipedVideo(item);
        if (v) out.push({ kind: 'video', video: v });
      }
      if (out.length > 0) return out;
    } catch {
      // try next instance
    }
  }
  return [];
}

export async function apiFetchFeed(
  category: HomeCategory,
  instance: string,
  force = false,
  continuation?: string | null
): Promise<FeedPageResponse> {
  const params = new URLSearchParams({ category, instance, force: String(force) });
  if (continuation) params.set('continuation', continuation);
  try {
    const r = await fetch(`/api/feed?${params.toString()}`);
    if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
      const data = await r.json();
      const videos = Array.isArray(data.videos) ? data.videos : [];
      if (videos.length > 0 || continuation) {
        return {
          videos,
          continuationToken: typeof data.continuationToken === 'string' ? data.continuationToken : null
        };
      }
    }
  } catch {
    // Fall back to browser-side Piped request below
  }
  if (!continuation) {
    const fallbackVideos = await clientFallbackPipedFeed(category, instance);
    if (fallbackVideos.length > 0) {
      return { videos: fallbackVideos, continuationToken: null };
    }
  }
  throw new Error('Unable to load YouTube feed. Check your connection and tap Retry.');
}

export async function apiFetchSuggestions(query: string): Promise<string[]> {
  const params = new URLSearchParams({ q: query });
  const r = await fetch(`/api/suggestions?${params.toString()}`);
  if (!r.ok) return [];
  const data = await r.json();
  return Array.isArray(data.suggestions) ? data.suggestions : [];
}

export interface SearchPageResponse {
  results: SearchResultItem[];
  continuationToken: string | null;
}

export async function apiSearch(
  query: string,
  typeFilter: SearchTypeFilter,
  sortFilter: SearchSortFilter,
  instance: string,
  continuation?: string | null
): Promise<SearchPageResponse> {
  const params = new URLSearchParams({ q: query, type: typeFilter, sort: sortFilter, instance });
  if (continuation) params.set('continuation', continuation);
  try {
    const r = await fetch(`/api/search?${params.toString()}`);
    if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
      const data = await r.json();
      const results = Array.isArray(data.results) ? data.results : [];
      if (results.length > 0 || continuation) {
        return {
          results,
          continuationToken: typeof data.continuationToken === 'string' ? data.continuationToken : null
        };
      }
    }
  } catch {
    // Fall back to browser-side Piped search below
  }
  if (!continuation) {
    const fallbackResults = await clientFallbackPipedSearch(query, typeFilter, instance);
    if (fallbackResults.length > 0) {
      return { results: fallbackResults, continuationToken: null };
    }
  }
  throw new Error('Search failed. Check your connection and retry.');
}

export async function apiResolveDirectInput(input: string): Promise<DirectInputResolution> {
  const params = new URLSearchParams({ input });
  const r = await fetch(`/api/resolve?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Could not resolve URL');
  }
  return (await r.json()) as DirectInputResolution;
}

export async function apiFetchStreamDetails(videoId: string, instance: string): Promise<StreamDetails> {
  const params = new URLSearchParams({ instance });
  const r = await fetch(`/api/stream/${encodeURIComponent(videoId)}?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load video details');
  }
  return (await r.json()) as StreamDetails;
}

/**
 * Browser-direct Piped audio extraction (runs on user's residential IP to bypass
 * datacenter/Vercel IP 403 blocks from googlevideo.com during lock-screen audio play).
 */
export async function apiFetchDirectAudioStreams(
  videoId: string,
  instance: string
): Promise<AudioStreamOption[]> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return [];
  const candidates = Array.from(new Set([instance, ...DEFAULT_PIPED_INSTANCES])).filter((u) =>
    u.startsWith('https://') &&
    !/pipedapi\.(kavin\.rocks|adminforge\.de|in\.projectsegfau\.lt)/i.test(u)
  );
  const collected: AudioStreamOption[] = [];
  const seen = new Set<string>();

  for (const base of candidates.slice(0, 3)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const r = await fetch(`${base.replace(/\/+$/, '')}/streams/${encodeURIComponent(videoId)}`, {
        signal: controller.signal
      });
      if (!r.ok) continue;
      const data = await r.json();
      const raw = Array.isArray(data?.audioStreams) ? data.audioStreams : [];
      for (const s of raw) {
        if (!s?.url || typeof s.url !== 'string' || seen.has(s.url)) continue;
        seen.add(s.url);
        collected.push({
          url: s.url,
          qualityLabel: String(s.quality || `${Math.round((Number(s.bitrate) || 0) / 1000)} kbps`),
          bitrate: Number(s.bitrate) || 0,
          mimeType: String(s.mimeType || 'audio/mp4'),
          codec: String(s.codec || ''),
          contentLength: Number(s.contentLength) || -1,
          clientType: 'PIPED_DIRECT'
        });
      }
      if (collected.length > 0) break;
    } catch {
      // try next Piped instance
    } finally {
      window.clearTimeout(timer);
    }
  }

  return collected.sort((a, b) => {
    const aMp4 = /mp4/i.test(a.mimeType || '') ? 1 : 0;
    const bMp4 = /mp4/i.test(b.mimeType || '') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });
}

export async function apiFetchChannel(
  channelId: string,
  fallbackName: string,
  fallbackAvatar: string,
  instance: string,
  tab: 'videos' | 'shorts' | 'live' | 'playlists' = 'videos'
): Promise<ChannelInfo> {
  const params = new URLSearchParams({ name: fallbackName, avatar: fallbackAvatar, instance, tab });
  const r = await fetch(`/api/channel/${encodeURIComponent(channelId)}?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load channel');
  }
  return (await r.json()) as ChannelInfo;
}

export async function apiFetchPlaylist(
  playlistId: string,
  instance: string
): Promise<PlaylistDetail> {
  const params = new URLSearchParams({ instance });
  const r = await fetch(`/api/playlist/${encodeURIComponent(playlistId)}?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load playlist');
  }
  return (await r.json()) as PlaylistDetail;
}

export async function apiFetchSubscriptionFeed(subscriptions: SubscriptionEntity[]): Promise<VideoItem[]> {
  if (subscriptions.length === 0) return [];
  const r = await fetch('/api/subscriptions/feed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscriptions: subscriptions.map((s) => ({
        channelId: s.channelId,
        name: s.name,
        avatarUrl: s.avatarUrl
      }))
    })
  });
  if (!r.ok) throw new Error('Failed to refresh subscriptions');
  const data = await r.json();
  return Array.isArray(data.videos) ? data.videos : [];
}

export interface PersonalizedFeedResponse {
  subscribedVideos: VideoItem[];
  videos: VideoItem[];
  topics: string[];
  hasPersonalization: boolean;
}

export async function apiFetchPersonalizedFeed(
  subscriptions: SubscriptionEntity[],
  watchHistory: WatchHistoryEntity[],
  searchHistory: SearchHistoryEntity[],
  excludeIds: string[] = []
): Promise<PersonalizedFeedResponse> {
  const r = await fetch('/api/feed/personalized', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscriptions: subscriptions.slice(0, 40).map((s) => ({
        channelId: s.channelId,
        name: s.name,
        avatarUrl: s.avatarUrl
      })),
      watchHistory: watchHistory.slice(0, 30).map((w) => ({
        videoId: w.videoId,
        title: w.title,
        channelName: w.channelName,
        channelId: w.channelId,
        durationSeconds: w.durationSeconds,
        positionMs: w.positionMs,
        watchedAt: w.watchedAt
      })),
      searchHistory: searchHistory.slice(0, 12).map((s) => ({
        query: s.query,
        searchedAt: s.searchedAt
      })),
      excludeIds: excludeIds.slice(0, 100)
    })
  });
  if (!r.ok) throw new Error('Failed to load personalized feed');
  return (await r.json()) as PersonalizedFeedResponse;
}

export async function apiFetchSponsorSegments(videoId: string, categories: string[]): Promise<SponsorSegment[]> {
  if (categories.length === 0) return [];
  const params = new URLSearchParams({ categories: categories.join(',') });
  const r = await fetch(`/api/sponsorblock/${encodeURIComponent(videoId)}?${params.toString()}`);
  if (!r.ok) return [];
  const data = await r.json();
  return Array.isArray(data.segments) ? data.segments : [];
}

export async function apiRunDiagnostics(instance: string): Promise<{
  youtube: { ok: boolean; latencyMs?: number; error?: string };
  instance: { ok: boolean; latencyMs?: number; error?: string };
  runtime: string;
  protocols: string[];
}> {
  const params = new URLSearchParams({ instance });
  const r = await fetch(`/api/diagnostics?${params.toString()}`);
  if (!r.ok) throw new Error('Diagnostics failed');
  return r.json();
}

export async function apiFetchComments(
  videoId: string,
  sort: 'top' | 'newest' = 'top'
): Promise<CommentsResponse> {
  const params = new URLSearchParams({ sort });
  const r = await fetch(`/api/comments/${encodeURIComponent(videoId)}?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load comments');
  }
  return (await r.json()) as CommentsResponse;
}

export async function apiFetchCommentsContinuation(
  continuation: string
): Promise<CommentsResponse> {
  const r = await fetch('/api/comments/continuation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ continuation })
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load more comments');
  }
  return (await r.json()) as CommentsResponse;
}

