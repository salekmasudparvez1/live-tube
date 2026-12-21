import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, PlaySquare, RefreshCw, Search, Upload } from 'lucide-react';
import {
  HOME_CATEGORIES,
  HomeCategory,
  SubscriptionEntity,
  VideoItem
} from '../types/models';
import { ChannelAvatar, VideoCard, VideoCardSkeleton } from './VideoCard';

interface HomeViewProps {
  selectedCategory: HomeCategory;
  videos: VideoItem[];
  subscriptions?: SubscriptionEntity[];
  subscribedVideos?: VideoItem[];
  personalizedTopics?: string[];
  isLoadingSubscriptions?: boolean;
  watchProgressByVideoId?: Record<string, number>;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  headerHidden: boolean;
  errorMessage: string | null;
  onSelectCategory: (cat: HomeCategory) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onOpenSubscriptions?: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  selectedCategory,
  videos,
  subscriptions = [],
  subscribedVideos = [],
  personalizedTopics = [],
  isLoadingSubscriptions = false,
  watchProgressByVideoId,
  isLoading,
  isLoadingMore,
  hasMore,
  headerHidden,
  errorMessage,
  onSelectCategory,
  onRefresh,
  onLoadMore,
  onOpenSubscriptions,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel,
  onWatchLater,
  onShare
}) => {
  const showSubscribedFirst = selectedCategory === 'ALL' && subscriptions.length > 0;

  const uniqueSubscribedVideos = useMemo(() => {
    if (!showSubscribedFirst) return [];
    const seen = new Set<string>();
    const out: VideoItem[] = [];
    for (const v of subscribedVideos) {
      if (seen.has(v.id)) continue;
      seen.add(v.id);
      out.push(v);
      if (out.length >= 12) break;
    }
    return out;
  }, [showSubscribedFirst, subscribedVideos]);

  const subscribedVideoIds = useMemo(
    () => new Set(uniqueSubscribedVideos.map((v) => v.id)),
    [uniqueSubscribedVideos]
  );

  const uniqueVideos = useMemo(() => {
    const seen = new Set<string>();
    return videos.filter((v) => {
      if (seen.has(v.id) || subscribedVideoIds.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  }, [videos, subscribedVideoIds]);

  // YouTube-style horizontal chip strip scroll arrows
  const chipScrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateChipArrows = useCallback(() => {
    const el = chipScrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  useEffect(() => {
    updateChipArrows();
    window.addEventListener('resize', updateChipArrows);
    return () => window.removeEventListener('resize', updateChipArrows);
  }, [updateChipArrows]);

  const scrollChips = (dir: -1 | 1) => {
    chipScrollerRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  // Convert vertical mouse wheel to horizontal scroll inside chip bar (desktop polish)
  const handleChipWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = chipScrollerRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (el.scrollWidth > el.clientWidth) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  // YouTube-style infinite scroll via IntersectionObserver
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !hasMore || isLoading || isLoadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, onLoadMore, uniqueVideos.length]);

  return (
    <div className="flex flex-col min-h-full">
      {/* Sticky YouTube-style Category Filter Bar with edge fades & scroll arrows */}
      <div
        className={`sticky z-20 bg-[var(--lt-bg)]/95 backdrop-blur-md transition-[top] duration-200 ${
          headerHidden ? 'top-0 md:top-14' : 'top-14'
        }`}
      >
        <div className="relative flex items-center px-4 sm:px-6 py-3">
          {/* Left fade + arrow button */}
          {canScrollLeft && (
            <div className="hidden sm:flex items-center absolute left-4 top-0 bottom-0 pr-6 z-10 bg-gradient-to-r from-[var(--lt-bg)] via-[var(--lt-bg)]/90 to-transparent pointer-events-none">
              <button
                type="button"
                onClick={() => scrollChips(-1)}
                aria-label="Scroll categories left"
                className="pointer-events-auto w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>
          )}

          <div
            ref={chipScrollerRef}
            onScroll={updateChipArrows}
            onWheel={handleChipWheel}
            className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth pr-2"
          >
            {HOME_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                      : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Right fade + arrow button */}
          {canScrollRight && (
            <div className="hidden sm:flex items-center absolute right-14 top-0 bottom-0 pl-6 z-10 bg-gradient-to-l from-[var(--lt-bg)] via-[var(--lt-bg)]/90 to-transparent pointer-events-none">
              <button
                type="button"
                onClick={() => scrollChips(1)}
                aria-label="Scroll categories right"
                className="pointer-events-auto w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            title="Refresh feed"
            aria-label="Refresh feed"
            className="ml-2 w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--lt-surface-high)] text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)] transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {(isLoading || isLoadingMore) && (
          <div className="h-[2px] w-full bg-[var(--lt-surface-high)] overflow-hidden">
            <div className="h-full w-1/3 bg-[var(--lt-primary)] animate-pulse" />
          </div>
        )}
      </div>

      <div className="px-4 sm:px-6 py-5 pb-28">
        {errorMessage && (
          <div className="mb-5 flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[var(--lt-secondary-container)] text-[var(--lt-on-secondary-container)] text-sm">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1 rounded-lg bg-[var(--lt-bg)]/20 font-semibold hover:bg-[var(--lt-bg)]/30 whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Subscribed Channels FIRST on Home ("ALL" tab) */}
        {showSubscribedFirst && (uniqueSubscribedVideos.length > 0 || isLoadingSubscriptions) && (
          <section className="mb-10">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[var(--lt-on-bg)] leading-tight truncate">
                  From your subscriptions
                </h2>
                <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5 truncate">
                  Latest uploads · {subscriptions.length} {subscriptions.length === 1 ? 'channel' : 'channels'}
                </p>
              </div>
              {onOpenSubscriptions && (
                <button
                  type="button"
                  onClick={onOpenSubscriptions}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full hover:bg-[var(--lt-surface-high)] text-xs font-semibold text-[var(--lt-tertiary)] whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>View all</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {uniqueSubscribedVideos.length === 0 && isLoadingSubscriptions ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
                {Array.from({ length: 4 }).map((_, i) => (
                  <VideoCardSkeleton key={`sub_skel_${i}`} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                {uniqueSubscribedVideos.map((video) => (
                  <VideoCard
                    key={`home_sub_${video.id}`}
                    video={video}
                    progressPercent={watchProgressByVideoId?.[video.id] || 0}
                    isSubscribedSource
                    onPlay={onPlayVideo}
                    onPlayAudio={onPlayAudio}
                    onOpenChannel={onOpenChannel}
                    onWatchLater={onWatchLater}
                    onShare={onShare}
                  />
                ))}
              </div>
            )}

            <div className="mt-8 border-t border-[var(--lt-outline-var)]/70" />
          </section>
        )}

        {uniqueVideos.length > 0 && personalizedTopics.length > 0 && selectedCategory === 'ALL' && (
          <div className="mb-4">
            <h2 className="text-lg font-bold text-[var(--lt-on-bg)] leading-tight">
              Recommended for you
            </h2>
            <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5 truncate">
              Based on what you watch · {personalizedTopics.join(', ')}
            </p>
          </div>
        )}

        {uniqueVideos.length === 0 && isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
            {Array.from({ length: 12 }).map((_, i) => (
              <VideoCardSkeleton key={i} />
            ))}
          </div>
        ) : uniqueVideos.length === 0 && uniqueSubscribedVideos.length === 0 && !isLoading ? (
          <div className="py-20 text-center max-w-md mx-auto">
            <h2 className="text-lg font-semibold text-[var(--lt-on-bg)]">
              Couldn't load feed right now
            </h2>
            <p className="text-sm text-[var(--lt-on-surface-var)] mt-1.5">
              Check your internet connection and tap Retry to fetch live videos.
            </p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Feed</span>
            </button>
          </div>
        ) : uniqueVideos.length > 0 ? (
          <>
            {showSubscribedFirst && uniqueSubscribedVideos.length > 0 && (
              <h2 className="text-lg font-bold text-[var(--lt-on-bg)] mb-4">
                Recommended for you
              </h2>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-9">
              {uniqueVideos.map((video) => (
                <VideoCard
                  key={`${selectedCategory}_${video.id}`}
                  video={video}
                  progressPercent={watchProgressByVideoId?.[video.id] || 0}
                  onPlay={onPlayVideo}
                  onPlayAudio={onPlayAudio}
                  onOpenChannel={onOpenChannel}
                  onWatchLater={onWatchLater}
                  onShare={onShare}
                />
              ))}
              {isLoadingMore &&
                Array.from({ length: 4 }).map((_, i) => (
                  <VideoCardSkeleton key={`more_${i}`} />
                ))}
            </div>

            {/* Infinite scroll sentinel + manual fallback */}
            <div ref={sentinelRef} className="mt-8 flex flex-col items-center justify-center gap-3 min-h-[48px]">
              {isLoadingMore ? (
                <div className="inline-flex items-center gap-2 text-xs text-[var(--lt-on-surface-var)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--lt-primary)]" />
                  <span>Loading more videos…</span>
                </div>
              ) : hasMore ? (
                <button
                  type="button"
                  onClick={onLoadMore}
                  className="px-5 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
                >
                  Load more videos
                </button>
              ) : (
                <span className="text-xs text-[var(--lt-on-surface-var)]">
                  You've reached the end of this feed.
                </span>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

interface SubscriptionsViewProps {
  subscriptions: SubscriptionEntity[];
  videos: VideoItem[];
  watchProgressByVideoId?: Record<string, number>;
  selectedChannelId: string | null;
  isLoading: boolean;
  onSelectChannelFilter: (channelId: string | null) => void;
  onRefresh: () => void;
  onOpenSearch: () => void;
  onOpenSettingsBackup: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

export const SubscriptionsView: React.FC<SubscriptionsViewProps> = ({
  subscriptions,
  videos,
  watchProgressByVideoId,
  selectedChannelId,
  isLoading,
  onSelectChannelFilter,
  onRefresh,
  onOpenSearch,
  onOpenSettingsBackup,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel,
  onWatchLater,
  onShare
}) => {
  const filteredVideos = useMemo(() => {
    const base = selectedChannelId
      ? videos.filter((v) => v.channelId === selectedChannelId)
      : videos;
    const seen = new Set<string>();
    return base.filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  }, [videos, selectedChannelId]);

  if (subscriptions.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 pb-28">
        <div className="rounded-3xl overflow-hidden bg-[var(--lt-surface)] border border-[var(--lt-outline-var)]">
          <div className="h-44 sm:h-52 w-full bg-[var(--lt-surface-high)] overflow-hidden">
            <img
              src="/assets/img_empty_feed.jpg"
              alt="No subscriptions yet"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 sm:p-8">
            <h2 className="text-2xl font-display font-bold text-[var(--lt-on-bg)]">
              Your Private Feed, Zero Login
            </h2>
            <p className="text-sm text-[var(--lt-on-surface-var)] mt-2 leading-relaxed">
              Subscribe to YouTube channels locally via RSS feeds or import an existing NewPipe/BravePipe JSON backup or YouTube Takeout CSV.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={onOpenSearch}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <Search className="w-4 h-4" />
                <span>Find Channels</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettingsBackup}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-[var(--lt-outline)] text-[var(--lt-on-bg)] text-sm font-semibold hover:bg-[var(--lt-surface-high)] transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Import JSON Backup</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 py-5 pb-28">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-display font-bold text-[var(--lt-on-bg)]">Subscriptions</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-surface-high)] text-sm font-medium text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Circular channel avatars filter strip */}
      <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-4 mb-2 border-b border-[var(--lt-outline-var)]">
        <button
          type="button"
          onClick={() => onSelectChannelFilter(null)}
          className="flex flex-col items-center w-16 shrink-0 group"
        >
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${
              selectedChannelId === null
                ? 'bg-[var(--lt-primary)] text-white ring-2 ring-[var(--lt-primary)] ring-offset-2 ring-offset-[var(--lt-bg)]'
                : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] group-hover:bg-[var(--lt-surface-highest)]'
            }`}
          >
            All
          </div>
          <span className="mt-1.5 text-[11px] text-[var(--lt-on-surface-var)] truncate w-full text-center">
            All
          </span>
        </button>

        {subscriptions.map((sub) => {
          const active = selectedChannelId === sub.channelId;
          return (
            <button
              key={sub.channelId}
              type="button"
              onClick={() => onSelectChannelFilter(active ? null : sub.channelId)}
              className="flex flex-col items-center w-16 shrink-0"
            >
              <div
                className={`p-0.5 rounded-full transition-colors ${
                  active ? 'bg-[var(--lt-primary)]' : 'bg-transparent'
                }`}
              >
                <ChannelAvatar
                  avatarUrl={sub.avatarUrl}
                  channelName={sub.name}
                  className="w-12 h-12"
                />
              </div>
              <span
                className={`mt-1.5 text-[11px] truncate w-full text-center ${
                  active ? 'text-[var(--lt-primary)] font-semibold' : 'text-[var(--lt-on-surface-var)]'
                }`}
              >
                {sub.name}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading && filteredVideos.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7 pt-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <VideoCardSkeleton key={i} />
          ))}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="py-16 text-center text-sm text-[var(--lt-on-surface-var)]">
          No recent RSS videos found for this filter. Try refreshing or opening the channel directly.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 pt-4">
          {filteredVideos.map((video) => (
            <VideoCard
              key={`sub_${video.id}`}
              video={video}
              progressPercent={watchProgressByVideoId?.[video.id] || 0}
              isSubscribedSource
              onPlay={onPlayVideo}
              onPlayAudio={onPlayAudio}
              onOpenChannel={onOpenChannel}
              onWatchLater={onWatchLater}
              onShare={onShare}
            />
          ))}
        </div>
      )}
    </div>
  );
};
