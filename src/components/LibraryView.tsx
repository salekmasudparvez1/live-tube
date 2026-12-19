import React, { useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Download,
  ExternalLink,
  Headphones,
  ListVideo,
  Play,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import {
  DownloadEntity,
  PlaylistEntity,
  PlaylistItemEntity,
  SubscriptionEntity,
  VideoItem,
  WatchHistoryEntity
} from '../types/models';
import { formatBytes, formatDuration } from '../utils/format';
import { ChannelAvatar } from './VideoCard';

interface LibraryViewProps {
  subscriptions: SubscriptionEntity[];
  playlists: PlaylistEntity[];
  playlistItems: PlaylistItemEntity[];
  watchHistory: WatchHistoryEntity[];
  downloads: DownloadEntity[];
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: number) => void;
  onRemovePlaylistItem: (playlistId: number, videoId: string) => void;
  onUnsubscribe: (channelId: string) => void;
  onRemoveHistoryItem: (videoId: string) => void;
  onClearHistory: () => void;
  onDeleteDownload: (id: string) => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
}

type LibTab = 'channels' | 'playlists' | 'history' | 'downloads';

export const LibraryView: React.FC<LibraryViewProps> = ({
  subscriptions,
  playlists,
  playlistItems,
  watchHistory,
  downloads,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemovePlaylistItem,
  onUnsubscribe,
  onRemoveHistoryItem,
  onClearHistory,
  onDeleteDownload,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel
}) => {
  const [tab, setTab] = useState<LibTab>('channels');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const selectedItems = selectedPlaylistId
    ? playlistItems.filter((i) => i.playlistId === selectedPlaylistId)
    : [];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-28">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          {tab === 'playlists' && selectedPlaylist && (
            <button
              type="button"
              onClick={() => setSelectedPlaylistId(null)}
              className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)] shrink-0"
              aria-label="Back to playlists"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[var(--lt-on-bg)] truncate">
            {tab === 'playlists' && selectedPlaylist ? selectedPlaylist.name : 'Local Library'}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tab === 'playlists' && !selectedPlaylist && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm font-medium text-[var(--lt-on-bg)]"
            >
              <Plus className="w-4 h-4" />
              <span>New Playlist</span>
            </button>
          )}
          {tab === 'history' && watchHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-error)] hover:bg-[var(--lt-surface-high)]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="flex items-center gap-6 border-b border-[var(--lt-outline-var)] mb-6 overflow-x-auto no-scrollbar">
        {([
          { id: 'channels', label: `Channels (${subscriptions.length})` },
          { id: 'playlists', label: `Playlists (${playlists.length})` },
          { id: 'history', label: `History (${watchHistory.length})` },
          { id: 'downloads', label: `Downloads (${downloads.length})` }
        ] as Array<{ id: LibTab; label: string }>).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id !== 'playlists') setSelectedPlaylistId(null);
              }}
              className={`pb-3 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? 'border-[var(--lt-on-bg)] text-[var(--lt-on-bg)]'
                  : 'border-transparent text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'channels' && (
        subscriptions.length === 0 ? (
          <EmptyState message="No local subscriptions yet. Search for channels or import your JSON backup in Settings." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subscriptions.map((sub) => (
              <div
                key={sub.channelId}
                onClick={() => onOpenChannel(sub.channelId, sub.name, sub.avatarUrl)}
                className="flex items-center gap-3 p-3.5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
              >
                <ChannelAvatar avatarUrl={sub.avatarUrl} channelName={sub.name} className="w-11 h-11" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-[var(--lt-on-bg)] truncate">{sub.name}</div>
                  <div className="text-xs text-[var(--lt-on-surface-var)]">Local RSS Subscription</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUnsubscribe(sub.channelId);
                  }}
                  className="px-3.5 py-1.5 rounded-full border border-[var(--lt-outline)] text-xs font-medium text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'playlists' && !selectedPlaylist && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {playlists.map((pl) => {
            const count = playlistItems.filter((i) => i.playlistId === pl.id).length;
            return (
              <div
                key={pl.id}
                onClick={() => setSelectedPlaylistId(pl.id)}
                className="flex items-center gap-3.5 p-4 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
              >
                <div className="w-11 h-11 rounded-xl bg-[var(--lt-primary-container)] text-[var(--lt-on-primary-container)] flex items-center justify-center shrink-0">
                  {pl.isDefaultWatchLater ? <Clock className="w-5 h-5" /> : <ListVideo className="w-5 h-5" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-semibold text-[var(--lt-on-bg)] truncate">{pl.name}</div>
                  <div className="text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                    {count} {count === 1 ? 'video' : 'videos'}
                  </div>
                </div>
                {!pl.isDefaultWatchLater && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePlaylist(pl.id);
                    }}
                    aria-label={`Delete ${pl.name}`}
                    className="p-2 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-error)] hover:bg-[var(--lt-surface-highest)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'playlists' && selectedPlaylist && (
        selectedItems.length === 0 ? (
          <EmptyState message="This playlist is empty. Save videos from the Feed, Search, or Player." />
        ) : (
          <div className="space-y-3">
            {selectedItems.map((item) => (
              <MediaRow
                key={`${item.playlistId}_${item.videoId}`}
                thumbnailUrl={item.thumbnailUrl}
                title={item.title}
                subtitle={[
                  item.channelName,
                  item.durationSeconds > 0 ? formatDuration(item.durationSeconds) : ''
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() =>
                  onPlayVideo({
                    id: item.videoId,
                    title: item.title,
                    channelName: item.channelName,
                    channelId: item.channelId,
                    thumbnailUrl: item.thumbnailUrl,
                    durationSeconds: item.durationSeconds,
                    viewsCount: -1,
                    publishedText: ''
                  })
                }
                onRemove={() => onRemovePlaylistItem(item.playlistId, item.videoId)}
              />
            ))}
          </div>
        )
      )}

      {tab === 'history' && (
        watchHistory.length === 0 ? (
          <EmptyState message="Your local watch history is empty. Everything stays private on this device." />
        ) : (
          <div className="space-y-3">
            {watchHistory.map((h) => (
              <MediaRow
                key={h.videoId}
                thumbnailUrl={h.thumbnailUrl}
                title={h.title}
                subtitle={[
                  h.channelName,
                  h.positionMs > 2000 ? `Resume ${formatDuration(h.positionMs / 1000)}` : ''
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() =>
                  onPlayVideo({
                    id: h.videoId,
                    title: h.title,
                    channelName: h.channelName,
                    channelId: h.channelId,
                    thumbnailUrl: h.thumbnailUrl,
                    durationSeconds: h.durationSeconds,
                    viewsCount: -1,
                    publishedText: ''
                  })
                }
                onRemove={() => onRemoveHistoryItem(h.videoId)}
              />
            ))}
          </div>
        )
      )}

      {tab === 'downloads' && (
        downloads.length === 0 ? (
          <EmptyState message="No downloads saved yet. Open any video and click Download to save video or audio." />
        ) : (
          <div className="space-y-3">
            {downloads.map((dl) => (
              <div
                key={dl.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3.5 p-3.5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)]"
              >
                <div
                  onClick={() => {
                    const v: VideoItem = {
                      id: dl.videoId,
                      title: dl.title,
                      channelName: dl.channelName,
                      channelId: '',
                      thumbnailUrl: dl.thumbnailUrl,
                      durationSeconds: 0,
                      viewsCount: -1,
                      publishedText: ''
                    };
                    if (dl.isAudioOnly) onPlayAudio(v);
                    else onPlayVideo(v);
                  }}
                  className="relative w-full sm:w-36 aspect-video rounded-lg overflow-hidden bg-[var(--lt-surface-high)] shrink-0 cursor-pointer"
                >
                  <img
                    src={dl.thumbnailUrl}
                    alt={dl.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                    <div className="w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center">
                      {dl.isAudioOnly ? <Headphones className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2">
                    {dl.title}
                  </div>
                  <div className="mt-1 text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                    {[
                      dl.formatLabel,
                      dl.totalBytes > 0 ? formatBytes(dl.totalBytes) : '',
                      dl.status
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 justify-end">
                  {dl.streamUrl && (
                    <a
                      href={`/api/proxy-download?url=${encodeURIComponent(dl.streamUrl)}&filename=${encodeURIComponent(
                        `${dl.title.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40)}.${dl.isAudioOnly ? 'm4a' : 'mp4'}`
                      )}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save File</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteDownload(dl.id)}
                    aria-label="Delete download record"
                    className="p-2 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-error)] hover:bg-[var(--lt-surface-high)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Developer Footer */}
      <footer className="mt-14 pt-6 border-t border-[var(--lt-outline-var)] flex items-center justify-center gap-2 text-xs text-[var(--lt-on-surface-var)]">
        <span>Made by Parvez</span>
        <span aria-hidden="true">·</span>
        <a
          href="https://salekmasudparvez.vercel.app"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[var(--lt-primary)] font-semibold hover:underline"
        >
          <span>salekmasudparvez.vercel.app</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </footer>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] p-6 shadow-2xl">
            <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)] mb-4">
              Create Local Playlist
            </h2>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Playlist name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newName.trim()) {
                  onCreatePlaylist(newName.trim());
                  setNewName('');
                  setShowCreate(false);
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newName.trim()}
                onClick={() => {
                  onCreatePlaylist(newName.trim());
                  setNewName('');
                  setShowCreate(false);
                }}
                className="px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold disabled:opacity-40"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const MediaRow: React.FC<{
  thumbnailUrl: string;
  title: string;
  subtitle: string;
  onClick: () => void;
  onRemove: () => void;
}> = ({ thumbnailUrl, title, subtitle, onClick, onRemove }) => (
  <div
    onClick={onClick}
    className="flex items-center gap-3.5 p-2.5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer transition-colors"
  >
    <img
      src={thumbnailUrl}
      alt={title}
      referrerPolicy="no-referrer"
      className="w-28 sm:w-36 aspect-video rounded-lg object-cover bg-[var(--lt-surface-high)] shrink-0"
    />
    <div className="flex-1 min-w-0">
      <div className="text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2">{title}</div>
      <div className="mt-1 text-xs text-[var(--lt-on-surface-var)] truncate">{subtitle}</div>
    </div>
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
      aria-label="Remove item"
      className="p-2 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)] shrink-0"
    >
      <X className="w-4 h-4" />
    </button>
  </div>
);

const EmptyState: React.FC<{ message: string }> = ({ message }) => (
  <div className="py-20 text-center max-w-md mx-auto">
    <div className="w-16 h-16 rounded-full bg-[var(--lt-surface-high)] flex items-center justify-center mx-auto mb-4">
      <ListVideo className="w-7 h-7 text-[var(--lt-on-surface-var)]" />
    </div>
    <p className="text-sm text-[var(--lt-on-surface-var)] leading-relaxed">{message}</p>
  </div>
);
