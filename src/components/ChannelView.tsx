import React, { useMemo } from 'react';
import { ArrowLeft, RefreshCw, Rss } from 'lucide-react';
import { ChannelInfo, VideoItem } from '../types/models';
import { formatCompactNumber } from '../utils/format';
import { ChannelAvatar, VideoCard, VideoCardSkeleton } from './VideoCard';

interface ChannelViewProps {
  channel: ChannelInfo | null;
  isLoading: boolean;
  errorMessage: string | null;
  isSubscribed: boolean;
  onBack: () => void;
  onToggleSubscribe: () => void;
  onRetry: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

export const ChannelView: React.FC<ChannelViewProps> = ({
  channel,
  isLoading,
  errorMessage,
  isSubscribed,
  onBack,
  onToggleSubscribe,
  onRetry,
  onPlayVideo,
  onPlayAudio,
  onWatchLater,
  onShare
}) => {
  const uniqueVideos = useMemo(() => {
    if (!channel) return [];
    const seen = new Set<string>();
    return channel.videos.filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  }, [channel]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {isLoading ? (
        <div className="space-y-6">
          <div className="h-36 sm:h-48 w-full rounded-2xl lt-skeleton" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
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
          <div className="rounded-2xl overflow-hidden bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] mb-7">
            {channel.bannerUrl && (
              <img
                src={channel.bannerUrl}
                alt={`${channel.name} banner`}
                referrerPolicy="no-referrer"
                className="w-full h-32 sm:h-48 object-cover"
              />
            )}
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-5">
              <ChannelAvatar
                avatarUrl={channel.avatarUrl}
                channelName={channel.name}
                className="w-20 h-20 sm:w-24 sm:h-24 text-2xl"
              />
              <div className="flex-1 min-w-0">
                <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--lt-on-bg)] truncate">
                  {channel.name}
                </h1>
                <div className="mt-1.5 flex items-center flex-wrap gap-2 text-sm text-[var(--lt-on-surface-var)]">
                  {channel.subscriberCount > 0 && (
                    <span className="tabular-nums">
                      {formatCompactNumber(channel.subscriberCount)} subscribers
                    </span>
                  )}
                  {channel.subscriberCount > 0 && <span aria-hidden="true">·</span>}
                  {uniqueVideos.length > 0 && (
                    <span className="tabular-nums">{uniqueVideos.length} videos</span>
                  )}
                  {uniqueVideos.length > 0 && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 text-[var(--lt-tertiary)]">
                    <Rss className="w-3.5 h-3.5" />
                    <span>Local RSS</span>
                  </span>
                </div>
                {channel.description && (
                  <p className="mt-2 text-xs sm:text-sm text-[var(--lt-on-surface-var)] line-clamp-2 max-w-3xl">
                    {channel.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onToggleSubscribe}
                className={`px-6 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isSubscribed
                    ? 'bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] hover:opacity-90'
                    : 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] hover:opacity-90'
                }`}
              >
                {isSubscribed ? 'Subscribed' : 'Subscribe'}
              </button>
            </div>
          </div>

          {uniqueVideos.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--lt-on-surface-var)]">
              No videos returned for this channel yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
              {uniqueVideos.map((video) => (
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
      ) : null}
    </div>
  );
};
