import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Clock,
  Download,
  History,
  Home,
  Library,
  Link2,
  Loader2,
  Menu,
  Moon,
  PlaySquare,
  Search,
  Settings,
  Smartphone,
  Sun,
  UserCircle2,
  WifiOff,
  X
} from 'lucide-react';
import {
  ChannelInfo,
  ChannelRouteParams,
  DownloadEntity,
  HomeCategory,
  PlaylistDetail,
  PlaylistEntity,
  PlaylistItemEntity,
  RouteTab,
  SearchHistoryEntity,
  SearchResultItem,
  SearchSortFilter,
  SearchTypeFilter,
  SponsorSegment,
  StreamDetails,
  SubscriptionEntity,
  UserSettings,
  VideoItem,
  WatchHistoryEntity,
  YouTubeAccountProfile
} from './types/models';
import {
  APP_VERSION_LABEL,
  LibrarySnapshot,
  apiFetchChannel,
  apiFetchFeed,
  apiFetchPersonalizedFeed,
  apiFetchPlaylist,
  apiFetchSponsorSegments,
  apiFetchStreamDetails,
  apiFetchSubscriptionFeed,
  apiFetchSuggestions,
  apiResolveDirectInput,
  apiSearch,
  buildFullBackupJson,
  buildNewPipeSubscriptionsJson,
  loadLibrarySnapshot,
  parseImportBackupOrSubscriptions,
  saveAccount,
  saveDownloads,
  savePlaylistItems,
  savePlaylists,
  saveSearchHistory,
  saveSettings,
  saveSubscriptions,
  saveWatchHistory
} from './services/storage';
import { HomeView, SubscriptionsView } from './components/FeedView';
import { SearchView } from './components/SearchView';
import { ChannelView } from './components/ChannelView';
import { LibraryView } from './components/LibraryView';
import { SettingsView } from './components/SettingsView';
import { AuthView } from './components/AuthView';
import { PlayerOverlay } from './components/PlayerOverlay';
import { ChannelAvatar } from './components/VideoCard';
import { ApkDownloadModal } from './components/ApkDownloadModal';
import { WELCOME_GUIDE_STORAGE_KEY, WelcomeGuideModal } from './components/WelcomeGuideModal';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { YouTubeSearchBar } from './components/YouTubeSearchBar';
import {
  StorageEstimateInfo,
  YtDlpStatus,
  checkYtDlpStatus,
  clearAllOfflineBlobs,
  deleteOfflineBlob,
  downloadAndPersistOffline,
  downloadFileToDeviceWithFeedback,
  getOfflineBlob,
  getOfflineBlobByVideoId,
  getOfflineStorageEstimate,
  sanitizeDownloadFilename,
  saveBlobToDevice
} from './services/offlineStorage';
import {
  LibrarySubTab,
  buildAppUrl,
  buildWatchUrl,
  parseAppUrl
} from './utils/routing';

const NAV_ITEMS: Array<{ id: RouteTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'subscriptions', label: 'Subscriptions', shortLabel: 'Subs', icon: PlaySquare },
  { id: 'search', label: 'Search', shortLabel: 'Search', icon: Search },
  { id: 'library', label: 'You', shortLabel: 'You', icon: Library },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings }
];

const LiveTubeLogoMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-5' }) => (
  <svg viewBox="0 0 64 44" className={className} aria-hidden="true">
    <rect width="64" height="44" rx="12" fill="#FF0033" />
    <path d="M25 13l18 9-18 9V13z" fill="#FFFFFF" />
  </svg>
);

export function App() {
  const isOnline = useOnlineStatus();
  // Initial persistent library snapshot
  const [initial] = useState<LibrarySnapshot>(() => loadLibrarySnapshot());

  // Persistent state
  const [subscriptions, setSubscriptions] = useState<SubscriptionEntity[]>(initial.subscriptions);
  const [playlists, setPlaylists] = useState<PlaylistEntity[]>(initial.playlists);
  const [playlistItems, setPlaylistItems] = useState<PlaylistItemEntity[]>(initial.playlistItems);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntity[]>(initial.watchHistory);
  const [downloads, setDownloads] = useState<DownloadEntity[]>(initial.downloads);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntity[]>(initial.searchHistory);
  const [settings, setSettings] = useState<UserSettings>(initial.settings);
  const [account, setAccount] = useState<YouTubeAccountProfile>(initial.account);

  // Navigation & layout chrome
  const [activeRoute, setActiveRoute] = useState<RouteTab>('home');
  const [previousRoute, setPreviousRoute] = useState<RouteTab>('home');
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1200;
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(() => {
    try {
      return !window.localStorage.getItem(WELCOME_GUIDE_STORAGE_KEY);
    } catch {
      return false;
    }
  });

  // Home feed state
  const [homeCategory, setHomeCategory] = useState<HomeCategory>('ALL');
  const [homeVideos, setHomeVideos] = useState<VideoItem[]>([]);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeLoadingMore, setHomeLoadingMore] = useState(false);
  const [homeContinuation, setHomeContinuation] = useState<string | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [homeTopics, setHomeTopics] = useState<string[]>([]);
  const homeCacheRef = useRef<Partial<Record<HomeCategory, { videos: VideoItem[]; continuationToken: string | null }>>>({});
  const personalizedSigRef = useRef<string>('');

  // Subscriptions feed state
  const [subFeedVideos, setSubFeedVideos] = useState<VideoItem[]>([]);
  const [subFilterChannelId, setSubFilterChannelId] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState<string[]>([]);
  const [searchLoadingSuggestions, setSearchLoadingSuggestions] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchContinuation, setSearchContinuation] = useState<string | null>(null);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchTypeFilter, setSearchTypeFilter] = useState<SearchTypeFilter>('ALL');
  const [searchSortFilter, setSearchSortFilter] = useState<SearchSortFilter>('RELEVANCE');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchHasSearched, setSearchHasSearched] = useState(false);
  const [searchIsEditing, setSearchIsEditing] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [headerSearchFocused, setHeaderSearchFocused] = useState(false);
  const playHistoryStackRef = useRef<VideoItem[]>([]);

  // Channel view state
  const [channelParams, setChannelParams] = useState<ChannelRouteParams | null>(null);
  const [channelData, setChannelData] = useState<ChannelInfo | null>(null);
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);

  // Quick URL paste modal & APK download modal
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [showApkModal, setShowApkModal] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlResolving, setUrlResolving] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // YouTube-style scroll system state
  const [isScrolled, setIsScrolled] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const lastScrollYRef = useRef(0);

  // Player state
  const [currentVideo, setCurrentVideo] = useState<VideoItem | null>(null);
  const [streamDetails, setStreamDetails] = useState<StreamDetails | null>(null);
  const [sponsorSegments, setSponsorSegments] = useState<SponsorSegment[]>([]);
  const [playerLoading, setPlayerLoading] = useState(false);
  const [playerMinimized, setPlayerMinimized] = useState(false);
  const [playerAudioOnly, setPlayerAudioOnly] = useState(false);
  const [playerSavedPosMs, setPlayerSavedPosMs] = useState(0);
  const [offlineMediaUrl, setOfflineMediaUrl] = useState<string | null>(null);
  const [offlineFormatLabel, setOfflineFormatLabel] = useState<string | null>(null);
  const offlineObjectUrlRef = useRef<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activePlaylistIndexHint, setActivePlaylistIndexHint] = useState<number | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistDetail | null>(null);
  const [activePlaylistLoading, setActivePlaylistLoading] = useState(false);
  const [activePlaylistError, setActivePlaylistError] = useState<string | null>(null);
  const activePlaylistReqRef = useRef(0);

  // Offline storage & Library tab & URL sync state
  const [libraryTab, setLibraryTab] = useState<LibrarySubTab>('channels');
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo | null>(null);
  const [ytDlpStatus, setYtDlpStatus] = useState<YtDlpStatus>({ available: false, mode: 'builtin' });
  const ytDlpAvailable = ytDlpStatus.available;
  const ytDlpVersion = ytDlpStatus.version;
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const isPopStateRef = useRef(false);
  const initialHydratedRef = useRef(false);

  // Toast snackbar
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Sync theme mode to <html class="dark">
  const [isDarkEffective, setIsDarkEffective] = useState(true);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark =
        settings.themeMode === 'DARK' ||
        (settings.themeMode === 'SYSTEM' && media.matches);
      setIsDarkEffective(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.themeMode]);

  // Persist changes to localStorage
  useEffect(() => { saveSubscriptions(subscriptions); }, [subscriptions]);
  useEffect(() => { savePlaylists(playlists); }, [playlists]);
  useEffect(() => { savePlaylistItems(playlistItems); }, [playlistItems]);
  useEffect(() => { saveWatchHistory(watchHistory); }, [watchHistory]);
  useEffect(() => { saveDownloads(downloads); }, [downloads]);
  useEffect(() => { saveSearchHistory(searchHistory); }, [searchHistory]);
  useEffect(() => { saveSettings(settings); }, [settings]);
  useEffect(() => { saveAccount(account); }, [account]);

  // YouTube-style scroll listener: auto-hide header on scroll down (mobile), reveal on scroll up, back-to-top button
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        const delta = y - lastScrollYRef.current;
        setIsScrolled(y > 10);
        setShowScrollTop(y > 560);

        if (y < 72 || headerSearchFocused) {
          setHeaderHidden(false);
        } else if (delta > 10) {
          setHeaderHidden(true);
        } else if (delta < -6) {
          setHeaderHidden(false);
        }
        lastScrollYRef.current = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [headerSearchFocused]);

  // Load home feed: YouTube-style personalized (Subscriptions FIRST + watch-history taste) on ALL
  const loadHomeFeed = useCallback(
    async (category: HomeCategory, force = false) => {
      const hasSignals =
        subscriptions.length > 0 || watchHistory.length > 0 || searchHistory.length > 0;
      const shouldPersonalize = category === 'ALL' && hasSignals;
      const sig = `${subscriptions.map((s) => s.channelId).join(',')}|${watchHistory
        .slice(0, 8)
        .map((w) => w.videoId)
        .join(',')}|${searchHistory
        .slice(0, 4)
        .map((s) => s.query)
        .join(',')}`;

      const cached = homeCacheRef.current[category];
      const cacheFresh =
        !force &&
        cached !== undefined &&
        (shouldPersonalize ? personalizedSigRef.current === sig : cached.videos.length > 0);
      if (cacheFresh) {
        setHomeVideos(cached.videos);
        setHomeContinuation(cached.continuationToken);
        setHomeError(null);
        return;
      }

      setHomeLoading(true);
      setHomeError(null);
      try {
        if (shouldPersonalize) {
          const p = await apiFetchPersonalizedFeed(subscriptions, watchHistory, searchHistory);
          if (p.subscribedVideos.length > 0) {
            setSubFeedVideos(p.subscribedVideos);
          }
          setHomeTopics(p.topics || []);
          personalizedSigRef.current = sig;
          if (p.videos.length > 0) {
            const entry = { videos: p.videos, continuationToken: null };
            homeCacheRef.current[category] = entry;
            setHomeVideos(p.videos);
            setHomeContinuation(null);
            return;
          }
          // Only fall back to category feed if user has neither matched discovery nor subscribed uploads
          if (p.subscribedVideos.length > 0) {
            homeCacheRef.current[category] = { videos: [], continuationToken: null };
            setHomeVideos([]);
            setHomeContinuation(null);
            return;
          }
        } else {
          setHomeTopics([]);
        }
        const page = await apiFetchFeed(category, settings.apiInstanceUrl, force);
        homeCacheRef.current[category] = page;
        setHomeVideos(page.videos);
        setHomeContinuation(page.continuationToken);
      } catch (e: any) {
        setHomeError(e?.message || 'Unable to fetch YouTube feed. Tap Retry.');
      } finally {
        setHomeLoading(false);
      }
    },
    [settings.apiInstanceUrl, subscriptions, watchHistory, searchHistory]
  );

  const loadMoreHomeFeed = useCallback(async () => {
    if (!homeContinuation || homeLoading || homeLoadingMore) return;
    setHomeLoadingMore(true);
    try {
      const page = await apiFetchFeed(
        homeCategory,
        settings.apiInstanceUrl,
        false,
        homeContinuation
      );
      setHomeVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        const merged = [...prev, ...page.videos.filter((v) => !seen.has(v.id))];
        homeCacheRef.current[homeCategory] = {
          videos: merged,
          continuationToken: page.continuationToken
        };
        return merged;
      });
      setHomeContinuation(page.continuationToken);
    } catch {
      // Stop auto-retry loop silently on transient failure
    } finally {
      setHomeLoadingMore(false);
    }
  }, [homeCategory, homeContinuation, homeLoading, homeLoadingMore, settings.apiInstanceUrl]);

  useEffect(() => {
    loadHomeFeed(homeCategory, false);
  }, [homeCategory, loadHomeFeed]);

  // Refresh subscriptions RSS feed whenever subscriptions change
  const refreshSubscriptionsFeed = useCallback(async () => {
    if (subscriptions.length === 0) {
      setSubFeedVideos([]);
      return;
    }
    setSubLoading(true);
    try {
      const vids = await apiFetchSubscriptionFeed(subscriptions);
      setSubFeedVideos(vids);
    } catch {
      // keep previous list if transient error
    } finally {
      setSubLoading(false);
    }
  }, [subscriptions]);

  useEffect(() => {
    refreshSubscriptionsFeed();
  }, [refreshSubscriptionsFeed]);

  // Debounced live search autocomplete
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchSuggestions([]);
      setSearchLoadingSuggestions(false);
      return;
    }
    setSearchLoadingSuggestions(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await apiFetchSuggestions(q);
        setSearchSuggestions(list);
      } finally {
        setSearchLoadingSuggestions(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Navigation helpers (tapping active tab scrolls to top smoothly; tapping Home at top refreshes like YouTube)
  const navigateTo = useCallback((route: RouteTab) => {
    setMobileDrawerOpen(false);
    setHeaderHidden(false);
    if (route === activeRoute) {
      if (window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (route === 'home') {
        loadHomeFeed(homeCategory, true);
      } else if (route === 'subscriptions') {
        refreshSubscriptionsFeed();
      }
      return;
    }
    setActiveRoute((prev) => {
      if (prev !== route && prev !== 'channel' && prev !== 'auth') {
        setPreviousRoute(prev);
      }
      return route;
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeRoute, homeCategory, loadHomeFeed, refreshSubscriptionsFeed]);

  const setActiveOfflineBlob = useCallback((blob: Blob | null, label: string | null) => {
    if (offlineObjectUrlRef.current) {
      URL.revokeObjectURL(offlineObjectUrlRef.current);
      offlineObjectUrlRef.current = null;
    }
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      offlineObjectUrlRef.current = nextUrl;
      setOfflineMediaUrl(nextUrl);
      setOfflineFormatLabel(label);
    } else {
      setOfflineMediaUrl(null);
      setOfflineFormatLabel(null);
    }
  }, []);

  const refreshStorageEstimate = useCallback(async () => {
    const est = await getOfflineStorageEstimate();
    setStorageInfo(est);
  }, []);

  const clearActivePlaylist = useCallback(() => {
    activePlaylistReqRef.current += 1;
    setActivePlaylistId(null);
    setActivePlaylistIndexHint(null);
    setActivePlaylist(null);
    setActivePlaylistLoading(false);
    setActivePlaylistError(null);
  }, []);

  const loadWatchPlaylist = useCallback(
    async (playlistId: string, indexHint?: number | null) => {
      const cleanId = playlistId.trim();
      if (!cleanId) return;
      const reqId = ++activePlaylistReqRef.current;
      setActivePlaylistId(cleanId);
      if (typeof indexHint === 'number' && indexHint > 0) {
        setActivePlaylistIndexHint(indexHint);
      }
      setActivePlaylistLoading(true);
      setActivePlaylistError(null);
      try {
        const detail = await apiFetchPlaylist(cleanId, settings.apiInstanceUrl);
        if (activePlaylistReqRef.current !== reqId) return;
        setActivePlaylist(detail);
        setActivePlaylistError(null);
      } catch (err: any) {
        if (activePlaylistReqRef.current !== reqId) return;
        setActivePlaylist(null);
        setActivePlaylistError(err?.message || 'Unable to load playlist queue.');
      } finally {
        if (activePlaylistReqRef.current === reqId) {
          setActivePlaylistLoading(false);
        }
      }
    },
    [settings.apiInstanceUrl]
  );

  // Upsert watch history & open player (automatically checks IndexedDB for offline playback!)
  const handlePlayVideo = useCallback(
    async (
      video: VideoItem,
      audioOnly = false,
      offlineDownloadId?: string,
      keepPlaylist = false
    ) => {
      if (!keepPlaylist) {
        clearActivePlaylist();
      }
      const existingHistory = watchHistory.find((h) => h.videoId === video.id);
      const resumeMs =
        existingHistory &&
        existingHistory.durationSeconds > 0 &&
        existingHistory.positionMs < (existingHistory.durationSeconds - 5) * 1000
          ? existingHistory.positionMs
          : 0;

      if (currentVideo && currentVideo.id !== video.id) {
        playHistoryStackRef.current = [currentVideo, ...playHistoryStackRef.current.filter((v) => v.id !== currentVideo.id)].slice(0, 20);
      }

      setCurrentVideo(video);
      setStreamDetails(null);
      setSponsorSegments([]);
      setPlayerSavedPosMs(resumeMs);
      setPlayerAudioOnly(audioOnly);
      setPlayerMinimized(false);
      setPlayerLoading(true);
      setActiveOfflineBlob(null, null);

      // Look for an offline copy stored in IndexedDB immediately
      const storedOffline = offlineDownloadId
        ? await getOfflineBlob(offlineDownloadId)
        : await getOfflineBlobByVideoId(video.id, audioOnly);
      if (storedOffline?.blob) {
        const matchedMeta = downloads.find((d) => d.id === storedOffline.id);
        setActiveOfflineBlob(
          storedOffline.blob,
          matchedMeta?.formatLabel || (storedOffline.isAudioOnly ? 'Offline Audio' : 'Offline Video')
        );
        setPlayerLoading(false);
      }

      setWatchHistory((prev) => {
        const nextEntry: WatchHistoryEntity = {
          videoId: video.id,
          title: video.title,
          channelName: video.channelName,
          channelId: video.channelId,
          thumbnailUrl: video.thumbnailUrl,
          durationSeconds: video.durationSeconds,
          positionMs: resumeMs,
          watchedAt: Date.now()
        };
        return [nextEntry, ...prev.filter((h) => h.videoId !== video.id)].slice(0, 250);
      });

      if (!navigator.onLine && storedOffline?.blob) {
        return;
      }

      const [detailsRes, sponsorRes] = await Promise.allSettled([
        apiFetchStreamDetails(video.id, settings.apiInstanceUrl),
        settings.sponsorBlockEnabled
          ? apiFetchSponsorSegments(video.id, settings.sponsorBlockCategories)
          : Promise.resolve([])
      ]);

      if (detailsRes.status === 'fulfilled') {
        setStreamDetails(detailsRes.value);
        // Enrich watch history duration/channel if missing
        setWatchHistory((prev) =>
          prev.map((h) =>
            h.videoId === video.id
              ? {
                  ...h,
                  title: detailsRes.value.title || h.title,
                  channelName: detailsRes.value.channelName || h.channelName,
                  channelId: detailsRes.value.channelId || h.channelId,
                  durationSeconds: detailsRes.value.durationSeconds || h.durationSeconds
                }
              : h
          )
        );
      }
      if (sponsorRes.status === 'fulfilled') {
        setSponsorSegments(sponsorRes.value);
      }
      setPlayerLoading(false);
    },
    [
      clearActivePlaylist,
      currentVideo,
      downloads,
      setActiveOfflineBlob,
      settings.apiInstanceUrl,
      settings.sponsorBlockEnabled,
      settings.sponsorBlockCategories,
      watchHistory
    ]
  );

  const handlePlayPrevious = useCallback(() => {
    const prev = playHistoryStackRef.current.shift();
    if (prev) handlePlayVideo(prev, playerAudioOnly, undefined, Boolean(activePlaylistId));
  }, [activePlaylistId, handlePlayVideo, playerAudioOnly]);

  // Open channel view
  const handleOpenChannel = useCallback(
    async (channelId: string, name: string, avatarUrl: string) => {
      if (!channelId) return;
      setChannelParams({ channelId, channelName: name, channelAvatarUrl: avatarUrl });
      setChannelData(null);
      setChannelError(null);
      setChannelLoading(true);
      setPlayerMinimized(true);
      navigateTo('channel');
      try {
        const info = await apiFetchChannel(channelId, name, avatarUrl, settings.apiInstanceUrl);
        setChannelData(info);
      } catch (e: any) {
        setChannelError(e?.message || 'Unable to load channel.');
      } finally {
        setChannelLoading(false);
      }
    },
    [navigateTo, settings.apiInstanceUrl]
  );

  // Toggle subscribe
  const handleToggleSubscribe = useCallback(
    (channelId: string, name: string, avatarUrl: string, currentlySubscribed: boolean) => {
      if (!channelId) return;
      if (currentlySubscribed) {
        setSubscriptions((prev) => prev.filter((s) => s.channelId !== channelId));
        showToast(`Unsubscribed from ${name}`);
      } else {
        const next: SubscriptionEntity = {
          channelId,
          name: name || 'YouTube Channel',
          avatarUrl: avatarUrl || '',
          subscriberCountText: '',
          subscribedAt: Date.now()
        };
        setSubscriptions((prev) => [next, ...prev.filter((s) => s.channelId !== channelId)]);
        showToast(`Subscribed to ${name} locally`);
      }
    },
    [showToast]
  );

  // Search runner
  const runSearch = useCallback(
    async (rawQuery: string, type = searchTypeFilter, sort = searchSortFilter) => {
      const q = rawQuery.trim();
      if (!q) return;
      setSearchQuery(q);
      setHeaderSearchFocused(false);
      setSearchIsEditing(false);
      setSearchError(null);
      navigateTo('search');

      // Direct URL or @handle check
      const looksLikeDirect =
        /^https?:\/\//i.test(q) ||
        /^(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com)\//i.test(q) ||
        /^@[A-Za-z0-9._-]{2,}$/.test(q);

      if (looksLikeDirect) {
        setSearchLoading(true);
        try {
          const resolved = await apiResolveDirectInput(q);
          if (resolved.type === 'video' && resolved.video) {
            setSearchLoading(false);
            handlePlayVideo(resolved.video, false);
            return;
          }
          if (resolved.type === 'channel' && resolved.channel) {
            setSearchLoading(false);
            setChannelParams({
              channelId: resolved.channel.id,
              channelName: resolved.channel.name,
              channelAvatarUrl: resolved.channel.avatarUrl
            });
            setChannelData(resolved.channel);
            setChannelLoading(false);
            setChannelError(null);
            navigateTo('channel');
            return;
          }
        } catch {
          // Fall through to standard keyword search
        }
      }

      setSearchHistory((prev) =>
        [{ query: q, searchedAt: Date.now() }, ...prev.filter((h) => h.query.toLowerCase() !== q.toLowerCase())].slice(0, 30)
      );

      setSearchLoading(true);
      setSearchHasSearched(true);
      setSearchContinuation(null);
      try {
        const page = await apiSearch(q, type, sort, settings.apiInstanceUrl);
        setSearchResults(page.results);
        setSearchContinuation(page.continuationToken);
      } catch (e: any) {
        setSearchError(e?.message || 'Search failed. Check your connection and retry.');
      } finally {
        setSearchLoading(false);
      }
    },
    [handlePlayVideo, navigateTo, searchSortFilter, searchTypeFilter, settings.apiInstanceUrl]
  );

  const loadMoreSearchResults = useCallback(async () => {
    if (!searchContinuation || searchLoading || searchLoadingMore) return;
    setSearchLoadingMore(true);
    try {
      const page = await apiSearch(
        searchQuery,
        searchTypeFilter,
        searchSortFilter,
        settings.apiInstanceUrl,
        searchContinuation
      );
      setSearchResults((prev) => {
        const seen = new Set(
          prev.map((item) =>
            item.kind === 'video' ? `v:${item.video.id}` : item.kind === 'channel' ? `c:${item.id}` : `p:${item.id}`
          )
        );
        const next = page.results.filter((item) => {
          const key =
            item.kind === 'video' ? `v:${item.video.id}` : item.kind === 'channel' ? `c:${item.id}` : `p:${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return [...prev, ...next];
      });
      setSearchContinuation(page.continuationToken);
    } catch {
      // ignore transient pagination failure
    } finally {
      setSearchLoadingMore(false);
    }
  }, [
    searchContinuation,
    searchLoading,
    searchLoadingMore,
    searchQuery,
    searchSortFilter,
    searchTypeFilter,
    settings.apiInstanceUrl
  ]);

  // Quick URL modal resolver
  const handleResolveUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = urlInput.trim();
    if (!val) return;
    setUrlResolving(true);
    setUrlError(null);
    try {
      // Detect pasted watch URLs carrying ?list= (YouTube or LiveTube) to preserve playlist queue
      let pastedListId: string | undefined;
      let pastedListIdx: number | undefined;
      try {
        const parsedPasteUrl = new URL(val);
        const listParam = parsedPasteUrl.searchParams.get('list')?.trim();
        const idxRaw = parseInt(parsedPasteUrl.searchParams.get('index') || '', 10);
        if (listParam && /^[A-Za-z0-9_-]{8,80}$/.test(listParam)) {
          pastedListId = listParam;
          if (Number.isFinite(idxRaw) && idxRaw > 0) pastedListIdx = idxRaw;
        }
      } catch {
        // non-URL input
      }

      const resolved = await apiResolveDirectInput(val);
      if (resolved.type === 'video' && resolved.video) {
        setShowUrlModal(false);
        setUrlInput('');
        if (pastedListId) {
          void loadWatchPlaylist(pastedListId, pastedListIdx ?? null);
          void handlePlayVideo(resolved.video, false, undefined, true);
        } else {
          void handlePlayVideo(resolved.video, false);
        }
      } else if (resolved.type === 'channel' && resolved.channel) {
        setShowUrlModal(false);
        setUrlInput('');
        setChannelParams({
          channelId: resolved.channel.id,
          channelName: resolved.channel.name,
          channelAvatarUrl: resolved.channel.avatarUrl
        });
        setChannelData(resolved.channel);
        setChannelLoading(false);
        setChannelError(null);
        navigateTo('channel');
      } else {
        setUrlError('Could not recognize a YouTube video or channel from that input.');
      }
    } catch (err: any) {
      setUrlError(err?.message || 'Failed to resolve YouTube URL.');
    } finally {
      setUrlResolving(false);
    }
  };

  // Playlist / Watch Later helpers
  const watchLaterPlaylistId = useMemo(
    () => playlists.find((p) => p.isDefaultWatchLater)?.id ?? playlists[0]?.id ?? 1,
    [playlists]
  );

  const handleAddToPlaylist = useCallback(
    (playlistId: number, video: VideoItem) => {
      const pl = playlists.find((p) => p.id === playlistId);
      setPlaylistItems((prev) => {
        const next: PlaylistItemEntity = {
          playlistId,
          videoId: video.id,
          title: video.title,
          channelName: video.channelName,
          channelId: video.channelId,
          thumbnailUrl: video.thumbnailUrl,
          durationSeconds: video.durationSeconds,
          addedAt: Date.now()
        };
        return [next, ...prev.filter((x) => !(x.playlistId === playlistId && x.videoId === video.id))];
      });
      showToast(`Saved to ${pl?.name || 'Playlist'}`);
    },
    [playlists, showToast]
  );

  const handleCreatePlaylist = useCallback(
    (name: string): number => {
      const id = playlists.reduce((max, p) => Math.max(max, p.id), 1) + 1;
      const newPl: PlaylistEntity = {
        id,
        name: name.trim(),
        isDefaultWatchLater: false,
        createdAt: Date.now()
      };
      setPlaylists((prev) => [...prev, newPl]);
      showToast(`Created playlist "${newPl.name}"`);
      return id;
    },
    [playlists, showToast]
  );

  const handleCreatePlaylistAndAdd = useCallback(
    (name: string, video: VideoItem) => {
      const id = handleCreatePlaylist(name);
      handleAddToPlaylist(id, video);
    },
    [handleAddToPlaylist, handleCreatePlaylist]
  );

  const handleWatchLater = useCallback(
    (video: VideoItem) => handleAddToPlaylist(watchLaterPlaylistId, video),
    [handleAddToPlaylist, watchLaterPlaylistId]
  );

  const handleUpdatePosition = useCallback((videoId: string, posMs: number) => {
    setWatchHistory((prev) =>
      prev.map((h) => (h.videoId === videoId ? { ...h, positionMs: posMs, watchedAt: Date.now() } : h))
    );
  }, []);

  const refreshYtDlpStatus = useCallback(async (): Promise<YtDlpStatus> => {
    const st = await checkYtDlpStatus();
    setYtDlpStatus(st);
    return st;
  }, []);

  // Check local yt-dlp bridge / server yt-dlp availability and offline storage quota on startup
  useEffect(() => {
    void refreshYtDlpStatus();
    void refreshStorageEstimate();
  }, [refreshStorageEstimate, refreshYtDlpStatus]);

  // Hydrate initial route from browser URL (supports refreshing /watch?v=ID, /channel/ID, /results?search_query=, /feed/downloads)
  useEffect(() => {
    if (initialHydratedRef.current) return;
    initialHydratedRef.current = true;

    const applyParsedUrl = (parsed: ReturnType<typeof parseAppUrl>) => {
      if (parsed.kind === 'watch') {
        setPlayerMinimized(false);
        const existingHist = watchHistory.find((h) => h.videoId === parsed.videoId);
        const existingDl = downloads.find((d) => d.videoId === parsed.videoId && d.storedOffline);
        const videoStub: VideoItem = {
          id: parsed.videoId,
          title: existingDl?.title || existingHist?.title || 'YouTube Video',
          channelName: existingDl?.channelName || existingHist?.channelName || 'YouTube',
          channelId: existingDl?.channelId || existingHist?.channelId || '',
          thumbnailUrl: existingDl?.thumbnailUrl || existingHist?.thumbnailUrl || `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
          durationSeconds: existingDl?.durationSeconds || existingHist?.durationSeconds || 0,
          viewsCount: -1,
          publishedText: ''
        };
        if (parsed.playlistId) {
          void loadWatchPlaylist(parsed.playlistId, parsed.playlistIndex ?? null);
        } else {
          clearActivePlaylist();
        }
        void handlePlayVideo(videoStub, parsed.audioOnly, existingDl?.id, Boolean(parsed.playlistId));
        return;
      }
      setPlayerMinimized((prev) => (currentVideo ? true : prev));
      if (parsed.kind === 'channel') {
        void handleOpenChannel(parsed.channelId, '', '');
      } else if (parsed.kind === 'search') {
        if (parsed.query) {
          void runSearch(parsed.query);
        } else {
          setActiveRoute('search');
        }
      } else if (parsed.kind === 'subscriptions') {
        setActiveRoute('subscriptions');
      } else if (parsed.kind === 'library') {
        setLibraryTab(parsed.libTab);
        setActiveRoute('library');
      } else if (parsed.kind === 'settings') {
        setActiveRoute('settings');
      } else if (parsed.kind === 'auth') {
        setActiveRoute('auth');
      } else {
        setHomeCategory(parsed.category);
        setActiveRoute('home');
      }
    };

    const initialParsed = parseAppUrl(window.location.pathname, window.location.search);
    if (initialParsed.kind !== 'home' || initialParsed.category !== 'ALL') {
      isPopStateRef.current = true;
      applyParsedUrl(initialParsed);
      window.setTimeout(() => {
        isPopStateRef.current = false;
      }, 0);
    }

    const onPopState = () => {
      isPopStateRef.current = true;
      applyParsedUrl(parseAppUrl(window.location.pathname, window.location.search));
      window.setTimeout(() => {
        isPopStateRef.current = false;
      }, 0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep browser address bar & document.title synced like YouTube (/watch?v=ID, /channel/ID, /results?search_query=, /feed/*)
  useEffect(() => {
    if (!initialHydratedRef.current) return;
    const isExpandedWatch = Boolean(currentVideo) && !playerMinimized;
    const matchedQueueIdx =
      activePlaylist && currentVideo
        ? activePlaylist.videos.findIndex((item) => item.id === currentVideo.id)
        : -1;
    const urlListId = activePlaylist?.id || activePlaylistId || undefined;
    const urlListIndex = urlListId
      ? matchedQueueIdx >= 0
        ? matchedQueueIdx + 1
        : activePlaylistIndexHint ?? undefined
      : undefined;
    const targetUrl = isExpandedWatch && currentVideo
      ? buildWatchUrl(currentVideo.id, playerAudioOnly, urlListId, urlListIndex)
      : buildAppUrl({
          route: activeRoute,
          homeCategory,
          searchQuery,
          channelId: channelParams?.channelId,
          libTab: libraryTab
        });

    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (!isPopStateRef.current && currentFull !== targetUrl) {
      window.history.pushState({ liveTube: true }, '', targetUrl);
    }

    if (isExpandedWatch && currentVideo) {
      const title = streamDetails?.videoId === currentVideo.id ? streamDetails.title : currentVideo.title;
      document.title = `${title || 'Watch'} - LiveTube`;
    } else if (activeRoute === 'channel' && channelData?.name) {
      document.title = `${channelData.name} - LiveTube`;
    } else if (activeRoute === 'search' && searchQuery.trim()) {
      document.title = `${searchQuery.trim()} - LiveTube`;
    } else if (activeRoute === 'subscriptions') {
      document.title = 'Subscriptions - LiveTube';
    } else if (activeRoute === 'library') {
      document.title = libraryTab === 'downloads' ? 'Downloads - LiveTube' : 'Library - LiveTube';
    } else if (activeRoute === 'settings') {
      document.title = 'Settings - LiveTube';
    } else {
      document.title = 'LiveTube';
    }
  }, [
    activeRoute,
    homeCategory,
    searchQuery,
    channelParams?.channelId,
    channelData?.name,
    libraryTab,
    currentVideo,
    streamDetails,
    playerMinimized,
    playerAudioOnly,
    activePlaylist,
    activePlaylistId,
    activePlaylistIndexHint
  ]);

  const executeOfflineDownload = useCallback(
    async (
      dlEntry: DownloadEntity,
      clientType?: string,
      useYtDlp?: boolean
    ) => {
      const controller = new AbortController();
      downloadControllersRef.current.set(dlEntry.id, controller);
      const ext = dlEntry.isAudioOnly
        ? /webm|opus/i.test(dlEntry.mimeType) ? 'webm' : 'm4a'
        : /webm/i.test(dlEntry.mimeType) ? 'webm' : 'mp4';
      const filename = dlEntry.fileName || sanitizeDownloadFilename(dlEntry.title, ext);

      try {
        const result = await downloadAndPersistOffline({
          downloadId: dlEntry.id,
          videoId: dlEntry.videoId,
          streamUrl: dlEntry.streamUrl,
          mimeType: dlEntry.mimeType,
          filename,
          isAudioOnly: dlEntry.isAudioOnly,
          expectedTotalBytes: dlEntry.totalBytes > 0 ? dlEntry.totalBytes : 0,
          clientType,
          useYtDlp,
          quality: dlEntry.ytdlpQuality,
          signal: controller.signal,
          onProgress: (downloadedBytes, totalBytes) => {
            setDownloads((prev) =>
              prev.map((d) =>
                d.id === dlEntry.id
                  ? { ...d, downloadedBytes, totalBytes: totalBytes || d.totalBytes, status: 'DOWNLOADING' }
                  : d
              )
            );
          }
        });

        setDownloads((prev) =>
          prev.map((d) =>
            d.id === dlEntry.id
              ? {
                  ...d,
                  status: 'COMPLETED',
                  storedOffline: true,
                  engine: result.engine,
                  mimeType: result.mimeType,
                  totalBytes: result.sizeBytes,
                  downloadedBytes: result.sizeBytes,
                  fileName: filename,
                  errorMessage: null
                }
              : d
          )
        );
        void refreshStorageEstimate();
        showToast(`Saved offline (${result.engine === 'yt-dlp' ? 'yt-dlp' : 'device storage'}) — ready without internet!`);
      } catch (e: any) {
        if (e?.name === 'AbortError') {
          setDownloads((prev) =>
            prev.map((d) => (d.id === dlEntry.id ? { ...d, status: 'CANCELLED', errorMessage: 'Cancelled' } : d))
          );
          showToast('Download cancelled');
        } else {
          const msg = e?.message || 'Unable to save offline';
          setDownloads((prev) =>
            prev.map((d) => (d.id === dlEntry.id ? { ...d, status: 'FAILED', errorMessage: msg } : d))
          );
          showToast(`Offline download failed: ${msg}`);
        }
      } finally {
        downloadControllersRef.current.delete(dlEntry.id);
      }
    },
    [refreshStorageEstimate, showToast]
  );

  const handleDownloadOffline = useCallback(
    (
      details: StreamDetails,
      url: string,
      formatLabel: string,
      mimeType: string,
      isAudioOnly: boolean,
      contentLength: number,
      clientType?: string,
      useYtDlp?: boolean,
      ytdlpQuality?: string
    ) => {
      const ext = isAudioOnly
        ? /webm|opus/i.test(mimeType) ? 'webm' : 'm4a'
        : /webm/i.test(mimeType) ? 'webm' : 'mp4';
      const entry: DownloadEntity = {
        id: `${details.videoId}_${Date.now()}`,
        videoId: details.videoId,
        title: details.title,
        channelName: details.channelName,
        channelId: details.channelId,
        thumbnailUrl: details.thumbnailUrl,
        durationSeconds: details.durationSeconds,
        formatLabel,
        isAudioOnly,
        streamUrl: url,
        mimeType,
        totalBytes: contentLength > 0 ? contentLength : 0,
        downloadedBytes: 0,
        status: 'DOWNLOADING',
        storedOffline: false,
        engine: useYtDlp ? 'yt-dlp' : 'stream',
        ytdlpQuality,
        fileName: sanitizeDownloadFilename(details.title, ext),
        errorMessage: null,
        createdAt: Date.now()
      };
      setDownloads((prev) => [entry, ...prev]);
      showToast(`Saving "${formatLabel}" for offline play…`);
      void executeOfflineDownload(entry, clientType, useYtDlp);
    },
    [executeOfflineDownload, showToast]
  );

  const handleCancelDownload = useCallback((id: string) => {
    downloadControllersRef.current.get(id)?.abort();
  }, []);

  const handleRetryDownload = useCallback(
    (dl: DownloadEntity) => {
      setDownloads((prev) =>
        prev.map((d) => (d.id === dl.id ? { ...d, status: 'DOWNLOADING', downloadedBytes: 0, errorMessage: null } : d))
      );
      showToast(`Retrying offline save for "${dl.title.slice(0, 28)}…"`);
      void executeOfflineDownload(dl, undefined, dl.engine === 'yt-dlp');
    },
    [executeOfflineDownload, showToast]
  );

  const handleExportOfflineFile = useCallback(
    async (dl: DownloadEntity) => {
      const ext = dl.isAudioOnly
        ? /webm|opus/i.test(dl.mimeType) ? 'webm' : 'm4a'
        : /webm/i.test(dl.mimeType) ? 'webm' : 'mp4';
      const filename = dl.fileName || sanitizeDownloadFilename(dl.title, ext);
      const stored = await getOfflineBlob(dl.id);
      if (stored?.blob) {
        await saveBlobToDevice(stored.blob, filename);
        showToast('Saved offline copy to your device downloads');
        return;
      }
      const urls: string[] = [];
      if (/^[a-zA-Z0-9_-]{11}$/.test(dl.videoId)) {
        const q = new URLSearchParams({
          videoId: dl.videoId,
          audioOnly: dl.isAudioOnly ? '1' : '0',
          filename
        });
        if (dl.ytdlpQuality) q.set('quality', dl.ytdlpQuality);
        urls.push(`/api/ytdlp/download?${q.toString()}`);
        urls.push(`/api/download-hd?${q.toString()}`);
      }
      if (dl.streamUrl) {
        urls.push(`/api/proxy-download?url=${encodeURIComponent(dl.streamUrl)}&filename=${encodeURIComponent(filename)}`);
      }
      if (urls.length === 0) {
        showToast('No downloadable source available for this item.');
        return;
      }
      showToast('Preparing file download…');
      try {
        await downloadFileToDeviceWithFeedback(urls, filename, dl.mimeType || (dl.isAudioOnly ? 'audio/mp4' : 'video/mp4'));
        showToast('Saved file to your device downloads');
      } catch (e: any) {
        showToast(`Download failed: ${e?.message || 'Unable to fetch media'}`);
      }
    },
    [showToast]
  );

  const handleDeleteDownload = useCallback(
    async (id: string) => {
      downloadControllersRef.current.get(id)?.abort();
      setDownloads((prev) => prev.filter((d) => d.id !== id));
      await deleteOfflineBlob(id);
      void refreshStorageEstimate();
      showToast('Removed offline download');
    },
    [refreshStorageEstimate, showToast]
  );

  const handleClearAllDownloads = useCallback(async () => {
    downloadControllersRef.current.forEach((ctrl) => ctrl.abort());
    downloadControllersRef.current.clear();
    setDownloads([]);
    await clearAllOfflineBlobs();
    void refreshStorageEstimate();
    showToast('Cleared all offline storage');
  }, [refreshStorageEstimate, showToast]);

  const handlePlayDownload = useCallback(
    (dl: DownloadEntity) => {
      const v: VideoItem = {
        id: dl.videoId,
        title: dl.title,
        channelName: dl.channelName,
        channelId: dl.channelId || '',
        thumbnailUrl: dl.thumbnailUrl,
        durationSeconds: dl.durationSeconds || 0,
        viewsCount: -1,
        publishedText: ''
      };
      void handlePlayVideo(v, dl.isAudioOnly, dl.storedOffline ? dl.id : undefined);
    },
    [handlePlayVideo]
  );

  const handleShare = useCallback(
    async (video: VideoItem) => {
      const url = `https://www.youtube.com/watch?v=${video.id}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('Copied video link to clipboard');
      } catch {
        showToast(url);
      }
    },
    [showToast]
  );

  const playlistItemsCountById = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const item of playlistItems) {
      counts[item.playlistId] = (counts[item.playlistId] || 0) + 1;
    }
    return counts;
  }, [playlistItems]);

  const watchProgressByVideoId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const h of watchHistory) {
      if (h.durationSeconds > 0 && h.positionMs > 2000) {
        map[h.videoId] = Math.min(100, Math.round((h.positionMs / (h.durationSeconds * 1000)) * 100));
      }
    }
    return map;
  }, [watchHistory]);

  const currentSnapshot = useCallback(
    (): LibrarySnapshot => ({
      subscriptions,
      playlists,
      playlistItems,
      watchHistory,
      downloads,
      searchHistory,
      settings,
      account
    }),
    [subscriptions, playlists, playlistItems, watchHistory, downloads, searchHistory, settings, account]
  );

  const handleImportRawText = useCallback(
    (rawText: string): string => {
      const { snapshot, summary } = parseImportBackupOrSubscriptions(rawText, currentSnapshot());
      setSubscriptions(snapshot.subscriptions);
      setPlaylists(snapshot.playlists);
      setPlaylistItems(snapshot.playlistItems);
      setWatchHistory(snapshot.watchHistory);
      setSettings(snapshot.settings);
      showToast(
        `Imported ${summary.subscriptionsImported} subs, ${summary.playlistsImported} playlists (${summary.sourceFormat})`
      );
      return `Imported from ${summary.sourceFormat}: ${summary.subscriptionsImported} channels, ${summary.playlistsImported} playlists, ${summary.historyImported} history items.`;
    },
    [currentSnapshot, showToast]
  );

  const toggleThemeQuick = () => {
    const next = isDarkEffective ? 'LIGHT' : 'DARK';
    setSettings((prev) => ({ ...prev, themeMode: next }));
  };

  const handleHamburger = () => {
    if (window.innerWidth < 768) {
      setMobileDrawerOpen((o) => !o);
    } else {
      setSidebarExpanded((e) => !e);
    }
  };

  const renderSidebarContent = (expanded: boolean) => (
    <div className="flex flex-col h-full py-2 overflow-y-auto lt-scrollbar">
      {/* Primary Navigation */}
      <nav aria-label="Primary" className={expanded ? 'px-2.5 space-y-0.5' : 'px-1.5 space-y-1'}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            activeRoute === item.id ||
            (activeRoute === 'channel' && previousRoute === item.id) ||
            (activeRoute === 'auth' && item.id === 'settings');
          if (!expanded) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex flex-col items-center justify-center gap-1 py-3 px-1 rounded-xl text-[10px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] font-semibold'
                    : 'text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          }
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`w-full flex items-center gap-5 px-3 py-2.5 rounded-xl text-[14px] transition-colors ${
                active
                  ? 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] font-semibold'
                  : 'text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)] font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[var(--lt-primary)]' : ''}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Expanded YouTube-Pro Sections */}
      {expanded && (
        <>
          <div className="my-3 mx-3 border-t border-[var(--lt-outline-var)]" />
          <div className="px-5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--lt-on-surface-var)]">
            Library
          </div>
          <div className="px-2.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setLibraryTab('playlists');
                navigateTo('library');
              }}
              className="w-full flex items-center gap-5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)]"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">Watch Later</span>
              <span className="text-xs font-mono-num opacity-70">
                {playlistItemsCountById[watchLaterPlaylistId] || 0}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLibraryTab('history');
                navigateTo('library');
              }}
              className="w-full flex items-center gap-5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)]"
            >
              <History className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">History</span>
              <span className="text-xs font-mono-num opacity-70">{watchHistory.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLibraryTab('downloads');
                navigateTo('library');
              }}
              className="w-full flex items-center gap-5 px-3 py-2 rounded-xl text-[13.5px] font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)]"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">Downloads</span>
              <span className="text-xs font-mono-num opacity-70">{downloads.length}</span>
            </button>
          </div>

          {subscriptions.length > 0 && (
            <>
              <div className="my-3 mx-3 border-t border-[var(--lt-outline-var)]" />
              <div className="px-5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--lt-on-surface-var)]">
                Subscriptions
              </div>
              <div className="px-2.5 space-y-0.5">
                {subscriptions.slice(0, 12).map((sub) => (
                  <button
                    key={sub.channelId}
                    type="button"
                    onClick={() => handleOpenChannel(sub.channelId, sub.name, sub.avatarUrl)}
                    className="w-full flex items-center gap-3.5 px-3 py-1.5 rounded-xl text-[13.5px] font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface)] hover:text-[var(--lt-on-bg)]"
                  >
                    <ChannelAvatar avatarUrl={sub.avatarUrl} channelName={sub.name} className="w-6 h-6 text-[11px]" />
                    <span className="truncate">{sub.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="px-2.5 mt-3">
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                setShowApkModal(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[var(--lt-primary)]/12 hover:bg-[var(--lt-primary)]/20 text-[var(--lt-primary)] text-[13.5px] font-semibold transition-colors"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">Install App</span>
              <span className="ml-auto text-[10px] font-mono-num opacity-80">{APP_VERSION_LABEL}</span>
            </button>
          </div>

          <div className="mt-auto pt-4 pb-3 px-5 text-[11px] text-[var(--lt-on-surface-var)]/75 leading-relaxed">
            <div>LiveTube {APP_VERSION_LABEL} · Local RSS</div>
            <div>Made by Parvez</div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--lt-bg)] text-[var(--lt-on-bg)] flex flex-col">
      {!isOnline && (
        <div
          role="status"
          className="sticky top-0 z-50 bg-amber-500/95 text-neutral-950 text-xs font-semibold px-3 py-1.5 flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>You are offline — showing saved local library and cached shell</span>
        </div>
      )}
      {/* Sticky YouTube Header (auto-hides on mobile scroll down, instant reveal on scroll up) */}
      <header
        className={`sticky top-0 z-40 h-14 bg-[var(--lt-bg)]/95 backdrop-blur-md flex items-center justify-between gap-4 px-3 sm:px-4 transition-all duration-200 ${
          headerHidden ? '-translate-y-full md:translate-y-0' : 'translate-y-0'
        } ${
          isScrolled ? 'border-b border-[var(--lt-outline-var)]' : ''
        }`}
      >
        {/* Left: Menu + Single-line Brand Mark */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleHamburger}
            aria-label="Toggle navigation sidebar"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-1.5 pr-1 focus:outline-none whitespace-nowrap shrink-0"
            aria-label="LiveTube Home"
          >
            <LiveTubeLogoMark className="w-7 h-5 shrink-0" />
            <span className="font-display font-bold text-[19px] tracking-tight text-[var(--lt-on-bg)] hidden sm:inline">
              LiveTube
            </span>
          </button>
        </div>

        {/* Center: YouTube-style Pill Search Bar + Voice Search + Mobile Overlay */}
        <YouTubeSearchBar
          query={searchQuery}
          suggestions={searchSuggestions}
          recentSearches={searchHistory}
          isLoadingSuggestions={searchLoadingSuggestions}
          showDropdown={activeRoute !== 'search'}
          onQueryChange={(q) => {
            setSearchQuery(q);
            setSearchIsEditing(true);
          }}
          onSubmit={(q) => runSearch(q)}
          onDeleteRecent={(q) =>
            setSearchHistory((prev) => prev.filter((item) => item.query !== q))
          }
          onClearQuery={() => {
            setSearchQuery('');
            setSearchIsEditing(true);
          }}
          onFocusChange={setHeaderSearchFocused}
        />

        {/* Right: Download APK, Quick URL Paste, Theme Toggle, Profile */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowApkModal(true)}
            title="Install LiveTube App"
            aria-label="Install LiveTube App"
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
          >
            <Smartphone className="w-4 h-4 text-[var(--lt-primary)]" />
            <span className="hidden lg:inline">Install</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUrlError(null);
              setShowUrlModal(true);
            }}
            title="Open YouTube link or @handle"
            aria-label="Open YouTube link or @handle"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            <Link2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleThemeQuick}
            title={isDarkEffective ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label={isDarkEffective ? 'Switch to light theme' : 'Switch to dark theme'}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            {isDarkEffective ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => navigateTo('auth')}
            title={account.isSignedIn ? account.displayName : 'Local Profile'}
            aria-label="Local Profile"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            {account.isSignedIn ? (
              <span className="w-7 h-7 rounded-full bg-[var(--lt-primary)] text-white text-xs font-bold flex items-center justify-center">
                {(account.displayName || 'L').charAt(0).toUpperCase()}
              </span>
            ) : (
              <UserCircle2 className="w-5 h-5 text-[var(--lt-on-surface-var)]" />
            )}
          </button>
        </div>
      </header>

      {/* Body Shell: Desktop Sidebar + Main Content */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`hidden md:block sticky top-14 h-[calc(100vh-3.5rem)] shrink-0 bg-[var(--lt-bg)] transition-[width] duration-200 ${
            sidebarExpanded ? 'w-60' : 'w-[72px]'
          }`}
        >
          {renderSidebarContent(sidebarExpanded)}
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[var(--lt-bg)] border-r border-[var(--lt-outline-var)] shadow-2xl flex flex-col">
              <div className="h-14 px-3 flex items-center justify-between border-b border-[var(--lt-outline-var)]">
                <div className="flex items-center gap-2">
                  <LiveTubeLogoMark className="w-7 h-5" />
                  <span className="font-display font-bold text-lg">LiveTube</span>
                  <span className="text-[10px] font-mono-num text-[var(--lt-on-surface-var)]">
                    {APP_VERSION_LABEL}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close menu"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderSidebarContent(true)}</div>
            </aside>
          </div>
        )}

        {/* Active View Area */}
        <main className="flex-1 min-w-0">
          {activeRoute === 'home' && (
            <HomeView
              selectedCategory={homeCategory}
              videos={homeVideos}
              subscriptions={subscriptions}
              subscribedVideos={subFeedVideos}
              personalizedTopics={homeCategory === 'ALL' ? homeTopics : []}
              isLoadingSubscriptions={subLoading}
              watchProgressByVideoId={watchProgressByVideoId}
              isLoading={homeLoading}
              isLoadingMore={homeLoadingMore}
              hasMore={Boolean(homeContinuation)}
              headerHidden={headerHidden}
              errorMessage={homeError}
              onSelectCategory={(cat) => {
                setHomeCategory(cat);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onRefresh={() => {
                loadHomeFeed(homeCategory, true);
                if (homeCategory === 'ALL' && subscriptions.length > 0) {
                  refreshSubscriptionsFeed();
                }
              }}
              onLoadMore={loadMoreHomeFeed}
              onOpenSubscriptions={() => navigateTo('subscriptions')}
              onPlayVideo={(v) => handlePlayVideo(v, false)}
              onPlayAudio={(v) => handlePlayVideo(v, true)}
              onOpenChannel={handleOpenChannel}
              onWatchLater={handleWatchLater}
              onShare={handleShare}
            />
          )}

          {activeRoute === 'subscriptions' && (
            <SubscriptionsView
              subscriptions={subscriptions}
              videos={subFeedVideos}
              watchProgressByVideoId={watchProgressByVideoId}
              selectedChannelId={subFilterChannelId}
              isLoading={subLoading}
              onSelectChannelFilter={setSubFilterChannelId}
              onRefresh={refreshSubscriptionsFeed}
              onOpenSearch={() => navigateTo('search')}
              onOpenSettingsBackup={() => navigateTo('settings')}
              onPlayVideo={(v) => handlePlayVideo(v, false)}
              onPlayAudio={(v) => handlePlayVideo(v, true)}
              onOpenChannel={handleOpenChannel}
              onWatchLater={handleWatchLater}
              onShare={handleShare}
            />
          )}

          {activeRoute === 'search' && (
            <SearchView
              query={searchQuery}
              suggestions={searchSuggestions}
              recentSearches={searchHistory}
              results={searchResults}
              typeFilter={searchTypeFilter}
              sortFilter={searchSortFilter}
              isSearching={searchLoading}
              isLoadingMore={searchLoadingMore}
              hasMore={Boolean(searchContinuation)}
              isLoadingSuggestions={searchLoadingSuggestions}
              hasSearched={searchHasSearched}
              isEditingQuery={searchIsEditing}
              errorMessage={searchError}
              subscriptions={subscriptions}
              onQueryChange={(q) => {
                setSearchQuery(q);
                setSearchIsEditing(true);
              }}
              onSubmitQuery={(q) => runSearch(q)}
              onLoadMore={loadMoreSearchResults}
              onTypeFilterChange={(t) => {
                setSearchTypeFilter(t);
                if (searchQuery.trim() && searchHasSearched) runSearch(searchQuery, t, searchSortFilter);
              }}
              onSortFilterChange={(s) => {
                setSearchSortFilter(s);
                if (searchQuery.trim() && searchHasSearched) runSearch(searchQuery, searchTypeFilter, s);
              }}
              onDeleteRecent={(q) =>
                setSearchHistory((prev) => prev.filter((item) => item.query !== q))
              }
              onClearRecent={() => setSearchHistory([])}
              onPlayVideo={(v) => handlePlayVideo(v, false)}
              onPlayAudio={(v) => handlePlayVideo(v, true)}
              onOpenChannel={handleOpenChannel}
              onToggleSubscribeChannel={handleToggleSubscribe}
              onWatchLater={handleWatchLater}
              onShare={handleShare}
            />
          )}

          {activeRoute === 'channel' && (
            <ChannelView
              channel={channelData}
              isLoading={channelLoading}
              errorMessage={channelError}
              isSubscribed={
                !!channelParams && subscriptions.some((s) => s.channelId === channelParams.channelId)
              }
              apiInstanceUrl={settings.apiInstanceUrl}
              onToast={showToast}
              onBack={() => navigateTo(previousRoute)}
              onToggleSubscribe={() => {
                if (!channelParams) return;
                const isSub = subscriptions.some((s) => s.channelId === channelParams.channelId);
                handleToggleSubscribe(
                  channelParams.channelId,
                  channelData?.name || channelParams.channelName,
                  channelData?.avatarUrl || channelParams.channelAvatarUrl,
                  isSub
                );
              }}
              onRetry={() => {
                if (channelParams) {
                  handleOpenChannel(
                    channelParams.channelId,
                    channelParams.channelName,
                    channelParams.channelAvatarUrl
                  );
                }
              }}
              onPlayVideo={(v) => handlePlayVideo(v, false)}
              onPlayAudio={(v) => handlePlayVideo(v, true)}
              onWatchLater={handleWatchLater}
              onShare={handleShare}
            />
          )}

          {activeRoute === 'library' && (
            <LibraryView
              subscriptions={subscriptions}
              playlists={playlists}
              playlistItems={playlistItems}
              watchHistory={watchHistory}
              downloads={downloads}
              activeTab={libraryTab}
              storageInfo={storageInfo}
              onTabChange={setLibraryTab}
              onCreatePlaylist={handleCreatePlaylist}
              onDeletePlaylist={(id) => {
                setPlaylists((prev) => prev.filter((p) => p.id !== id || p.isDefaultWatchLater));
                setPlaylistItems((prev) => prev.filter((i) => i.playlistId !== id));
                showToast('Playlist deleted');
              }}
              onRemovePlaylistItem={(playlistId, videoId) => {
                setPlaylistItems((prev) =>
                  prev.filter((i) => !(i.playlistId === playlistId && i.videoId === videoId))
                );
              }}
              onUnsubscribe={(channelId) => {
                setSubscriptions((prev) => prev.filter((s) => s.channelId !== channelId));
                showToast('Unsubscribed');
              }}
              onRemoveHistoryItem={(videoId) =>
                setWatchHistory((prev) => prev.filter((h) => h.videoId !== videoId))
              }
              onClearHistory={() => {
                setWatchHistory([]);
                showToast('Watch history cleared');
              }}
              onDeleteDownload={handleDeleteDownload}
              onCancelDownload={handleCancelDownload}
              onRetryDownload={handleRetryDownload}
              onExportOfflineFile={handleExportOfflineFile}
              onClearAllDownloads={handleClearAllDownloads}
              onPlayDownload={handlePlayDownload}
              onPlayVideo={(v) => handlePlayVideo(v, false)}
              onPlayAudio={(v) => handlePlayVideo(v, true)}
              onOpenChannel={handleOpenChannel}
            />
          )}

          {activeRoute === 'settings' && (
            <SettingsView
              settings={settings}
              authProfile={account}
              ytDlpStatus={ytDlpStatus}
              onRefreshYtDlp={refreshYtDlpStatus}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onToggleSponsorCategory={(key) =>
                setSettings((prev) => {
                  const has = prev.sponsorBlockCategories.includes(key);
                  return {
                    ...prev,
                    sponsorBlockCategories: has
                      ? prev.sponsorBlockCategories.filter((c) => c !== key)
                      : [...prev.sponsorBlockCategories, key]
                  };
                })
              }
              onOpenAuth={() => navigateTo('auth')}
              onSignOut={() => {
                setAccount({
                  isSignedIn: false,
                  displayName: '',
                  emailOrHandle: '',
                  avatarUrl: '',
                  lastVerifiedAtMs: 0
                });
                showToast('Signed out of local profile');
              }}
              onExportFullJson={() => buildFullBackupJson(currentSnapshot())}
              onExportNewPipeJson={() => buildNewPipeSubscriptionsJson(subscriptions)}
              onImportRawText={handleImportRawText}
            />
          )}

          {activeRoute === 'auth' && (
            <AuthView
              profile={account}
              onSaveProfile={(profile) => {
                setAccount(profile);
                showToast(`Saved profile "${profile.displayName}"`);
              }}
              onSessionChanged={(summary) => {
                if (currentVideo) {
                  void apiFetchStreamDetails(currentVideo.id, settings.apiInstanceUrl)
                    .then((details) => {
                      setStreamDetails(details);
                    })
                    .catch(() => {});
                }
                if (activePlaylistId) {
                  void loadWatchPlaylist(activePlaylistId, activePlaylistIndexHint);
                }
                if (summary.active) {
                  showToast('YouTube session saved for playback & downloads');
                }
              }}
              onBack={() => navigateTo(previousRoute)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[var(--lt-bg)]/95 backdrop-blur-md border-t border-[var(--lt-outline-var)] flex items-center justify-around px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            activeRoute === item.id ||
            (activeRoute === 'channel' && previousRoute === item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-medium transition-colors ${
                active ? 'text-[var(--lt-on-bg)] font-semibold' : 'text-[var(--lt-on-surface-var)]'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-[var(--lt-primary)]' : ''}`} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Player Overlay (Full Watch Page / Theater / Floating Popup / Mini-Player) */}
      <PlayerOverlay
        video={currentVideo}
        streamDetails={streamDetails}
        sponsorSegments={sponsorSegments}
        isLoading={playerLoading}
        isMinimized={playerMinimized}
        isAudioOnly={playerAudioOnly}
        savedPositionMs={playerSavedPosMs}
        offlineMediaUrl={offlineMediaUrl}
        offlineFormatLabel={offlineFormatLabel}
        ytDlpAvailable={ytDlpAvailable}
        ytDlpVersion={ytDlpVersion}
        ytDlpMode={ytDlpStatus.mode}
        ytDlpBaseUrl={ytDlpStatus.baseUrl}
        apiInstanceUrl={settings.apiInstanceUrl}
        preferredFormat={settings.preferredFormat}
        preferredResolution={settings.defaultResolution}
        autoPlayNext={settings.autoPlayNext}
        backgroundPlayEnabled={settings.backgroundPlayEnabled}
        subscriptions={subscriptions}
        playlists={playlists}
        playlistItemsCountById={playlistItemsCountById}
        activePlaylist={activePlaylist}
        activePlaylistId={activePlaylistId}
        activePlaylistIndexHint={activePlaylistIndexHint}
        activePlaylistLoading={activePlaylistLoading}
        activePlaylistError={activePlaylistError}
        onClearPlaylist={clearActivePlaylist}
        onRetryPlaylist={() => {
          if (activePlaylistId) {
            void loadWatchPlaylist(activePlaylistId, activePlaylistIndexHint);
          }
        }}
        onPlayPlaylistVideo={(v, audioOnly, idx1Based) => {
          if (idx1Based && idx1Based > 0) setActivePlaylistIndexHint(idx1Based);
          void handlePlayVideo(v, Boolean(audioOnly), undefined, true);
        }}
        onMinimize={setPlayerMinimized}
        onClose={() => {
          setActiveOfflineBlob(null, null);
          setCurrentVideo(null);
          setStreamDetails(null);
          setSponsorSegments([]);
          setPlayerMinimized(false);
          clearActivePlaylist();
        }}
        onToggleAudioOnly={setPlayerAudioOnly}
        onPlayVideo={handlePlayVideo}
        onPlayPrevious={handlePlayPrevious}
        onOpenChannel={handleOpenChannel}
        onToggleSubscribe={handleToggleSubscribe}
        onUpdatePosition={handleUpdatePosition}
        onAddToPlaylist={handleAddToPlaylist}
        onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
        onDownloadOffline={handleDownloadOffline}
        onShare={handleShare}
        downloads={downloads}
        onOpenDownloads={() => {
          setLibraryTab('downloads');
          setActiveRoute('library');
          setPlayerMinimized(true);
        }}
        onOpenAuth={() => {
          setPlayerMinimized(true);
          navigateTo('auth');
        }}
        onRetryStream={() => {
          if (currentVideo) {
            void handlePlayVideo(currentVideo, playerAudioOnly, undefined, Boolean(activePlaylistId));
          }
        }}
        onNotify={showToast}
      />

      {/* Quick Open YouTube Link / @Handle Modal */}
      {showUrlModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowUrlModal(false)}
        >
          <form
            onSubmit={handleResolveUrlSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
                Open YouTube Link
              </h2>
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--lt-on-surface-var)]">
              Paste a video URL, Shorts link, channel URL, or <span className="font-mono-num">@handle</span> to open it directly without leaving LiveTube.
            </p>
            <input
              type="text"
              autoFocus
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://youtu.be/... or @channel"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
            {urlError && (
              <p className="text-xs text-[var(--lt-error)]">{urlError}</p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                className="px-4 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-high)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={urlResolving || !urlInput.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90"
              >
                {urlResolving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Open</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* APK Download Modal */}
      <ApkDownloadModal
        open={showApkModal}
        onClose={() => setShowApkModal(false)}
        onCopyToast={showToast}
      />

      {/* First-Time Bangla Welcome Guide Modal */}
      <WelcomeGuideModal
        open={showWelcomeModal}
        onClose={() => {
          try {
            window.localStorage.setItem(WELCOME_GUIDE_STORAGE_KEY, '1');
          } catch {
            // ignore storage errors
          }
          setShowWelcomeModal(false);
        }}
        onFindChannel={() => {
          try {
            window.localStorage.setItem(WELCOME_GUIDE_STORAGE_KEY, '1');
          } catch {
            // ignore storage errors
          }
          setShowWelcomeModal(false);
          navigateTo('search');
        }}
      />

      {/* YouTube-style Floating Back to Top Button */}
      {showScrollTop && !currentVideo && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed bottom-18 md:bottom-6 right-4 sm:right-6 z-30 w-10 h-10 rounded-full bg-[var(--lt-surface-highest)]/95 backdrop-blur-md border border-[var(--lt-outline)] text-[var(--lt-on-bg)] shadow-xl flex items-center justify-center hover:bg-[var(--lt-primary)] hover:text-white hover:border-[var(--lt-primary)] transition-all"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Toast Notification Snackbar */}
      {toast && (
        <div className="fixed bottom-18 md:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-[var(--lt-surface-highest)] border border-[var(--lt-outline)] text-[var(--lt-on-bg)] text-sm font-medium shadow-2xl max-w-[90vw] truncate">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
