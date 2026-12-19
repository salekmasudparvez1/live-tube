import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  ExternalLink,
  Gauge,
  HardDrive,
  Headphones,
  ListPlus,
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
  PlayerEngineMode,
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
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

function pickBestVideoStream(
  streams: VideoStreamOption[],
  preferredFormat: PreferredFormat,
  preferredResolution: PreferredResolution
): VideoStreamOption | null {
  const muxed = streams.filter((s) => !s.isVideoOnly && s.url);
  if (muxed.length === 0) return null;

  const maxH = PREFERRED_RESOLUTIONS.find((r) => r.id === preferredResolution)?.maxHeight ?? 720;

  const formatFiltered =
    preferredFormat === 'MP4_H264'
      ? muxed.filter((s) => /mp4/i.test(s.mimeType) || /avc/i.test(s.codec))
      : preferredFormat === 'WEBM_VP9'
      ? muxed.filter((s) => /webm/i.test(s.mimeType) || /vp9/i.test(s.codec))
      : muxed;
  const pool = formatFiltered.length > 0 ? formatFiltered : muxed;
  const withinCap = pool.filter((s) => s.height <= maxH);
  if (withinCap.length > 0) {
    return withinCap.reduce((best, cur) => (cur.height > best.height ? cur : best));
  }
  return pool.reduce((best, cur) => (cur.height < best.height ? cur : best));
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
  onShare
}) => {
  const [engineMode, setEngineMode] = useState<PlayerEngineMode>('YOUTUBE_EMBED_FALLBACK');
  const [useNoCookie, setUseNoCookie] = useState(true);
  const [selectedVideoStream, setSelectedVideoStream] = useState<VideoStreamOption | null>(null);
  const [selectedAudioStream, setSelectedAudioStream] = useState<AudioStreamOption | null>(null);
  const [audioCandidates, setAudioCandidates] = useState<AudioCandidate[]>([]);
  const [audioCandidateIndex, setAudioCandidateIndex] = useState(0);
  const [audioDirectTried, setAudioDirectTried] = useState(false);
  const [audioEngineFailed, setAudioEngineFailed] = useState(false);
  const [nativeErrorHint, setNativeErrorHint] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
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

  const [skippedNotice, setSkippedNotice] = useState<SkippedSegmentNotice | null>(null);
  const skippedUuidsRef = useRef<Set<string>>(new Set());
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const watchScrollRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef(0);
  const currentSecRef = useRef(0);
  const pendingResumeSecRef = useRef<number | null>(null);
  const audioDirectFetchingRef = useRef(false);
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

  // Capture exact playback position when transitioning into minimized background audio
  const handleMinimizeAction = useCallback(
    (min: boolean) => {
      if (min && !isAudioOnly && backgroundPlayEnabled) {
        const vidSec = nativeVideoRef.current?.currentTime;
        const sec = typeof vidSec === 'number' && Number.isFinite(vidSec) && vidSec > 0 ? vidSec : currentSecRef.current;
        if (sec > 1) {
          pendingResumeSecRef.current = sec;
        }
        unlockAudioElement();
      } else if (!min && isMinimized && !isPopup && !isAudioOnly && backgroundPlayEnabled) {
        const audSec = nativeAudioRef.current?.currentTime;
        const sec = typeof audSec === 'number' && Number.isFinite(audSec) && audSec > 0 ? audSec : currentSecRef.current;
        if (sec > 1) {
          pendingResumeSecRef.current = sec;
        }
      }
      onMinimize(min);
    },
    [isAudioOnly, backgroundPlayEnabled, isMinimized, isPopup, onMinimize, unlockAudioElement]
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
    setEngineMode('YOUTUBE_EMBED_FALLBACK');
    setAudioCandidates([]);
    setAudioCandidateIndex(0);
    setAudioDirectTried(false);
    setAudioEngineFailed(false);
    audioDirectFetchingRef.current = false;
    pendingResumeSecRef.current = null;
    setCurrentSec(0);
    currentSecRef.current = 0;
    setDurationSec(video.durationSeconds || 0);
    setIsPlaying(true);
    lastSavedSecRef.current = 0;
    watchScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [video?.id]);

  // Select optimal playback engine & build ranked audio candidate queue when streamDetails arrives
  useEffect(() => {
    if (!video) return;
    if (!streamDetails || streamDetails.videoId !== video.id) {
      return;
    }
    const bestVid = pickBestVideoStream(
      streamDetails.videoStreams,
      preferredFormat,
      preferredResolution
    );
    const bestAud = pickBestAudioStream(streamDetails.audioStreams);
    const ranked = buildRankedAudioCandidates(streamDetails.audioStreams, 'proxy');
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
    } else if (bestVid && !bestVid.isVideoOnly) {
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

  // Restore exact resume timestamp when native media loads
  const handleNativeLoadedMetadata = useCallback((el: HTMLMediaElement | null) => {
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDurationSec(el.duration);
    }
    const handoffSec = pendingResumeSecRef.current;
    if (handoffSec !== null && handoffSec > 1 && (!el.duration || el.duration > handoffSec + 1)) {
      el.currentTime = handoffSec;
      pendingResumeSecRef.current = null;
    } else if (savedPositionMs > 3000 && el.duration > savedPositionMs / 1000 + 5) {
      el.currentTime = savedPositionMs / 1000;
    }
    el.playbackRate = playbackSpeed;
    el.volume = volume;
    el.muted = isMuted;
  }, [savedPositionMs, playbackSpeed, volume, isMuted]);

  const activeAudioCandidate: AudioCandidate | null = offlineMediaUrl
    ? {
        src: offlineMediaUrl,
        mimeType: 'audio/mp4',
        qualityLabel: offlineFormatLabel || 'Offline',
        source: 'direct',
        clientType: 'OFFLINE'
      }
    : audioCandidates[audioCandidateIndex] || null;

  const isBackgroundAudioActive =
    Boolean(video) &&
    (isAudioOnly || (isMinimized && !isPopup && backgroundPlayEnabled));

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

  // Fallback seamlessly to YouTube Embed if native VIDEO stream 403s or codec fails
  const handleNativeVideoError = useCallback(() => {
    if (offlineMediaUrl) return;
    if (engineMode === 'HTML5_NATIVE' && !isAudioOnly) {
      setNativeErrorHint('Switched to YouTube Embed Player automatically for smooth playback.');
      setUseNoCookie(true);
      setEngineMode('YOUTUBE_EMBED_FALLBACK');
    }
  }, [engineMode, isAudioOnly, offlineMediaUrl]);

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

  // 4.5s stalled/buffering watchdog for native video playback
  useEffect(() => {
    if (offlineMediaUrl || !video || isAudioOnly || isMinimized || engineMode !== 'HTML5_NATIVE') return;
    const timer = window.setTimeout(() => {
      const el = nativeVideoRef.current;
      if (el && el.readyState < 2) {
        handleNativeVideoError();
      }
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [video?.id, engineMode, isAudioOnly, isMinimized, selectedVideoStream?.url, handleNativeVideoError]);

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
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [hit.endSeconds, true] }),
          '*'
        );
      }
      setSkippedNotice({ segment: hit, returnPositionMs: Math.floor(posSeconds * 1000) });
    },
    [sponsorSegments, engineMode, useNativeAudioHost]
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
        // Handle YouTube IFrame API errors (Error 2, 5, 100, 101, 150, 152, 153) automatically
        if (data?.event === 'onError') {
          const code = Number(data.info);
          if (engineMode === 'YOUTUBE_EMBED_FALLBACK' && useNoCookie) {
            setNativeErrorHint(`Embed fallback (code ${code || 'blocked'}): switching to standard YouTube player…`);
            setUseNoCookie(false);
            setEngineMode('YOUTUBE_WEB_FALLBACK');
          } else {
            setNativeErrorHint(
              `This video restricts embedded playback (code ${code || 'restricted'}). Tap "Watch on YouTube" or switch engine.`
            );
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
          if (typeof data.info.playerState === 'number') {
            setIsPlaying(data.info.playerState === 1);
            if (data.info.playerState === 0 && autoPlayNext) {
              const next = streamDetails?.relatedVideos?.[0];
              if (next) onPlayVideo(next, isAudioOnly);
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
    };
  }, [engineMode, video, reportProgress, autoPlayNext, streamDetails, onPlayVideo, isAudioOnly]);

  // Apply playback speed & volume to native media
  useEffect(() => {
    const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
    if (el) {
      el.playbackRate = playbackSpeed;
      el.volume = volume;
      el.muted = isMuted;
    }
    if (engineMode !== 'HTML5_NATIVE' && !useNativeAudioHost) {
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
  }, [playbackSpeed, volume, isMuted, useNativeAudioHost, engineMode]);

  const togglePlayPause = useCallback(() => {
    if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
      const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
      if (!el) return;
      if (el.paused) {
        el.play().catch(() => {});
        setIsPlaying(true);
      } else {
        el.pause();
        setIsPlaying(false);
      }
    } else {
      const func = isPlaying ? 'pauseVideo' : 'playVideo';
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
      setIsPlaying(!isPlaying);
    }
  }, [engineMode, isAudioOnly, isPlaying, useNativeAudioHost]);

  const seekToSeconds = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, durationSec > 0 ? Math.min(sec, durationSec) : sec);
      if (useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) {
        const el = useNativeAudioHost ? nativeAudioRef.current : nativeVideoRef.current;
        if (el) el.currentTime = clamped;
      } else {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [clamped, true] }),
          '*'
        );
      }
      setCurrentSec(clamped);
      currentSecRef.current = clamped;
    },
    [engineMode, isAudioOnly, durationSec, useNativeAudioHost]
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

  // Keyboard shortcuts when expanded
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
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 't') {
        setIsTheater((t) => !t);
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [video, isMinimized, togglePlayPause, seekToSeconds, currentSec, toggleFullscreen, isFullscreen]);

  // PWA Background Play: Full Media Session API for lock-screen notification & Bluetooth controls
  const playNextTrack = useCallback(() => {
    const next = streamDetails?.relatedVideos?.find((r) => r.id !== video?.id);
    if (next) onPlayVideo(next, isAudioOnly);
  }, [streamDetails?.relatedVideos, video?.id, onPlayVideo, isAudioOnly]);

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
      if (currentSecRef.current > 4 || !onPlayPrevious) {
        seekToSeconds(0);
      } else {
        onPlayPrevious();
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
  }, [video, engineMode, isAudioOnly, useNativeAudioHost, seekToSeconds, playNextTrack, onPlayPrevious, onClose]);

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

  const embedHost =
    engineMode === 'YOUTUBE_WEB_FALLBACK' || !useNoCookie
      ? 'https://www.youtube.com'
      : 'https://www.youtube-nocookie.com';
  const startParam = savedPositionMs > 3000 ? `&start=${Math.floor(savedPositionMs / 1000)}` : '';
  // Omit strict origin param on YOUTUBE_WEB_FALLBACK to avoid Error 152-4 / 153 on Vercel & sandboxed iframes
  const embedSrc =
    engineMode === 'YOUTUBE_WEB_FALLBACK'
      ? `${embedHost}/embed/${video.id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${startParam}`
      : `${embedHost}/embed/${video.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(
          window.location.origin
        )}${startParam}`;

  const nativeVideoSrc = offlineMediaUrl
    ? offlineMediaUrl
    : selectedVideoStream
    ? buildStreamProxyUrl(selectedVideoStream.url, selectedVideoStream.clientType)
    : '';
  const isWaitingForStreamDetails =
    isLoading && !offlineMediaUrl && streamDetails?.videoId !== video.id;
  const nativeAudioSrc = activeAudioCandidate?.src || '';

  const engineBadge = offlineMediaUrl
    ? `Offline · ${offlineFormatLabel || 'Local'}`
    : isAudioOnly
    ? useNativeAudioHost
      ? `Audio · ${activeAudioCandidate?.source === 'direct' ? 'Direct' : 'Proxy'} ${/mp4/i.test(activeAudioCandidate?.mimeType || '') ? 'M4A' : 'WebM'}`
      : 'Audio · Embed'
    : engineMode === 'HTML5_NATIVE'
    ? `Native Proxy${selectedVideoStream ? ` · ${selectedVideoStream.qualityLabel}` : ''}`
    : engineMode === 'YOUTUBE_WEB_FALLBACK'
    ? 'YouTube Embed'
    : 'No-Cookie Embed';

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
          if (autoPlayNext) playNextTrack();
        }}
        onError={advanceAudioCandidate}
        className="hidden"
      />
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

  const renderViewport = () => (
    <div
      ref={viewportContainerRef}
      className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center select-none"
    >
      {isWaitingForStreamDetails ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white">
          <Loader2 className="w-9 h-9 text-[var(--lt-primary)] animate-spin" />
          <span className="text-sm text-white/70">Preparing player…</span>
        </div>
      ) : isAudioOnly ? (
        <div className="relative w-full h-full flex items-center justify-center">
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-50 blur-xs scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/55 to-black/35 flex flex-col items-center justify-center text-white px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center mb-3">
              <Headphones className="w-8 h-8" />
            </div>
            <div className="text-sm font-semibold">
              {offlineMediaUrl
                ? 'Offline Audio Playing'
                : useNativeAudioHost
                ? 'Lock-Screen Audio Active'
                : 'Embed Audio Fallback'}
            </div>
            <div className="text-[11px] text-white/75 mt-1 max-w-sm">
              {offlineMediaUrl
                ? `Saved in Device Storage · ${offlineFormatLabel || 'Local Copy'} · Works with zero internet`
                : useNativeAudioHost
                ? `${activeAudioCandidate?.source === 'direct' ? 'Direct Browser Stream' : 'Proxied Stream'} · ${
                    /mp4/i.test(activeAudioCandidate?.mimeType || '') ? 'AAC / M4A' : 'Opus / WebM'
                  } · Safe for screen-off`
                : 'Keep screen on in embed mode, or retry direct audio.'}
            </div>
            <div className="text-xs text-white/85 mt-1.5 max-w-sm truncate font-medium">{video.title}</div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => (currentSec > 4 || !onPlayPrevious ? seekToSeconds(0) : onPlayPrevious())}
                aria-label="Previous"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => seekToSeconds(currentSec - 10)}
                aria-label="Rewind 10 seconds"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label="Play or pause"
                className="w-14 h-14 rounded-full bg-[var(--lt-primary)] hover:opacity-90 flex items-center justify-center shadow-lg transition-opacity"
              >
                {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seekToSeconds(currentSec + 10)}
                aria-label="Forward 10 seconds"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={playNextTrack}
                aria-label="Next"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
            {!useNativeAudioHost && (
              <button
                type="button"
                onClick={handleRetryDirectAudio}
                className="mt-3 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-semibold transition-colors"
              >
                Retry Direct Audio
              </button>
            )}
          </div>
        </div>
      ) : engineMode === 'HTML5_NATIVE' && nativeVideoSrc ? (
        <video
          ref={nativeVideoRef}
          src={nativeVideoSrc}
          poster={video.thumbnailUrl}
          autoPlay
          playsInline
          preload="auto"
          onClick={togglePlayPause}
          onLoadedMetadata={(e) => handleNativeLoadedMetadata(e.currentTarget)}
          onTimeUpdate={(e) => reportProgress((e.target as HTMLVideoElement).currentTime)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            if (autoPlayNext) playNextTrack();
          }}
          onError={handleNativeVideoError}
          className="w-full h-full object-contain cursor-pointer"
        />
      ) : (
        <iframe
          ref={iframeRef}
          key={`${video.id}_${embedHost}`}
          src={embedSrc}
          title={video.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="w-full h-full border-0"
        />
      )}

      {isLoading && !isWaitingForStreamDetails && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
          <Loader2 className="w-9 h-9 text-[var(--lt-primary)] animate-spin" />
        </div>
      )}
    </div>
  );

  // FLOATING DRAGGABLE POPUP PLAYER
  if (isMinimized && isPopup) {
    return (
      <>
        {persistentAudioHost}
        <div
          style={{ right: popupPos.x, bottom: popupPos.y }}
          className="fixed z-50 w-[300px] sm:w-[340px] rounded-2xl overflow-hidden bg-[var(--lt-surface-high)] border border-[var(--lt-outline)] shadow-2xl"
        >
          <div className="w-full aspect-video bg-black relative">
            {renderViewport()}
            <div
              onPointerDown={(e) => {
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                dragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: popupPos.x,
                  origY: popupPos.y
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current) return;
                const dx = dragRef.current.startX - e.clientX;
                const dy = dragRef.current.startY - e.clientY;
                setPopupPos({
                  x: Math.max(8, Math.min(window.innerWidth - 320, dragRef.current.origX + dx)),
                  y: Math.max(8, Math.min(window.innerHeight - 220, dragRef.current.origY + dy))
                });
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              className="absolute top-0 inset-x-0 h-7 bg-gradient-to-b from-black/60 to-transparent cursor-move"
              title="Drag to move popup"
            />
          </div>
          <div className="flex items-center gap-2 px-3 py-2">
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[var(--lt-on-bg)] truncate">{video.title}</div>
              <div className="text-[11px] text-[var(--lt-on-surface-var)] truncate">{channelName}</div>
            </div>
            <button
              type="button"
              onClick={togglePlayPause}
              className="p-1.5 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              aria-label="Play or pause"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPopup(false);
                handleMinimizeAction(false);
              }}
              className="p-1.5 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              aria-label="Expand player"
            >
              <Maximize className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPopup(false);
                onClose();
              }}
              className="p-1.5 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              aria-label="Close player"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </>
    );
  }

  // DOCKED MINI-PLAYER BAR
  if (isMinimized) {
    const frac = durationSec > 0 ? Math.min(100, (currentSec / durationSec) * 100) : 0;
    return (
      <>
        {persistentAudioHost}
        <div className="fixed bottom-16 md:bottom-3 left-0 right-0 md:left-auto md:right-4 md:w-[400px] z-40">
          <div
            onClick={() => handleMinimizeAction(false)}
            className="bg-[var(--lt-surface-high)] md:rounded-2xl border-t md:border border-[var(--lt-outline-var)] shadow-2xl overflow-hidden cursor-pointer"
          >
            <div className="flex items-center gap-3 p-2 pr-1">
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="w-16 h-10 rounded-lg object-cover bg-black shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-[var(--lt-on-bg)] truncate">{video.title}</div>
                <div className="text-[11px] text-[var(--lt-on-surface-var)] truncate">
                  {isAudioOnly ? `Audio · ${channelName}` : channelName}
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlayPause();
                }}
                aria-label="Play or pause"
                className="p-2 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  playNextTrack();
                }}
                aria-label="Next track"
                className="p-2 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPopup(true);
                }}
                aria-label="Floating popup player"
                className="p-2 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)] hidden sm:flex"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Close player"
                className="p-2 rounded-full hover:bg-white/10 text-[var(--lt-on-bg)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-[2px] w-full bg-[var(--lt-surface-highest)]">
              <div
                className="h-full bg-[var(--lt-primary)] transition-all duration-300"
                style={{ width: `${frac}%` }}
              />
            </div>
          </div>
        </div>
      </>
    );
  }

  // EXPANDED YOUTUBE PRO WATCH PAGE OVERLAY
  const related = (streamDetails?.relatedVideos || []).filter((r) => r.id !== video.id).slice(0, 20);
  const videoDownloadOptions = streamDetails?.videoStreams.filter((s) => !s.isVideoOnly && s.url) || [];
  const audioDownloadOptions = streamDetails?.audioStreams.filter((s) => s.url) || [];

  return (
    <>
      {persistentAudioHost}
      <div
        ref={watchScrollRef}
        className="fixed inset-0 z-50 bg-[var(--lt-bg)] overflow-y-auto lt-scrollbar scroll-smooth"
      >
      {/* Slim Top Controls Strip inside Watch View */}
      <div className="sticky top-0 z-30 h-12 px-3 sm:px-6 flex items-center justify-between bg-[var(--lt-bg)]/95 backdrop-blur-md border-b border-[var(--lt-outline-var)]/60">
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
            onClick={cycleEngine}
            title="Switch playback engine"
            className="px-2.5 py-1 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[11px] font-semibold text-[var(--lt-on-bg)] whitespace-nowrap"
          >
            {engineBadge}
          </button>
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

      {/* Main Watch Layout */}
      <div className="max-w-[1680px] mx-auto px-0 lg:px-6 pt-0 lg:pt-5 pb-16">
        <div className={`flex flex-col ${isTheater ? '' : 'lg:flex-row'} gap-6`}>
          {/* Left Column: Player + Transport + Meta + Actions + Description */}
          <div className={`flex-1 min-w-0 ${isTheater ? 'w-full' : ''}`}>
            <div
              className={`w-full bg-black lg:rounded-2xl overflow-hidden ${
                isTheater ? 'aspect-video max-h-[72vh]' : 'aspect-video'
              }`}
            >
              {renderViewport()}
            </div>

            {/* Native Transport Controls + SponsorBlock Seekbar Markers */}
            {(useNativeAudioHost || (engineMode === 'HTML5_NATIVE' && !isAudioOnly)) && (
              <div className="px-3 sm:px-0 pt-3">
                <div className="relative h-6 flex items-center">
                  <div className="w-full h-1.5 rounded-full bg-[var(--lt-surface-highest)] relative overflow-hidden">
                    {/* SponsorBlock segment markers */}
                    {durationSec > 1 &&
                      sponsorSegments.map((seg) => {
                        const cat = SPONSOR_CATEGORIES.find((c) => c.apiKey === seg.categoryKey);
                        const left = Math.min(100, (seg.startSeconds / durationSec) * 100);
                        const width = Math.max(0.8, ((seg.endSeconds - seg.startSeconds) / durationSec) * 100);
                        return (
                          <div
                            key={seg.uuid}
                            title={cat?.displayName || seg.categoryKey}
                            className="absolute top-0 bottom-0 opacity-90"
                            style={{
                              left: `${left}%`,
                              width: `${width}%`,
                              backgroundColor: cat?.color || '#00D400'
                            }}
                          />
                        );
                      })}
                    <div
                      className="absolute top-0 bottom-0 left-0 bg-[var(--lt-primary)]"
                      style={{
                        width: `${durationSec > 0 ? Math.min(100, (currentSec / durationSec) * 100) : 0}%`
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(durationSec, 1)}
                    step={0.5}
                    value={Math.min(currentSec, Math.max(durationSec, 1))}
                    onChange={(e) => seekToSeconds(Number(e.target.value))}
                    aria-label="Seek video"
                    className="absolute inset-0 w-full opacity-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 mt-1">
                  <div className="flex items-center gap-1 sm:gap-2">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className="p-2 rounded-full hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
                      aria-label="Play or pause"
                    >
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => seekToSeconds(currentSec - 10)}
                      className="p-2 rounded-full hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
                      aria-label="Rewind 10 seconds"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => seekToSeconds(currentSec + 10)}
                      className="p-2 rounded-full hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
                      aria-label="Forward 10 seconds"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      className="p-2 rounded-full hover:bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)]"
                      aria-label="Mute or unmute"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        setVolume(Number(e.target.value));
                        if (Number(e.target.value) > 0) setIsMuted(false);
                      }}
                      className="hidden sm:block w-20 accent-[var(--lt-primary)]"
                      aria-label="Volume"
                    />
                    <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)] ml-1">
                      {formatDuration(currentSec) || '0:00'} / {formatDuration(durationSec) || '0:00'}
                    </span>
                  </div>
                  <div className="text-xs font-mono-num text-[var(--lt-on-surface-var)]">
                    {playbackSpeed}x
                  </div>
                </div>
              </div>
            )}

            {/* SponsorBlock Skip Notice */}
            {skippedNotice && (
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

            {nativeErrorHint && (
              <div className="mx-3 lg:mx-0 mt-3 px-4 py-2 rounded-xl bg-[var(--lt-surface-high)] text-xs text-[var(--lt-on-surface-var)] flex items-center justify-between gap-3">
                <span>{nativeErrorHint}</span>
                <button
                  type="button"
                  onClick={() => setNativeErrorHint(null)}
                  className="text-[var(--lt-on-bg)] font-medium"
                >
                  OK
                </button>
              </div>
            )}

            {/* Title & Channel & Action Bar */}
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
                        onMinimize(true);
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
                          onMinimize(true);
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
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--lt-on-surface-var)]">{engineBadge}</span>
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
            </div>
          </div>

          {/* Right Column: Up Next */}
          <aside className={`${isTheater ? 'w-full' : 'lg:w-[390px] xl:w-[420px] shrink-0'} px-4 lg:px-0`}>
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
          </aside>
        </div>
      </div>

      {/* Quality & Player Engine Modal */}
      {showQualityModal && (
        <Modal title="Quality & Player Engine" onClose={() => setShowQualityModal(false)}>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(true);
                setShowQualityModal(false);
              }}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-sm font-medium text-left hover:bg-white/10"
            >
              Audio Only (Background Play)
            </button>
            {videoDownloadOptions.map((s) => (
              <button
                key={`${s.qualityLabel}_${s.mimeType}_${s.bitrate}`}
                type="button"
                onClick={() => {
                  handleSwitchAudioOnly(false);
                  setSelectedVideoStream(s);
                  setEngineMode('HTML5_NATIVE');
                  setNativeErrorHint(null);
                  setShowQualityModal(false);
                }}
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-left hover:bg-white/10 ${
                  engineMode === 'HTML5_NATIVE' && !isAudioOnly && selectedVideoStream?.url === s.url
                    ? 'border-[var(--lt-primary)] text-[var(--lt-primary)]'
                    : 'border-[var(--lt-outline)] text-[var(--lt-on-bg)]'
                }`}
              >
                {s.qualityLabel} · {/mp4/i.test(s.mimeType) ? 'MP4/H.264' : 'WebM'} ({s.fps}fps) — Native Proxy
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(false);
                setUseNoCookie(true);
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
              YouTube No-Cookie Embed (Recommended Fallback)
            </button>
            <button
              type="button"
              onClick={() => {
                handleSwitchAudioOnly(false);
                setUseNoCookie(false);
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
              Standard YouTube Embed Player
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

      {/* Download Offline Modal */}
      {showDownloadModal && (
        <Modal title="Save for Offline Play" onClose={() => setShowDownloadModal(false)}>
          <div className="mb-4 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--lt-surface-high)] text-[11px] text-[var(--lt-on-surface-var)]">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              {ytDlpAvailable ? (
                <>
                  <HardDrive className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="text-emerald-500 font-semibold">
                    {ytDlpMode === 'local-bridge' ? 'Local Bridge' : 'yt-dlp'} {ytDlpVersion ? `v${ytDlpVersion}` : 'Ready'}
                  </span>
                  <span className="truncate">· Saved to device storage</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[var(--lt-primary)] shrink-0" />
                  <span>Stored privately in browser storage for offline play</span>
                </>
              )}
            </span>
            <a
              href="/downloads/livetube-local-bridge.mjs"
              download="livetube-local-bridge.mjs"
              className="text-[var(--lt-tertiary)] font-semibold hover:underline whitespace-nowrap shrink-0"
            >
              Get local bridge
            </a>
          </div>

          {videoDownloadOptions.length === 0 && audioDownloadOptions.length === 0 && !ytDlpAvailable ? (
            <p className="text-sm text-[var(--lt-on-surface-var)] leading-relaxed">
              Direct downloadable streams were not provided for this video, and yt-dlp is unavailable on this deployment. Download the local bridge above (or run <span className="font-mono-num text-[var(--lt-on-bg)]">npm run local</span>) to download directly with yt-dlp on your own IP.
            </p>
          ) : (
            <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
              {ytDlpAvailable && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-emerald-500">
                    {ytDlpMode === 'local-bridge' ? 'Local PC yt-dlp Bridge' : 'yt-dlp Engine (Offline + File)'}
                  </div>
                  <div className="space-y-1.5">
                    {([
                      { key: '1080', label: '1080p Full HD MP4', mime: 'video/mp4', audio: false, ext: 'mp4' },
                      { key: '720', label: '720p HD MP4', mime: 'video/mp4', audio: false, ext: 'mp4' },
                      { key: '480', label: '480p SD MP4', mime: 'video/mp4', audio: false, ext: 'mp4' },
                      { key: '360', label: '360p Compact MP4', mime: 'video/mp4', audio: false, ext: 'mp4' },
                      { key: 'audio_m4a', label: 'Audio Best M4A', mime: 'audio/mp4', audio: true, ext: 'm4a' },
                      { key: 'audio_opus', label: 'Audio Opus WebM', mime: 'audio/webm', audio: true, ext: 'webm' }
                    ] as const).map((opt) => {
                      const targetDetails: StreamDetails = streamDetails || {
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
                        sourceInstance: 'yt-dlp',
                        requiresSignIn: false
                      };
                      const safeTitle = (targetDetails.title || video.id)
                        .replace(/[^a-zA-Z0-9._-]/g, '_')
                        .slice(0, 40);
                      const fileHref = `${ytDlpBaseUrl.replace(/\/+$/, '')}/api/ytdlp/download?videoId=${encodeURIComponent(video.id)}&quality=${opt.key}&audioOnly=${opt.audio ? '1' : '0'}&filename=${encodeURIComponent(`${safeTitle}.${opt.ext}`)}`;
                      return (
                        <div key={opt.key} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDownloadOffline(
                                targetDetails,
                                '',
                                `${opt.label} (yt-dlp)`,
                                opt.mime,
                                opt.audio,
                                -1,
                                undefined,
                                true,
                                opt.key
                              );
                              setShowDownloadModal(false);
                            }}
                            className="flex-1 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/22 text-left"
                          >
                            <span className="inline-flex items-center gap-2">
                              {opt.audio ? (
                                <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                              <span>{opt.label}</span>
                            </span>
                            <span className="text-[11px] text-emerald-300/80 font-medium">
                              Save offline
                            </span>
                          </button>
                          <a
                            href={fileHref}
                            title={`Download ${opt.label} file`}
                            aria-label={`Download ${opt.label} file`}
                            onClick={() => setShowDownloadModal(false)}
                            className="w-10 h-10 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex items-center justify-center hover:bg-emerald-500/20 text-emerald-300 shrink-0"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {videoDownloadOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--lt-on-surface-var)]">
                    Video Streams (Offline + File)
                  </div>
                  {videoDownloadOptions.map((s) => {
                    const ext = /mp4/i.test(s.mimeType) ? 'MP4' : 'WebM';
                    const size = s.contentLength > 0 ? formatBytes(s.contentLength) : '';
                    return (
                      <div
                        key={`dl_${s.qualityLabel}_${s.bitrate}`}
                        className="flex items-center gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!streamDetails) return;
                            onDownloadOffline(
                              streamDetails,
                              s.url,
                              `${s.qualityLabel} ${ext}`,
                              s.mimeType,
                              false,
                              s.contentLength,
                              s.clientType,
                              false
                            );
                            setShowDownloadModal(false);
                          }}
                          className="flex-1 flex items-center justify-between px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-sm font-medium text-left hover:bg-white/10"
                        >
                          <span className="inline-flex items-center gap-2">
                            <HardDrive className="w-4 h-4 text-[var(--lt-primary)]" />
                            <span>{s.qualityLabel} {ext}</span>
                          </span>
                          <span className="text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                            {size || 'Save offline'}
                          </span>
                        </button>
                        <a
                          href={`/api/proxy-download?url=${encodeURIComponent(s.url)}${s.clientType ? `&client=${encodeURIComponent(s.clientType)}` : ''}&filename=${encodeURIComponent(
                            `${(streamDetails?.title || video.title).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40)}.${ext.toLowerCase()}`
                          )}`}
                          title="Download raw file"
                          aria-label="Download raw file"
                          onClick={() => setShowDownloadModal(false)}
                          className="w-10 h-10 rounded-xl border border-[var(--lt-outline)] flex items-center justify-center hover:bg-white/10 text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] shrink-0"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}

              {audioDownloadOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--lt-on-surface-var)]">
                    Audio Only (Offline Background Play)
                  </div>
                  {audioDownloadOptions.slice(0, 4).map((aStream) => {
                    const ext = /mp4/i.test(aStream.mimeType) ? 'M4A' : 'WebM';
                    const size = aStream.contentLength > 0 ? formatBytes(aStream.contentLength) : '';
                    return (
                      <div
                        key={`dla_${aStream.bitrate}_${aStream.qualityLabel}`}
                        className="flex items-center gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!streamDetails) return;
                            onDownloadOffline(
                              streamDetails,
                              aStream.url,
                              `Audio ${aStream.qualityLabel} ${ext}`,
                              aStream.mimeType,
                              true,
                              aStream.contentLength,
                              aStream.clientType,
                              false
                            );
                            setShowDownloadModal(false);
                          }}
                          className="flex-1 flex items-center justify-between px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-sm font-medium text-left hover:bg-white/10"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Headphones className="w-4 h-4 text-[var(--lt-primary)]" />
                            <span>{aStream.qualityLabel} {ext}</span>
                          </span>
                          <span className="text-xs text-[var(--lt-on-surface-var)] tabular-nums">
                            {size || 'Save offline'}
                          </span>
                        </button>
                        <a
                          href={`/api/proxy-download?url=${encodeURIComponent(aStream.url)}${aStream.clientType ? `&client=${encodeURIComponent(aStream.clientType)}` : ''}&filename=${encodeURIComponent(
                            `${(streamDetails?.title || video.title).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40)}.${ext.toLowerCase()}`
                          )}`}
                          title="Download raw audio file"
                          aria-label="Download raw audio file"
                          onClick={() => setShowDownloadModal(false)}
                          className="w-10 h-10 rounded-xl border border-[var(--lt-outline)] flex items-center justify-center hover:bg-white/10 text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] shrink-0"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Modal>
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
