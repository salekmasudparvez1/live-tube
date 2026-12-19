import {
  ChannelInfo,
  DEFAULT_PIPED_INSTANCES,
  DirectInputResolution,
  DownloadEntity,
  HomeCategory,
  ImportSummary,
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
  downloadUrl: 'https://devsmparvez.github.io/youtube-lite/releases/v1.0/LiveTube-v1.0.apk',
  releasesPageUrl: 'https://github.com/salekmasudparvez1/live-tube/releases',
  checksumUrl: '/downloads/SHA256SUMS.txt',
  metadataUrl: '/downloads/version.json'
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
  return {
    subscriptions: readJson<SubscriptionEntity[]>(KEYS.SUBSCRIPTIONS, []),
    playlists,
    playlistItems: readJson<PlaylistItemEntity[]>(KEYS.PLAYLIST_ITEMS, []),
    watchHistory: readJson<WatchHistoryEntity[]>(KEYS.WATCH_HISTORY, []),
    downloads: readJson<DownloadEntity[]>(KEYS.DOWNLOADS, []),
    searchHistory: readJson<SearchHistoryEntity[]>(KEYS.SEARCH_HISTORY, []),
    settings: { ...DEFAULT_SETTINGS, ...savedSettings },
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
      apiInstanceUrl: snapshot.settings.apiInstanceUrl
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

export async function apiFetchFeed(
  category: HomeCategory,
  instance: string,
  force = false,
  continuation?: string | null
): Promise<FeedPageResponse> {
  const params = new URLSearchParams({ category, instance, force: String(force) });
  if (continuation) params.set('continuation', continuation);
  const r = await fetch(`/api/feed?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load YouTube feed');
  }
  const data = await r.json();
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    continuationToken: typeof data.continuationToken === 'string' ? data.continuationToken : null
  };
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
  const r = await fetch(`/api/search?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Search failed. Check your connection and retry.');
  }
  const data = await r.json();
  return {
    results: Array.isArray(data.results) ? data.results : [],
    continuationToken: typeof data.continuationToken === 'string' ? data.continuationToken : null
  };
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

export async function apiFetchChannel(
  channelId: string,
  fallbackName: string,
  fallbackAvatar: string,
  instance: string
): Promise<ChannelInfo> {
  const params = new URLSearchParams({ name: fallbackName, avatar: fallbackAvatar, instance });
  const r = await fetch(`/api/channel/${encodeURIComponent(channelId)}?${params.toString()}`);
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || 'Unable to load channel');
  }
  return (await r.json()) as ChannelInfo;
}

export async function apiFetchSubscriptionFeed(subscriptions: SubscriptionEntity[]): Promise<VideoItem[]> {
  if (subscriptions.length === 0) return [];
  const r = await fetch('/api/subscriptions/feed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscriptions: subscriptions.map((s) => ({ channelId: s.channelId, avatarUrl: s.avatarUrl }))
    })
  });
  if (!r.ok) throw new Error('Failed to refresh subscriptions');
  const data = await r.json();
  return Array.isArray(data.videos) ? data.videos : [];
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
