import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Check,
  Copy,
  ExternalLink,
  Headphones,
  ListVideo,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Share2,
  Shuffle,
  X
} from 'lucide-react';
import {
  ChannelInfo,
  ChannelPlaylistSummary,
  ChannelTab,
  PlaylistDetail,
  VideoItem
} from '../types/models';
import { apiFetchChannel, apiFetchPlaylist } from '../services/storage';
import { formatCompactNumber, formatDuration } from '../utils/format';
import { ChannelAvatar, VideoCard, VideoCardSkeleton } from './VideoCard';

interface ChannelViewProps {
  channel: ChannelInfo | null;
  isLoading: boolean;
  errorMessage: string | null;
  isSubscribed: boolean;
  apiInstanceUrl: string;
  onBack: () => void;
  onToggleSubscribe: () => void;
  onRetry: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
  onToast?: (msg: string) => void;
}

type VideoSortMode = 'latest' | 'popular' | 'oldest';

const CHANNEL_TABS: Array<{ id: ChannelTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'videos', label: 'Videos' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'live', label: 'Live' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'about', label: 'About' }
];

const PlaylistStackCard: React.FC<{
  playlist: ChannelPlaylistSummary;
  onOpen: (playlist: ChannelPlaylistSummary) => void;
}> = ({ playlist, onOpen }) => (
  <button
    type="button"
    onClick={() => onOpen(playlist)}
    className="group text-left w-full focus:outline-none"
  >
    <div className="relative pt-2">
      {/* Stacked playlist deck edges matching real YouTube */}
      <div className="mx-3 h-1.5 rounded-t-md bg-[var(--lt-surface-highest)]/70 border-x border-t border-[var(--lt-outline-var)]" />
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[var(--lt-surface-high)]">
        {playlist.thumbnailUrl ? (
          <img
            src={playlist.thumbnailUrl}
            alt={playlist.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[var(--lt-on-surface-var)]">
            <ListVideo className="w-8 h-8" />
          </div>
        )}
        <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-xs text-[11px] font-semibold text-white font-mono-num">
          <ListVideo className="w-3.5 h-3.5" />
          <span>{playlist.videoCountText || (playlist.videoCount > 0 ? `${playlist.videoCount} videos` : 'Playlist')}</span>
        </div>
        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-xs font-semibold">
          <Play className="w-4 h-4 fill-white" />
          <span>VIEW PLAYLIST</span>
        </div>
      </div>
    </div>
    <div className="mt-2.5 pr-2">
      <h3 className="text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2 leading-snug group-hover:text-[var(--lt-primary)] transition-colors">
        {playlist.title}
      </h3>
      <div className="mt-1 text-xs text-[var(--lt-on-surface-var)]">
        {playlist.updatedText ? `${playlist.updatedText} · ` : ''}View full playlist
      </div>
    </div>
  </button>
);

export const ChannelView: React.FC<ChannelViewProps> = ({
  channel,
  isLoading,
  errorMessage,
  isSubscribed,
  apiInstanceUrl,
  onBack,
  onToggleSubscribe,
  onRetry,
  onPlayVideo,
  onPlayAudio,
  onWatchLater,
  onShare,
  onToast
}) => {
  const [activeTab, setActiveTab] = useState<ChannelTab>('home');
  const [videoSort, setVideoSort] = useState<VideoSortMode>('latest');
  const [searchOpen, setSearchOpen] = useState(false);
  const [channelQuery, setChannelQuery] = useState('');

  // Per-channel cached tabs
  const [shorts, setShorts] = useState<VideoItem[]>([]);
  const [liveVideos, setLiveVideos] = useState<VideoItem[]>([]);
  const [playlists, setPlaylists] = useState<ChannelPlaylistSummary[]>([]);
  const [tabLoading, setTabLoading] = useState<Partial<Record<'shorts' | 'live' | 'playlists', boolean>>>({});
  const fetchedTabsRef = useRef<Set<string>>(new Set());

  // Inline Playlist Viewer state
  const [selectedPlaylist, setSelectedPlaylist] = useState<ChannelPlaylistSummary | null>(null);
  const [playlistDetail, setPlaylistDetail] = useState<PlaylistDetail | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const channelId = channel?.id || '';

  // Reset tab & prefetch Shorts + Playlists in background when switching channels
  useEffect(() => {
    setActiveTab('home');
    setVideoSort('latest');
    setSearchOpen(false);
    setChannelQuery('');
    setSelectedPlaylist(null);
    setPlaylistDetail(null);
    setPlaylistError(null);
    setShorts(channel?.shorts || []);
    setLiveVideos(channel?.liveVideos || []);
    setPlaylists(channel?.playlists || []);
    fetchedTabsRef.current = new Set();

    if (!channelId) return;

    // Quietly fetch Playlists & Shorts in parallel so the Home tab looks rich immediately like YouTube
    const prefetch = async (tab: 'playlists' | 'shorts' | 'live') => {
      const key = `${channelId}:${tab}`;
      if (fetchedTabsRef.current.has(key)) return;
      fetchedTabsRef.current.add(key);
      setTabLoading((prev) => ({ ...prev, [tab]: true }));
      try {
        const res = await apiFetchChannel(
          channelId,
          channel?.name || '',
          channel?.avatarUrl || '',
          apiInstanceUrl,
          tab
        );
        if (tab === 'shorts') setShorts(res.shorts || []);
        if (tab === 'live') setLiveVideos(res.liveVideos || []);
        if (tab === 'playlists') setPlaylists(res.playlists || []);
      } catch {
        // leave empty gracefully
      } finally {
        setTabLoading((prev) => ({ ...prev, [tab]: false }));
      }
    };

    prefetch('playlists');
    prefetch('shorts');
  }, [channelId, apiInstanceUrl]);

  // Lazy-fetch Live tab when opened
  useEffect(() => {
    if (!channelId || activeTab !== 'live') return;
    const key = `${channelId}:live`;
    if (fetchedTabsRef.current.has(key)) return;
    fetchedTabsRef.current.add(key);
    setTabLoading((prev) => ({ ...prev, live: true }));
    apiFetchChannel(channelId, channel?.name || '', channel?.avatarUrl || '', apiInstanceUrl, 'live')
      .then((res) => setLiveVideos(res.liveVideos || []))
      .catch(() => {})
      .finally(() => setTabLoading((prev) => ({ ...prev, live: false })));
  }, [channelId, activeTab, apiInstanceUrl, channel?.name, channel?.avatarUrl]);

  const openPlaylist = async (pl: ChannelPlaylistSummary) => {
    setSelectedPlaylist(pl);
    setPlaylistDetail(null);
    setPlaylistError(null);
    setPlaylistLoading(true);
    try {
      const detail = await apiFetchPlaylist(pl.id, apiInstanceUrl);
      setPlaylistDetail(detail);
    } catch (e: any) {
      setPlaylistError(e?.message || 'Unable to load videos in this playlist.');
    } finally {
      setPlaylistLoading(false);
    }
  };

  const uniqueVideos = useMemo(() => {
    if (!channel) return [];
    const shortIds = new Set(shorts.map((s) => s.id));
    const seen = new Set<string>();
    return channel.videos.filter((v) => {
      if (v.isShort || shortIds.has(v.id)) return false;
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  }, [channel, shorts]);

  const sortedFilteredVideos = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    let list = q
      ? uniqueVideos.filter(
          (v) =>
            v.title.toLowerCase().includes(q) ||
            (v.description || '').toLowerCase().includes(q)
        )
      : [...uniqueVideos];

    if (videoSort === 'popular') {
      list.sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    } else if (videoSort === 'oldest') {
      list = list.slice().reverse();
    }
    return list;
  }, [uniqueVideos, channelQuery, videoSort]);

  const filteredShorts = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    return q ? shorts.filter((s) => s.title.toLowerCase().includes(q)) : shorts;
  }, [shorts, channelQuery]);

  const filteredPlaylists = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    return q ? playlists.filter((p) => p.title.toLowerCase().includes(q)) : playlists;
  }, [playlists, channelQuery]);

  const copyValue = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast?.(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast?.(value);
    }
  };

  const channelHandle = channel?.handle || '';
  const subscriberLabel =
    channel?.subscriberCountText ||
    (channel && channel.subscriberCount > 0 ? `${formatCompactNumber(channel.subscriberCount)} subscribers` : '');
  const videoCountLabel =
    channel?.videoCountText ||
    (uniqueVideos.length > 0 ? `${uniqueVideos.length} videos` : '');
  const featuredVideo = uniqueVideos[0] || null;
  const channelUrl = channelId ? `https://www.youtube.com/channel/${channelId}` : '';
  const rssUrl = channelId ? `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}` : '';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 pb-28">
      {/* Slim Back Bar */}
      <button
        type="button"
        onClick={() => {
          if (selectedPlaylist) {
            setSelectedPlaylist(null);
            setPlaylistDetail(null);
            setPlaylistError(null);
          } else {
            onBack();
          }
        }}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors mb-3"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{selectedPlaylist ? 'Back to playlists' : 'Back'}</span>
      </button>

      {isLoading ? (
        <div className="space-y-6">
          <div className="h-32 sm:h-48 lg:h-56 w-full rounded-2xl lt-skeleton" />
          <div className="flex items-center gap-5">
            <div className="w-20 h-20 sm:w-32 sm:h-32 rounded-full lt-skeleton shrink-0" />
            <div className="space-y-3 flex-1">
              <div className="h-7 w-56 rounded-lg lt-skeleton" />
              <div className="h-4 w-72 max-w-full rounded lt-skeleton" />
              <div className="h-9 w-32 rounded-full lt-skeleton" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7 pt-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <VideoCardSkeleton key={i} />
            ))}
          </div>
        </div>
      ) : errorMessage && !channel ? (
        <div className="py-20 text-center">
          <p className="text-sm text-[var(--lt-error)] mb-4">{errorMessage}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      ) : channel ? (
        <div>
          {/* YouTube Channel Banner */}
          <div className="w-full h-28 sm:h-44 lg:h-52 rounded-2xl overflow-hidden bg-gradient-to-r from-[#231015] via-[#1c1c1c] to-[#111e2b] mb-5">
            {channel.bannerUrl ? (
              <img
                src={channel.bannerUrl}
                alt={`${channel.name} banner`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center opacity-20">
                <span className="font-display font-bold text-3xl sm:text-5xl tracking-tight text-white">
                  {channel.name}
                </span>
              </div>
            )}
          </div>

          {/* Cardless YouTube Channel Profile Header */}
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-6 px-1">
            <ChannelAvatar
              avatarUrl={channel.avatarUrl}
              channelName={channel.name}
              className="w-20 h-20 sm:w-32 sm:h-32 text-3xl ring-2 ring-[var(--lt-outline-var)] shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--lt-on-bg)] tracking-tight">
                  {channel.name}
                </h1>
                {channel.verified && (
                  <BadgeCheck className="w-5 h-5 text-[var(--lt-on-surface-var)] shrink-0" aria-label="Verified channel" />
                )}
              </div>

              <div className="mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[13.5px] text-[var(--lt-on-surface-var)]">
                {channelHandle && <span className="font-medium text-[var(--lt-on-bg)]">{channelHandle}</span>}
                {channelHandle && subscriberLabel && <span aria-hidden="true">·</span>}
                {subscriberLabel && <span className="tabular-nums">{subscriberLabel}</span>}
                {(channelHandle || subscriberLabel) && videoCountLabel && <span aria-hidden="true">·</span>}
                {videoCountLabel && <span className="tabular-nums">{videoCountLabel}</span>}
              </div>

              {channel.description && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlaylist(null);
                    setActiveTab('about');
                  }}
                  className="mt-2 text-left text-[13px] text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] line-clamp-2 max-w-2xl transition-colors"
                >
                  {channel.description}{' '}
                  <span className="font-semibold text-[var(--lt-on-bg)]">…more</span>
                </button>
              )}

              <div className="mt-3.5 flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onToggleSubscribe}
                  className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isSubscribed
                      ? 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                      : 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] hover:opacity-90'
                  }`}
                >
                  {isSubscribed && <Bell className="w-4 h-4" />}
                  <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyValue('share', channelUrl, 'channel link')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm font-medium text-[var(--lt-on-bg)] transition-colors"
                >
                  {copiedKey === 'share' ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                  <span>Share</span>
                </button>
                <a
                  href={channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm font-medium text-[var(--lt-on-bg)] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>YouTube</span>
                </a>
              </div>
            </div>
          </div>

          {/* Sticky YouTube Underline Tab Strip + In-Channel Search */}
          <div className="sticky top-14 z-20 mt-5 -mx-3 sm:-mx-6 px-3 sm:px-6 bg-[var(--lt-bg)]/95 backdrop-blur-md border-b border-[var(--lt-outline-var)]">
            <div className="flex items-center justify-between gap-2">
              <nav aria-label="Channel tabs" className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {CHANNEL_TABS.map((t) => {
                  const active = activeTab === t.id && !selectedPlaylist;
                  const count =
                    t.id === 'playlists' && playlists.length > 0
                      ? playlists.length
                      : t.id === 'shorts' && shorts.length > 0
                      ? shorts.length
                      : t.id === 'live' && liveVideos.length > 0
                      ? liveVideos.length
                      : null;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedPlaylist(null);
                        setActiveTab(t.id);
                      }}
                      className={`relative px-3.5 sm:px-4 py-3 text-[14.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'text-[var(--lt-on-bg)]'
                          : 'text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]'
                      }`}
                    >
                      <span>{t.label}</span>
                      {count !== null && (
                        <span className="ml-1.5 text-[11px] font-mono-num opacity-70">{count}</span>
                      )}
                      {active && (
                        <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[var(--lt-on-bg)]" />
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Inline YouTube channel search toggle */}
              <div className="flex items-center shrink-0">
                {searchOpen ? (
                  <div className="flex items-center gap-1.5 border-b-2 border-[var(--lt-on-bg)] pb-1">
                    <Search className="w-4 h-4 text-[var(--lt-on-surface-var)] shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={channelQuery}
                      onChange={(e) => {
                        setChannelQuery(e.target.value);
                        if (activeTab === 'home' || activeTab === 'about') {
                          setActiveTab('videos');
                        }
                      }}
                      placeholder="Search channel"
                      className="w-28 sm:w-44 bg-transparent text-sm text-[var(--lt-on-bg)] placeholder:text-[var(--lt-on-surface-var)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setChannelQuery('');
                        setSearchOpen(false);
                      }}
                      aria-label="Close channel search"
                      className="p-0.5 text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label="Search within channel"
                    title="Search channel videos & playlists"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* INLINE PLAYLIST DETAIL VIEW (when user clicks any real playlist) */}
          {selectedPlaylist ? (
            <div className="mt-6 flex flex-col lg:flex-row gap-6">
              {/* Left YouTube-style Playlist Summary Card */}
              <div className="lg:w-[340px] shrink-0">
                <div className="lg:sticky lg:top-32 rounded-2xl overflow-hidden bg-gradient-to-b from-[var(--lt-surface-highest)] to-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-5 space-y-4">
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                    <img
                      src={playlistDetail?.thumbnailUrl || selectedPlaylist.thumbnailUrl}
                      alt={selectedPlaylist.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <h2 className="text-xl font-display font-bold text-[var(--lt-on-bg)] leading-snug">
                      {playlistDetail?.title || selectedPlaylist.title}
                    </h2>
                    <div className="mt-1.5 text-xs text-[var(--lt-on-surface-var)] space-y-0.5">
                      <div className="font-semibold text-[var(--lt-on-bg)]">
                        {playlistDetail?.channelName || channel.name}
                      </div>
                      <div className="tabular-nums">
                        {playlistDetail?.videos.length || selectedPlaylist.videoCount || 0} videos
                        {playlistDetail?.viewsText ? ` · ${playlistDetail.viewsText}` : ''}
                      </div>
                    </div>
                  </div>
                  {playlistDetail?.description && (
                    <p className="text-xs text-[var(--lt-on-surface-var)] line-clamp-4 leading-relaxed">
                      {playlistDetail.description}
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!playlistDetail?.videos.length}
                      onClick={() => {
                        if (playlistDetail?.videos[0]) onPlayVideo(playlistDetail.videos[0]);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-sm font-semibold hover:opacity-90 disabled:opacity-40"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play all</span>
                    </button>
                    <button
                      type="button"
                      disabled={!playlistDetail?.videos.length}
                      onClick={() => {
                        const list = playlistDetail?.videos || [];
                        if (list.length > 0) {
                          const idx = Math.floor(Math.random() * list.length);
                          onPlayVideo(list[idx]);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] text-sm font-semibold disabled:opacity-40"
                    >
                      <Shuffle className="w-4 h-4" />
                      <span>Shuffle</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Numbered Playlist Video Rows */}
              <div className="flex-1 min-w-0">
                {playlistLoading ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--lt-on-surface-var)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading playlist videos…</span>
                  </div>
                ) : playlistError ? (
                  <div className="py-16 text-center space-y-3">
                    <p className="text-sm text-[var(--lt-error)]">{playlistError}</p>
                    <button
                      type="button"
                      onClick={() => openPlaylist(selectedPlaylist)}
                      className="px-4 py-2 rounded-full bg-[var(--lt-primary)] text-white text-xs font-semibold"
                    >
                      Retry
                    </button>
                  </div>
                ) : !playlistDetail || playlistDetail.videos.length === 0 ? (
                  <div className="py-16 text-center text-sm text-[var(--lt-on-surface-var)]">
                    No playable videos returned for this playlist.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {playlistDetail.videos.map((v, i) => (
                      <div
                        key={`${v.id}_${i}`}
                        onClick={() => onPlayVideo(v)}
                        className="group flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
                      >
                        <span className="w-6 text-center text-xs font-mono-num text-[var(--lt-on-surface-var)] shrink-0">
                          {i + 1}
                        </span>
                        <div className="relative w-32 sm:w-40 aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                          <img
                            src={v.thumbnailUrl}
                            alt={v.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                          />
                          {v.durationSeconds > 0 && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono-num text-white">
                              {formatDuration(v.durationSeconds)}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2 leading-snug">
                            {v.title}
                          </h3>
                          <div className="mt-1 text-xs text-[var(--lt-on-surface-var)] truncate">
                            {v.channelName}
                            {v.viewsCount > 0 ? ` · ${formatCompactNumber(v.viewsCount)} views` : ''}
                            {v.publishedText ? ` · ${v.publishedText}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayAudio(v);
                          }}
                          title="Play audio only"
                          aria-label="Play audio only"
                          className="hidden sm:flex p-2 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-white/10 shrink-0"
                        >
                          <Headphones className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-6">
              {/* HOME TAB — Real YouTube Channel Showcase */}
              {activeTab === 'home' && (
                <div className="space-y-9">
                  {/* Featured Latest Upload Hero */}
                  {featuredVideo && (
                    <section className="flex flex-col md:flex-row gap-5 pb-7 border-b border-[var(--lt-outline-var)]">
                      <button
                        type="button"
                        onClick={() => onPlayVideo(featuredVideo)}
                        className="relative md:w-[420px] shrink-0 aspect-video rounded-2xl overflow-hidden bg-black group focus:outline-none"
                      >
                        <img
                          src={featuredVideo.thumbnailUrl}
                          alt={featuredVideo.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                        {featuredVideo.durationSeconds > 0 && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono-num text-white">
                            {formatDuration(featuredVideo.durationSeconds)}
                          </span>
                        )}
                      </button>
                      <div className="flex-1 min-w-0 flex flex-col justify-center">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lt-primary)] mb-1">
                          Latest Video
                        </span>
                        <h2
                          onClick={() => onPlayVideo(featuredVideo)}
                          className="text-lg sm:text-xl font-display font-bold text-[var(--lt-on-bg)] hover:text-[var(--lt-primary)] cursor-pointer leading-snug line-clamp-2"
                        >
                          {featuredVideo.title}
                        </h2>
                        <div className="mt-1.5 text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                          {featuredVideo.viewsCount >= 0 ? `${formatCompactNumber(featuredVideo.viewsCount)} views` : ''}
                          {featuredVideo.viewsCount >= 0 && featuredVideo.publishedText ? ' · ' : ''}
                          {featuredVideo.publishedText}
                        </div>
                        {featuredVideo.description && (
                          <p className="mt-2.5 text-xs sm:text-sm text-[var(--lt-on-surface-var)] line-clamp-3 max-w-xl">
                            {featuredVideo.description}
                          </p>
                        )}
                        <div className="mt-4 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onPlayVideo(featuredVideo)}
                            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-sm font-semibold hover:opacity-90"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            <span>Watch now</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlayAudio(featuredVideo)}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] text-sm font-semibold"
                          >
                            <Headphones className="w-4 h-4" />
                            <span>Audio</span>
                          </button>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Videos Shelf */}
                  {uniqueVideos.length > 0 && (
                    <section>
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">Videos</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('videos')}
                          className="text-xs font-semibold text-[var(--lt-tertiary)] hover:underline"
                        >
                          View all →
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
                        {uniqueVideos.slice(0, 8).map((video) => (
                          <VideoCard
                            key={video.id}
                            video={video}
                            onPlay={onPlayVideo}
                            onPlayAudio={onPlayAudio}
                            onOpenChannel={() => {}}
                            onWatchLater={onWatchLater}
                            onShare={onShare}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Shorts Shelf */}
                  {shorts.length > 0 && (
                    <section className="pt-4 border-t border-[var(--lt-outline-var)]">
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">Shorts</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('shorts')}
                          className="text-xs font-semibold text-[var(--lt-tertiary)] hover:underline"
                        >
                          View all →
                        </button>
                      </div>
                      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                        {shorts.slice(0, 10).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onPlayVideo(s)}
                            className="w-36 sm:w-44 shrink-0 text-left group focus:outline-none"
                          >
                            <div className="relative aspect-[9/16] rounded-xl overflow-hidden bg-[var(--lt-surface-high)]">
                              <img
                                src={s.thumbnailUrl}
                                alt={s.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
                              />
                              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 to-transparent p-2.5 flex flex-col justify-end">
                                <span className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                                  {s.title}
                                </span>
                                {s.publishedText && (
                                  <span className="text-[10.5px] text-white/75 mt-0.5 truncate">
                                    {s.publishedText}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Playlists Shelf */}
                  {playlists.length > 0 && (
                    <section className="pt-4 border-t border-[var(--lt-outline-var)]">
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">Created Playlists</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('playlists')}
                          className="text-xs font-semibold text-[var(--lt-tertiary)] hover:underline"
                        >
                          View all →
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
                        {playlists.slice(0, 4).map((pl) => (
                          <PlaylistStackCard key={pl.id} playlist={pl} onOpen={openPlaylist} />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* VIDEOS TAB */}
              {activeTab === 'videos' && (
                <div>
                  <div className="flex items-center gap-2 mb-5">
                    {([
                      { id: 'latest', label: 'Latest' },
                      { id: 'popular', label: 'Popular' },
                      { id: 'oldest', label: 'Oldest' }
                    ] as Array<{ id: VideoSortMode; label: string }>).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVideoSort(opt.id)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          videoSort === opt.id
                            ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                            : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {sortedFilteredVideos.length === 0 ? (
                    <div className="py-16 text-center text-sm text-[var(--lt-on-surface-var)]">
                      {channelQuery ? `No videos matching "${channelQuery}".` : 'No videos returned for this channel.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {sortedFilteredVideos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          onPlay={onPlayVideo}
                          onPlayAudio={onPlayAudio}
                          onOpenChannel={() => {}}
                          onWatchLater={onWatchLater}
                          onShare={onShare}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* SHORTS TAB */}
              {activeTab === 'shorts' && (
                tabLoading.shorts ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--lt-on-surface-var)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading Shorts…</span>
                  </div>
                ) : filteredShorts.length === 0 ? (
                  <div className="py-16 text-center text-sm text-[var(--lt-on-surface-var)]">
                    No Shorts available for this channel.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
                    {filteredShorts.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onPlayVideo(s)}
                        className="text-left group focus:outline-none"
                      >
                        <div className="relative aspect-[9/16] rounded-xl overflow-hidden bg-[var(--lt-surface-high)]">
                          <img
                            src={s.thumbnailUrl}
                            alt={s.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
                          />
                        </div>
                        <h3 className="mt-2 text-xs font-semibold text-[var(--lt-on-bg)] line-clamp-2 leading-snug">
                          {s.title}
                        </h3>
                        {s.publishedText && (
                          <div className="text-[11px] text-[var(--lt-on-surface-var)] mt-0.5 truncate">
                            {s.publishedText}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )
              )}

              {/* LIVE TAB */}
              {activeTab === 'live' && (
                tabLoading.live ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--lt-on-surface-var)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading Live streams…</span>
                  </div>
                ) : liveVideos.length === 0 ? (
                  <div className="py-16 text-center space-y-2">
                    <Radio className="w-9 h-9 mx-auto text-[var(--lt-on-surface-var)]/60" />
                    <p className="text-sm text-[var(--lt-on-surface-var)]">
                      No active or archived live streams found for this channel.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                    {liveVideos.map((video) => (
                      <VideoCard
                        key={video.id}
                        video={video}
                        onPlay={onPlayVideo}
                        onPlayAudio={onPlayAudio}
                        onOpenChannel={() => {}}
                        onWatchLater={onWatchLater}
                        onShare={onShare}
                      />
                    ))}
                  </div>
                )
              )}

              {/* PLAYLISTS TAB */}
              {activeTab === 'playlists' && (
                tabLoading.playlists ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--lt-on-surface-var)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading Playlists…</span>
                  </div>
                ) : filteredPlaylists.length === 0 ? (
                  <div className="py-16 text-center space-y-2">
                    <ListVideo className="w-9 h-9 mx-auto text-[var(--lt-on-surface-var)]/60" />
                    <p className="text-sm text-[var(--lt-on-surface-var)]">
                      No public playlists found for this channel.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                    {filteredPlaylists.map((pl) => (
                      <PlaylistStackCard key={pl.id} playlist={pl} onOpen={openPlaylist} />
                    ))}
                  </div>
                )
              )}

              {/* ABOUT TAB */}
              {activeTab === 'about' && (
                <div className="max-w-3xl grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="md:col-span-2 space-y-4">
                    <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">Description</h2>
                    <p className="text-sm text-[var(--lt-on-surface-var)] whitespace-pre-wrap leading-relaxed">
                      {channel.description || 'No description provided for this channel.'}
                    </p>
                    <div className="pt-4 border-t border-[var(--lt-outline-var)] space-y-2">
                      <div className="text-sm font-semibold text-[var(--lt-on-bg)]">Channel Details</div>
                      <button
                        type="button"
                        onClick={() => copyValue('id', channel.id, 'channel ID')}
                        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] text-xs transition-colors"
                      >
                        <span className="text-[var(--lt-on-surface-var)]">Channel ID</span>
                        <span className="inline-flex items-center gap-1.5 font-mono-num text-[var(--lt-on-bg)] truncate">
                          {channel.id}
                          {copiedKey === 'id' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyValue('rss', rssUrl, 'RSS feed URL')}
                        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] text-xs transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5 text-[var(--lt-tertiary)] font-semibold">
                          <Rss className="w-3.5 h-3.5" />
                          Local RSS Feed URL
                        </span>
                        {copiedKey === 'rss' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[var(--lt-on-surface-var)]" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">Stats</h2>
                    <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] divide-y divide-[var(--lt-outline-var)] text-sm">
                      {channelHandle && (
                        <div className="px-4 py-3 flex justify-between gap-2">
                          <span className="text-[var(--lt-on-surface-var)]">Handle</span>
                          <span className="font-medium text-[var(--lt-on-bg)] truncate">{channelHandle}</span>
                        </div>
                      )}
                      {subscriberLabel && (
                        <div className="px-4 py-3">
                          <span className="text-[var(--lt-on-bg)] font-medium tabular-nums">{subscriberLabel}</span>
                        </div>
                      )}
                      {videoCountLabel && (
                        <div className="px-4 py-3">
                          <span className="text-[var(--lt-on-bg)] font-medium tabular-nums">{videoCountLabel}</span>
                        </div>
                      )}
                      <div className="px-4 py-3">
                        <a
                          href={channelUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[var(--lt-tertiary)] font-semibold hover:underline"
                        >
                          <span>View on YouTube</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
