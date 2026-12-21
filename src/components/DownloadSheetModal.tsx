import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  HardDrive,
  Headphones,
  KeyRound,
  Loader2,
  Play,
  Video,
  X
} from 'lucide-react';
import {
  AudioStreamOption,
  DownloadEntity,
  StreamDetails,
  VideoItem,
  VideoStreamOption
} from '../types/models';
import { formatBytes, formatDuration } from '../utils/format';
import {
  downloadFileToDeviceWithFeedback,
  sanitizeDownloadFilename
} from '../services/offlineStorage';

interface DownloadSheetModalProps {
  video: VideoItem;
  streamDetails: StreamDetails | null;
  downloads: DownloadEntity[];
  ytDlpVersion?: string;
  onClose: () => void;
  onDownloadOffline: (
    details: StreamDetails,
    url: string,
    formatLabel: string,
    mimeType: string,
    isAudioOnly: boolean,
    contentLength: number,
    clientType?: string,
    useYtDlp?: boolean,
    ytdlpQuality?: string
  ) => void;
  onOpenDownloads?: () => void;
  onOpenAuth?: () => void;
  onNotify?: (msg: string) => void;
}

interface QualityPreset {
  key: '1080' | '720' | '480' | '360' | 'audio_m4a' | 'audio_opus';
  title: string;
  subtitle: string;
  badge?: string;
  mime: string;
  ext: string;
  audioOnly: boolean;
  height?: number;
  estBps: number;
}

const VIDEO_PRESETS: QualityPreset[] = [
  {
    key: '1080',
    title: 'Full HD (1080p)',
    subtitle: 'Crisp MP4 · Best for large screens',
    badge: 'HD',
    mime: 'video/mp4',
    ext: 'mp4',
    audioOnly: false,
    height: 1080,
    estBps: 450_000
  },
  {
    key: '720',
    title: 'High (720p)',
    subtitle: 'Sharp MP4 · Recommended balance',
    badge: 'Best',
    mime: 'video/mp4',
    ext: 'mp4',
    audioOnly: false,
    height: 720,
    estBps: 240_000
  },
  {
    key: '480',
    title: 'Medium (480p)',
    subtitle: 'Balanced MP4 · Saves storage',
    mime: 'video/mp4',
    ext: 'mp4',
    audioOnly: false,
    height: 480,
    estBps: 115_000
  },
  {
    key: '360',
    title: 'Low (360p)',
    subtitle: 'Compact MP4 · Fastest download',
    mime: 'video/mp4',
    ext: 'mp4',
    audioOnly: false,
    height: 360,
    estBps: 65_000
  }
];

const AUDIO_PRESETS: QualityPreset[] = [
  {
    key: 'audio_m4a',
    title: 'High Quality Audio (M4A)',
    subtitle: 'Best compatibility · Background play',
    badge: 'Best',
    mime: 'audio/mp4',
    ext: 'm4a',
    audioOnly: true,
    estBps: 16_000
  },
  {
    key: 'audio_opus',
    title: 'Compact Audio (Opus)',
    subtitle: 'Smaller file · WebM format',
    mime: 'audio/webm',
    ext: 'webm',
    audioOnly: true,
    estBps: 12_000
  }
];

function matchStreamForPreset(
  preset: QualityPreset,
  videoStreams: VideoStreamOption[],
  audioStreams: AudioStreamOption[]
): { streamUrl: string; clientType?: string; contentLength: number } {
  if (preset.audioOnly) {
    const preferOpus = preset.ext === 'webm';
    const matching = audioStreams.filter((a) =>
      preferOpus ? /webm|opus/i.test(a.mimeType || '') : /mp4|m4a/i.test(a.mimeType || '')
    );
    const pool = matching.length > 0 ? matching : audioStreams;
    const best = [...pool].sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
    return {
      streamUrl: best?.url || '',
      clientType: best?.clientType,
      contentLength: best?.contentLength && best.contentLength > 0 ? best.contentLength : -1
    };
  }

  const maxH = preset.height || 720;
  const muxed = videoStreams
    .filter((v) => !v.isVideoOnly && /mp4/i.test(v.mimeType || '') && v.height <= maxH)
    .sort((a, b) => b.height - a.height || (b.bitrate || 0) - (a.bitrate || 0))[0];
  if (muxed) {
    return {
      streamUrl: muxed.url,
      clientType: muxed.clientType,
      contentLength: muxed.contentLength && muxed.contentLength > 0 ? muxed.contentLength : -1
    };
  }
  const exact = videoStreams
    .filter((v) => /mp4/i.test(v.mimeType || '') && v.height <= maxH)
    .sort((a, b) => b.height - a.height || (b.bitrate || 0) - (a.bitrate || 0))[0];
  return {
    streamUrl: '',
    clientType: undefined,
    contentLength: exact?.contentLength && exact.contentLength > 0 ? exact.contentLength : -1
  };
}

export const DownloadSheetModal: React.FC<DownloadSheetModalProps> = ({
  video,
  streamDetails,
  downloads,
  ytDlpVersion,
  onClose,
  onDownloadOffline,
  onOpenDownloads,
  onOpenAuth,
  onNotify
}) => {
  const [mediaTab, setMediaTab] = useState<'video' | 'audio'>('video');
  const [selectedKey, setSelectedKey] = useState<QualityPreset['key']>('720');
  const [savingToDevice, setSavingToDevice] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const presets = mediaTab === 'video' ? VIDEO_PRESETS : AUDIO_PRESETS;
  const activePreset =
    [...VIDEO_PRESETS, ...AUDIO_PRESETS].find((p) => p.key === selectedKey) || VIDEO_PRESETS[1];

  const durationSec = streamDetails?.durationSeconds || video.durationSeconds || 0;
  const targetDetails: StreamDetails = useMemo(
    () =>
      streamDetails || {
        videoId: video.id,
        title: video.title,
        description: video.description || '',
        channelName: video.channelName,
        channelId: video.channelId,
        channelAvatarUrl: video.channelAvatarUrl || '',
        subscriberCount: 0,
        viewsCount: video.viewsCount,
        likesCount: 0,
        durationSeconds: video.durationSeconds,
        uploadDate: video.publishedText,
        thumbnailUrl: video.thumbnailUrl,
        videoStreams: [],
        audioStreams: [],
        relatedVideos: [],
        sourceInstance: 'builtin',
        requiresSignIn: false
      },
    [streamDetails, video]
  );

  // Track existing downloads for this video (active, completed, or failed)
  const videoDownloads = useMemo(
    () => downloads.filter((d) => d.videoId === video.id),
    [downloads, video.id]
  );
  const activeDownload = videoDownloads.find(
    (d) =>
      (d.status === 'DOWNLOADING' || d.status === 'QUEUED') &&
      (d.ytdlpQuality === activePreset.key || d.formatLabel === activePreset.title)
  );
  const completedDownload = videoDownloads.find(
    (d) => d.status === 'COMPLETED' && d.storedOffline && d.ytdlpQuality === activePreset.key
  );
  const anyOfflineForVideo = videoDownloads.find((d) => d.status === 'COMPLETED' && d.storedOffline);
  const latestFailedForPreset = videoDownloads.find(
    (d) => d.status === 'FAILED' && d.ytdlpQuality === activePreset.key
  );

  const matched = useMemo(
    () =>
      matchStreamForPreset(
        activePreset,
        targetDetails.videoStreams || [],
        targetDetails.audioStreams || []
      ),
    [activePreset, targetDetails.audioStreams, targetDetails.videoStreams]
  );

  const formatSizeLabel = (preset: QualityPreset) => {
    const info = matchStreamForPreset(
      preset,
      targetDetails.videoStreams || [],
      targetDetails.audioStreams || []
    );
    if (info.contentLength > 0) return formatBytes(info.contentLength);
    if (durationSec > 0) return `~${formatBytes(durationSec * preset.estBps)}`;
    return preset.audioOnly ? 'Small file' : '';
  };

  const handleTabSwitch = (next: 'video' | 'audio') => {
    setMediaTab(next);
    setDeviceError(null);
    setSelectedKey(next === 'video' ? '720' : 'audio_m4a');
  };

  const handleSaveOffline = () => {
    setDeviceError(null);
    onDownloadOffline(
      targetDetails,
      matched.streamUrl,
      activePreset.title,
      activePreset.mime,
      activePreset.audioOnly,
      matched.contentLength,
      matched.clientType,
      true,
      activePreset.key
    );
  };

  const handleSaveToDevice = async () => {
    if (savingToDevice) return;
    setSavingToDevice(true);
    setDeviceError(null);
    const filename = sanitizeDownloadFilename(targetDetails.title || video.id, activePreset.ext);
    const q = new URLSearchParams({
      videoId: video.id,
      quality: activePreset.key,
      audioOnly: activePreset.audioOnly ? '1' : '0',
      filename
    });
    const urls = [`/api/ytdlp/download?${q.toString()}`, `/api/download-hd?${q.toString()}`];
    if (matched.streamUrl) {
      const pq = new URLSearchParams({ url: matched.streamUrl, filename });
      if (matched.clientType) pq.set('client', matched.clientType);
      urls.push(`/api/proxy-download?${pq.toString()}`);
    }
    try {
      await downloadFileToDeviceWithFeedback(urls, filename, activePreset.mime);
      onNotify?.(`Downloaded ${activePreset.title} to your device`);
    } catch (e: any) {
      setDeviceError(e?.message || 'Unable to download file right now.');
    } finally {
      setSavingToDevice(false);
    }
  };

  const activePct =
    activeDownload && activeDownload.totalBytes > 0
      ? Math.min(100, Math.round((activeDownload.downloadedBytes / activeDownload.totalBytes) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Download quality"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[440px] rounded-t-3xl sm:rounded-2xl bg-[var(--lt-surface)] border-t sm:border border-[var(--lt-outline-var)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Top drag handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[var(--lt-outline)]/60" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-3.5 pb-3 border-b border-[var(--lt-outline-var)]">
          <div className="min-w-0">
            <h2 className="text-[17px] font-display font-bold text-[var(--lt-on-bg)] leading-tight">
              Download
            </h2>
            <p className="text-[11px] text-[var(--lt-on-surface-var)] mt-0.5 truncate">
              Save offline inside app or download to device{ytDlpVersion ? ` · ${ytDlpVersion}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto lt-scrollbar space-y-4">
          {/* YouTube-style Video Preview Strip */}
          <div className="flex items-center gap-3">
            <div className="relative w-28 aspect-video rounded-xl overflow-hidden bg-[var(--lt-surface-high)] shrink-0">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {durationSec > 0 && (
                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono-num font-semibold text-white">
                  {formatDuration(durationSec)}
                </span>
              )}
              {anyOfflineForVideo && (
                <span className="absolute top-1 left-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--lt-on-bg)] line-clamp-2 leading-snug">
                {video.title}
              </div>
              <div className="text-xs text-[var(--lt-on-surface-var)] truncate mt-0.5">
                {video.channelName}
              </div>
              {anyOfflineForVideo && (
                <div className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-emerald-500">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Available offline</span>
                </div>
              )}
            </div>
          </div>

          {/* Segmented Video / Audio Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--lt-surface-high)]">
            <button
              type="button"
              onClick={() => handleTabSwitch('video')}
              className={`inline-flex items-center justify-center gap-2 py-2 rounded-full text-sm font-semibold transition-colors ${
                mediaTab === 'video'
                  ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] shadow-sm'
                  : 'text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]'
              }`}
            >
              <Video className="w-4 h-4" />
              <span>Video</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('audio')}
              className={`inline-flex items-center justify-center gap-2 py-2 rounded-full text-sm font-semibold transition-colors ${
                mediaTab === 'audio'
                  ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] shadow-sm'
                  : 'text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]'
              }`}
            >
              <Headphones className="w-4 h-4" />
              <span>Audio only</span>
            </button>
          </div>

          {/* YouTube-style Radio Quality Rows */}
          <div className="space-y-1.5" role="radiogroup" aria-label="Download quality">
            {presets.map((preset) => {
              const selected = preset.key === selectedKey;
              const sizeStr = formatSizeLabel(preset);
              const isSaved = videoDownloads.some(
                (d) => d.status === 'COMPLETED' && d.storedOffline && d.ytdlpQuality === preset.key
              );
              return (
                <button
                  key={preset.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setSelectedKey(preset.key);
                    setDeviceError(null);
                  }}
                  className={`w-full flex items-center gap-3.5 px-3.5 py-3 rounded-xl border transition-colors text-left ${
                    selected
                      ? 'bg-[var(--lt-surface-high)] border-[var(--lt-on-bg)]/40'
                      : 'bg-transparent border-transparent hover:bg-[var(--lt-surface-high)]/60'
                  }`}
                >
                  {/* Radio indicator */}
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                      selected
                        ? 'border-[var(--lt-tertiary)]'
                        : 'border-[var(--lt-outline)]'
                    }`}
                  >
                    {selected && <span className="w-2.5 h-2.5 rounded-full bg-[var(--lt-tertiary)]" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--lt-on-bg)] truncate">
                        {preset.title}
                      </span>
                      {preset.badge && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--lt-surface-highest)] text-[10px] font-bold tracking-wide text-[var(--lt-on-bg)] uppercase shrink-0">
                          {preset.badge}
                        </span>
                      )}
                      {isSaved && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--lt-on-surface-var)] truncate mt-0.5">
                      {preset.subtitle}
                    </div>
                  </div>

                  {sizeStr && (
                    <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)] shrink-0">
                      {sizeStr}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Download Progress */}
          {activeDownload && (
            <div className="rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="inline-flex items-center gap-2 text-[var(--lt-on-bg)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lt-tertiary)]" />
                  <span>Saving offline to device storage…</span>
                </span>
                <span className="font-mono-num text-[var(--lt-on-surface-var)]">
                  {activeDownload.totalBytes > 0
                    ? `${activePct}%`
                    : activeDownload.downloadedBytes > 0
                    ? formatBytes(activeDownload.downloadedBytes)
                    : 'Starting…'}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--lt-outline-var)] overflow-hidden">
                <div
                  className="h-full bg-[var(--lt-tertiary)] transition-[width] duration-150"
                  style={{ width: `${Math.max(6, activePct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Feedback Banner */}
          {(deviceError || latestFailedForPreset?.errorMessage) && !activeDownload && (() => {
            const errMsg = deviceError || latestFailedForPreset?.errorMessage || '';
            const needsSession = /bot check|sign.?in|age.?restrict|anonymous downloads|cookies/i.test(errMsg);
            return (
              <div className="rounded-xl bg-[var(--lt-error)]/10 border border-[var(--lt-error)]/30 p-3 text-xs text-[var(--lt-error)] leading-relaxed space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">{errMsg}</div>
                </div>
                {needsSession && onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] font-semibold hover:opacity-90 transition-opacity"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Add YouTube Session Cookies</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* Footer Actions — Primary Offline Storage + Secondary Browser Download */}
        <div className="px-5 py-4 border-t border-[var(--lt-outline-var)] space-y-2.5 bg-[var(--lt-surface)]">
          {completedDownload ? (
            <button
              type="button"
              onClick={() => {
                onOpenDownloads?.();
                onClose();
              }}
              className="w-full h-11 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Saved offline · Open Downloads</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(activeDownload)}
              onClick={handleSaveOffline}
              className="w-full h-11 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] hover:opacity-90 disabled:opacity-60 text-sm font-bold flex items-center justify-center gap-2 transition-opacity"
            >
              {activeDownload ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Downloading offline…</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-4 h-4" />
                  <span>Download offline ({activePreset.audioOnly ? activePreset.ext.toUpperCase() : `${activePreset.height}p`})</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={savingToDevice}
            onClick={handleSaveToDevice}
            className="w-full h-10 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] disabled:opacity-60 text-[var(--lt-on-bg)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {savingToDevice ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Preparing file…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Save {activePreset.ext.toUpperCase()} file to device</span>
              </>
            )}
          </button>

          <p className="text-[10px] text-center text-[var(--lt-on-surface-var)]">
            Offline saves play inside LiveTube without internet. Save to device downloads a file in your browser.
          </p>
        </div>
      </div>
    </div>
  );
};
