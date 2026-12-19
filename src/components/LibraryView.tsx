import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  HardDrive,
  Headphones,
  ListVideo,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  WifiOff,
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
import { StorageEstimateInfo } from '../services/offlineStorage';
import { LibrarySubTab } from '../utils/routing';
import { ChannelAvatar } from './VideoCard';

interface LibraryViewProps {
  subscriptions: SubscriptionEntity[];
  playlists: PlaylistEntity[];
  playlistItems: PlaylistItemEntity[];
  watchHistory: WatchHistoryEntity[];
  downloads: DownloadEntity[];
  activeTab?: LibrarySubTab;
  storageInfo?: StorageEstimateInfo | null;
  onTabChange?: (tab: LibrarySubTab) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: number) => void;
  onRemovePlaylistItem: (playlistId: number, videoId: string) => void;
  onUnsubscribe: (channelId: string) => void;
  onRemoveHistoryItem: (videoId: string) => void;
  onClearHistory: () => void;
  onDeleteDownload: (id: string) => void;
  onCancelDownload?: (id: string) => void;
  onRetryDownload?: (dl: DownloadEntity) => void;
  onExportOfflineFile?: (dl: DownloadEntity) => void;
  onClearAllDownloads?: () => void;
  onPlayDownload?: (dl: DownloadEntity) => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
}

type LibTab = LibrarySubTab;

export const LibraryView: React.FC<LibraryViewProps> = ({
  subscriptions,
  playlists,
  playlistItems,
  watchHistory,
  downloads,
  activeTab,
  storageInfo,
  onTabChange,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemovePlaylistItem,
  onUnsubscribe,
  onRemoveHistoryItem,
  onClearHistory,
  onDeleteDownload,
  onCancelDownload,
  onRetryDownload,
  onExportOfflineFile,
  onClearAllDownloads,
  onPlayDownload,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel
}) => {
  const [internalTab, setInternalTab] = useState<LibTab>(activeTab || 'channels');
  useEffect(() => {
    if (activeTab) setInternalTab(activeTab);
  }, [activeTab]);
  const tab = activeTab || internalTab;
  const setTab = (next: LibTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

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
          {tab === 'downloads' && downloads.length > 0 && onClearAllDownloads && (
            <button
              type="button"
              onClick={onClearAllDownloads}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-error)] hover:bg-[var(--lt-surface-high)]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear All</span>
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
        <div className="space-y-5">
          {/* Device Offline Storage Overview Card */}
          <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--lt-primary)]/12 text-[var(--lt-primary)] flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--lt-on-bg)]">
                    Device Offline Storage
                  </div>
                  <div className="text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                    {storageInfo
                      ? `${storageInfo.offlineCount} saved ${storageInfo.offlineCount === 1 ? 'item' : 'items'} · ${formatBytes(storageInfo.offlineBytes) || '0 KB'} offline${
                          storageInfo.quotaBytes > 0 ? ` of ${formatBytes(storageInfo.quotaBytes)} available` : ''
                        }`
                      : 'Stored privately in browser IndexedDB for airplane-mode playback'}
                  </div>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/12 text-emerald-400 text-[11px] font-semibold whitespace-nowrap self-start sm:self-auto">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline Ready</span>
              </div>
            </div>
            {storageInfo && storageInfo.quotaBytes > 0 && (
              <div className="mt-3.5 h-1.5 w-full rounded-full bg-[var(--lt-surface-high)] overflow-hidden">
                <div
                  className="h-full bg-[var(--lt-primary)] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(storageInfo.offlineBytes > 0 ? 1.5 : 0, (storageInfo.offlineBytes / storageInfo.quotaBytes) * 100))}%`
                  }}
                />
              </div>
            )}
          </div>

          {downloads.length === 0 ? (
            <EmptyState message="No offline downloads yet. Open any video, tap Download, and pick Video or Audio to store it on this device for offline playback." />
          ) : (
            <div className="space-y-3">
              {downloads.map((dl) => {
                const isDownloading = dl.status === 'DOWNLOADING' || dl.status === 'QUEUED';
                const isCompletedOffline = dl.status === 'COMPLETED' && Boolean(dl.storedOffline);
                const isFailed = dl.status === 'FAILED' || dl.status === 'CANCELLED';
                const pct =
                  dl.totalBytes > 0
                    ? Math.min(100, Math.round((dl.downloadedBytes / dl.totalBytes) * 100))
                    : 0;

                const triggerPlay = () => {
                  if (isDownloading) return;
                  if (onPlayDownload) {
                    onPlayDownload(dl);
                    return;
                  }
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
                  if (dl.isAudioOnly) onPlayAudio(v);
                  else onPlayVideo(v);
                };

                return (
                  <div
                    key={dl.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3.5 p-3.5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] hover:border-[var(--lt-outline)] transition-colors"
                  >
                    <div
                      onClick={triggerPlay}
                      className={`relative w-full sm:w-40 aspect-video rounded-xl overflow-hidden bg-[var(--lt-surface-high)] shrink-0 ${
                        isDownloading ? 'opacity-85' : 'cursor-pointer group'
                      }`}
                    >
                      <img
                        src={dl.thumbnailUrl}
                        alt={dl.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                        <div className="w-10 h-10 rounded-full bg-black/75 text-white flex items-center justify-center shadow-lg">
                          {isDownloading ? (
                            <Loader2 className="w-5 h-5 animate-spin text-[var(--lt-primary)]" />
                          ) : dl.isAudioOnly ? (
                            <Headphones className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5" />
                          )}
                        </div>
                      </div>
                      {dl.durationSeconds && dl.durationSeconds > 0 ? (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono-num font-semibold text-white">
                          {formatDuration(dl.durationSeconds)}
                        </span>
                      ) : null}
                      {isDownloading && (
                        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
                          <div
                            className="h-full bg-[var(--lt-primary)] transition-[width] duration-150"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={triggerPlay}
                        className="text-left text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2 hover:underline"
                      >
                        {dl.title}
                      </button>
                      <div className="mt-0.5 text-xs text-[var(--lt-on-surface-var)] truncate">
                        {dl.channelName}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium tabular-nums">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]">
                          {dl.formatLabel}
                        </span>
                        {isCompletedOffline && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Offline{dl.engine === 'yt-dlp' ? ' · yt-dlp' : ''}</span>
                          </span>
                        )}
                        {isDownloading && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--lt-primary)]/15 text-[var(--lt-primary)]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>
                              {dl.downloadedBytes > 0
                                ? `${formatBytes(dl.downloadedBytes)}${dl.totalBytes > 0 ? ` / ${formatBytes(dl.totalBytes)} (${pct}%)` : ''}`
                                : 'Starting…'}
                            </span>
                          </span>
                        )}
                        {isFailed && (
                          <span className="text-[var(--lt-error)] truncate max-w-[240px]">
                            {dl.errorMessage || 'Download failed'}
                          </span>
                        )}
                        {!isDownloading && dl.totalBytes > 0 && (
                          <span className="text-[var(--lt-on-surface-var)]">
                            {formatBytes(dl.totalBytes)}
                          </span>
                        )}
                      </div>

                      {isDownloading && (
                        <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--lt-surface-high)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--lt-primary)] transition-[width] duration-150"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                      {isDownloading && onCancelDownload ? (
                        <button
                          type="button"
                          onClick={() => onCancelDownload(dl.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)]"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      ) : (
                        <>
                          {isCompletedOffline && (
                            <button
                              type="button"
                              onClick={triggerPlay}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-xs font-semibold hover:opacity-90"
                            >
                              {dl.isAudioOnly ? <Headphones className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                              <span>Play</span>
                            </button>
                          )}
                          {(isFailed || (!dl.storedOffline && dl.streamUrl)) && onRetryDownload && (
                            <button
                              type="button"
                              onClick={() => onRetryDownload(dl)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isFailed ? 'Retry' : 'Save Offline'}</span>
                            </button>
                          )}
                          {onExportOfflineFile && (isCompletedOffline || dl.streamUrl) && (
                            <button
                              type="button"
                              onClick={() => onExportOfflineFile(dl)}
                              title="Save copy to device downloads"
                              aria-label="Save file to device"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)]"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">File</span>
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteDownload(dl.id)}
                        aria-label="Delete download"
                        className="p-2 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-error)] hover:bg-[var(--lt-surface-high)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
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
