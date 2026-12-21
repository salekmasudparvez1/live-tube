import { HOME_CATEGORIES, HomeCategory, RouteTab } from '../types/models';

export type LibrarySubTab = 'channels' | 'playlists' | 'history' | 'downloads';

export type ParsedAppRoute =
  | { kind: 'watch'; videoId: string; audioOnly: boolean; playlistId?: string; playlistIndex?: number }
  | { kind: 'channel'; channelId: string }
  | { kind: 'search'; query: string }
  | { kind: 'subscriptions' }
  | { kind: 'library'; libTab: LibrarySubTab }
  | { kind: 'settings' }
  | { kind: 'auth' }
  | { kind: 'home'; category: HomeCategory };

const VALID_VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const VALID_PLAYLIST_ID = /^[A-Za-z0-9_-]{2,100}$/;
const VALID_CATEGORIES = new Set<string>(HOME_CATEGORIES.map((c) => c.id));

export function parseAppUrl(pathname: string, search: string): ParsedAppRoute {
  const path = (pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');

  // Support both /watch?v=ID(&list=PL...&index=N) and /?v=ID
  const vParam = params.get('v')?.trim() || '';
  if ((path === '/watch' || path === '/') && VALID_VIDEO_ID.test(vParam)) {
    const rawList = params.get('list')?.trim() || '';
    const playlistId = VALID_PLAYLIST_ID.test(rawList) ? rawList : undefined;
    const rawIndex = parseInt(params.get('index') || '', 10);
    const playlistIndex = Number.isFinite(rawIndex) && rawIndex >= 1 ? rawIndex : undefined;
    return {
      kind: 'watch',
      videoId: vParam,
      audioOnly: params.get('audio') === '1',
      playlistId,
      playlistIndex
    };
  }

  // /channel/UC... or /@handle
  if (path.startsWith('/channel/')) {
    const channelId = decodeURIComponent(path.slice('/channel/'.length)).split('/')[0].trim();
    if (channelId) {
      return { kind: 'channel', channelId };
    }
  }
  if (path.startsWith('/@')) {
    return { kind: 'channel', channelId: decodeURIComponent(path.slice(1)).split('/')[0].trim() };
  }

  if (path === '/results') {
    return {
      kind: 'search',
      query: (params.get('search_query') || params.get('q') || '').trim()
    };
  }

  if (path === '/feed/subscriptions' || path === '/subscriptions') {
    return { kind: 'subscriptions' };
  }
  if (path === '/feed/downloads' || path === '/downloads') {
    return { kind: 'library', libTab: 'downloads' };
  }
  if (path === '/feed/history' || path === '/history') {
    return { kind: 'library', libTab: 'history' };
  }
  if (path === '/feed/playlists' || path === '/playlists') {
    return { kind: 'library', libTab: 'playlists' };
  }
  if (path === '/feed/you' || path === '/feed/library' || path === '/library') {
    return { kind: 'library', libTab: 'channels' };
  }
  if (path === '/settings') {
    return { kind: 'settings' };
  }
  if (path === '/account' || path === '/auth') {
    return { kind: 'auth' };
  }

  const cat = (params.get('category') || '').toUpperCase();
  if (VALID_CATEGORIES.has(cat)) {
    return { kind: 'home', category: cat as HomeCategory };
  }
  return { kind: 'home', category: 'ALL' };
}

export function buildWatchUrl(
  videoId: string,
  audioOnly = false,
  playlistId?: string | null,
  playlistIndex?: number | null
): string {
  const params = new URLSearchParams({ v: videoId });
  if (playlistId && VALID_PLAYLIST_ID.test(playlistId.trim())) {
    params.set('list', playlistId.trim());
    if (typeof playlistIndex === 'number' && Number.isFinite(playlistIndex) && playlistIndex >= 1) {
      params.set('index', String(Math.floor(playlistIndex)));
    }
  }
  if (audioOnly) params.set('audio', '1');
  return `/watch?${params.toString()}`;
}

export function buildAppUrl(options: {
  route: RouteTab;
  homeCategory: HomeCategory;
  searchQuery: string;
  channelId?: string | null;
  libTab?: LibrarySubTab;
}): string {
  const { route, homeCategory, searchQuery, channelId, libTab } = options;
  switch (route) {
    case 'home':
      return homeCategory && homeCategory !== 'ALL'
        ? `/?category=${encodeURIComponent(homeCategory)}`
        : '/';
    case 'subscriptions':
      return '/feed/subscriptions';
    case 'search':
      return searchQuery.trim()
        ? `/results?search_query=${encodeURIComponent(searchQuery.trim())}`
        : '/results';
    case 'channel':
      return channelId ? `/channel/${encodeURIComponent(channelId)}` : '/';
    case 'library':
      if (libTab === 'downloads') return '/feed/downloads';
      if (libTab === 'history') return '/feed/history';
      if (libTab === 'playlists') return '/feed/playlists';
      return '/feed/you';
    case 'settings':
      return '/settings';
    case 'auth':
      return '/account';
    default:
      return '/';
  }
}
