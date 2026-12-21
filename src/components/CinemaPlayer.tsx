import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Expand,
  ExternalLink,
  FastForward,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Maximize,
  Minimize,
  MousePointerClick,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  Repeat,
  Rewind,
  RotateCcw,
  RotateCw,
  Settings,
  Shrink,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  PlayerEngineMode,
  SPONSOR_CATEGORIES,
  SponsorSegment,
  VideoItem,
  VideoStreamOption
} from '../types/models';
import { formatDuration } from '../utils/format';
import { ChannelAvatar } from './VideoCard';

export interface ChapterMark {
  seconds: number;
  timeText: string;
  label: string;
}

export interface CinemaStats {
  engineLabel: string;
  resolution: string;
  codec: string;
  fps: number;
  bufferedAhead: number;
  driftMs: number | null;
  droppedFrames: number | null;
  isDualTrack: boolean;
}

interface CinemaPlayerProps {
  video: VideoItem;
  channelName: string;
  channelAvatar: string;
  engineMode: PlayerEngineMode;
  isAudioOnly: boolean;
  isDualTrack: boolean;
  isCompactPopup?: boolean;
  isWaitingForStream: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  isPlaying: boolean;
  hasStartedPlayback: boolean;
  hasEnded: boolean;
  isMuted: boolean;
  volume: number;
  currentSec: number;
  durationSec: number;
  bufferedSec: number;
  playbackSpeed: number;
  isLooping: boolean;
  isTheater: boolean;
  isFullscreen: boolean;
  ambientGlow: boolean;
  aspectFit: 'contain' | 'cover';
  interactiveEmbed: boolean;
  showStats: boolean;
  offlineMediaUrl?: string | null;
  offlineFormatLabel?: string | null;
  useNativeAudioHost: boolean;
  selectedVideoStream: VideoStreamOption | null;
  availableVideoStreams: VideoStreamOption[];
  sponsorSegments: SponsorSegment[];
  chapters: ChapterMark[];
  nextVideo: VideoItem | null;
  autoPlayNext: boolean;
  embedSrc: string;
  embedHost: string;
  nativeVideoSrc: string;
  stats: CinemaStats;
  embedErrorCode?: number | null;
  requiresSignIn?: boolean;
  playabilityReason?: 'AGE_RESTRICTED' | 'BOT_CHECK' | 'LOGIN_REQUIRED' | 'UNAVAILABLE' | null;
  playabilityMessage?: string | null;
  onOpenAuth?: () => void;
  onRetryStream?: () => void;
  nativeVideoRef: React.RefObject<HTMLVideoElement | null>;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  viewportContainerRef: React.RefObject<HTMLDivElement | null>;
  onTogglePlayPause: () => void;
  onSeek: (sec: number) => void;
  onSetVolume: (val: number) => void;
  onToggleMute: () => void;
  onSetSpeed: (speed: number) => void;
  onToggleLoop: () => void;
  onToggleTheater: () => void;
  onToggleFullscreen: () => void;
  onTogglePopup: () => void;
  onToggleAudioOnly: (enable: boolean) => void;
  onToggleAmbientGlow: () => void;
  onToggleAspectFit: () => void;
  onToggleInteractiveEmbed: () => void;
  onToggleStats: () => void;
  onSelectStream: (stream: VideoStreamOption) => void;
  onCycleEngine: () => void;
  onRetryDirectAudio: () => void;
  onPlayNext: () => void;
  onPlayPrevious?: () => void;
  onReplay: () => void;
  onShareTimestamp: (sec: number) => void;
  onNativeLoadedMetadata: (el: HTMLVideoElement) => void;
  onNativeTimeUpdate: (sec: number) => void;
  onNativePlay: () => void;
  onNativePause: () => void;
  onNativeEnded: () => void;
  onNativeError: () => void;
  onNativeWaiting: () => void;
  onNativeCanPlay: () => void;
  onNativeProgress: (el: HTMLVideoElement) => void;
  onNativeSeeking: () => void;
  onNativeSeeked: () => void;
  onScreenLockChange?: (locked: boolean) => void;
}

const PRO_SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5];

type SettingsPane = 'root' | 'quality' | 'speed';

const EQ_BARS = [
  { delay: '0ms', duration: '0.82s', height: '100%' },
  { delay: '180ms', duration: '0.68s', height: '78%' },
  { delay: '90ms', duration: '0.94s', height: '92%' },
  { delay: '260ms', duration: '0.72s', height: '65%' },
  { delay: '140ms', duration: '0.86s', height: '88%' },
  { delay: '310ms', duration: '0.76s', height: '72%' },
  { delay: '50ms', duration: '0.91s', height: '96%' }
];

function getQualityBadgeLabel(stream: VideoStreamOption | null, offline: boolean, isAudioOnly: boolean, engineMode: PlayerEngineMode): string {
  if (offline) return 'Offline';
  if (isAudioOnly) return 'Studio Audio';
  if (engineMode !== 'HTML5_NATIVE') return 'Cinema HD';
  if (!stream) return 'Auto';
  if (stream.height >= 2160) return '4K';
  if (stream.height >= 1440) return '2K';
  if (stream.height >= 1080) return '1080p HD';
  if (stream.height >= 720) return '720p HD';
  return `${stream.height}p`;
}

function shortCodecLabel(codec: string, mime: string): string {
  if (/avc1|h264/i.test(codec)) return 'H.264';
  if (/vp9|vp09/i.test(codec)) return 'VP9';
  if (/av01|av1/i.test(codec)) return 'AV1';
  return /webm/i.test(mime) ? 'WebM' : 'MP4';
}

export const CinemaPlayer: React.FC<CinemaPlayerProps> = ({
  video,
  channelName,
  channelAvatar,
  engineMode,
  isAudioOnly,
  isDualTrack,
  isCompactPopup = false,
  isWaitingForStream,
  isLoading,
  isBuffering,
  isPlaying,
  hasStartedPlayback,
  hasEnded,
  isMuted,
  volume,
  currentSec,
  durationSec,
  bufferedSec,
  playbackSpeed,
  isLooping,
  isTheater,
  isFullscreen,
  ambientGlow,
  aspectFit,
  interactiveEmbed,
  showStats,
  offlineMediaUrl,
  offlineFormatLabel,
  useNativeAudioHost,
  selectedVideoStream,
  availableVideoStreams,
  sponsorSegments,
  chapters,
  nextVideo,
  autoPlayNext,
  embedSrc,
  embedHost,
  nativeVideoSrc,
  stats,
  embedErrorCode = null,
  requiresSignIn = false,
  playabilityReason = null,
  playabilityMessage = null,
  onOpenAuth,
  onRetryStream,
  nativeVideoRef,
  iframeRef,
  viewportContainerRef,
  onTogglePlayPause,
  onSeek,
  onSetVolume,
  onToggleMute,
  onSetSpeed,
  onToggleLoop,
  onToggleTheater,
  onToggleFullscreen,
  onTogglePopup,
  onToggleAudioOnly,
  onToggleAmbientGlow,
  onToggleAspectFit,
  onToggleInteractiveEmbed,
  onToggleStats,
  onSelectStream,
  onCycleEngine,
  onRetryDirectAudio,
  onPlayNext,
  onPlayPrevious,
  onReplay,
  onShareTimestamp,
  onNativeLoadedMetadata,
  onNativeTimeUpdate,
  onNativePlay,
  onNativePause,
  onNativeEnded,
  onNativeError,
  onNativeWaiting,
  onNativeCanPlay,
  onNativeProgress,
  onNativeSeeking,
  onNativeSeeked,
  onScreenLockChange
}) => {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [showRemaining, setShowRemaining] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPane, setSettingsPane] = useState<SettingsPane>('root');
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubSec, setScrubSec] = useState(0);
  const [volumeHovered, setVolumeHovered] = useState(false);

  const [osdText, setOsdText] = useState<{ label: string; key: number } | null>(null);
  const [centerBurst, setCenterBurst] = useState<{ kind: 'play' | 'pause'; key: number } | null>(null);
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; amount: number; key: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [endCountdown, setEndCountdown] = useState<number | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [showUnlockPill, setShowUnlockPill] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const unlockTimerRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; time: number; pointerType: string } | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right'; count: number }>({
    time: 0,
    side: 'center',
    count: 0
  });
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const rippleTimerRef = useRef<number | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const isEmbedEngine = !isAudioOnly && engineMode !== 'HTML5_NATIVE';
  const isRestrictedBlocked =
    isEmbedEngine &&
    !interactiveEmbed &&
    !offlineMediaUrl &&
    !hasStartedPlayback &&
    (embedErrorCode !== null || Boolean(requiresSignIn));
  const showCustomShield =
    !isCompactPopup &&
    !isRestrictedBlocked &&
    (isScreenLocked || (!isAudioOnly && (!isEmbedEngine || !interactiveEmbed)));

  const toggleScreenLock = useCallback(
    (next: boolean) => {
      setIsScreenLocked(next);
      onScreenLockChange?.(next);
      setSettingsOpen(false);
      setContextMenu(null);
      if (next) {
        setControlsVisible(false);
        setShowUnlockPill(true);
        if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = window.setTimeout(() => setShowUnlockPill(false), 2600);
      } else {
        setShowUnlockPill(false);
        if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
        setControlsVisible(true);
      }
    },
    [onScreenLockChange]
  );

  // Automatically unlock if user switches to miniplayer / compact popup
  useEffect(() => {
    if (isCompactPopup && isScreenLocked) {
      toggleScreenLock(false);
    }
  }, [isCompactPopup, isScreenLocked, toggleScreenLock]);

  // Reset lock state when changing video
  useEffect(() => {
    if (isScreenLocked) toggleScreenLock(false);
  }, [video.id]);

  const flashOsd = useCallback((label: string) => {
    setOsdText({ label, key: Date.now() });
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsdText(null), 1150);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (
      isPlaying &&
      (!isEmbedEngine || hasStartedPlayback) &&
      !isRestrictedBlocked &&
      !settingsOpen &&
      !isScrubbing &&
      !hasEnded
    ) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, [isPlaying, isEmbedEngine, hasStartedPlayback, isRestrictedBlocked, settingsOpen, isScrubbing, hasEnded]);

  useEffect(() => {
    if (
      !isPlaying ||
      (isEmbedEngine && !hasStartedPlayback) ||
      isRestrictedBlocked ||
      settingsOpen ||
      isScrubbing ||
      hasEnded ||
      isAudioOnly
    ) {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    } else {
      revealControls();
    }
  }, [isPlaying, isEmbedEngine, hasStartedPlayback, isRestrictedBlocked, settingsOpen, isScrubbing, hasEnded, isAudioOnly, revealControls]);

  useEffect(() => {
    setPipSupported(
      typeof document !== 'undefined' &&
        Boolean((document as any).pictureInPictureEnabled) &&
        !isEmbedEngine &&
        !isAudioOnly
    );
  }, [isEmbedEngine, isAudioOnly]);

  // Close settings popover or context menu on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
        setSettingsPane('root');
      }
      if (contextMenu) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [settingsOpen, contextMenu]);

  // End-screen Up Next countdown (completely replaces YouTube's related grid!)
  useEffect(() => {
    if (!hasEnded || !autoPlayNext || !nextVideo || isLooping || isCompactPopup) {
      setEndCountdown(null);
      return;
    }
    setEndCountdown(6);
    const id = window.setInterval(() => {
      setEndCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(id);
          onPlayNext();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasEnded, autoPlayNext, nextVideo?.id, isLooping, isCompactPopup, onPlayNext]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const currentChapter = useMemo(() => {
    if (!chapters.length) return null;
    const t = isScrubbing ? scrubSec : currentSec;
    let active: ChapterMark | null = null;
    for (const ch of chapters) {
      if (ch.seconds <= t + 0.5) active = ch;
      else break;
    }
    return active;
  }, [chapters, currentSec, scrubSec, isScrubbing]);

  const hoverChapter = useMemo(() => {
    if (hoverSec === null || !chapters.length) return null;
    let active: ChapterMark | null = null;
    for (const ch of chapters) {
      if (ch.seconds <= hoverSec + 0.5) active = ch;
      else break;
    }
    return active;
  }, [chapters, hoverSec]);

  const hoverSponsorLabel = useMemo(() => {
    if (hoverSec === null || !sponsorSegments.length) return null;
    const hit = sponsorSegments.find((s) => hoverSec >= s.startSeconds && hoverSec <= s.endSeconds);
    if (!hit) return null;
    return SPONSOR_CATEGORIES.find((c) => c.apiKey === hit.categoryKey)?.shortLabel || hit.categoryKey;
  }, [hoverSec, sponsorSegments]);

  const triggerPlayToggleWithBurst = useCallback(() => {
    const nextKind: 'play' | 'pause' = isPlaying ? 'pause' : 'play';
    setCenterBurst({ kind: nextKind, key: Date.now() });
    onTogglePlayPause();
    revealControls();
  }, [isPlaying, onTogglePlayPause, revealControls]);

  const triggerSeekRipple = useCallback(
    (side: 'left' | 'right', delta = 10) => {
      const target = side === 'left' ? currentSec - delta : currentSec + delta;
      onSeek(target);
      setSeekRipple((prev) => ({
        side,
        amount: prev && prev.side === side ? prev.amount + delta : delta,
        key: Date.now()
      }));
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
      rippleTimerRef.current = window.setTimeout(() => setSeekRipple(null), 650);
      revealControls();
    },
    [currentSec, onSeek, revealControls]
  );

  const handleShieldPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      pointerType: e.pointerType || 'mouse'
    };
  }, []);

  const handleShieldPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button === 2) return;
      const start = pointerDownRef.current;
      pointerDownRef.current = null;

      // Ignore drags/swipes (e.g., drag-down-to-minimize) so releasing never triggers a mis-tap!
      if (start) {
        const dx = Math.abs(e.clientX - start.x);
        const dy = Math.abs(e.clientY - start.y);
        if (dx > 12 || dy > 12) return;
      }

      // Locked screen absorbs every tap and briefly reveals ONLY the Unlock pill
      if (isScreenLocked) {
        setShowUnlockPill(true);
        if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = window.setTimeout(() => setShowUnlockPill(false), 3000);
        return;
      }

      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        setSettingsPane('root');
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
      const side: 'left' | 'center' | 'right' =
        relX < 0.30 ? 'left' : relX > 0.70 ? 'right' : 'center';
      const now = Date.now();
      const last = lastTapRef.current;
      const isTouch = (start?.pointerType || e.pointerType) === 'touch';

      // Double-tap seek / fullscreen (debounced to prevent mis-taps)
      if (now - last.time < 300 && last.side === side) {
        if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
        lastTapRef.current = { time: 0, side: 'center', count: 0 };
        if (side === 'left') triggerSeekRipple('left', 10);
        else if (side === 'right') triggerSeekRipple('right', 10);
        else onToggleFullscreen();
        return;
      }

      lastTapRef.current = { time: now, side, count: 1 };
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);

      if (isTouch) {
        // YouTube mobile behavior: single tap ONLY toggles HUD visibility (never accidentally pauses!)
        clickTimerRef.current = window.setTimeout(() => {
          setControlsVisible((prev) => {
            const next = !prev;
            if (next) revealControls();
            else if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            return next;
          });
        }, 230);
      } else {
        clickTimerRef.current = window.setTimeout(() => {
          triggerPlayToggleWithBurst();
        }, 220);
      }
    },
    [
      isScreenLocked,
      contextMenu,
      settingsOpen,
      triggerSeekRipple,
      onToggleFullscreen,
      revealControls,
      triggerPlayToggleWithBurst
    ]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isCompactPopup) return;
      e.preventDefault();
      const rect = viewportContainerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuW = 228;
      const menuH = 290;
      const x = Math.min(Math.max(10, e.clientX - rect.left), Math.max(10, rect.width - menuW - 10));
      const y = Math.min(Math.max(10, e.clientY - rect.top), Math.max(10, rect.height - menuH - 10));
      setContextMenu({ x, y });
      setSettingsOpen(false);
    },
    [isCompactPopup, viewportContainerRef]
  );

  const computeSecFromPointer = useCallback(
    (clientX: number) => {
      const el = scrubTrackRef.current;
      if (!el || durationSec <= 0) return { sec: 0, pct: 0 };
      const rect = el.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
      return { sec: pct * durationSec, pct: pct * 100 };
    },
    [durationSec]
  );

  const handleScrubPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const { sec, pct } = computeSecFromPointer(e.clientX);
      setIsScrubbing(true);
      setScrubSec(sec);
      setHoverSec(sec);
      setHoverPct(pct);
    },
    [computeSecFromPointer]
  );

  const handleScrubPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const { sec, pct } = computeSecFromPointer(e.clientX);
      setHoverSec(sec);
      setHoverPct(pct);
      if (isScrubbing) {
        setScrubSec(sec);
      }
    },
    [computeSecFromPointer, isScrubbing]
  );

  const handleScrubPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isScrubbing) return;
      const { sec } = computeSecFromPointer(e.clientX);
      setIsScrubbing(false);
      onSeek(sec);
      revealControls();
    },
    [isScrubbing, computeSecFromPointer, onSeek, revealControls]
  );

  const handleNativePiP = useCallback(async () => {
    const vid = nativeVideoRef.current;
    if (!vid) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if ((vid as any).requestPictureInPicture) {
        await (vid as any).requestPictureInPicture();
      }
    } catch {
      onTogglePopup();
    }
  }, [nativeVideoRef, onTogglePopup]);

  const effectiveDuration = Math.max(durationSec, 0);
  const displaySec = isScrubbing ? scrubSec : currentSec;
  const progressPct = effectiveDuration > 0 ? Math.min(100, (displaySec / effectiveDuration) * 100) : 0;
  const bufferedPct = effectiveDuration > 0 ? Math.min(100, (bufferedSec / effectiveDuration) * 100) : 0;
  const remainingSec = Math.max(0, effectiveDuration - displaySec);
  const qualityBadge = getQualityBadgeLabel(selectedVideoStream, Boolean(offlineMediaUrl), isAudioOnly, engineMode);

  // Deduplicated sorted quality list for the in-player settings menu
  const sortedStreams = useMemo(() => {
    return [...availableVideoStreams].sort((a, b) => {
      if (b.height !== a.height) return b.height - a.height;
      const aH264 = /avc1|h264/i.test(a.codec) ? 1 : 0;
      const bH264 = /avc1|h264/i.test(b.codec) ? 1 : 0;
      if (aH264 !== bH264) return bH264 - aH264;
      return (a.isVideoOnly ? 1 : 0) - (b.isVideoOnly ? 1 : 0);
    });
  }, [availableVideoStreams]);

  const showPosterIntroCurtain =
    isEmbedEngine && !interactiveEmbed && !isRestrictedBlocked && !hasStartedPlayback && !isWaitingForStream;
  const showPausedCinemaVeil =
    isEmbedEngine && !interactiveEmbed && !isRestrictedBlocked && hasStartedPlayback && !isPlaying && !hasEnded && !isCompactPopup;
  const shouldHideChrome =
    isScreenLocked ||
    (!isCompactPopup &&
      !isRestrictedBlocked &&
      !controlsVisible &&
      isPlaying &&
      (!isEmbedEngine || hasStartedPlayback) &&
      !settingsOpen &&
      !contextMenu &&
      !hasEnded &&
      !isAudioOnly);

  return (
    <div className={`relative w-full h-full ${isTheater ? 'max-h-[76vh]' : ''}`}>
      {/* Subtle Ambient Cinema Backlight (Apple TV+ / Ambilight feel, desktop only) */}
      {ambientGlow && !isCompactPopup && !isFullscreen && (
        <div
          aria-hidden="true"
          className="hidden lg:block pointer-events-none absolute -inset-5 -z-10 rounded-[34px] opacity-38 blur-3xl transition-opacity duration-500 overflow-hidden"
        >
          <img
            src={video.thumbnailUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-110"
          />
        </div>
      )}

      <div
        ref={viewportContainerRef}
        onMouseMove={revealControls}
        onMouseLeave={() => {
          if (isPlaying && !settingsOpen && !isScrubbing && !hasEnded && !isAudioOnly) {
            setControlsVisible(false);
          }
          setHoverSec(null);
        }}
        onContextMenu={handleContextMenu}
        className={`relative w-full h-full bg-[#060608] overflow-hidden flex items-center justify-center select-none ${
          isCompactPopup || isFullscreen ? '' : 'lg:rounded-2xl lg:ring-1 lg:ring-white/10 lg:shadow-[0_24px_70px_-20px_rgba(0,0,0,0.85)]'
        } ${shouldHideChrome ? 'cursor-none' : ''}`}
      >
        {/* === MEDIA STAGE === */}
        {isWaitingForStream ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 blur-md scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/50" />
            <div className="relative z-10 flex flex-col items-center gap-3 text-white">
              <div className="w-14 h-14 rounded-2xl bg-black/45 backdrop-blur-xl ring-1 ring-white/15 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[var(--lt-primary)] animate-spin" />
              </div>
              <span className="text-xs font-medium tracking-wide text-white/80">
                Preparing HD stream…
              </span>
            </div>
          </div>
        ) : isAudioOnly ? (
          /* === STUDIO AUDIO VISUALIZER STAGE === */
          <div className="relative w-full h-full flex items-center justify-center">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${
                isCompactPopup ? 'opacity-70 scale-105' : 'opacity-45 blur-xl scale-110'
              }`}
            />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,0,51,0.18),transparent_58%),linear-gradient(to_top,rgba(6,6,8,0.88),rgba(6,6,8,0.35)_55%,rgba(6,6,8,0.3))]" />
            {isCompactPopup ? (
              <div className="relative z-10 flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/15">
                <Headphones className="w-3.5 h-3.5 text-[var(--lt-primary)] shrink-0" />
                <div className="flex items-end justify-center gap-0.5 h-3.5" aria-hidden="true">
                  {EQ_BARS.slice(0, 4).map((bar, idx) => (
                    <span
                      key={idx}
                      className={`w-0.5 rounded-full bg-white/90 transition-opacity ${
                        isPlaying ? 'lt-eq-bar opacity-95' : 'h-1 opacity-40'
                      }`}
                      style={
                        isPlaying
                          ? {
                              height: bar.height,
                              animationDelay: bar.delay,
                              animationDuration: bar.duration
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative z-10 flex flex-col items-center text-white px-5 text-center max-w-md pb-12">
                <div className="relative mb-4">
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="w-36 sm:w-44 aspect-video rounded-xl object-cover shadow-2xl ring-1 ring-white/20"
                  />
                  <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-black/75 backdrop-blur-md ring-1 ring-white/20 flex items-center justify-center">
                    <Headphones className="w-4 h-4 text-[var(--lt-primary)]" />
                  </div>
                </div>

                {/* Animated Studio Equalizer */}
                <div className="flex items-end justify-center gap-1 h-6 mb-3" aria-hidden="true">
                  {EQ_BARS.map((bar, idx) => (
                    <span
                      key={idx}
                      className={`w-1 rounded-full bg-white/85 transition-opacity ${
                        isPlaying ? 'lt-eq-bar opacity-95' : 'h-1 opacity-35'
                      }`}
                      style={
                        isPlaying
                          ? {
                              height: bar.height,
                              animationDelay: bar.delay,
                              animationDuration: bar.duration
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>

                <div className="text-sm sm:text-base font-display font-bold tracking-tight line-clamp-1">
                  {video.title}
                </div>
                <div className="text-xs text-white/65 mt-1 flex items-center gap-1.5">
                  <span>{channelName}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {offlineMediaUrl
                      ? offlineFormatLabel || 'Offline Audio'
                      : useNativeAudioHost
                      ? 'Lock-Screen Audio'
                      : 'Embed Audio'}
                  </span>
                </div>

                {!useNativeAudioHost && (
                  <button
                    type="button"
                    onClick={onRetryDirectAudio}
                    className="mt-4 px-4 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium text-white backdrop-blur-md transition-colors"
                  >
                    Retry direct audio
                  </button>
                )}
              </div>
            )}
          </div>
        ) : engineMode === 'HTML5_NATIVE' && nativeVideoSrc ? (
          /* === TIER 1: NATIVE HTML5 HD / DUAL-TRACK STAGE (ZERO YOUTUBE UI) === */
          <video
            ref={nativeVideoRef}
            src={nativeVideoSrc}
            poster={video.thumbnailUrl}
            autoPlay
            playsInline
            loop={isLooping}
            preload="auto"
            onLoadedMetadata={(e) => onNativeLoadedMetadata(e.currentTarget)}
            onTimeUpdate={(e) => onNativeTimeUpdate(e.currentTarget.currentTime)}
            onPlay={onNativePlay}
            onPause={onNativePause}
            onEnded={onNativeEnded}
            onError={onNativeError}
            onWaiting={onNativeWaiting}
            onCanPlay={onNativeCanPlay}
            onProgress={(e) => onNativeProgress(e.currentTarget)}
            onSeeking={onNativeSeeking}
            onSeeked={onNativeSeeked}
            className={`w-full h-full transition-transform duration-300 ${
              aspectFit === 'cover' ? 'object-cover' : 'object-contain'
            }`}
          />
        ) : (
          /* === TIER 2: CHROMELESS YOUTUBE IFRAME WRAPPED IN CUSTOM CINEMA SHELL === */
          <div className="relative w-full h-full overflow-hidden">
            <iframe
              ref={iframeRef}
              key={`${video.id}_${embedHost}_${interactiveEmbed ? 'int' : 'pro'}`}
              src={embedSrc}
              title={video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className={`w-full h-full border-0 transition-transform duration-300 ${
                !interactiveEmbed ? 'pointer-events-none' : ''
              } ${
                !interactiveEmbed && aspectFit === 'cover' ? 'scale-[1.18]' : ''
              }`}
            />
          </div>
        )}

        {/* === POSTER INTRO CURTAIN (Hides YouTube initial button/title flash!) === */}
        {showPosterIntroCurtain && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#060608] transition-opacity duration-300">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-55 scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/50" />
            <button
              type="button"
              onClick={triggerPlayToggleWithBurst}
              aria-label="Play video"
              className="relative z-10 group w-20 h-20 rounded-full bg-black/45 hover:bg-[var(--lt-primary)] backdrop-blur-xl ring-1 ring-white/25 flex items-center justify-center text-white shadow-2xl transition-all duration-200 hover:scale-105 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : (
                <Play className="w-8 h-8 ml-1 fill-current" />
              )}
            </button>
            <div className="relative z-10 mt-4 text-center px-6 max-w-lg">
              <div className="text-sm sm:text-base font-display font-semibold text-white line-clamp-1">
                {video.title}
              </div>
              <div className="text-xs text-white/70 mt-0.5">
                {channelName}
              </div>
            </div>
          </div>
        )}

        {/* === PAUSED CINEMA VEIL (Masks YouTube pause "More videos" & watermark!) === */}
        {showPausedCinemaVeil && (
          <div
            onClick={triggerPlayToggleWithBurst}
            className="absolute inset-0 z-10 bg-black/42 backdrop-blur-[3px] flex flex-col items-center justify-center cursor-pointer transition-opacity duration-200"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerPlayToggleWithBurst();
              }}
              aria-label="Resume playback"
              className="w-18 h-18 rounded-full bg-black/55 hover:bg-[var(--lt-primary)] backdrop-blur-xl ring-1 ring-white/25 flex items-center justify-center text-white shadow-2xl transition-all duration-200 hover:scale-105"
            >
              <Play className="w-7 h-7 ml-1 fill-current" />
            </button>
            <div className="mt-3 text-xs font-medium text-white/80 tracking-wide">
              Paused · Click to resume
            </div>
          </div>
        )}

        {/* === AGE-RESTRICTED / EMBED BLOCKED RECOVERY CARD === */}
        {isRestrictedBlocked && !isCompactPopup && (
          <div
            data-no-drag="true"
            className="absolute inset-0 z-30 flex items-center justify-center p-4 sm:p-6 bg-[#07070a]/92 backdrop-blur-md"
          >
            <img
              src={video.thumbnailUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-18 blur-xl pointer-events-none"
            />
            <div className="relative z-10 max-w-md w-full rounded-2xl bg-[#121318]/92 border border-white/12 p-5 sm:p-6 text-center text-white shadow-2xl space-y-3.5">
              <div className="mx-auto w-11 h-11 rounded-full bg-[var(--lt-primary)]/20 text-[var(--lt-primary)] flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-display font-bold leading-snug">
                  {playabilityReason === 'AGE_RESTRICTED'
                    ? 'Age-restricted on YouTube'
                    : playabilityReason === 'BOT_CHECK'
                    ? 'Sign-in verification required'
                    : embedErrorCode
                    ? `Embedded playback blocked (code ${embedErrorCode})`
                    : 'Sign-in required to play'}
                </h3>
                <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                  {playabilityMessage ||
                    (playabilityReason === 'AGE_RESTRICTED'
                      ? 'YouTube blocks age-restricted videos in embedded players without a signed-in YouTube session.'
                      : 'YouTube restricted playing this video inside an embedded frame.')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0f0f0f] text-xs font-bold hover:bg-white/90 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Watch on YouTube</span>
                </a>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--lt-primary)] text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Add YouTube Session</span>
                  </button>
                )}
                {nextVideo && (
                  <button
                    type="button"
                    onClick={onPlayNext}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/14 hover:bg-white/22 ring-1 ring-white/18 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip to Next</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-white/70 pt-0.5">
                <button
                  type="button"
                  onClick={onToggleInteractiveEmbed}
                  className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/18 text-white/90 transition-colors"
                >
                  Show native embed
                </button>
                {onRetryStream && (
                  <button
                    type="button"
                    onClick={onRetryStream}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/10 hover:bg-white/18 text-white/90 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* === SMART GESTURE SHIELD (Touch = toggle HUD, Mouse = Play/Pause, Double-Tap = Seek, Locked = shield all) === */}
        {showCustomShield && !hasEnded && !showPosterIntroCurtain && !showPausedCinemaVeil && (
          <div
            onPointerDown={handleShieldPointerDown}
            onPointerUp={handleShieldPointerUp}
            onPointerCancel={() => {
              pointerDownRef.current = null;
            }}
            className={`absolute inset-0 ${isScreenLocked ? 'z-40 cursor-default' : 'z-10 cursor-pointer'}`}
          />
        )}

        {/* === LOCK SCREEN FLOATING UNLOCK PILL (YouTube Style) === */}
        {isScreenLocked && showUnlockPill && !isCompactPopup && (
          <div
            data-no-drag="true"
            className="absolute inset-x-0 bottom-5 z-50 flex justify-center px-4 pointer-events-none"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleScreenLock(false);
                flashOsd('Screen unlocked');
              }}
              className="pointer-events-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0f0f0f] text-xs sm:text-sm font-bold shadow-[0_8px_28px_rgba(0,0,0,0.65)] hover:scale-[1.02] active:scale-[0.98] transition-transform"
            >
              <LockOpen className="w-4 h-4" />
              <span>Screen locked · Tap to unlock</span>
            </button>
          </div>
        )}

        {/* === RESPONSIVE CENTER TRANSPORT (Mobile rewind/play/forward + desktop paused center button) === */}
        {!isCompactPopup &&
          !isScreenLocked &&
          !isAudioOnly &&
          !hasEnded &&
          !isRestrictedBlocked &&
          !showPosterIntroCurtain &&
          !showPausedCinemaVeil &&
          (!isEmbedEngine || !interactiveEmbed) &&
          !shouldHideChrome &&
          !isBuffering && (
            <div
              data-no-drag="true"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-6"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerSeekRipple('left', 10);
                }}
                aria-label="Rewind 10 seconds"
                className="pointer-events-auto sm:hidden w-11 h-11 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
              >
                <RotateCcw className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerPlayToggleWithBurst();
                }}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className={`pointer-events-auto w-14 h-14 rounded-full bg-black/62 backdrop-blur-md ring-1 ring-white/25 text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-xl ${
                  isPlaying ? 'sm:hidden' : 'flex'
                }`}
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 ml-0.5 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerSeekRipple('right', 10);
                }}
                aria-label="Forward 10 seconds"
                className="pointer-events-auto sm:hidden w-11 h-11 rounded-full bg-black/55 backdrop-blur-md ring-1 ring-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
              >
                <RotateCw className="w-5 h-5" />
              </button>
            </div>
          )}

        {/* === BUFFERING SPINNER === */}
        {(isBuffering || (isLoading && !isWaitingForStream && !showPosterIntroCurtain)) && !hasEnded && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md ring-1 ring-white/15 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          </div>
        )}

        {/* === CENTER PLAY/PAUSE BURST FEEDBACK === */}
        {centerBurst && !hasEnded && (
          <div
            key={centerBurst.key}
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          >
            <div className="lt-pop-burst w-16 h-16 rounded-full bg-black/60 backdrop-blur-xl ring-1 ring-white/20 flex items-center justify-center text-white">
              {centerBurst.kind === 'play' ? (
                <Play className="w-7 h-7 ml-0.5 fill-current" />
              ) : (
                <Pause className="w-7 h-7 fill-current" />
              )}
            </div>
          </div>
        )}

        {/* === DOUBLE-TAP SEEK RIPPLES === */}
        {seekRipple && (
          <div
            key={seekRipple.key}
            className={`pointer-events-none absolute inset-y-0 z-20 w-[34%] flex items-center justify-center ${
              seekRipple.side === 'left' ? 'left-0' : 'right-0'
            }`}
          >
            <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
              <div className="lt-ripple-ring w-36 h-36 rounded-full bg-white/18" />
            </div>
            <div className="relative flex flex-col items-center gap-1 text-white drop-shadow-lg">
              {seekRipple.side === 'left' ? (
                <Rewind className="w-7 h-7 fill-current" />
              ) : (
                <FastForward className="w-7 h-7 fill-current" />
              )}
              <span className="text-xs font-mono-num font-semibold">
                {seekRipple.side === 'left' ? `-${seekRipple.amount}s` : `+${seekRipple.amount}s`}
              </span>
            </div>
          </div>
        )}

        {/* === OSD FEEDBACK TOAST === */}
        {osdText && !isCompactPopup && (
          <div
            key={osdText.key}
            className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-lg bg-black/72 backdrop-blur-xl ring-1 ring-white/15 text-xs font-mono-num font-semibold text-white shadow-xl"
          >
            {osdText.label}
          </div>
        )}

        {/* === OPTIONAL PRO STATS OVERLAY === */}
        {showStats && !isCompactPopup && (
          <div className="absolute top-14 left-4 z-30 w-60 rounded-xl bg-black/78 backdrop-blur-xl ring-1 ring-white/15 p-3 text-[11px] font-mono-num text-white/90 shadow-2xl">
            <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-white/10">
              <span className="font-sans font-semibold text-xs text-white flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[var(--lt-primary)]" />
                Playback info
              </span>
              <button
                type="button"
                onClick={onToggleStats}
                className="text-white/60 hover:text-white text-[10px] font-sans"
              >
                Hide
              </button>
            </div>
            <div className="space-y-1 text-white/80">
              <div className="flex justify-between gap-2">
                <span className="text-white/50">Engine</span>
                <span className="truncate">{stats.engineLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-white/50">Resolution</span>
                <span>{stats.resolution}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-white/50">Codec</span>
                <span className="truncate">{stats.codec}</span>
              </div>
              {stats.fps > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="text-white/50">Frame rate</span>
                  <span>{stats.fps} fps</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-white/50">Buffer</span>
                <span>{stats.bufferedAhead.toFixed(1)}s ahead</span>
              </div>
              {stats.isDualTrack && stats.driftMs !== null && (
                <div className="flex justify-between gap-2">
                  <span className="text-white/50">A/V sync</span>
                  <span>{stats.driftMs} ms</span>
                </div>
              )}
              {stats.droppedFrames !== null && (
                <div className="flex justify-between gap-2">
                  <span className="text-white/50">Dropped</span>
                  <span>{stats.droppedFrames}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* === CUSTOM END-SCREEN / UP NEXT CURTAIN (Zero YouTube Related Grid!) === */}
        {hasEnded && !isCompactPopup && (
          <div className="absolute inset-0 z-30 bg-black/82 backdrop-blur-lg flex items-center justify-center p-5">
            <div className="w-full max-w-md flex flex-col items-center text-center text-white">
              {nextVideo ? (
                <>
                  <div className="text-xs text-white/65 mb-2 font-medium">
                    {endCountdown !== null
                      ? `Up next in ${endCountdown}s`
                      : 'Up next'}
                  </div>
                  <div className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/8 ring-1 ring-white/12 text-left">
                    <img
                      src={nextVideo.thumbnailUrl}
                      alt={nextVideo.title}
                      referrerPolicy="no-referrer"
                      className="w-32 aspect-video rounded-xl object-cover shrink-0 bg-black"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-display font-semibold line-clamp-2 text-white">
                        {nextVideo.title}
                      </div>
                      <div className="text-xs text-white/60 mt-1 truncate">
                        {nextVideo.channelName}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onReplay}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Replay
                    </button>
                    {endCountdown !== null && (
                      <button
                        type="button"
                        onClick={() => setEndCountdown(null)}
                        className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/18 text-xs font-medium text-white/85 transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onPlayNext}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--lt-primary)] hover:opacity-90 text-xs font-semibold text-white transition-opacity"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Play now
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-display font-semibold text-white mb-3">
                    Playback finished
                  </div>
                  <button
                    type="button"
                    onClick={onReplay}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--lt-primary)] hover:opacity-90 text-xs font-semibold text-white transition-opacity"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Replay video
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* === TOP CINEMA OVERLAY BAR (Auto-hides cleanly) === */}
        {!isCompactPopup && !showPosterIntroCurtain && !hasEnded && (
          <div
            className={`absolute top-0 inset-x-0 z-20 px-4 pt-3 pb-10 bg-gradient-to-b from-black/78 via-black/32 to-transparent flex items-start justify-between gap-3 transition-opacity duration-200 pointer-events-none ${
              shouldHideChrome ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ChannelAvatar
                avatarUrl={channelAvatar}
                channelName={channelName}
                className="w-8 h-8 ring-1 ring-white/20 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-display font-semibold text-white truncate drop-shadow-sm">
                  {video.title}
                </div>
                <div className="text-[11px] text-white/70 flex items-center gap-1.5 truncate">
                  <span className="truncate">{channelName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap font-mono-num">{qualityBadge}</span>
                  {isDualTrack && !isAudioOnly && engineMode === 'HTML5_NATIVE' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">Direct HD</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === BOTTOM FLOATING GLASS CONTROL DOCK (Responsive Studio Style) === */}
        {!isCompactPopup && !showPosterIntroCurtain && !isRestrictedBlocked && !hasEnded && !isScreenLocked && (!isEmbedEngine || !interactiveEmbed) && (
          <div
            data-no-drag="true"
            className={`absolute bottom-0 inset-x-0 z-20 px-1.5 sm:px-3.5 pb-1.5 sm:pb-3 pt-10 bg-gradient-to-t from-black/88 via-black/38 to-transparent transition-opacity duration-200 ${
              shouldHideChrome ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <div className="rounded-xl sm:rounded-2xl bg-black/60 backdrop-blur-xl ring-1 ring-white/14 px-2 sm:px-3.5 pt-1.5 sm:pt-2 pb-1 sm:pb-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
              {/* Precision Hover Timeline Scrubber */}
              <div
                ref={scrubTrackRef}
                onPointerDown={handleScrubPointerDown}
                onPointerMove={handleScrubPointerMove}
                onPointerUp={handleScrubPointerUp}
                onPointerCancel={() => setIsScrubbing(false)}
                onPointerLeave={() => {
                  if (!isScrubbing) setHoverSec(null);
                }}
                className="group relative h-5 flex items-center cursor-pointer touch-none"
                role="slider"
                aria-label="Seek timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(effectiveDuration)}
                aria-valuenow={Math.round(displaySec)}
              >
                {/* Floating timestamp + chapter hover tooltip */}
                {hoverSec !== null && effectiveDuration > 0 && (
                  <div
                    className="pointer-events-none absolute -top-9 -translate-x-1/2 px-2 py-1 rounded-md bg-black/88 ring-1 ring-white/15 text-[11px] text-white whitespace-nowrap shadow-lg flex items-center gap-1.5"
                    style={{ left: `${Math.max(8, Math.min(92, hoverPct))}%` }}
                  >
                    <span className="font-mono-num font-semibold">{formatDuration(hoverSec) || '0:00'}</span>
                    {hoverChapter && (
                      <>
                        <span className="text-white/40">·</span>
                        <span className="max-w-[140px] truncate text-white/80 font-sans">{hoverChapter.label}</span>
                      </>
                    )}
                    {hoverSponsorLabel && (
                      <>
                        <span className="text-white/40">·</span>
                        <span className="text-[#00D400] font-sans">{hoverSponsorLabel}</span>
                      </>
                    )}
                  </div>
                )}

                {/* Track Rail */}
                <div className="relative w-full h-1 group-hover:h-[6px] transition-[height] duration-150 rounded-full bg-white/20 overflow-hidden">
                  {/* Buffered progress */}
                  {bufferedPct > 0 && (
                    <div
                      className="absolute inset-y-0 left-0 bg-white/30"
                      style={{ width: `${bufferedPct}%` }}
                    />
                  )}
                  {/* SponsorBlock segment markers */}
                  {effectiveDuration > 1 &&
                    sponsorSegments.map((seg) => {
                      const cat = SPONSOR_CATEGORIES.find((c) => c.apiKey === seg.categoryKey);
                      const left = Math.min(100, (seg.startSeconds / effectiveDuration) * 100);
                      const width = Math.max(0.8, ((seg.endSeconds - seg.startSeconds) / effectiveDuration) * 100);
                      return (
                        <div
                          key={seg.uuid}
                          className="absolute inset-y-0 opacity-90"
                          style={{
                            left: `${left}%`,
                            width: `${width}%`,
                            backgroundColor: cat?.color || '#00D400'
                          }}
                        />
                      );
                    })}
                  {/* Played progress */}
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#ff2450] to-[#ff0033]"
                    style={{ width: `${progressPct}%` }}
                  />
                  {/* Chapter divider ticks */}
                  {effectiveDuration > 1 &&
                    chapters.map((ch) => {
                      if (ch.seconds <= 1 || ch.seconds >= effectiveDuration - 1) return null;
                      return (
                        <div
                          key={`tick_${ch.seconds}`}
                          className="absolute inset-y-0 w-[2px] bg-black/75"
                          style={{ left: `${(ch.seconds / effectiveDuration) * 100}%` }}
                        />
                      );
                    })}
                </div>

                {/* Scrub Handle Knob */}
                <div
                  className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_0_3px_rgba(255,0,51,0.38)] transition-transform duration-150 ${
                    isScrubbing ? 'scale-125' : 'scale-0 group-hover:scale-100'
                  }`}
                  style={{ left: `${progressPct}%` }}
                />
              </div>

              {/* Controls Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5 text-white">
                {/* Left Transport Cluster */}
                <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                  {onPlayPrevious && (
                    <button
                      type="button"
                      onClick={onPlayPrevious}
                      title="Previous"
                      aria-label="Previous"
                      className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/14 transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={triggerPlayToggleWithBurst}
                    title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/14 transition-colors shrink-0"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5 fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerSeekRipple('left', 10)}
                    title="Rewind 10s (J)"
                    aria-label="Rewind 10 seconds"
                    className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/14 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerSeekRipple('right', 10)}
                    title="Forward 10s (L)"
                    aria-label="Forward 10 seconds"
                    className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/14 transition-colors"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  {nextVideo && (
                    <button
                      type="button"
                      onClick={onPlayNext}
                      title="Next video"
                      aria-label="Next video"
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/14 transition-colors shrink-0"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  )}

                  {/* Volume Control with Smooth Expanding Slider */}
                  <div
                    className="group/vol flex items-center gap-1"
                    onMouseEnter={() => setVolumeHovered(true)}
                    onMouseLeave={() => setVolumeHovered(false)}
                    onFocus={() => setVolumeHovered(true)}
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setVolumeHovered(false);
                      }
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMute();
                        flashOsd(!isMuted ? 'Muted' : `Volume ${Math.round(volume * 100)}%`);
                      }}
                      title="Mute (M)"
                      aria-label="Mute or unmute"
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/14 transition-colors shrink-0"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-white/80" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <div
                      className={`hidden sm:flex items-center overflow-hidden transition-all duration-200 ${
                        volumeHovered ? 'w-20 opacity-100 pr-1' : 'w-0 opacity-0 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100'
                      }`}
                    >
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          onSetVolume(v);
                          flashOsd(`Volume ${Math.round(v * 100)}%`);
                        }}
                        aria-label="Volume"
                        className="w-full h-1 accent-white cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Crisp Tabular Timecode (Click to toggle remaining time!) */}
                  <button
                    type="button"
                    onClick={() => setShowRemaining((r) => !r)}
                    title="Click to toggle remaining time"
                    className="px-1.5 py-1 rounded-md hover:bg-white/10 text-[11px] font-mono-num text-white/90 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    {showRemaining
                      ? `-${formatDuration(remainingSec) || '0:00'}`
                      : formatDuration(displaySec) || '0:00'}
                    <span className="text-white/45 mx-1">/</span>
                    <span className="text-white/65">{formatDuration(effectiveDuration) || '0:00'}</span>
                  </button>

                  {/* Current Chapter label on wide viewports */}
                  {currentChapter && (
                    <span className="hidden xl:inline text-[11px] text-white/60 truncate max-w-[190px] pl-1 border-l border-white/15 ml-1">
                      {currentChapter.label}
                    </span>
                  )}
                </div>

                {/* Right Studio Utility Cluster */}
                <div className="flex items-center gap-0.5 shrink-0 relative">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleLoop();
                      flashOsd(!isLooping ? 'Loop On' : 'Loop Off');
                    }}
                    title={isLooping ? 'Loop enabled' : 'Loop video'}
                    aria-label="Toggle loop"
                    className={`hidden md:flex w-8 h-8 rounded-lg items-center justify-center transition-colors ${
                      isLooping ? 'bg-white/20 text-white' : 'hover:bg-white/14 text-white/75'
                    }`}
                  >
                    <Repeat className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      toggleScreenLock(true);
                    }}
                    title="Lock screen"
                    aria-label="Lock screen"
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/14 text-white/85 transition-colors shrink-0"
                  >
                    <Lock className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleAudioOnly(!isAudioOnly);
                      flashOsd(!isAudioOnly ? 'Studio Audio Mode' : 'Video Mode');
                    }}
                    title="Toggle Audio-Only Mode"
                    aria-label="Toggle audio-only mode"
                    className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition-colors shrink-0 ${
                      isAudioOnly ? 'bg-[var(--lt-primary)] text-white' : 'hover:bg-white/14 text-white/80'
                    }`}
                  >
                    <Headphones className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleAmbientGlow();
                      flashOsd(!ambientGlow ? 'Ambient Glow On' : 'Ambient Glow Off');
                    }}
                    title="Toggle Ambient Cinema Glow"
                    aria-label="Toggle ambient glow"
                    className={`hidden lg:flex w-8 h-8 rounded-lg items-center justify-center transition-colors ${
                      ambientGlow ? 'bg-white/18 text-white' : 'hover:bg-white/14 text-white/65'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>

                  {/* Pro Settings Popover Trigger */}
                  <div ref={settingsRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen((o) => !o);
                        setSettingsPane('root');
                      }}
                      title="Player settings"
                      aria-label="Player settings"
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                        settingsOpen ? 'bg-white/20 text-white' : 'hover:bg-white/14 text-white/85'
                      }`}
                    >
                      <Settings
                        className={`w-4 h-4 transition-transform duration-200 ${
                          settingsOpen ? 'rotate-45' : ''
                        }`}
                      />
                    </button>

                    {settingsOpen && (
                      <div className="absolute bottom-11 right-0 z-40 w-[min(16rem,calc(100vw-2rem))] max-h-[min(13.5rem,56vh)] sm:max-h-[18rem] overflow-y-auto lt-scrollbar rounded-2xl bg-[#111216]/96 backdrop-blur-2xl ring-1 ring-white/15 shadow-2xl p-1.5 text-xs text-white">
                        {settingsPane === 'root' && (
                          <div className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() => setSettingsPane('quality')}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Quality</span>
                              <span className="flex items-center gap-1 text-white/60 font-mono-num">
                                {qualityBadge}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSettingsPane('speed')}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Playback speed</span>
                              <span className="flex items-center gap-1 text-white/60 font-mono-num">
                                {playbackSpeed === 1 ? 'Normal' : `${playbackSpeed}x`}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onToggleAspectFit();
                                flashOsd(aspectFit === 'contain' ? 'Fill Frame' : 'Fit Frame');
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Frame scaling</span>
                              <span className="text-white/60">{aspectFit === 'cover' ? 'Fill' : 'Fit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onToggleStats();
                                setSettingsOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Playback info</span>
                              <span className="text-white/60">{showStats ? 'On' : 'Off'}</span>
                            </button>
                            <div className="my-1 border-t border-white/10" />
                            <button
                              type="button"
                              onClick={() => {
                                onCycleEngine();
                                setSettingsOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Switch engine</span>
                              <span className="text-white/60 truncate max-w-[100px]">
                                {engineMode === 'HTML5_NATIVE' ? 'Direct HD' : 'Embed'}
                              </span>
                            </button>
                            {isEmbedEngine && (
                              <button
                                type="button"
                                onClick={() => {
                                  onToggleInteractiveEmbed();
                                  setSettingsOpen(false);
                                }}
                                className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                              >
                                <span className="text-white/85">Native embed controls</span>
                                <span className="text-white/60">{interactiveEmbed ? 'On' : 'Off'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onToggleAudioOnly(!isAudioOnly);
                                flashOsd(!isAudioOnly ? 'Studio Audio Mode' : 'Video Mode');
                                setSettingsOpen(false);
                              }}
                              className="w-full sm:hidden px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85">Audio-only mode</span>
                              <span className="text-white/60">{isAudioOnly ? 'On' : 'Off'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                toggleScreenLock(true);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between"
                            >
                              <span className="text-white/85 flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5" />
                                Lock screen
                              </span>
                              <span className="text-white/60">Off</span>
                            </button>
                          </div>
                        )}

                        {settingsPane === 'speed' && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setSettingsPane('root')}
                              className="w-full px-2.5 py-2 mb-1 rounded-xl hover:bg-white/10 flex items-center gap-1.5 font-semibold text-white/90 border-b border-white/10"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              Playback speed
                            </button>
                            <div className="space-y-0.5 max-h-56 overflow-y-auto lt-scrollbar">
                              {PRO_SPEEDS.map((sp) => (
                                <button
                                  key={sp}
                                  type="button"
                                  onClick={() => {
                                    onSetSpeed(sp);
                                    flashOsd(`${sp}x speed`);
                                    setSettingsOpen(false);
                                    setSettingsPane('root');
                                  }}
                                  className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between font-mono-num"
                                >
                                  <span>{sp === 1 ? 'Normal (1x)' : `${sp}x`}</span>
                                  {playbackSpeed === sp && <Check className="w-3.5 h-3.5 text-[var(--lt-primary)]" />}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {settingsPane === 'quality' && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setSettingsPane('root')}
                              className="w-full px-2.5 py-2 mb-1 rounded-xl hover:bg-white/10 flex items-center gap-1.5 font-semibold text-white/90 border-b border-white/10"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              Quality
                            </button>
                            <div className="space-y-0.5 max-h-60 overflow-y-auto lt-scrollbar">
                              {sortedStreams.map((s) => {
                                const isActive =
                                  engineMode === 'HTML5_NATIVE' &&
                                  !isAudioOnly &&
                                  selectedVideoStream?.url === s.url;
                                return (
                                  <button
                                    key={`${s.height}_${s.codec}_${s.isVideoOnly ? 'vo' : 'mx'}_${s.bitrate}`}
                                    type="button"
                                    onClick={() => {
                                      onSelectStream(s);
                                      flashOsd(`${s.qualityLabel} ${shortCodecLabel(s.codec, s.mimeType)}`);
                                      setSettingsOpen(false);
                                      setSettingsPane('root');
                                    }}
                                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between gap-2"
                                  >
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-mono-num font-semibold">{s.qualityLabel}</span>
                                      <span className="text-[10px] text-white/50 truncate">
                                        {shortCodecLabel(s.codec, s.mimeType)}
                                        {s.isVideoOnly ? ' · HD' : ' · Mux'}
                                      </span>
                                    </span>
                                    {isActive && <Check className="w-3.5 h-3.5 text-[var(--lt-primary)] shrink-0" />}
                                  </button>
                                );
                              })}
                              {sortedStreams.length === 0 && (
                                <div className="px-3 py-2 text-white/55 text-[11px]">
                                  Adaptive HD streams unavailable for this video.
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {pipSupported ? (
                    <button
                      type="button"
                      onClick={handleNativePiP}
                      title="Picture in Picture"
                      aria-label="Picture in Picture"
                      className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/14 text-white/85 transition-colors"
                    >
                      <PictureInPicture2 className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onTogglePopup}
                      title="Floating popup player"
                      aria-label="Floating popup player"
                      className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center hover:bg-white/14 text-white/85 transition-colors"
                    >
                      <PictureInPicture2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onToggleTheater}
                    title="Theater mode (T)"
                    aria-label="Theater mode"
                    className={`hidden lg:flex w-8 h-8 rounded-lg items-center justify-center transition-colors ${
                      isTheater ? 'bg-white/18 text-white' : 'hover:bg-white/14 text-white/80'
                    }`}
                  >
                    <RectangleHorizontal className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleFullscreen}
                    title="Fullscreen (F)"
                    aria-label="Fullscreen"
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/14 text-white/90 transition-colors shrink-0"
                  >
                    {isFullscreen ? (
                      <Minimize className="w-4 h-4" />
                    ) : (
                      <Maximize className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Escape controls when user explicitly switched to native embed controls */}
        {isEmbedEngine && interactiveEmbed && !isCompactPopup && !isScreenLocked && (
          <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/20 text-[11px] font-medium text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>YouTube</span>
            </a>
            <button
              type="button"
              onClick={onToggleInteractiveEmbed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md ring-1 ring-white/20 text-[11px] font-medium text-white"
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Cinema Controls
            </button>
          </div>
        )}

        {/* === CUSTOM RIGHT-CLICK PRO CONTEXT MENU === */}
        {contextMenu && (
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className="absolute z-40 w-56 rounded-2xl bg-[#111216]/96 backdrop-blur-2xl ring-1 ring-white/15 shadow-2xl p-1.5 text-xs text-white"
          >
            <button
              type="button"
              onClick={() => {
                triggerPlayToggleWithBurst();
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-left"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleLoop();
                flashOsd(!isLooping ? 'Loop On' : 'Loop Off');
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left"
            >
              <span className="flex items-center gap-2.5">
                <Repeat className="w-3.5 h-3.5" />
                Loop video
              </span>
              {isLooping && <Check className="w-3.5 h-3.5 text-[var(--lt-primary)]" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleAspectFit();
                flashOsd(aspectFit === 'contain' ? 'Fill Frame' : 'Fit Frame');
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-left"
            >
              {aspectFit === 'contain' ? <Expand className="w-3.5 h-3.5" /> : <Shrink className="w-3.5 h-3.5" />}
              {aspectFit === 'contain' ? 'Fill frame (crop bars)' : 'Fit frame (original)'}
            </button>
            <button
              type="button"
              onClick={() => {
                onShareTimestamp(Math.floor(currentSec));
                flashOsd('Link copied');
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2.5 text-left"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy link at {formatDuration(currentSec) || '0:00'}
            </button>
            <div className="my-1 border-t border-white/10" />
            <button
              type="button"
              onClick={() => {
                onToggleStats();
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left"
            >
              <span className="flex items-center gap-2.5">
                <Activity className="w-3.5 h-3.5" />
                Playback info
              </span>
              {showStats && <Check className="w-3.5 h-3.5 text-[var(--lt-primary)]" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
