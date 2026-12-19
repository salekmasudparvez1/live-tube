import React, { useMemo } from 'react';
import { RefreshCw, Search, Upload } from 'lucide-react';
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
  isLoading: boolean;
  errorMessage: string | null;
  onSelectCategory: (cat: HomeCategory) => void;
  onRefresh: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  selectedCategory,
  videos,
  isLoading,
  errorMessage,
  onSelectCategory,
  onRefresh,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel,
  onWatchLater,
  onShare
}) => {
  const uniqueVideos = useMemo(() => {
    const seen = new Set<string>();
    return videos.filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  }, [videos]);

  return (
    <div className="flex flex-col min-h-full">
      {/* Sticky YouTube-style Category Filter Bar */}
      <div className="sticky top-14 z-20 bg-[var(--lt-bg)]/95 backdrop-blur-md border-b border-[var(--lt-outline-var)]/60">
        <div className="flex items-center gap-2 px-4 sm:px-6 py-2.5 overflow-x-auto no-scrollbar">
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
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            title="Refresh feed"
            aria-label="Refresh feed"
            className="ml-auto w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--lt-surface-high)] text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)] transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {isLoading && (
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

        {uniqueVideos.length === 0 && isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
            {Array.from({ length: 12 }).map((_, i) => (
              <VideoCardSkeleton key={i} />
            ))}
          </div>
        ) : uniqueVideos.length === 0 && !isLoading ? (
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
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
            {uniqueVideos.map((video) => (
              <VideoCard
                key={`${selectedCategory}_${video.id}`}
                video={video}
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
    </div>
  );
};

interface SubscriptionsViewProps {
  subscriptions: SubscriptionEntity[];
  videos: VideoItem[];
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
