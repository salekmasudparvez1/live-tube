import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  ExternalLink,
  Gauge,
  HardDrive,
  Headphones,
  ListPlus,
  ListVideo,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  Repeat,
  RotateCcw,
  RotateCw,
  Share2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  WifiOff,
  X
} from 'lucide-react';
import {
  AudioStreamOption,
  DownloadEntity,
  PlayerEngineMode,
  PlaylistDetail,
  PlaylistEntity,
  PreferredFormat,
  PreferredResolution,
  PREFERRED_RESOLUTIONS,
  SkippedSegmentNotice,
  SPONSOR_CATEGORIES,
  SponsorSegment,
  StreamDetails,
  SubscriptionEntity,
  VideoItem,
  VideoStreamOption
} from '../types/models';
import {
  buildStreamProxyUrl,
  extractVideoChapters,
  formatBytes,
  formatCompactNumber,
  formatDuration
} from '../utils/format';
import { apiFetchDirectAudioStreams } from '../services/storage';
import { ChannelAvatar, CompactVideoRowCard } from './VideoCard';
import { CinemaPlayer, CinemaStats } from './CinemaPlayer';
import { CommentsSection } from './CommentsSection';
import { DownloadSheetModal } from './DownloadSheetModal';

interface PlayerOverlayProps {
  video: VideoItem | null;
  streamDetails: StreamDetails | null;
  sponsorSegments: SponsorSegment[];
  isLoading: boolean;
  isMinimized: boolean;
  isAudioOnly: boolean;
  savedPositionMs: number;
  offlineMediaUrl?: string | null;
  offlineFormatLabel?: string | null;
  ytDlpAvailable?: boolean;
  ytDlpVersion?: string;
  ytDlpMode?: 'local-bridge' | 'local-yt-dlp' | 'serverless' | 'builtin';
  ytDlpBaseUrl?: string;
  apiInstanceUrl: string;
  preferredFormat: PreferredFormat;
  preferredResolution: PreferredResolution;
  autoPlayNext: boolean;
  backgroundPlayEnabled: boolean;
  subscriptions: SubscriptionEntity[];
  playlists: PlaylistEntity[];
  playlistItemsCountById: Record<number, number>;
  activePlaylist?: PlaylistDetail | null;
  activePlaylistId?: string | null;
  activePlaylistIndexHint?: number | null;
  activePlaylistLoading?: boolean;
  activePlaylistError?: string | null;
  onClearPlaylist?: () => void;
  onRetryPlaylist?: () => void;
  onPlayPlaylistVideo?: (video: VideoItem, audioOnly?: boolean, index1Based?: number) => void;
  onMinimize: (min: boolean) => void;
  onClose: () => void;
  onToggleAudioOnly: (audio: boolean) => void;
  onPlayVideo: (video: VideoItem, audioOnly?: boolean) => void;
  onPlayPrevious?: () => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
  onToggleSubscribe: (id: string, name: string, avatar: string, isSub: boolean) => void;
  onUpdatePosition: (videoId: string, posMs: number) => void;
  onAddToPlaylist: (playlistId: number, video: VideoItem) => void;
  onCreatePlaylistAndAdd: (name: string, video: VideoItem) => void;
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
  onShare: (video: VideoItem) => void;
  downloads?: DownloadEntity[];
  onOpenDownloads?: () => void;
  onRetryStream?: () => void;
  onNotify?: (msg: string) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

function isVideoStreamPlayable(stream: VideoStreamOption): boolean {
  if (!stream.url) return false;
  if (typeof document === 'undefined') return true;
  const testVid = document.createElement('video');
  const fullMime = stream.codec
    ? `${stream.mimeType}; codecs="${stream.codec}"`
    : stream.mimeType;
  const can = testVid.canPlayType(fullMime);
  if (can === 'probably' || can === 'maybe') return true;
  // Fall back gently for standard H.264 MP4
  if (/mp4/i.test(stream.mimeType) && /avc1|h264/i.test(stream.codec)) return true;
  return false;
}

function scoreVideoCodecPreference(stream: VideoStreamOption, preferredFormat: PreferredFormat): number {
  const isH264 = /avc1|h264/i.test(stream.codec) || /mp4/i.test(stream.mimeType);
  const isVp9 = /vp9|vp09/i.test(stream.codec) || /webm/i.test(stream.mimeType);
  const isAv1 = /av01|av1/i.test(stream.codec);
  if (preferredFormat === 'WEBM_VP9') return isVp9 ? 3 : isH264 ? 2 : isAv1 ? 1 : 0;
  if (preferredFormat === 'MP4_H264') return isH264 ? 3 : isVp9 ? 2 : isAv1 ? 1 : 0;
  // Auto: prefer universal H.264 first so seeking & hardware decode stay instant
  return isH264 ? 3 : isVp9 ? 2 : isAv1 ? 1 : 0;
}

function pickBestVideoStream(
  streams: VideoStreamOption[],
  hasAudioTrack: boolean,
  preferredFormat: PreferredFormat,
  preferredResolution: PreferredResolution
): VideoStreamOption | null {
  const valid = streams.filter((s) => s.url && isVideoStreamPlayable(s));
  const poolBase = valid.length > 0 ? valid : streams.filter((s) => s.url);
  if (poolBase.length === 0) return null;

  // Allow Dual-Track HD adaptive streams whenever a companion audio track is available!
  const candidates = hasAudioTrack ? poolBase : poolBase.filter((s) => !s.isVideoOnly);
  if (candidates.length === 0) return null;

  const maxH = PREFERRED_RESOLUTIONS.find((r) => r.id === preferredResolution)?.maxHeight ?? 1080;
  const rank = (s: VideoStreamOption) => {
    const codecScore = scoreVideoCodecPreference(s, preferredFormat);
    const fitsCap = s.height <= maxH ? 1 : 0;
    const isMuxed = s.isVideoOnly ? 0 : 1;
    // Prefer best playable resolution within cap, H.264 hardware decode, then muxed on ties
    return [fitsCap, fitsCap ? s.height : -s.height, codecScore, isMuxed, s.fps];
  };
  return [...candidates].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) {
      if (ra[i] !== rb[i]) return rb[i] - ra[i];
    }
    return 0;
  })[0];
}

// Tiny silent WAV used purely inside user-tap handlers to unlock mobile <audio> autoplay policies
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isAppleMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

interface AudioCandidate {
  src: string;
  mimeType: string;
  qualityLabel: string;
  source: 'proxy' | 'direct';
  clientType?: string;
}

function buildRankedAudioCandidates(
  streams: AudioStreamOption[],
  source: 'proxy' | 'direct'
): AudioCandidate[] {
  if (!streams.length) return [];
  const ios = isAppleMobileBrowser();
  // Filter out webm/opus on iOS Safari since Apple's <audio> decoder rejects WebM in background mode
  const filtered = ios ? streams.filter((s) => !/webm|opus/i.test(s.mimeType || '')) : streams;
  const pool = filtered.length > 0 ? filtered : streams;
  const sorted = [...pool].sort((a, b) => {
    const aMp4 = /mp4/i.test(a.mimeType || '') ? 1 : 0;
    const bMp4 = /mp4/i.test(b.mimeType || '') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    const aBonus = a.clientType === 'IOS' ? 3 : a.clientType === 'ANDROID_VR' ? 2 : a.clientType === 'ANDROID' ? 1 : 0;
    const bBonus = b.clientType === 'IOS' ? 3 : b.clientType === 'ANDROID_VR' ? 2 : b.clientType === 'ANDROID' ? 1 : 0;
    if (aBonus !== bBonus) return bBonus - aBonus;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });
  const seen = new Set<string>();
  const out: AudioCandidate[] = [];
  for (const s of sorted) {
    if (!s.url) continue;
    const src = source === 'proxy' ? buildStreamProxyUrl(s.url, s.clientType) : s.url;
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push({
      src,
      mimeType: s.mimeType || 'audio/mp4',
      qualityLabel: s.qualityLabel || `${Math.round((s.bitrate || 0) / 1000)} kbps`,
      source,
      clientType: s.clientType
    });
  }
  return out;
}

function pickBestAudioStream(streams: AudioStreamOption[]): AudioStreamOption | null {
  if (streams.length === 0) return null;
  const ios = isAppleMobileBrowser();
  const compatible = ios ? streams.filter((s) => !/webm|opus/i.test(s.mimeType || '')) : streams;
  const base = compatible.length > 0 ? compatible : streams;
  const m4a = base.filter((s) => /mp4/i.test(s.mimeType || ''));
  const pool = m4a.length > 0 ? m4a : base;
  return pool.reduce((best, cur) => (cur.bitrate > best.bitrate ? cur : best));
}

export const PlayerOverlay: React.FC<PlayerOverlayProps> = ({
  video,
  streamDetails,
  sponsorSegments,
  isLoading,
  isMinimized,
  isAudioOnly,
  savedPositionMs,
  offlineMediaUrl,
  offlineFormatLabel,
  ytDlpAvailable = false,
  ytDlpVersion,
  ytDlpMode,
  ytDlpBaseUrl = '',
  apiInstanceUrl,
  preferredFormat,
  preferredResolution,
  autoPlayNext,
  backgroundPlayEnabled,
  subscriptions,
  playlists,
  playlistItemsCountById,
  activePlaylist = null,
  activePlaylistId = null,
  activePlaylistIndexHint = null,
  activePlaylistLoading = false,
  activePlaylistError = null,
  onClearPlaylist,
  onRetryPlaylist,
  onPlayPlaylistVideo,
  onMinimize,
  onClose,
  onToggleAudioOnly,
  onPlayVideo,
  onPlayPrevious,
  onOpenChannel,
  onToggleSubscribe,
  onUpdatePosition,
  onAddToPlaylist,
  onCreatePlaylistAndAdd,
  onDownloadOffline,
  onShare,
  downloads = [],
  onOpenDownloads,
  onRetryStream,
  onNotify
}) => {
  const [engineMode, setEngineMode] = useState<PlayerEngineMode>('HTML5_NATIVE');
  const [useNoCookie, setUseNoCookie] = useState(true);
  const [selectedVideoStream, setSelectedVideoStream] = useState<VideoStreamOption | null>(null);
  const [selectedAudioStream, setSelectedAudioStream] = useState<AudioStreamOption | null>(null);
  const [audioCandidates, setAudioCandidates] = useState<AudioCandidate[]>([]);
  const [audioCandidateIndex, setAudioCandidateIndex] = useState(0);
  const [audioDirectTried, setAudioDirectTried] = useState(false);
  const [audioEngineFailed, setAudioEngineFailed] = useState(false);
  const [playlistCollapsed, setPlaylistCollapsed] = useState(false);
  const playlistScrollRef = useRef<HTMLDivElement | null>(null);
  const activeQueueItemRef = useRef<HTMLButtonElement | null>(null);
  const [nativeErrorHint, setNativeErrorHint] = useState<string | null>(null);
  const [embedErrorCode, setEmbedErrorCode] = useState<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [bufferedSec, setBufferedSec] = useState(0);
  const [avDriftMs, setAvDriftMs] = useState<number | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [autoMutedByPolicy, setAutoMutedByPolicy] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [ambientGlow, setAmbientGlow] = useState(false);
  const autoPlayAttemptedForSrcRef = useRef<string>('');
  const embedAutoMuteTimerRef = useRef<number | null>(null);
  const autoSkippedRestrictedCountRef = useRef(0);
  const autoSkippedIdsRef = useRef<Set<string>>(new Set());
  const isPlayingRef = useRef(false);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  const [aspectFit, setAspectFit] = useState<'contain' | 'cover'>('contain');
  const [interactiveEmbed, setInteractiveEmbed] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [isTheater, setIsTheater] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPopup, setIsPopup] = useState(false);
  const [popupPos, setPopupPos] = useState<{ x: number; y: number }>({ x: 24, y: 24 });

  const [descExpanded, setDescExpanded] = useState(false);
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [showQualityModal, setShowQualityModal] = useState(false);
  const [showSpeedModal, setShowSpeedModal] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [minimizeDragY, setMinimizeDragY] = useState(0);
  const [isDraggingMinimize, setIsDraggingMinimize] = useState(false);
  const minDragRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    engaged: boolean;
    pointerId: number;
  } | null>(null);

  const [skippedNotice, setSkippedNotice] = useState<SkippedSegmentNotice | null>(null);
  const skippedUuidsRef = useRef<Set<string>>(new Set());
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const dualAudioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const watchScrollRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef(0);
  const currentSecRef = useRef(0);
  const pendingResumeSecRef = useRef<number | null>(null);
  const audioDirectFetchingRef = useRef(false);
  const failedDualStreamRef = useRef(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    currentSecRef.current = currentSec;
  }, [currentSec]);

  // Synchronously unlock the permanent <audio> element inside a user click gesture
  const unlockAudioElement = useCallback(() => {
    const el = nativeAudioRef.current;
    if (!el) return;
    if (!el.getAttribute('src')) {
      el.src = SILENT_UNLOCK_WAV;
      el.volume = 0.01;
      el.play().catch(() => {});
    }
  }, []);

  // Freeze the initial resume timestamp once per video.id so embedSrc never mutates mid-playback
  const initialStartSecRef = useRef<number>(0);

  // Minimize / expand without ever tearing down or restarting the active video/iframe element
  const handleMinimizeAction = useCallback(
    (min: boolean) => {
      if (min && document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      onMinimize(min);
    },
    [onMinimize]
  );

  // Switch between video and audio-only while preserving exact timestamp and gesture unlock
  const handleSwitchAudioOnly = useCallback(
    (enableAudio: boolean) => {
      const sec = enableAudio
        ? nativeVideoRef.current?.currentTime ?? currentSecRef.current
        : nativeAudioRef.current?.currentTime ?? currentSecRef.current;
      if (Number.isFinite(sec) && sec > 1) {
        pendingResumeSecRef.current = sec;
      }
      if (enableAudio) {
        unlockAudioElement();
        setAudioEngineFailed(false);
        setAudioCandidateIndex(0);
      }
      onToggleAudioOnly(enableAudio);
    },
    [onToggleAudioOnly, unlockAudioElement]
  );

  // Reset per video change
  useEffect(() => {
    if (!video) return;
    skippedUuidsRef.current.clear();
    setSkippedNotice(null);
    setLiked(false);
    setDisliked(false);
    setDescExpanded(false);
    setNativeErrorHint(null);
    setUseNoCookie(true);
    setEngineMode('HTML5_NATIVE');
    setSelectedVideoStream(null);
    setSelectedAudioStream(null);
    setAudioCandidates([]);
    setAudioCandidateIndex(0);
    setAudioDirectTried(false);
    setAudioEngineFailed(false);
    setHasStartedPlayback(false);
    setHasEnded(false);
    setIsBuffering(false);
    setBufferedSec(0);
    setAvDriftMs(null);
    setInteractiveEmbed(false);
    setAutoMutedByPolicy(false);
    autoPlayAttemptedForSrcRef.current = '';
    if (embedAutoMuteTimerRef.current) {
      window.clearTimeout(embedAutoMuteTimerRef.current);
      embedAutoMuteTimerRef.current = null;
    }
    failedDualStreamRef.current = false;
    audioDirectFetchingRef.current = false;
    pendingResumeSecRef.current = null;
    initialStartSecRef.current = savedPositionMs > 3000 ? Math.floor(savedPositionMs / 1000) : 0;
    setCurrentSec(0);
    currentSecRef.current = 0;
    setDurationSec(video.durationSeconds || 0);
    setEmbedErrorCode(null);
    setIsPlaying(false);
    lastSavedSecRef.current = 0;
    watchScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [video?.id]);

  // Select optimal playback engine (Dual-Track HD -> Muxed -> Chromeless Cinema Embed)
  useEffect(() => {
    if (!video) return;
    if (!streamDetails || streamDetails.videoId !== video.id) {
      return;
    }
    const bestAud = pickBestAudioStream(streamDetails.audioStreams);
    const ranked = buildRankedAudioCandidates(streamDetails.audioStreams, 'proxy');
    const bestVid = pickBestVideoStream(
      streamDetails.videoStreams,
      Boolean(bestAud),
      preferredFormat,
      preferredResolution
    );
    setSelectedVideoStream(bestVid);
    setSelectedAudioStream(bestAud);
    setAudioCandidates(ranked);
    setAudioCandidateIndex(0);
    setAudioEngineFailed(false);
    setAudioDirectTried(false);
    if (streamDetails.durationSeconds > 0) {
      setDurationSec(streamDetails.durationSeconds);
    }

    // If playing an offline copy saved in IndexedDB, force HTML5_NATIVE immediately
    if (offlineMediaUrl) {
      setEngineMode('HTML5_NATIVE');
      setAudioEngineFailed(false);
    } else if (isAudioOnly) {
      if (ranked.length > 0) {
        setEngineMode('HTML5_NATIVE');
      } else {
        setEngineMode('YOUTUBE_EMBED_FALLBACK');
      }
    } else if (bestVid && (!bestVid.isVideoOnly || Boolean(bestAud))) {
      setEngineMode('HTML5_NATIVE');
    } else {
      setEngineMode('YOUTUBE_EMBED_FALLBACK');
    }
  }, [streamDetails, video?.id, isAudioOnly, preferredFormat, preferredResolution, offlineMediaUrl]);

  // Also switch immediately into HTML5_NATIVE when offlineMediaUrl arrives with zero network
  useEffect(() => {
    if (offlineMediaUrl) {
      setEngineMode('HTML5_NATIVE');
      setAudioEngineFailed(false);
      setNativeErrorHint(null);
    }
  }, [offlineMediaUrl]);

  const isDualTrackActive =
    !offlineMediaUrl &&
    !isAudioOnly &&
    engineMode === 'HTML5_NATIVE' &&
    Boolean(selectedVideoStream?.isVideoOnly) &&
    Boolean(selectedAudioStream?.url);

  // Restore exact resume timestamp when native media loads
  const handleNativeLoadedMetadata = useCallback((el: HTMLMediaElement | null) => {
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDurationSec(el.duration);
    }
    const handoffSec = pendingResumeSecRef.current;
    if (handoffSec !== null && handoffSec > 1 && (!el.duration || el.duration > handoffSec + 1)) {
      el.currentTime = handoffSec;
      if (dualAudioRef.current && isDualTrackActive) {
        dualAudioRef.current.currentTime = handoffSec;
      }
      pendingResumeSecRef.current = null;
    } else if (savedPositionMs > 3000 && el.duration > savedPositionMs / 1000 + 5) {
      const target = savedPositionMs / 1000;
      el.currentTime = target;
      if (dualAudioRef.current && isDualTrackActive) {
        dualAudioRef.current.currentTime = target;
      }
    }
    el.playbackRate = playbackSpeed;
    if (isDualTrackActive) {
      // Video element stays muted while companion high-quality audio track plays
      el.muted = true;
      el.volume = 0;
      if (dualAudioRef.current) {
        dualAudioRef.current.playbackRate = playbackSpeed;
        dualAudioRef.current.volume = volume;
        dualAudioRef.current.muted = isMuted;
      }
    } else {
      el.volume = volume;
      el.muted = isMuted;
    }
  }, [savedPositionMs, playbackSpeed, volume, isMuted, isDualTrackActive]);

  const activeAudioCandidate: AudioCandidate | null = offlineMediaUrl
    ? {
        src: offlineMediaUrl,
        mimeType: 'audio/mp4',
        qualityLabel: offlineFormatLabel || 'Offline',
        source: 'direct',
        clientType: 'OFFLINE'
      }
    : audioCandidates[audioCandidateIndex] || null;

  // Keep hidden audio host strictly for Audio-Only mode so minimizing video never unmounts/restarts the live player
  const isBackgroundAudioActive = Boolean(video) && isAudioOnly;

  const useNativeAudioHost =
    isBackgroundAudioActive &&
    Boolean(activeAudioCandidate) &&
    !audioEngineFailed &&
    (Boolean(offlineMediaUrl) || isAudioOnly || engineMode === 'HTML5_NATIVE');

  // Browser-direct Piped audio rescue (bypasses server/datacenter IP 403s on Vercel!)
  const tryDirectPipedAudioFallback = useCallback(async () => {
    if (!video || audioDirectFetchingRef.current || audioDirectTried) {
      setAudioEngineFailed(true);
      setEngineMode('YOUTUBE_EMBED_FALLBACK');
      setNativeErrorHint('Direct audio blocked for this video. Playing via embed (keep screen on).');
      return;
    }
    audioDirectFetchingRef.current = true;
    setAudioDirectTried(true);
    try {
      const directStreams = await apiFetchDirectAudioStreams(video.id, apiInstanceUrl);
      const directCandidates = buildRankedAudioCandidates(directStreams, 'direct');
      if (directCandidates.length > 0) {
        setAudioCandidates((prev) => {
          const nextIdx = prev.length;
          setAudioCandidateIndex(nextIdx);
          return [...prev, ...directCandidates];
        });
        setEngineMode('HTML5_NATIVE');
        setAudioEngineFailed(false);
        return;
      }
    } catch {
      // fall through to embed fallback
    } finally {
      audioDirectFetchingRef.current = false;
    }
    setAudioEngineFailed(true);
    setEngineMode('YOUTUBE_EMBED_FALLBACK');
    setNativeErrorHint('Direct audio unavailable for this video. Using embed fallback (keep screen on).');
  }, [video, audioDirectTried, apiInstanceUrl]);

  // Trigger direct Piped audio immediately if backend returned 0 audioStreams while in Audio-Only mode
  useEffect(() => {
    if (offlineMediaUrl || !video || !isAudioOnly || isLoading || !streamDetails || streamDetails.videoId !== video.id) return;
    if (audioCandidates.length === 0 && !audioDirectTried) {
      void tryDirectPipedAudioFallback();
    }
  }, [offlineMediaUrl, video, isAudioOnly, isLoading, streamDetails, audioCandidates.length, audioDirectTried, tryDirectPipedAudioFallback]);

  // Advance to the next ranked audio candidate (proxy M4A -> proxy WebM -> browser-direct Piped -> embed)
  const advanceAudioCandidate = useCallback(() => {
    if (!video || offlineMediaUrl) return;
    // Ignore errors from the tiny silent unlock WAV
    const el = nativeAudioRef.current;
    if (el?.getAttribute('src')?.startsWith('data:audio/wav')) return;

    if (currentSecRef.current > 1) {
      pendingResumeSecRef.current = currentSecRef.current;
    }
    const nextIndex = audioCandidateIndex + 1;
    if (nextIndex < audioCandidates.length) {
      setAudioCandidateIndex(nextIndex);
      return;
    }
    void tryDirectPipedAudioFallback();
  }, [video, offlineMediaUrl, audioCandidateIndex, audioCandidates.length, tryDirectPipedAudioFallback]);

  // Retry direct audio manually from Audio-Only fallback banner
  const handleRetryDirectAudio = useCallback(() => {
    if (!video) return;
    unlockAudioElement();
    setAudioEngineFailed(false);
    setAudioDirectTried(false);
    setAudioCandidateIndex(0);
    setNativeErrorHint(null);
    if (audioCandidates.length > 0) {
      setEngineMode('HTML5_NATIVE');
    } else {
      void tryDirectPipedAudioFallback();
    }
  }, [video, audioCandidates.length, unlockAudioElement, tryDirectPipedAudioFallback]);

  // Smart Failover Ladder: Dual-Track HD -> Muxed 360p -> Chromeless Cinema Embed
  const handleNativeVideoError = useCallback(() => {
    if (offlineMediaUrl || isAudioOnly || engineMode !== 'HTML5_NATIVE') return;
    if (selectedVideoStream?.isVideoOnly && !failedDualStreamRef.current) {
      failedDualStreamRef.current = true;
      const muxedFallback = streamDetails?.videoStreams.find((s) => !s.isVideoOnly && s.url);
      if (muxedFallback) {
        if (currentSecRef.current > 1) pendingResumeSecRef.current = currentSecRef.current;
        setSelectedVideoStream(muxedFallback);
        setNativeErrorHint(null);
        return;
      }
    }
    setNativeErrorHint(null);
    setUseNoCookie(true);
    setEngineMode('YOUTUBE_EMBED_FALLBACK');
  }, [engineMode, isAudioOnly, offlineMediaUrl, selectedVideoStream?.isVideoOnly, streamDetails?.videoStreams]);

  // Dual-Track A/V drift correction & buffer sync loop (runs continuously while playing, even in miniplayer)
  useEffect(() => {
    if (!isDualTrackActive) {
      setAvDriftMs(null);
      return;
    }
    const timer = window.setInterval(() => {
      const vid = nativeVideoRef.current;
      const aud = dualAudioRef.current;
      if (!vid || !aud) return;
      const drift = vid.currentTime - aud.currentTime;
      setAvDriftMs(Math.round(drift * 1000));
      if (Math.abs(drift) > 0.24 && vid.readyState >= 2 && aud.readyState >= 2) {
        aud.currentTime = vid.currentTime;
      }
      if (!vid.paused && aud.paused && aud.readyState >= 2) {
        aud.play().catch(() => {});
      } else if (vid.paused && !aud.paused) {
        aud.pause();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isDualTrackActive]);

  // Watchdog for stalled native audio (advances candidate cleanly instead of silently failing!)
  useEffect(() => {
    if (offlineMediaUrl || !video || !useNativeAudioHost || !activeAudioCandidate) return;
    const timer = window.setTimeout(() => {
      const el = nativeAudioRef.current;
      if (el && el.readyState < 2 && el.getAttribute('src') === activeAudioCandidate.src) {
        advanceAudioCandidate();
      }
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [offlineMediaUrl, video?.id, useNativeAudioHost, activeAudioCandidate?.src, advanceAudioCandidate]);

  // 9s stalled/buffering watchdog for native video playback (allows high-bitrate 1080p buffers)
  useEffect(() => {
    if (offlineMediaUrl || !video || isAudioOnly || engineMode !== 'HTML5_NATIVE' || !selectedVideoStream) return;
    const timer = window.setTimeout(() => {
      const el = nativeVideoRef.current;
      if (el && el.readyState < 2) {
        handleNativeVideoError();
      }
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [video?.id, engineMode, isAudioOnly, selectedVideoStream?.url, handleNativeVideoError]);

  // SponsorBlock check (works for both Native HTML5 and YouTube IFrame Embed via postMessage!)
  const checkSponsorBlock = useCallback(
    (posSeconds: number) => {
      if (!sponsorSegments.length) return;
      const hit = sponsorSegments.find(
        (seg) =>
          !skippedUuidsRef.current.has(seg.uuid) &&
          posSeconds >= seg.startSeconds &&
          posSeconds < seg.endSeconds - 0.5
      );
      if (!hit) return;
      skippedUuidsRef.current.add(hit.uuid);
      if (engineMode === 'HTML5_NATIVE' || useNativeAudioHost) {
        const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
        if (el) el.currentTime = hit.endSeconds;
        if (!useNativeAudioHost && isDualTrackActive && dualAudioRef.current) {
          dualAudioRef.current.currentTime = hit.endSeconds;
        }
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [hit.endSeconds, true] }),
          '*'
        );
      }
      setSkippedNotice({ segment: hit, returnPositionMs: Math.floor(posSeconds * 1000) });
    },
    [sponsorSegments, engineMode, useNativeAudioHost, isDualTrackActive]
  );

  // Save watch position periodically
  const reportProgress = useCallback(
    (sec: number) => {
      if (!video || !Number.isFinite(sec)) return;
      setCurrentSec(sec);
      checkSponsorBlock(sec);
      if (Math.abs(sec - lastSavedSecRef.current) >= 4 && sec > 2) {
        lastSavedSecRef.current = sec;
        onUpdatePosition(video.id, Math.floor(sec * 1000));
      }
    },
    [video, checkSponsorBlock, onUpdatePosition]
  );

  // Listen to YouTube IFrame postMessage events for SponsorBlock + progress + Auto-Play Next in Embed Mode
  useEffect(() => {
    if (engineMode === 'HTML5_NATIVE' || !video) return;
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin &&
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const data = JSON.parse(event.data);
        // Auto-start YouTube fallback iframe immediately onReady (muting once if browser blocks unmuted autoplay)
        if (data?.event === 'onReady') {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
          if (embedAutoMuteTimerRef.current) window.clearTimeout(embedAutoMuteTimerRef.current);
          embedAutoMuteTimerRef.current = window.setTimeout(() => {
            const genuinelyBlocked =
              Boolean(streamDetails?.requiresSignIn) &&
              streamDetails?.playabilityReason !== 'BOT_CHECK';
            if (!isPlayingRef.current && !genuinelyBlocked) {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'mute', args: [] }),
                '*'
              );
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                '*'
              );
              setIsMuted(true);
              setAutoMutedByPolicy(true);
            }
          }, 1200);
          return;
        }
        // Handle YouTube IFrame API errors (Error 2, 5, 100, 101, 150, 152, 153) automatically
        if (data?.event === 'onError') {
          const code = Number(data.info) || 150;
          setIsPlaying(false);
          setIsBuffering(false);
          const genuinelyBlocked =
            Boolean(streamDetails?.requiresSignIn) &&
            streamDetails?.playabilityReason !== 'BOT_CHECK';
          if (engineMode === 'YOUTUBE_EMBED_FALLBACK' && useNoCookie && !genuinelyBlocked) {
            setNativeErrorHint(null);
            setUseNoCookie(false);
            setEngineMode('YOUTUBE_WEB_FALLBACK');
          } else {
            setEmbedErrorCode(code);
            setNativeErrorHint(null);
          }
          return;
        }
        if (data?.event === 'infoDelivery' && data.info) {
          if (typeof data.info.currentTime === 'number') {
            reportProgress(data.info.currentTime);
          }
          if (typeof data.info.duration === 'number' && data.info.duration > 0) {
            setDurationSec(data.info.duration);
          }
          if (typeof data.info.videoLoadedFraction === 'number') {
            const total =
              typeof data.info.duration === 'number' && data.info.duration > 0
                ? data.info.duration
                : durationSec;
            if (total > 0) setBufferedSec(data.info.videoLoadedFraction * total);
          }
          if (typeof data.info.playerState === 'number') {
            const st = data.info.playerState;
            setIsPlaying(st === 1);
            setIsBuffering(st === 3);
            if (st === 1) {
              if (embedAutoMuteTimerRef.current) {
                window.clearTimeout(embedAutoMuteTimerRef.current);
                embedAutoMuteTimerRef.current = null;
              }
              setHasStartedPlayback(true);
              setHasEnded(false);
            } else if (st === 0) {
              if (isLooping) {
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
                  '*'
                );
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                  '*'
                );
              } else {
                setHasEnded(true);
              }
            }
          }
        }
      } catch {
        // ignore unrelated postMessage payloads
      }
    };
    window.addEventListener('message', onMessage);

    // Periodically ping listening state so YouTube sends infoDelivery events
    const ping = window.setInterval(() => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening' }),
        '*'
      );
    }, 1500);

    return () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(ping);
      if (embedAutoMuteTimerRef.current) {
        window.clearTimeout(embedAutoMuteTimerRef.current);
        embedAutoMuteTimerRef.current = null;
      }
    };
  }, [engineMode, video, reportProgress, autoPlayNext, streamDetails, onPlayVideo, isAudioOnly, isLooping, useNoCookie, durationSec]);

  // Apply playback speed & volume to native media (including dual-track audio)
  useEffect(() => {
    if (useNativeAudioHost) {
      const el = nativeAudioRef.current;
      if (el) {
        el.playbackRate = playbackSpeed;
        el.volume = volume;
        el.muted = isMuted;
      }
    } else if (engineMode === 'HTML5_NATIVE') {
      const vid = nativeVideoRef.current;
      const aud = dualAudioRef.current;
      if (vid) {
        vid.playbackRate = playbackSpeed;
        if (isDualTrackActive) {
          vid.muted = true;
          vid.volume = 0;
        } else {
          vid.volume = volume;
          vid.muted = isMuted;
        }
      }
      if (aud && isDualTrackActive) {
        aud.playbackRate = playbackSpeed;
        aud.volume = volume;
        aud.muted = isMuted;
      }
    } else {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [playbackSpeed] }),
        '*'
      );
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: isMuted ? 'mute' : 'unMute', args: [] }),
        '*'
      );
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'setVolume', args: [Math.round(volume * 100)] }),
        '*'
      );
    }
  }, [playbackSpeed, volume, isMuted, useNativeAudioHost, engineMode, isDualTrackActive]);

  const togglePlayPause = useCallback(() => {
    setHasEnded(false);
    if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
      const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
      if (!el) return;
      if (el.paused) {
        el.play().catch(() => {});
        if (isDualTrackActive && dualAudioRef.current) {
          dualAudioRef.current.currentTime = el.currentTime;
          dualAudioRef.current.play().catch(() => {});
        }
        setIsPlaying(true);
      } else {
        el.pause();
        if (isDualTrackActive && dualAudioRef.current) {
          dualAudioRef.current.pause();
        }
        setIsPlaying(false);
      }
    } else {
      const func = isPlaying ? 'pauseVideo' : 'playVideo';
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
      setHasStartedPlayback(true);
      setIsPlaying(!isPlaying);
    }
  }, [engineMode, isAudioOnly, isPlaying, useNativeAudioHost, isDualTrackActive]);

  const seekToSeconds = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, durationSec > 0 ? Math.min(sec, durationSec) : sec);
      setHasEnded(false);
      if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
        const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
        if (el) el.currentTime = clamped;
        if (isDualTrackActive && dualAudioRef.current) {
          dualAudioRef.current.currentTime = clamped;
        }
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [clamped, true] }),
          '*'
        );
      }
      setCurrentSec(clamped);
      currentSecRef.current = clamped;
    },
    [engineMode, isAudioOnly, durationSec, useNativeAudioHost, isDualTrackActive]
  );

  // Fullscreen handler
  const toggleFullscreen = useCallback(() => {
    const el = viewportContainerRef.current;
    if (!document.fullscreenElement && el?.requestFullscreen) {
      el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen((p) => !p));
    } else if (document.fullscreenElement) {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => setIsFullscreen(false));
    } else {
      setIsFullscreen((p) => !p);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts when expanded (full studio controls + 0-9 percentage seek)
  useEffect(() => {
    if (!video || isMinimized) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'j' || e.key === 'ArrowLeft') {
        seekToSeconds(currentSec - 10);
      } else if (e.key.toLowerCase() === 'l' || e.key === 'ArrowRight') {
        seekToSeconds(currentSec + 10);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
        setIsMuted(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume((v) => Math.max(0, Number((v - 0.05).toFixed(2))));
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 't') {
        setIsTheater((t) => !t);
      } else if (/^[0-9]$/.test(e.key) && durationSec > 0) {
        seekToSeconds((Number(e.key) / 10) * durationSec);
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [video, isMinimized, togglePlayPause, seekToSeconds, currentSec, toggleFullscreen, isFullscreen, durationSec]);

  // Playlist Queue navigation (keeps &list= active and skips cleanly past restricted videos)
  const playlistVideos = useMemo(() => activePlaylist?.videos || [], [activePlaylist]);
  const matchedPlaylistIdx = useMemo(() => {
    if (!video || playlistVideos.length === 0) return -1;
    return playlistVideos.findIndex((item) => item.id === video.id);
  }, [playlistVideos, video]);

  const playlistPrevEntry = useMemo(() => {
    if (playlistVideos.length === 0) return null;
    if (matchedPlaylistIdx > 0) {
      return { video: playlistVideos[matchedPlaylistIdx - 1], index1Based: matchedPlaylistIdx };
    }
    if (matchedPlaylistIdx === -1 && activePlaylistIndexHint && activePlaylistIndexHint > 1) {
      const idx = Math.min(activePlaylistIndexHint - 2, playlistVideos.length - 1);
      if (idx >= 0) return { video: playlistVideos[idx], index1Based: idx + 1 };
    }
    return null;
  }, [playlistVideos, matchedPlaylistIdx, activePlaylistIndexHint]);

  const playlistNextEntry = useMemo(() => {
    if (playlistVideos.length === 0) return null;
    if (matchedPlaylistIdx >= 0 && matchedPlaylistIdx < playlistVideos.length - 1) {
      return { video: playlistVideos[matchedPlaylistIdx + 1], index1Based: matchedPlaylistIdx + 2 };
    }
    if (matchedPlaylistIdx === -1) {
      const hint0 = Math.max(0, Math.min((activePlaylistIndexHint || 1) - 1, playlistVideos.length - 1));
      const candidate = playlistVideos[hint0] || playlistVideos[0];
      if (candidate && candidate.id !== video?.id) {
        return { video: candidate, index1Based: hint0 + 1 };
      }
    }
    return null;
  }, [playlistVideos, matchedPlaylistIdx, activePlaylistIndexHint, video?.id]);

  // Smoothly scroll the active video row into view inside the queue panel only
  useEffect(() => {
    if (playlistCollapsed || isMinimized || matchedPlaylistIdx < 0) return;
    const container = playlistScrollRef.current;
    const row = activeQueueItemRef.current;
    if (!container || !row) return;
    const targetTop = Math.max(0, row.offsetTop - container.clientHeight / 2 + row.clientHeight / 2);
    container.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [matchedPlaylistIdx, playlistCollapsed, isMinimized, activePlaylist?.id]);

  // Reset collapse state when opening a different playlist
  useEffect(() => {
    if (activePlaylistId) setPlaylistCollapsed(false);
  }, [activePlaylistId]);

  const playFromQueueOrFallback = useCallback(
    (entry: { video: VideoItem; index1Based: number } | null) => {
      if (!entry) return;
      if (onPlayPlaylistVideo) {
        onPlayPlaylistVideo(entry.video, isAudioOnly, entry.index1Based);
      } else {
        onPlayVideo(entry.video, isAudioOnly);
      }
    },
    [onPlayPlaylistVideo, onPlayVideo, isAudioOnly]
  );

  // Warm up server self-cookie anonymous YouTube visitor session once on mount
  useEffect(() => {
    void fetch('/api/session/self', { credentials: 'include' }).catch(() => {});
  }, []);

  // Reset consecutive auto-skip counter once a video starts playing normally
  useEffect(() => {
    if (hasStartedPlayback) {
      autoSkippedRestrictedCountRef.current = 0;
    }
  }, [hasStartedPlayback]);

  // Reset skip tracker when switching playlists
  useEffect(() => {
    autoSkippedIdsRef.current.clear();
    autoSkippedRestrictedCountRef.current = 0;
  }, [activePlaylistId]);

  // Auto-skip genuinely restricted items inside a playlist so playback continues smoothly
  useEffect(() => {
    if (
      !video ||
      !autoPlayNext ||
      offlineMediaUrl ||
      !playlistNextEntry ||
      !streamDetails ||
      streamDetails.videoId !== video.id ||
      !streamDetails.requiresSignIn ||
      streamDetails.playabilityReason === 'BOT_CHECK' ||
      streamDetails.videoStreams.length > 0
    ) {
      return;
    }
    if (autoSkippedIdsRef.current.has(video.id) || autoSkippedRestrictedCountRef.current >= 3) {
      return;
    }
    const timer = window.setTimeout(() => {
      autoSkippedIdsRef.current.add(video.id);
      autoSkippedRestrictedCountRef.current += 1;
      playFromQueueOrFallback(playlistNextEntry);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [video, autoPlayNext, offlineMediaUrl, playlistNextEntry, streamDetails, playFromQueueOrFallback]);

  // PWA Background Play: Full Media Session API for lock-screen notification & Bluetooth controls
  const playNextTrack = useCallback(() => {
    if (playlistNextEntry) {
      playFromQueueOrFallback(playlistNextEntry);
      return;
    }
    const next = streamDetails?.relatedVideos?.find((r) => r.id !== video?.id);
    if (next) onPlayVideo(next, isAudioOnly);
  }, [playlistNextEntry, playFromQueueOrFallback, streamDetails?.relatedVideos, video?.id, onPlayVideo, isAudioOnly]);

  const effectiveOnPlayPrevious = useCallback(() => {
    if (playlistPrevEntry) {
      playFromQueueOrFallback(playlistPrevEntry);
      return;
    }
    if (onPlayPrevious) onPlayPrevious();
  }, [playlistPrevEntry, playFromQueueOrFallback, onPlayPrevious]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!video) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    const artistName = streamDetails?.channelName || video.channelName || 'LiveTube';
    const thumb = video.thumbnailUrl || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: streamDetails?.title || video.title,
        artist: artistName,
        album: 'LiveTube',
        artwork: [
          { src: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`, sizes: '320x180', type: 'image/jpeg' },
          { src: thumb, sizes: '480x360', type: 'image/jpeg' },
          { src: `https://i.ytimg.com/vi/${video.id}/sddefault.jpg`, sizes: '640x480', type: 'image/jpeg' }
        ]
      });
    } catch {
      // ignore unsupported artwork options
    }
  }, [video, streamDetails?.title, streamDetails?.channelName]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !video) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying, video]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !video) return;
    if (durationSec > 0 && Number.isFinite(currentSec) && typeof navigator.mediaSession.setPositionState === 'function') {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationSec,
          playbackRate: playbackSpeed,
          position: Math.max(0, Math.min(currentSec, durationSec))
        });
      } catch {
        // ignore invalid position state
      }
    }
  }, [currentSec, durationSec, playbackSpeed, video]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !video) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // action unsupported on this browser
      }
    };

    safeSet('play', () => {
      if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
        const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
        el?.play().catch(() => {});
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      }
      setIsPlaying(true);
    });
    safeSet('pause', () => {
      if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
        const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
        el?.pause();
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
          '*'
        );
      }
      setIsPlaying(false);
    });
    safeSet('seekbackward', (details) => seekToSeconds(currentSecRef.current - (details.seekOffset ?? 10)));
    safeSet('seekforward', (details) => seekToSeconds(currentSecRef.current + (details.seekOffset ?? 10)));
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekToSeconds(details.seekTime);
    });
    safeSet('nexttrack', () => playNextTrack());
    safeSet('previoustrack', () => {
      if (currentSecRef.current > 4 || (!playlistPrevEntry && !onPlayPrevious)) {
        seekToSeconds(0);
      } else {
        effectiveOnPlayPrevious();
      }
    });
    safeSet('stop', () => {
      onClose();
    });

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
      safeSet('seekto', null);
      safeSet('nexttrack', null);
      safeSet('previoustrack', null);
      safeSet('stop', null);
    };
  }, [video, engineMode, isAudioOnly, useNativeAudioHost, seekToSeconds, playNextTrack, playlistPrevEntry, onPlayPrevious, effectiveOnPlayPrevious, onClose]);

  // Keep background audio resilient when app moves to background/screen locks
  useEffect(() => {
    if (!video) return;
    const onVisibility = () => {
      if (!document.hidden || !backgroundPlayEnabled) return;
      if (useNativeAudioHost && nativeAudioRef.current && isPlaying) {
        nativeAudioRef.current.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [video, backgroundPlayEnabled, useNativeAudioHost, isPlaying]);

  // Automatically sync playback when activeAudioCandidate changes inside the permanent <audio> element
  useEffect(() => {
    const el = nativeAudioRef.current;
    if (!el) return;
    if (useNativeAudioHost && activeAudioCandidate) {
      el.volume = volume;
      el.muted = isMuted;
      el.playbackRate = playbackSpeed;
      if (isPlaying) {
        el.play().catch(() => {});
      }
    } else if (!useNativeAudioHost && el.getAttribute('src') && !el.getAttribute('src')?.startsWith('data:audio/wav')) {
      el.pause();
    }
  }, [useNativeAudioHost, activeAudioCandidate?.src, isPlaying, volume, isMuted, playbackSpeed]);

  const chapters = useMemo(
    () => extractVideoChapters(streamDetails?.description || video?.description || ''),
    [streamDetails?.description, video?.description]
  );

  const embedHost =
    engineMode === 'YOUTUBE_WEB_FALLBACK' || !useNoCookie
      ? 'https://www.youtube.com'
      : 'https://www.youtube-nocookie.com';

  // Memoize embedSrc so savedPositionMs updates never mutate the iframe URL mid-playback
  const embedSrc = useMemo(() => {
    if (!video) return '';
    const startSec = initialStartSecRef.current;
    const startParam = startSec > 3 ? `&start=${startSec}` : '';
    const chromeParams = interactiveEmbed
      ? 'controls=1&rel=0&playsinline=1&enablejsapi=1'
      : 'controls=0&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&playsinline=1&enablejsapi=1';
    const safeOrigin =
      typeof window !== 'undefined' && /^https?:\/\//.test(window.location.origin)
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    return `${embedHost}/embed/${video.id}?autoplay=1&playsinline=1&${chromeParams}${safeOrigin}${startParam}`;
  }, [video?.id, engineMode, embedHost, interactiveEmbed]);

  const nativeVideoSrc = offlineMediaUrl
    ? offlineMediaUrl
    : selectedVideoStream
    ? buildStreamProxyUrl(selectedVideoStream.url, selectedVideoStream.clientType)
    : '';

  const attemptNativeAutoplay = useCallback((el: HTMLVideoElement | null) => {
    if (!el || !video || isAudioOnly || engineMode !== 'HTML5_NATIVE') return;
    const srcKey = `${video.id}:${el.currentSrc || nativeVideoSrc}`;
    if (autoPlayAttemptedForSrcRef.current === srcKey) return;
    autoPlayAttemptedForSrcRef.current = srcKey;

    if (isDualTrackActive) {
      el.muted = true;
      el.volume = 0;
      const aud = dualAudioRef.current;
      el.play().catch(() => {});
      if (aud) {
        aud.currentTime = el.currentTime || 0;
        aud.muted = isMuted;
        aud.volume = volume;
        aud.play().catch((err) => {
          if (err?.name === 'NotAllowedError') {
            aud.muted = true;
            setIsMuted(true);
            setAutoMutedByPolicy(true);
            aud.play().catch(() => {});
          }
        });
      }
      return;
    }

    el.muted = isMuted;
    el.volume = volume;
    el.play().catch((err) => {
      if (err?.name === 'NotAllowedError') {
        el.muted = true;
        setIsMuted(true);
        setAutoMutedByPolicy(true);
        el.play().catch(() => {});
      }
    });
  }, [video?.id, isAudioOnly, engineMode, nativeVideoSrc, isDualTrackActive, isMuted, volume]);

  const handleUnmuteFromBanner = useCallback(() => {
    setAutoMutedByPolicy(false);
    setIsMuted(false);
    if (engineMode === 'HTML5_NATIVE') {
      if (isDualTrackActive && dualAudioRef.current) {
        dualAudioRef.current.muted = false;
        dualAudioRef.current.volume = volume > 0 ? volume : 1;
        dualAudioRef.current.play().catch(() => {});
      } else if (nativeVideoRef.current) {
        nativeVideoRef.current.muted = false;
        nativeVideoRef.current.volume = volume > 0 ? volume : 1;
      }
    } else if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
        '*'
      );
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'setVolume', args: [Math.round((volume > 0 ? volume : 1) * 100)] }),
        '*'
      );
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
    }
  }, [engineMode, isDualTrackActive, volume]);

  if (!video) return null;

  const channelId = streamDetails?.channelId || video.channelId;
  const channelName = streamDetails?.channelName || video.channelName;
  const channelAvatar = streamDetails?.channelAvatarUrl || video.channelAvatarUrl || '';
  const isSubscribed = Boolean(channelId && subscriptions.some((s) => s.channelId === channelId));
  const views = streamDetails && streamDetails.viewsCount >= 0 ? streamDetails.viewsCount : video.viewsCount;
  const uploadDate = streamDetails?.uploadDate || video.publishedText;
  const baseLikes = streamDetails?.likesCount ?? -1;
  const likeLabel =
    baseLikes > 0
      ? formatCompactNumber(liked ? baseLikes + 1 : baseLikes)
      : liked
      ? '1'
      : 'Like';

  const dualAudioSrc =
    isDualTrackActive && selectedAudioStream?.url
      ? buildStreamProxyUrl(selectedAudioStream.url, selectedAudioStream.clientType)
      : '';
  const isWaitingForStreamDetails =
    !offlineMediaUrl &&
    streamDetails?.videoId !== video.id &&
    (isLoading || engineMode === 'HTML5_NATIVE');
  const nativeAudioSrc = activeAudioCandidate?.src || '';

  const engineBadge = offlineMediaUrl
    ? `Offline · ${offlineFormatLabel || 'Local'}`
    : isAudioOnly
    ? useNativeAudioHost
      ? `Audio · ${activeAudioCandidate?.source === 'direct' ? 'Direct' : 'Proxy'} ${/mp4/i.test(activeAudioCandidate?.mimeType || '') ? 'M4A' : 'WebM'}`
      : 'Audio · Embed'
    : engineMode === 'HTML5_NATIVE'
    ? `${isDualTrackActive ? 'Direct HD' : 'Direct Proxy'}${selectedVideoStream ? ` · ${selectedVideoStream.qualityLabel}` : ''}`
    : engineMode === 'YOUTUBE_WEB_FALLBACK'
    ? 'Cinema Embed (Web)'
    : 'Cinema Embed';

  const cycleEngine = () => {
    setNativeErrorHint(null);
    if (isAudioOnly) {
      if (useNativeAudioHost) {
        advanceAudioCandidate();
      } else {
        handleRetryDirectAudio();
      }
      return;
    }
    if (engineMode === 'HTML5_NATIVE') {
      setUseNoCookie(true);
      setEngineMode('YOUTUBE_EMBED_FALLBACK');
    } else if (engineMode === 'YOUTUBE_EMBED_FALLBACK') {
      setUseNoCookie(false);
      setEngineMode('YOUTUBE_WEB_FALLBACK');
    } else if (selectedVideoStream) {
      setEngineMode('HTML5_NATIVE');
    } else {
      setUseNoCookie(true);
      setEngineMode('YOUTUBE_EMBED_FALLBACK');
    }
  };

  // ONE permanent gesture-unlocked <audio> element kept mounted across Expanded / Popup / Minimized
  // so mobile browsers preserve autoplay permission and lock-screen audio NEVER restarts!
  const shouldMountHiddenAudioIframe =
    isBackgroundAudioActive && !useNativeAudioHost;

  const persistentAudioHost = (
    <>
      <audio
        ref={nativeAudioRef}
        src={useNativeAudioHost && nativeAudioSrc ? nativeAudioSrc : undefined}
        playsInline
        preload="auto"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (el.getAttribute('src')?.startsWith('data:audio/wav')) return;
          handleNativeLoadedMetadata(el);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.getAttribute('src')?.startsWith('data:audio/wav')) return;
          reportProgress(el.currentTime);
        }}
        onPlay={(e) => {
          if (e.currentTarget.getAttribute('src')?.startsWith('data:audio/wav')) return;
          setIsPlaying(true);
        }}
        onPause={(e) => {
          if (e.currentTarget.getAttribute('src')?.startsWith('data:audio/wav')) return;
          if (useNativeAudioHost) setIsPlaying(false);
        }}
        onEnded={(e) => {
          if (e.currentTarget.getAttribute('src')?.startsWith('data:audio/wav')) return;
          if (isLooping) {
            e.currentTarget.currentTime = 0;
            e.currentTarget.play().catch(() => {});
          } else if (autoPlayNext) {
            playNextTrack();
          } else {
            setHasEnded(true);
          }
        }}
        onError={advanceAudioCandidate}
        className="hidden"
      />
      {/* Companion high-quality audio element for Dual-Track HD native video playback */}
      {isDualTrackActive && dualAudioSrc && (
        <audio
          ref={dualAudioRef}
          src={dualAudioSrc}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const aud = e.currentTarget;
            aud.playbackRate = playbackSpeed;
            aud.volume = volume;
            aud.muted = isMuted;
            const vid = nativeVideoRef.current;
            if (vid && vid.currentTime > 0.3) {
              aud.currentTime = vid.currentTime;
            }
          }}
          onCanPlay={(e) => {
            const vid = nativeVideoRef.current;
            if (vid && !vid.paused && e.currentTarget.paused) {
              e.currentTarget.currentTime = vid.currentTime;
              e.currentTarget.play().catch(() => {});
            }
          }}
          onWaiting={() => {
            setIsBuffering(true);
            if (nativeVideoRef.current && !nativeVideoRef.current.paused) {
              nativeVideoRef.current.pause();
            }
          }}
          onPlaying={() => {
            setIsBuffering(false);
            if (isPlaying && nativeVideoRef.current?.paused) {
              nativeVideoRef.current.play().catch(() => {});
            }
          }}
          onError={() => handleNativeVideoError()}
          className="hidden"
        />
      )}
      {shouldMountHiddenAudioIframe && (
        <iframe
          ref={iframeRef}
          key={`persist_bg_iframe_${video.id}_${embedHost}`}
          src={embedSrc}
          title={video.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          className="fixed w-px h-px opacity-0 pointer-events-none bottom-0 right-0"
        />
      )}
    </>
  );

  const nextRelatedVideo =
    playlistNextEntry?.video ||
    (streamDetails?.relatedVideos || []).find((r) => r.id !== video.id) ||
    null;

  const cinemaStats: CinemaStats = {
    engineLabel: isDualTrackActive
      ? 'Dual-Track HD Proxy'
      : engineMode === 'HTML5_NATIVE'
      ? offlineMediaUrl
        ? 'Offline Storage'
        : 'Direct Muxed Proxy'
      : engineMode === 'YOUTUBE_WEB_FALLBACK'
      ? 'Cinema Embed (Web)'
      : 'Cinema Embed (No-Cookie)',
    resolution:
      isAudioOnly
        ? 'Audio Only'
        : selectedVideoStream && engineMode === 'HTML5_NATIVE'
        ? selectedVideoStream.qualityLabel
        : 'Adaptive HD',
    codec:
      isAudioOnly
        ? /mp4/i.test(activeAudioCandidate?.mimeType || '')
          ? 'AAC / M4A'
          : 'Opus / WebM'
        : selectedVideoStream && engineMode === 'HTML5_NATIVE'
        ? `${selectedVideoStream.codec || selectedVideoStream.mimeType}`
        : 'IFrame H.264 / VP9',
    fps: engineMode === 'HTML5_NATIVE' && selectedVideoStream ? selectedVideoStream.fps : 0,
    bufferedAhead: Math.max(0, bufferedSec - currentSec),
    driftMs: isDualTrackActive ? avDriftMs : null,
    droppedFrames:
      engineMode === 'HTML5_NATIVE' && nativeVideoRef.current
        ? (nativeVideoRef.current as any).getVideoPlaybackQuality?.()?.droppedVideoFrames ?? null
        : null,
    isDualTrack: isDualTrackActive
  };

  const handleShareTimestamp = (sec: number) => {
    const url = `${window.location.origin}/watch?v=${encodeURIComponent(video.id)}${sec > 2 ? `&t=${sec}` : ''}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    } else {
      onShare(video);
    }
  };

  const handleReplay = () => {
    setHasEnded(false);
    seekToSeconds(0);
    if (engineMode === 'HTML5_NATIVE' && !isAudioOnly) {
      nativeVideoRef.current?.play().catch(() => {});
      if (isDualTrackActive && dualAudioRef.current) {
        dualAudioRef.current.currentTime = 0;
        dualAudioRef.current.play().catch(() => {});
      }
    } else if (useNativeAudioHost) {
      nativeAudioRef.current?.play().catch(() => {});
    } else {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
    }
    setIsPlaying(true);
  };

  const handleSelectStream = (stream: VideoStreamOption) => {
    const sec = currentSecRef.current;
    if (sec > 1) pendingResumeSecRef.current = sec;
    handleSwitchAudioOnly(false);
    failedDualStreamRef.current = false;
    setSelectedVideoStream(stream);
    setEngineMode('HTML5_NATIVE');
    setNativeErrorHint(null);
  };

  const renderViewport = (compactPopup = false) => (
    <CinemaPlayer
      video={video}
      channelName={channelName}
      channelAvatar={channelAvatar}
      engineMode={engineMode}
      isAudioOnly={isAudioOnly}
      isDualTrack={isDualTrackActive}
      isCompactPopup={compactPopup}
      isWaitingForStream={isWaitingForStreamDetails}
      isLoading={isLoading}
      isBuffering={isBuffering}
      isPlaying={isPlaying}
      hasStartedPlayback={hasStartedPlayback}
      hasEnded={hasEnded}
      isMuted={isMuted}
      volume={volume}
      currentSec={currentSec}
      durationSec={durationSec}
      bufferedSec={bufferedSec}
      playbackSpeed={playbackSpeed}
      isLooping={isLooping}
      isTheater={isTheater}
      isFullscreen={isFullscreen}
      ambientGlow={ambientGlow}
      aspectFit={aspectFit}
      interactiveEmbed={interactiveEmbed}
      showStats={showStats}
      offlineMediaUrl={offlineMediaUrl}
      offlineFormatLabel={offlineFormatLabel}
      useNativeAudioHost={useNativeAudioHost}
      selectedVideoStream={selectedVideoStream}
      availableVideoStreams={(streamDetails?.videoStreams || []).filter((s) =>
        selectedAudioStream ? true : !s.isVideoOnly
      )}
      sponsorSegments={sponsorSegments}
      chapters={chapters}
      nextVideo={nextRelatedVideo}
      autoPlayNext={autoPlayNext}
      embedSrc={embedSrc}
      embedHost={embedHost}
      nativeVideoSrc={nativeVideoSrc}
      stats={cinemaStats}
      embedErrorCode={embedErrorCode}
      autoMutedByPolicy={autoMutedByPolicy}
      onUnmuteFromBanner={handleUnmuteFromBanner}
      requiresSignIn={Boolean(streamDetails?.videoId === video.id && streamDetails.requiresSignIn)}
      playabilityReason={streamDetails?.videoId === video.id ? streamDetails.playabilityReason : null}
      playabilityMessage={streamDetails?.videoId === video.id ? streamDetails.playabilityMessage : null}
      onRetryStream={
        onRetryStream
          ? () => {
              setEmbedErrorCode(null);
              setNativeErrorHint(null);
              onRetryStream();
            }
          : undefined
      }
      nativeVideoRef={nativeVideoRef}
      iframeRef={iframeRef}
      viewportContainerRef={viewportContainerRef}
      onTogglePlayPause={togglePlayPause}
      onSeek={seekToSeconds}
      onSetVolume={(v) => {
        setVolume(v);
        if (v > 0 && isMuted) {
          setIsMuted(false);
          setAutoMutedByPolicy(false);
        }
        if (v === 0) setIsMuted(true);
      }}
      onToggleMute={() => {
        setAutoMutedByPolicy(false);
        setIsMuted((m) => !m);
      }}
      onSetSpeed={setPlaybackSpeed}
      onToggleLoop={() => setIsLooping((l) => !l)}
      onToggleTheater={() => setIsTheater((t) => !t)}
      onToggleFullscreen={toggleFullscreen}
      onTogglePopup={() => {
        setIsPopup(true);
        handleMinimizeAction(true);
      }}
      onToggleAudioOnly={handleSwitchAudioOnly}
      onToggleAmbientGlow={() => setAmbientGlow((g) => !g)}
      onToggleAspectFit={() => setAspectFit((a) => (a === 'contain' ? 'cover' : 'contain'))}
      onToggleInteractiveEmbed={() => setInteractiveEmbed((i) => !i)}
      onToggleStats={() => setShowStats((s) => !s)}
      onSelectStream={handleSelectStream}
      onCycleEngine={cycleEngine}
      onRetryDirectAudio={handleRetryDirectAudio}
      onPlayNext={playNextTrack}
      onPlayPrevious={playlistPrevEntry || onPlayPrevious ? effectiveOnPlayPrevious : undefined}
      onReplay={handleReplay}
      onShareTimestamp={handleShareTimestamp}
      onNativeLoadedMetadata={(el) => {
        handleNativeLoadedMetadata(el);
        attemptNativeAutoplay(el as HTMLVideoElement);
      }}
      onNativeTimeUpdate={(sec) => reportProgress(sec)}
      onNativePlay={() => {
        setIsPlaying(true);
        setHasStartedPlayback(true);
        setHasEnded(false);
        setIsBuffering(false);
        if (isDualTrackActive && dualAudioRef.current && dualAudioRef.current.paused) {
          dualAudioRef.current.currentTime = nativeVideoRef.current?.currentTime || 0;
          dualAudioRef.current.play().catch(() => {});
        }
      }}
      onNativePause={() => {
        setIsPlaying(false);
        if (isDualTrackActive && dualAudioRef.current && !dualAudioRef.current.paused) {
          dualAudioRef.current.pause();
        }
      }}
      onNativeEnded={() => {
        if (isLooping) {
          handleReplay();
        } else {
          setIsPlaying(false);
          setHasEnded(true);
        }
      }}
      onNativeError={handleNativeVideoError}
      onNativeWaiting={() => setIsBuffering(true)}
      onNativeCanPlay={() => {
        setIsBuffering(false);
        attemptNativeAutoplay(nativeVideoRef.current);
      }}
      onNativeProgress={(el) => {
        if (el.buffered.length > 0) {
          setBufferedSec(el.buffered.end(el.buffered.length - 1));
        }
      }}
      onNativeSeeking={() => {
        if (isDualTrackActive && dualAudioRef.current && nativeVideoRef.current) {
          dualAudioRef.current.currentTime = nativeVideoRef.current.currentTime;
        }
      }}
      onNativeSeeked={() => {
        if (isDualTrackActive && dualAudioRef.current && nativeVideoRef.current) {
          dualAudioRef.current.currentTime = nativeVideoRef.current.currentTime;
        }
      }}
      onScreenLockChange={setIsScreenLocked}
    />
  );

  // SINGLE UNIFIED CONTAINER: Expanded Watch Page <-> YouTube Miniplayer <-> Draggable Popup
  // Keeps CinemaPlayer (<video> / dual-track <audio> / YouTube <iframe>) mounted at the EXACT same DOM slot
  // so minimizing, expanding, or popping out NEVER restarts or reloads playback!
  const related = (streamDetails?.relatedVideos || []).filter((r) => r.id !== video.id).slice(0, 20);
  const miniProgressPct = durationSec > 0 ? Math.min(100, Math.max(0, (currentSec / durationSec) * 100)) : 0;

  const handleMiniSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (durationSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekToSeconds(pct * durationSec);
  };

  // Smooth YouTube-style drag-down-to-minimize handlers (disabled when minimized, fullscreen, popup, or screen locked)
  const canDragToMinimize = !isMinimized && !isFullscreen && !isPopup && !isScreenLocked;

  const handleMinDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDragToMinimize) return;
    if (e.button === 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, [role="slider"], [data-no-drag="true"]')) return;
    minDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      engaged: false,
      pointerId: e.pointerId
    };
  };

  const handleMinDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = minDragRef.current;
    if (!st || !canDragToMinimize) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.engaged) {
      if (dy > 16 && dy > Math.abs(dx) * 1.35) {
        st.engaged = true;
        setIsDraggingMinimize(true);
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture issues
        }
      } else if (Math.abs(dx) > 18 || dy < -18) {
        // Horizontal scrub or upward scroll — cancel minimize drag
        minDragRef.current = null;
        return;
      } else {
        return;
      }
    }
    const clamped = Math.max(0, Math.min(280, dy));
    setMinimizeDragY(clamped);
  };

  const handleMinDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = minDragRef.current;
    minDragRef.current = null;
    if (!st || !st.engaged) {
      setIsDraggingMinimize(false);
      setMinimizeDragY(0);
      return;
    }
    const elapsed = Math.max(1, Date.now() - st.startTime);
    const dy = Math.max(0, e.clientY - st.startY);
    const velocity = dy / elapsed; // px/ms
    const shouldMinimize = dy > 95 || (dy > 48 && velocity > 0.55);

    setIsDraggingMinimize(false);
    setMinimizeDragY(0);
    if (shouldMinimize) {
      handleMinimizeAction(true);
    }
  };

  const dragProgress = Math.min(1, minimizeDragY / 220);

  return (
    <>
      {persistentAudioHost}
      <div
        ref={watchScrollRef}
        style={
          isMinimized && isPopup
            ? { right: popupPos.x, bottom: popupPos.y }
            : !isMinimized && minimizeDragY > 0
            ? {
                transform: `translateY(${minimizeDragY}px) scale(${1 - dragProgress * 0.08})`,
                borderRadius: `${Math.round(dragProgress * 22)}px`,
                opacity: 1 - dragProgress * 0.28,
                transition: isDraggingMinimize ? 'none' : 'transform 220ms cubic-bezier(0.22,1,0.36,1), opacity 220ms ease'
              }
            : !isMinimized
            ? { transition: 'transform 220ms cubic-bezier(0.22,1,0.36,1), opacity 220ms ease' }
            : undefined
        }
        className={
          isMinimized
            ? isPopup
              ? 'fixed z-50 w-[320px] sm:w-[372px] rounded-xl overflow-hidden bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] shadow-[0_14px_44px_rgba(0,0,0,0.68)] transition-shadow duration-200'
              : 'fixed z-40 bottom-[66px] md:bottom-5 left-2 right-2 md:left-auto md:right-5 md:w-[396px] rounded-xl overflow-hidden bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] shadow-[0_10px_36px_rgba(0,0,0,0.62)] transition-shadow duration-200'
            : 'fixed inset-0 z-50 bg-[var(--lt-bg)] overflow-y-auto lt-scrollbar scroll-smooth origin-top'
        }
      >
      {/* Slim Top Controls Strip inside Watch View (Also supports drag-down-to-minimize!) */}
      {!isMinimized && (
        <div
          onPointerDown={handleMinDragStart}
          onPointerMove={handleMinDragMove}
          onPointerUp={handleMinDragEnd}
          onPointerCancel={handleMinDragEnd}
          className={`sticky top-0 z-30 h-12 px-3 sm:px-6 flex items-center justify-between bg-[var(--lt-bg)]/95 backdrop-blur-md border-b border-[var(--lt-outline-var)]/60 ${
            canDragToMinimize ? 'touch-pan-x cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => handleMinimizeAction(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-[var(--lt-surface-high)] text-sm font-medium text-[var(--lt-on-bg)]"
            >
              <ChevronDown className="w-5 h-5" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
            <span className="text-xs text-[var(--lt-on-surface-var)] truncate hidden md:inline">
              {video.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsTheater((t) => !t)}
              title="Theater mode (T)"
              className="hidden lg:flex w-8 h-8 rounded-full items-center justify-center hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
            >
              <RectangleHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPopup(true);
                handleMinimizeAction(true);
              }}
              title="Floating popup player"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Fullscreen (F)"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close player"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Layout (NEVER changes parent depth of CinemaPlayer!) */}
      <div
        className={
          isMinimized
            ? isPopup
              ? 'relative flex flex-col'
              : 'relative flex flex-row md:flex-col items-center md:items-stretch'
            : 'max-w-[1680px] mx-auto px-0 lg:px-6 pt-0 lg:pt-5 pb-16'
        }
      >
        <div
          className={
            isMinimized
              ? isPopup
                ? 'w-full'
                : 'w-[122px] sm:w-[136px] md:w-full shrink-0'
              : `flex flex-col ${isTheater ? '' : 'lg:flex-row'} gap-6`
          }
        >
          {/* Left Column: Persistent Pro Cinema Player + Watch Details */}
          <div className={isMinimized ? 'w-full' : `flex-1 min-w-0 ${isTheater ? 'w-full' : ''}`}>
            <div
              onPointerDown={!isMinimized ? handleMinDragStart : undefined}
              onPointerMove={!isMinimized ? handleMinDragMove : undefined}
              onPointerUp={!isMinimized ? handleMinDragEnd : undefined}
              onPointerCancel={!isMinimized ? handleMinDragEnd : undefined}
              className={
                isMinimized
                  ? 'w-full relative aspect-video bg-black group'
                  : `w-full relative ${isTheater ? 'aspect-video max-h-[76vh]' : 'aspect-video'} ${
                      canDragToMinimize ? 'touch-pan-x' : ''
                    }`
              }
            >
              {/* Subtle drag indicator when pulling video downward to minimize */}
              {!isMinimized && isDraggingMinimize && minimizeDragY > 12 && (
                <div className="pointer-events-none absolute top-2 inset-x-0 z-50 flex justify-center">
                  <div className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md ring-1 ring-white/20 text-[11px] font-semibold text-white">
                    {minimizeDragY > 95 ? 'Release to minimize' : 'Drag down to minimize'}
                  </div>
                </div>
              )}
              {renderViewport(isMinimized)}

              {/* YouTube Miniplayer & Popup Hover Controls Overlay */}
              {isMinimized && (
                <div
                  onClick={() => {
                    if (!isPopup) {
                      handleMinimizeAction(false);
                    }
                  }}
                  className={`absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-150 ${
                    isPopup
                      ? 'bg-gradient-to-b from-black/55 via-transparent to-black/60 opacity-0 group-hover:opacity-100'
                      : 'cursor-pointer bg-black/0 md:group-hover:bg-black/45 opacity-0 md:group-hover:opacity-100'
                  } ${!isPlaying ? 'md:opacity-100 md:bg-black/40' : ''}`}
                >
                  {/* Top action row (desktop hover or draggable popup handle) */}
                  <div
                    onPointerDown={
                      isPopup
                        ? (e) => {
                            if ((e.target as HTMLElement).closest('button')) return;
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                            dragRef.current = {
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: popupPos.x,
                              origY: popupPos.y
                            };
                          }
                        : undefined
                    }
                    onPointerMove={
                      isPopup
                        ? (e) => {
                            if (!dragRef.current) return;
                            const dx = dragRef.current.startX - e.clientX;
                            const dy = dragRef.current.startY - e.clientY;
                            setPopupPos({
                              x: Math.max(8, Math.min(window.innerWidth - 340, dragRef.current.origX + dx)),
                              y: Math.max(8, Math.min(window.innerHeight - 240, dragRef.current.origY + dy))
                            });
                          }
                        : undefined
                    }
                    onPointerUp={
                      isPopup
                        ? () => {
                            dragRef.current = null;
                          }
                        : undefined
                    }
                    className={`hidden md:flex items-center justify-between p-2 ${isPopup ? 'cursor-move' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsPopup(false);
                        handleMinimizeAction(false);
                      }}
                      title="Expand (full player)"
                      aria-label="Expand player"
                      className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                    >
                      <Maximize className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      {!isPopup ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPopup(true);
                          }}
                          title="Detach draggable popup"
                          aria-label="Floating popup player"
                          className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                        >
                          <PictureInPicture2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPopup(false);
                          }}
                          title="Dock to corner"
                          aria-label="Dock miniplayer"
                          className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                        >
                          <Minimize className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsPopup(false);
                          onClose();
                        }}
                        title="Close player"
                        aria-label="Close player"
                        className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Center Play/Pause button on desktop hover */}
                  <div className="hidden md:flex flex-1 items-center justify-center pointer-events-none">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePlayPause();
                      }}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="pointer-events-auto w-12 h-12 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm ring-1 ring-white/20 transition-transform hover:scale-105"
                    >
                      {isPlaying ? (
                        <Pause className="w-5 h-5 fill-white" />
                      ) : (
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      )}
                    </button>
                  </div>

                  {/* Bottom spacing */}
                  <div className="h-3" />
                </div>
              )}

              {/* Interactive YouTube-red progress bar flush on bottom edge of desktop miniplayer / popup */}
              {isMinimized && (
                <div
                  onClick={handleMiniSeek}
                  title="Seek"
                  className={`${
                    isPopup ? 'block' : 'hidden md:block'
                  } absolute bottom-0 inset-x-0 z-30 h-[3px] group-hover:h-[5px] bg-white/25 cursor-pointer transition-all`}
                >
                  <div
                    className="h-full bg-[#FF0033] transition-all duration-200"
                    style={{ width: `${miniProgressPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* SponsorBlock Skip Notice */}
            {!isMinimized && skippedNotice && (
              <div className="mx-3 lg:mx-0 mt-3 flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-[var(--lt-tertiary-container)] text-[var(--lt-on-tertiary-container)] text-xs sm:text-sm">
                <span>
                  Skipped{' '}
                  {SPONSOR_CATEGORIES.find((c) => c.apiKey === skippedNotice.segment.categoryKey)
                    ?.displayName || skippedNotice.segment.categoryKey}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      seekToSeconds(skippedNotice.returnPositionMs / 1000);
                      setSkippedNotice(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-black/20 font-semibold hover:bg-black/30"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkippedNotice(null)}
                    className="px-2 py-1 font-medium opacity-80 hover:opacity-100"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Distraction-free watch screen: hide routine failover hints */}

            {/* Title & Channel & Action Bar */}
            {!isMinimized && (
            <div className="px-4 lg:px-0 pt-3.5">
              <h1 className="text-lg sm:text-xl font-display font-bold leading-snug text-[var(--lt-on-bg)]">
                {streamDetails?.title || video.title}
              </h1>

              <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (channelId) {
                        handleMinimizeAction(true);
                        onOpenChannel(channelId, channelName, channelAvatar);
                      }
                    }}
                    className="shrink-0"
                  >
                    <ChannelAvatar avatarUrl={channelAvatar} channelName={channelName} className="w-10 h-10" />
                  </button>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (channelId) {
                          handleMinimizeAction(true);
                          onOpenChannel(channelId, channelName, channelAvatar);
                        }
                      }}
                      className="text-sm font-semibold text-[var(--lt-on-bg)] hover:underline truncate block max-w-full"
                    >
                      {channelName}
                    </button>
                    {streamDetails && streamDetails.subscriberCount > 0 && (
                      <div className="text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                        {formatCompactNumber(streamDetails.subscriberCount)} subscribers
                      </div>
                    )}
                  </div>
                  {channelId && (
                    <button
                      type="button"
                      onClick={() => onToggleSubscribe(channelId, channelName, channelAvatar, isSubscribed)}
                      className={`ml-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        isSubscribed
                          ? 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                          : 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)] hover:opacity-90'
                      }`}
                    >
                      {isSubscribed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  )}
                </div>

                {/* Action Controls Row */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  <div className="inline-flex items-center rounded-full bg-[var(--lt-surface-high)] shrink-0 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setLiked((l) => !l);
                        if (!liked) setDisliked(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]"
                    >
                      <ThumbsUp className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                      <span className="tabular-nums">{likeLabel}</span>
                    </button>
                    <div className="w-px h-5 bg-[var(--lt-outline)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setDisliked((d) => !d);
                        if (!disliked) setLiked(false);
                      }}
                      className="px-3 py-2 text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]"
                      aria-label="Dislike"
                    >
                      <ThumbsDown className={`w-4 h-4 ${disliked ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <ActionBtn icon={<Share2 className="w-4 h-4" />} label="Share" onClick={() => onShare(video)} />
                  <ActionBtn icon={<Download className="w-4 h-4" />} label="Download" onClick={() => setShowDownloadModal(true)} />
                  <ActionBtn icon={<ListPlus className="w-4 h-4" />} label="Save" onClick={() => setShowPlaylistModal(true)} />
                  <ActionBtn
                    icon={<Headphones className="w-4 h-4" />}
                    label={isAudioOnly ? 'Audio On' : 'Audio'}
                    active={isAudioOnly}
                    onClick={() => handleSwitchAudioOnly(!isAudioOnly)}
                  />
                  <ActionBtn icon={<SlidersHorizontal className="w-4 h-4" />} label="Quality" onClick={() => setShowQualityModal(true)} />
                  <ActionBtn icon={<Gauge className="w-4 h-4" />} label={`${playbackSpeed}x`} onClick={() => setShowSpeedModal(true)} />
                  <a
                    href={`https://www.youtube.com/watch?v=${video.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>YouTube</span>
                  </a>
                </div>
              </div>

              {/* Description + SponsorBlock + Chapters Box */}
              <div className="mt-4 rounded-2xl bg-[var(--lt-surface-high)] p-4 text-sm text-[var(--lt-on-bg)]">
                <div className="flex items-center flex-wrap gap-2 text-xs font-semibold text-[var(--lt-on-bg)] mb-2">
                  {views >= 0 && <span className="tabular-nums">{formatCompactNumber(views)} views</span>}
                  {views >= 0 && uploadDate && <span aria-hidden="true">·</span>}
                  {uploadDate && <span>{uploadDate}</span>}
                  {sponsorSegments.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#00D400] tabular-nums">
                        {sponsorSegments.length} SponsorBlock {sponsorSegments.length === 1 ? 'skip' : 'skips'}
                      </span>
                    </>
                  )}
                </div>

                <p
                  onClick={() => setDescExpanded((e) => !e)}
                  className={`text-xs sm:text-sm text-[var(--lt-on-surface-var)] whitespace-pre-wrap leading-relaxed cursor-pointer ${
                    descExpanded ? '' : 'line-clamp-3'
                  }`}
                >
                  {streamDetails?.description ||
                    video.description ||
                    'No description available. Use the engine switcher above if a video refuses direct playback.'}
                </p>

                <button
                  type="button"
                  onClick={() => setDescExpanded((e) => !e)}
                  className="mt-2 text-xs font-semibold text-[var(--lt-on-bg)] hover:underline"
                >
                  {descExpanded ? 'Show less' : 'Show more'}
                </button>

                {descExpanded && chapters.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-[var(--lt-outline)]">
                    <div className="text-xs font-semibold text-[var(--lt-on-bg)] mb-2">Chapters</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {chapters.map((ch) => (
                        <button
                          key={`${ch.seconds}_${ch.label}`}
                          type="button"
                          onClick={() => seekToSeconds(ch.seconds)}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-black/20 text-left text-xs"
                        >
                          <span className="font-mono-num text-[var(--lt-tertiary)] shrink-0">
                            {ch.timeText}
                          </span>
                          <span className="truncate text-[var(--lt-on-bg)]">{ch.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {descExpanded && sponsorSegments.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-[var(--lt-outline)]">
                    <div className="text-xs font-semibold text-[var(--lt-on-bg)] mb-2">
                      SponsorBlock Segments
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {sponsorSegments.map((seg) => {
                        const cat = SPONSOR_CATEGORIES.find((c) => c.apiKey === seg.categoryKey);
                        return (
                          <button
                            key={seg.uuid}
                            type="button"
                            onClick={() => seekToSeconds(seg.endSeconds)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 text-xs font-mono-num"
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: cat?.color || '#00D400' }}
                            />
                            <span>
                              {cat?.shortLabel || seg.categoryKey} ({formatDuration(seg.startSeconds)}–
                              {formatDuration(seg.endSeconds)})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* YouTube Comments Section */}
              <CommentsSection
                videoId={video.id}
                onSeek={(sec) => {
                  seekToSeconds(sec);
                  watchScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenChannel={(cid, cname, cavatar) => {
                  handleMinimizeAction(true);
                  onOpenChannel(cid, cname, cavatar);
                }}
              />
            </div>
            )}
          </div>

          {/* Right Column: Playlist Queue + Up Next */}
          {!isMinimized && (
          <aside className={`${isTheater ? 'w-full' : 'lg:w-[390px] xl:w-[420px] shrink-0'} px-4 lg:px-0 space-y-5`}>
            {(activePlaylist || activePlaylistLoading || activePlaylistError || activePlaylistId) && (
              <section
                aria-label="Playlist queue"
                className="rounded-2xl border border-[var(--lt-outline-var)] bg-[var(--lt-surface)] overflow-hidden shadow-lg"
              >
                {/* Queue Header */}
                <div className="px-4 py-3 bg-[var(--lt-surface-high)]/75 border-b border-[var(--lt-outline-var)] flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[var(--lt-on-bg)]">
                      <ListVideo className="w-4 h-4 text-[var(--lt-primary)] shrink-0" />
                      <h2 className="text-sm sm:text-[15px] font-display font-bold truncate">
                        {activePlaylist?.title || (activePlaylistLoading ? 'Loading playlist...' : 'Playlist Queue')}
                      </h2>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--lt-on-surface-var)]">
                      {activePlaylist?.channelName && (
                        <span className="truncate max-w-[180px]">{activePlaylist.channelName}</span>
                      )}
                      {activePlaylist && (
                        <>
                          {activePlaylist.channelName && <span>·</span>}
                          <span className="font-medium text-[var(--lt-on-bg)]/85 tabular-nums">
                            {matchedPlaylistIdx >= 0
                              ? `${matchedPlaylistIdx + 1} / ${playlistVideos.length}`
                              : `${playlistVideos.length} videos`}
                          </span>
                          {activePlaylist.videoCount > playlistVideos.length && (
                            <span className="text-[10px] opacity-75">
                              ({activePlaylist.videoCount} total)
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {playlistVideos.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => playFromQueueOrFallback(playlistPrevEntry)}
                          disabled={!playlistPrevEntry}
                          title="Previous in playlist"
                          aria-label="Previous in playlist"
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-on-bg)]/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                        >
                          <SkipBack className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => playFromQueueOrFallback(playlistNextEntry)}
                          disabled={!playlistNextEntry}
                          title="Next in playlist"
                          aria-label="Next in playlist"
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-on-bg)]/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setPlaylistCollapsed((c) => !c)}
                      title={playlistCollapsed ? 'Expand queue' : 'Collapse queue'}
                      aria-label={playlistCollapsed ? 'Expand queue' : 'Collapse queue'}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-on-bg)]/10 transition-colors cursor-pointer"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${playlistCollapsed ? '-rotate-90' : ''}`}
                      />
                    </button>
                    {onClearPlaylist && (
                      <button
                        type="button"
                        onClick={onClearPlaylist}
                        title="Close playlist queue"
                        aria-label="Close playlist queue"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-on-bg)]/10 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Note when active video isn't returned in anonymous playlist panel (e.g. age-restricted) */}
                {!playlistCollapsed && activePlaylist && matchedPlaylistIdx === -1 && playlistVideos.length > 0 && (
                  <div className="px-4 py-2 bg-[var(--lt-primary)]/10 border-b border-[var(--lt-outline-var)] flex items-center justify-between gap-2 text-[11px] text-[var(--lt-on-bg)]/85">
                    <span className="line-clamp-1">
                      Current video is hidden from the public queue.
                    </span>
                    {playlistNextEntry && (
                      <button
                        type="button"
                        onClick={() => playFromQueueOrFallback(playlistNextEntry)}
                        className="shrink-0 font-semibold text-[var(--lt-primary)] hover:underline cursor-pointer"
                      >
                        Play next
                      </button>
                    )}
                  </div>
                )}

                {/* Queue Body */}
                {!playlistCollapsed && (
                  <div
                    ref={playlistScrollRef}
                    className="max-h-[400px] overflow-y-auto divide-y divide-[var(--lt-outline-var)]/40"
                  >
                    {activePlaylistLoading && !activePlaylist ? (
                      <div className="p-3 space-y-2.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <div key={i} className="h-14 rounded-xl lt-skeleton" />
                        ))}
                      </div>
                    ) : activePlaylistError && !activePlaylist ? (
                      <div className="p-5 text-center space-y-2.5">
                        <p className="text-xs text-[var(--lt-on-surface-var)]">{activePlaylistError}</p>
                        {onRetryPlaylist && (
                          <button
                            type="button"
                            onClick={onRetryPlaylist}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-on-bg)]/12 text-xs font-semibold text-[var(--lt-on-bg)] transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Retry playlist</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      playlistVideos.map((item, idx) => {
                        const isActive = item.id === video.id;
                        return (
                          <button
                            key={`${item.id}_${idx}`}
                            ref={isActive ? activeQueueItemRef : null}
                            type="button"
                            onClick={() =>
                              playFromQueueOrFallback({ video: item, index1Based: idx + 1 })
                            }
                            className={`w-full text-left flex items-center gap-2.5 px-2.5 py-2 transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[var(--lt-primary)]/12 border-l-2 border-[var(--lt-primary)]'
                                : 'hover:bg-[var(--lt-surface-high)]/70 border-l-2 border-transparent'
                            }`}
                          >
                            <span className="w-5 shrink-0 flex items-center justify-center text-[11px] font-medium tabular-nums text-[var(--lt-on-surface-var)]">
                              {isActive ? (
                                <Play className="w-3 h-3 text-[var(--lt-primary)] fill-current" />
                              ) : (
                                idx + 1
                              )}
                            </span>
                            <div className="relative w-24 aspect-video shrink-0 rounded-lg overflow-hidden bg-black/40">
                              <img
                                src={item.thumbnailUrl || `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`}
                                alt={item.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              {item.durationSeconds > 0 && (
                                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-white leading-none tabular-nums">
                                  {formatDuration(item.durationSeconds)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-semibold leading-snug line-clamp-2 ${
                                  isActive ? 'text-[var(--lt-primary)]' : 'text-[var(--lt-on-bg)]'
                                }`}
                              >
                                {item.title}
                              </div>
                              <div className="text-[11px] text-[var(--lt-on-surface-var)] truncate mt-0.5">
                                {item.channelName}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            )}

            <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-display font-bold text-[var(--lt-on-bg)]">Up next</h2>
              {autoPlayNext && (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--lt-on-surface-var)]">
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Auto-play on</span>
                </span>
              )}
            </div>
            {related.length === 0 && isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-xl lt-skeleton" />
                ))}
              </div>
            ) : (
              <div className={isTheater ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3' : 'space-y-3'}>
                {related.map((item) => (
                  <CompactVideoRowCard
                    key={item.id}
                    video={item}
                    onPlay={(v) => onPlayVideo(v, false)}
                    onPlayAudio={(v) => onPlayVideo(v, true)}
                    onWatchLater={(v) => {
                      const wl = playlists.find((p) => p.isDefaultWatchLater);
                      if (wl) onAddToPlaylist(wl.id, v);
                    }}
                    onShare={onShare}
                  />
                ))}
              </div>
            )}
            </div>
          </aside>
          )}
        </div>

        {/* YouTube Miniplayer / Popup Compact Footer Bar */}
        {isMinimized && (
          <div
            onClick={() => {
              if (!isPopup) handleMinimizeAction(false);
            }}
            className={`flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 px-3 py-2 sm:py-2.5 bg-[var(--lt-surface-high)] ${
              isPopup ? '' : 'cursor-pointer'
            }`}
          >
            <div
              onClick={() => {
                setIsPopup(false);
                handleMinimizeAction(false);
              }}
              className="flex-1 min-w-0 cursor-pointer"
              title="Click to return to full player"
            >
              <div className="text-[12.5px] font-semibold text-[var(--lt-on-bg)] truncate leading-snug">
                {streamDetails?.title || video.title}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--lt-on-surface-var)] truncate">
                <span className="truncate">{isAudioOnly ? `Audio · ${channelName}` : channelName}</span>
                {durationSec > 0 && (
                  <>
                    <span className="hidden sm:inline" aria-hidden="true">·</span>
                    <span className="hidden sm:inline font-mono-num shrink-0">
                      {formatDuration(currentSec)} / {formatDuration(durationSec)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playNextTrack();
              }}
              aria-label="Next video"
              title="Next"
              className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] shrink-0"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            {isPopup && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPopup(false);
                  handleMinimizeAction(false);
                }}
                aria-label="Expand player"
                title="Expand"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] shrink-0"
              >
                <Maximize className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsPopup(false);
                onClose();
              }}
              aria-label="Close player"
              title="Close"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Mobile Docked Miniplayer edge-to-edge thin red progress bar */}
        {isMinimized && !isPopup && (
          <div className="md:hidden absolute bottom-0 inset-x-0 h-[2px] bg-[var(--lt-surface-highest)] pointer-events-none">
            <div
              className="h-full bg-[#FF0033] transition-all duration-200"
              style={{ width: `${miniProgressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Quality & Player Engine Modal */}
      {!isMinimized && showQualityModal && (
        <Modal title="Quality & Player Engine" onClose={() => setShowQualityModal(false)}>
          <div className="space-y-2 max-h-80 overflow-y-auto lt-scrollbar pr-1">
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(true);
                setShowQualityModal(false);
              }}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-sm font-medium text-left hover:bg-white/10"
            >
              Audio Only (Studio Background Play)
            </button>
            {(streamDetails?.videoStreams || [])
              .filter((s) => s.url && (selectedAudioStream ? true : !s.isVideoOnly))
              .sort((a, b) => b.height - a.height || (a.isVideoOnly ? 1 : 0) - (b.isVideoOnly ? 1 : 0))
              .map((s) => (
                <button
                  key={`${s.qualityLabel}_${s.codec}_${s.isVideoOnly ? 'vo' : 'mx'}_${s.bitrate}`}
                  type="button"
                  onClick={() => {
                    handleSelectStream(s);
                    setShowQualityModal(false);
                  }}
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-left hover:bg-white/10 ${
                    engineMode === 'HTML5_NATIVE' && !isAudioOnly && selectedVideoStream?.url === s.url
                      ? 'border-[var(--lt-primary)] text-[var(--lt-primary)]'
                      : 'border-[var(--lt-outline)] text-[var(--lt-on-bg)]'
                  }`}
                >
                  {s.qualityLabel} · {/avc1|h264/i.test(s.codec) ? 'H.264' : /vp9/i.test(s.codec) ? 'VP9' : /av01/i.test(s.codec) ? 'AV1' : /mp4/i.test(s.mimeType) ? 'MP4' : 'WebM'} ({s.fps}fps) — {s.isVideoOnly ? 'Direct Dual-Track HD' : 'Direct Muxed'}
                </button>
              ))}
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(false);
                setUseNoCookie(true);
                setInteractiveEmbed(false);
                setEngineMode('YOUTUBE_EMBED_FALLBACK');
                setNativeErrorHint(null);
                setShowQualityModal(false);
              }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-left hover:bg-white/10 ${
                engineMode === 'YOUTUBE_EMBED_FALLBACK' && !isAudioOnly
                  ? 'border-[var(--lt-primary)] text-[var(--lt-primary)]'
                  : 'border-[var(--lt-outline)] text-[var(--lt-on-bg)]'
              }`}
            >
              Cinema Embed (No-Cookie · Custom Controls)
            </button>
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(false);
                setUseNoCookie(false);
                setInteractiveEmbed(false);
                setEngineMode('YOUTUBE_WEB_FALLBACK');
                setNativeErrorHint(null);
                setShowQualityModal(false);
              }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-left hover:bg-white/10 ${
                engineMode === 'YOUTUBE_WEB_FALLBACK' && !isAudioOnly
                  ? 'border-[var(--lt-primary)] text-[var(--lt-primary)]'
                  : 'border-[var(--lt-outline)] text-[var(--lt-on-bg)]'
              }`}
            >
              Cinema Embed (Standard · Custom Controls)
            </button>
          </div>
        </Modal>
      )}

      {/* Playback Speed Modal */}
      {showSpeedModal && (
        <Modal title="Playback Speed" onClose={() => setShowSpeedModal(false)}>
          <div className="grid grid-cols-2 gap-2">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  setPlaybackSpeed(sp);
                  setShowSpeedModal(false);
                }}
                className={`px-4 py-2.5 rounded-xl border text-sm font-semibold font-mono-num ${
                  playbackSpeed === sp
                    ? 'border-[var(--lt-primary)] bg-[var(--lt-primary-container)] text-[var(--lt-on-primary-container)]'
                    : 'border-[var(--lt-outline)] text-[var(--lt-on-bg)] hover:bg-white/10'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </Modal>
      )}

      {/* Download Offline Sheet (YouTube-style) */}
      {showDownloadModal && (
        <DownloadSheetModal
          video={video}
          streamDetails={streamDetails}
          downloads={downloads}
          ytDlpVersion={ytDlpVersion}
          onClose={() => setShowDownloadModal(false)}
          onDownloadOffline={onDownloadOffline}
          onOpenDownloads={onOpenDownloads}
          onNotify={onNotify}
        />
      )}

      {/* Save to Playlist Modal */}
      {showPlaylistModal && (
        <Modal title="Save to Playlist" onClose={() => setShowPlaylistModal(false)}>
          <div className="space-y-2.5">
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  onAddToPlaylist(pl.id, video);
                  setShowPlaylistModal(false);
                }}
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-sm font-medium text-left flex justify-between hover:bg-white/10"
              >
                <span>{pl.name}</span>
                <span className="text-[var(--lt-on-surface-var)] tabular-nums">
                  {playlistItemsCountById[pl.id] || 0}
                </span>
              </button>
            ))}
            <div className="pt-2 border-t border-[var(--lt-outline-var)] flex gap-2">
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name"
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newPlaylistName.trim()}
                onClick={() => {
                  onCreatePlaylistAndAdd(newPlaylistName.trim(), video);
                  setNewPlaylistName('');
                  setShowPlaylistModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-[var(--lt-primary)] text-white text-xs font-semibold disabled:opacity-40"
              >
                Create & Add
              </button>
            </div>
          </div>
        </Modal>
      )}
      </div>
    </>
  );
};

const ActionBtn: React.FC<{
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}> = ({ icon, label, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
      active
        ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
        : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <div
    className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
    onClick={onClose}
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md rounded-2xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] p-5 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-display font-bold text-[var(--lt-on-bg)]">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-full hover:bg-white/10 text-[var(--lt-on-surface-var)]"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);
