import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Headphones,
  ListVideo,
  MoreVertical,
  Share2,
  User
} from 'lucide-react';
import { SearchResultItem, VideoItem } from '../types/models';
import { formatCompactNumber, formatDuration } from '../utils/format';

export const ChannelAvatar: React.FC<{
  avatarUrl?: string;
  channelName: string;
  className?: string;
}> = ({ avatarUrl, channelName, className = 'w-9 h-9' }) => {
  const [failed, setFailed] = useState(false);
  const initial = (channelName || 'L').trim().charAt(0).toUpperCase() || 'L';

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={channelName}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} rounded-full object-cover bg-[var(--lt-surface-high)] shrink-0`}
      />
    );
  }
  return (
    <div
      aria-label={channelName}
      className={`${className} rounded-full bg-[var(--lt-primary-container)] text-[var(--lt-on-primary-container)] flex items-center justify-center font-semibold text-sm shrink-0 select-none`}
    >
      {initial}
    </div>
  );
};

export const VideoCardSkeleton: React.FC = () => (
  <div className="flex flex-col gap-3">
    <div className="w-full aspect-video rounded-xl lt-skeleton" />
    <div className="flex gap-3 px-1">
      <div className="w-9 h-9 rounded-full lt-skeleton shrink-0" />
      <div className="flex-1 flex flex-col gap-2 pt-0.5">
        <div className="h-3.5 w-[92%] rounded lt-skeleton" />
        <div className="h-3 w-[60%] rounded lt-skeleton" />
      </div>
    </div>
  </div>
);

interface VideoCardProps {
  video: VideoItem;
  progressPercent?: number;
  isSubscribedSource?: boolean;
  onPlay: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (channelId: string, channelName: string, avatarUrl: string) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  progressPercent = 0,
  isSubscribedSource = false,
  onPlay,
  onPlayAudio,
  onOpenChannel,
  onWatchLater,
  onShare
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handle = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen]);

  const badgeText = video.isLive
    ? 'LIVE'
    : video.durationSeconds > 0
    ? formatDuration(video.durationSeconds)
    : '';

  const clampedProgress = Math.max(0, Math.min(100, progressPercent || 0));

  const metaParts: string[] = [];
  if (video.viewsCount >= 0) metaParts.push(`${formatCompactNumber(video.viewsCount)} views`);
  if (video.publishedText) metaParts.push(video.publishedText);

  return (
    <article
      className="group flex flex-col cursor-pointer select-none rounded-2xl p-1 -m-1 transition-colors hover:bg-[var(--lt-surface)]/70"
      onClick={() => onPlay(video)}
    >
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[var(--lt-surface-high)] ring-1 ring-black/5 dark:ring-white/5">
        {!imgFailed ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.035]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#212121] to-[#111111] text-[var(--lt-on-surface-var)] px-4 text-center text-xs">
            {video.title}
          </div>
        )}

        {/* Desktop hover quick-action buttons */}
        <div className="hidden sm:flex flex-col gap-1.5 absolute top-2 right-2 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWatchLater(video);
            }}
            title="Save to Watch Later"
            aria-label="Save to Watch Later"
            className="w-8 h-8 rounded-lg bg-black/80 hover:bg-black text-white backdrop-blur-sm flex items-center justify-center shadow-md transition-colors"
          >
            <Clock className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayAudio(video);
            }}
            title="Play Background Audio"
            aria-label="Play Background Audio"
            className="w-8 h-8 rounded-lg bg-black/80 hover:bg-[var(--lt-primary)] text-white backdrop-blur-sm flex items-center justify-center shadow-md transition-colors"
          >
            <Headphones className="w-4 h-4" />
          </button>
        </div>

        {/* Duration / LIVE badge */}
        {badgeText && (
          <span
            className={`absolute ${clampedProgress > 0 ? 'bottom-2.5' : 'bottom-2'} right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[11px] font-semibold leading-none font-mono-num text-white shadow-sm ${
              video.isLive ? 'bg-[#FF0033]' : 'bg-black/82 backdrop-blur-[2px]'
            }`}
          >
            {video.isLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
            <span>{badgeText}</span>
          </span>
        )}

        {/* YouTube-style red watch progress bar */}
        {clampedProgress > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/25">
            <div
              className="h-full bg-[#FF0033] transition-[width] duration-200"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
        )}
      </div>

      <div className="flex items-start gap-3 pt-3 px-1 pb-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (video.channelId) {
              onOpenChannel(video.channelId, video.channelName, video.channelAvatarUrl || '');
            }
          }}
          className="mt-0.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lt-tertiary)] shrink-0"
          aria-label={`Open channel ${video.channelName}`}
        >
          <ChannelAvatar
            avatarUrl={video.channelAvatarUrl}
            channelName={video.channelName}
            className="w-9 h-9 ring-1 ring-black/5 dark:ring-white/10"
          />
        </button>

        <div className="flex-1 min-w-0">
          <h3 className="text-[14.5px] font-semibold leading-[1.35] text-[var(--lt-on-bg)] line-clamp-2 group-hover:text-[var(--lt-on-bg)]">
            {video.title}
          </h3>
          <div className="mt-1 text-[12.5px] leading-[1.35] text-[var(--lt-on-surface-var)]">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (video.channelId) {
                    onOpenChannel(video.channelId, video.channelName, video.channelAvatarUrl || '');
                  }
                }}
                className="hover:text-[var(--lt-on-bg)] transition-colors text-left truncate max-w-full"
              >
                {video.channelName}
              </button>
              {isSubscribedSource && (
                <span
                  title="Subscribed channel"
                  className="w-1.5 h-1.5 rounded-full bg-[var(--lt-primary)] shrink-0"
                />
              )}
            </div>
            {metaParts.length > 0 && (
              <div className="tabular-nums truncate">{metaParts.join(' · ')}</div>
            )}
          </div>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label={`More actions for ${video.title}`}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-9 z-40 w-52 rounded-xl bg-[var(--lt-surface-highest)] border border-[var(--lt-outline-var)] shadow-xl py-1.5 text-sm text-[var(--lt-on-bg)]"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onPlayAudio(video);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-3 hover:bg-white/10 transition-colors text-left"
              >
                <Headphones className="w-4 h-4 shrink-0" />
                <span>Play Background Audio</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onWatchLater(video);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-3 hover:bg-white/10 transition-colors text-left"
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span>Save to Watch Later</span>
              </button>
              {video.channelId && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenChannel(video.channelId, video.channelName, video.channelAvatarUrl || '');
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-3 hover:bg-white/10 transition-colors text-left"
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>Go to Channel</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onShare(video);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-3 hover:bg-white/10 transition-colors text-left"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Share Link</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

export const CompactVideoRowCard: React.FC<{
  video: VideoItem;
  progressPercent?: number;
  onPlay: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}> = ({ video, progressPercent = 0, onPlay, onPlayAudio, onWatchLater, onShare }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handle = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen]);

  const badgeText = video.isLive
    ? 'LIVE'
    : video.durationSeconds > 0
    ? formatDuration(video.durationSeconds)
    : '';
  const clampedProgress = Math.max(0, Math.min(100, progressPercent || 0));

  const stats: string[] = [];
  if (video.viewsCount >= 0) stats.push(`${formatCompactNumber(video.viewsCount)} views`);
  if (video.publishedText) stats.push(video.publishedText);

  return (
    <div
      onClick={() => onPlay(video)}
      className="group flex items-start gap-2.5 cursor-pointer select-none rounded-xl p-1 -m-1 transition-colors hover:bg-[var(--lt-surface)]/70"
    >
      <div className="relative w-[160px] shrink-0 aspect-video rounded-lg overflow-hidden bg-[var(--lt-surface-high)]">
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
        {badgeText && (
          <span
            className={`absolute ${clampedProgress > 0 ? 'bottom-1.5' : 'bottom-1'} right-1 inline-flex items-center gap-1 px-1 py-0.5 rounded text-[10px] font-semibold font-mono-num text-white leading-none ${
              video.isLive ? 'bg-[#FF0033]' : 'bg-black/82'
            }`}
          >
            {video.isLive && <span className="w-1 h-1 rounded-full bg-white animate-pulse" />}
            <span>{badgeText}</span>
          </span>
        )}
        {clampedProgress > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-[2.5px] bg-white/25">
            <div className="h-full bg-[#FF0033]" style={{ width: `${clampedProgress}%` }} />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 py-0.5">
        <h4 className="text-[13.5px] font-semibold leading-[1.3] text-[var(--lt-on-bg)] line-clamp-2">
          {video.title}
        </h4>
        <div className="mt-1 text-[12px] text-[var(--lt-on-surface-var)] truncate">
          {video.channelName}
        </div>
        {stats.length > 0 && (
          <div className="text-[11.5px] text-[var(--lt-on-surface-var)] tabular-nums truncate">
            {stats.join(' · ')}
          </div>
        )}
      </div>

      <div className="relative shrink-0" ref={menuRef}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((p) => !p);
          }}
          aria-label="More actions"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-8 z-40 w-48 rounded-xl bg-[var(--lt-surface-highest)] border border-[var(--lt-outline-var)] shadow-xl py-1.5 text-xs text-[var(--lt-on-bg)]"
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onPlayAudio(video);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Background Audio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onWatchLater(video);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Save to Watch Later</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onShare(video);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const ChannelResultCard: React.FC<{
  channel: Extract<SearchResultItem, { kind: 'channel' }>;
  isSubscribed: boolean;
  onOpenChannel: () => void;
  onToggleSubscribe: () => void;
}> = ({ channel, isSubscribed, onOpenChannel, onToggleSubscribe }) => (
  <div
    onClick={onOpenChannel}
    className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
  >
    <ChannelAvatar
      avatarUrl={channel.avatarUrl}
      channelName={channel.name}
      className="w-14 h-14 sm:w-16 sm:h-16"
    />
    <div className="flex-1 min-w-0">
      <h3 className="text-base font-semibold text-[var(--lt-on-bg)] truncate">{channel.name}</h3>
      {channel.subscriberText && (
        <div className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">{channel.subscriberText}</div>
      )}
      {channel.description && (
        <p className="text-xs text-[var(--lt-on-surface-var)] line-clamp-2 mt-1">
          {channel.description}
        </p>
      )}
    </div>
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleSubscribe();
      }}
      className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
        isSubscribed
          ? 'bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] hover:opacity-90'
          : 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] hover:opacity-90'
      }`}
    >
      {isSubscribed ? 'Subscribed' : 'Subscribe'}
    </button>
  </div>
);

export const PlaylistResultCard: React.FC<{
  playlist: Extract<SearchResultItem, { kind: 'playlist' }>;
  onClick: () => void;
}> = ({ playlist, onClick }) => (
  <div
    onClick={onClick}
    className="flex items-center gap-4 p-3 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
  >
    <div className="relative w-36 sm:w-44 aspect-video rounded-lg overflow-hidden bg-[var(--lt-surface-high)] shrink-0">
      {playlist.thumbnailUrl && (
        <img
          src={playlist.thumbnailUrl}
          alt={playlist.title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      )}
      <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 bg-black/80 text-white px-1.5 py-0.5 rounded text-[11px] font-mono-num">
        <ListVideo className="w-3.5 h-3.5" />
        <span>{playlist.videoCount}</span>
      </div>
    </div>
    <div className="flex-1 min-w-0">
      <h3 className="text-[15px] font-semibold text-[var(--lt-on-bg)] line-clamp-2">
        {playlist.title}
      </h3>
      <div className="text-xs text-[var(--lt-on-surface-var)] mt-1">
        {playlist.uploaderName || 'Playlist'}
      </div>
    </div>
  </div>
);
