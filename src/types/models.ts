export interface VideoItem {
  id: string;
  title: string;
  channelName: string;
  channelId: string;
  channelAvatarUrl?: string;
  thumbnailUrl: string;
  durationSeconds: number;
  viewsCount: number;
  publishedText: string;
  publishedTimestampMs?: number;
  description?: string;
  isShort?: boolean;
  isLive?: boolean;
}

export type ChannelTab = 'home' | 'videos' | 'shorts' | 'live' | 'playlists' | 'about';

export interface ChannelPlaylistSummary {
  id: string;
  title: string;
  thumbnailUrl: string;
  videoCount: number;
  videoCountText?: string;
  updatedText?: string;
}

export interface PlaylistDetail {
  id: string;
  title: string;
  description: string;
  channelName: string;
  channelId: string;
  thumbnailUrl: string;
  videoCount: number;
  viewsText?: string;
  videos: VideoItem[];
}

export interface ChannelInfo {
  id: string;
  name: string;
  handle?: string;
  avatarUrl: string;
  bannerUrl: string;
  description: string;
  subscriberCount: number;
  subscriberCountText?: string;
  videoCountText?: string;
  verified?: boolean;
  videos: VideoItem[];
  shorts?: VideoItem[];
  liveVideos?: VideoItem[];
  playlists?: ChannelPlaylistSummary[];
  externalLinks?: Array<{ title: string; url: string }>;
}

export interface VideoStreamOption {
  url: string;
  qualityLabel: string;
  height: number;
  mimeType: string;
  codec: string;
  fps: number;
  bitrate: number;
  isVideoOnly: boolean;
  contentLength: number;
  clientType?: string;
}

export interface AudioStreamOption {
  url: string;
  qualityLabel: string;
  bitrate: number;
  mimeType: string;
  codec: string;
  contentLength: number;
  clientType?: string;
}

export interface StreamDetails {
  videoId: string;
  title: string;
  description: string;
  channelName: string;
  channelId: string;
  channelAvatarUrl: string;
  subscriberCount: number;
  viewsCount: number;
  likesCount: number;
  durationSeconds: number;
  uploadDate: string;
  thumbnailUrl: string;
  hlsUrl?: string | null;
  dashUrl?: string | null;
  videoStreams: VideoStreamOption[];
  audioStreams: AudioStreamOption[];
  relatedVideos: VideoItem[];
  sourceInstance: string;
  requiresSignIn: boolean;
  playabilityReason?: 'AGE_RESTRICTED' | 'BOT_CHECK' | 'LOGIN_REQUIRED' | 'UNAVAILABLE' | null;
  playabilityMessage?: string | null;
}

export type HomeCategory =
  | 'ALL'
  | 'LIVE'
  | 'MUSIC'
  | 'GAMING'
  | 'TECH'
  | 'NEWS'
  | 'PODCASTS'
  | 'TRENDING';

export const HOME_CATEGORIES: Array<{ id: HomeCategory; label: string; searchQuery: string }> = [
  { id: 'ALL', label: 'All', searchQuery: 'popular videos today' },
  { id: 'LIVE', label: 'Live', searchQuery: 'live stream now news music' },
  { id: 'MUSIC', label: 'Music', searchQuery: 'official music video 2026' },
  { id: 'GAMING', label: 'Gaming', searchQuery: 'gaming highlights walkthrough' },
  { id: 'TECH', label: 'Tech', searchQuery: 'tech review smartphone coding' },
  { id: 'NEWS', label: 'News', searchQuery: 'world news live update' },
  { id: 'PODCASTS', label: 'Podcasts', searchQuery: 'tech science podcast full episode' },
  { id: 'TRENDING', label: 'Trending', searchQuery: 'trending videos today' }
];

export type SearchTypeFilter = 'ALL' | 'VIDEOS' | 'CHANNELS' | 'PLAYLISTS';
export type SearchSortFilter = 'RELEVANCE' | 'UPLOAD_DATE' | 'VIEW_COUNT' | 'RATING';

export const SEARCH_TYPE_FILTERS: Array<{ id: SearchTypeFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'VIDEOS', label: 'Videos' },
  { id: 'CHANNELS', label: 'Channels' },
  { id: 'PLAYLISTS', label: 'Playlists' }
];

export const SEARCH_SORT_FILTERS: Array<{ id: SearchSortFilter; label: string }> = [
  { id: 'RELEVANCE', label: 'Relevance' },
  { id: 'UPLOAD_DATE', label: 'Upload Date' },
  { id: 'VIEW_COUNT', label: 'Views' },
  { id: 'RATING', label: 'Rating' }
];

export type SearchResultItem =
  | { kind: 'video'; video: VideoItem }
  | {
      kind: 'channel';
      id: string;
      name: string;
      avatarUrl: string;
      subscriberText: string;
      description: string;
    }
  | {
      kind: 'playlist';
      id: string;
      title: string;
      uploaderName: string;
      thumbnailUrl: string;
      videoCount: number;
    };

export type SponsorCategoryKey = 'sponsor' | 'selfpromo' | 'interaction' | 'intro' | 'outro';

export const SPONSOR_CATEGORIES: Array<{
  apiKey: SponsorCategoryKey;
  displayName: string;
  shortLabel: string;
  color: string;
}> = [
  { apiKey: 'sponsor', displayName: 'Sponsor', shortLabel: 'Sponsor', color: '#00D400' },
  { apiKey: 'selfpromo', displayName: 'Self-Promotion', shortLabel: 'Self-Promo', color: '#FFD600' },
  { apiKey: 'interaction', displayName: 'Subscribe / Like Reminder', shortLabel: 'Interaction', color: '#CC00FF' },
  { apiKey: 'intro', displayName: 'Intro / Intermission', shortLabel: 'Intro', color: '#00E5FF' },
  { apiKey: 'outro', displayName: 'Outro / Credits', shortLabel: 'Outro', color: '#3B82F6' }
];

export interface SponsorSegment {
  uuid: string;
  categoryKey: string;
  startSeconds: number;
  endSeconds: number;
}

export type PreferredFormat = 'MP4_H264' | 'WEBM_VP9' | 'AUTO';
export const PREFERRED_FORMATS: Array<{ id: PreferredFormat; label: string; hint: string }> = [
  { id: 'MP4_H264', label: 'MPEG-4 / H.264', hint: 'Best hardware compatibility across devices' },
  { id: 'WEBM_VP9', label: 'WebM / VP9', hint: 'Smaller size, higher efficiency' },
  { id: 'AUTO', label: 'Auto', hint: 'Pick highest available stream' }
];

export type PreferredResolution = 'RES_360P' | 'RES_480P' | 'RES_720P' | 'RES_1080P';
export const PREFERRED_RESOLUTIONS: Array<{ id: PreferredResolution; label: string; maxHeight: number }> = [
  { id: 'RES_360P', label: '360p', maxHeight: 360 },
  { id: 'RES_480P', label: '480p', maxHeight: 480 },
  { id: 'RES_720P', label: '720p', maxHeight: 720 },
  { id: 'RES_1080P', label: '1080p', maxHeight: 1080 }
];

export type ThemeMode = 'DARK' | 'LIGHT' | 'SYSTEM';

export type PlayerEngineMode =
  | 'HTML5_NATIVE'
  | 'YOUTUBE_EMBED_FALLBACK'
  | 'YOUTUBE_WEB_FALLBACK';

export const DEFAULT_PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
  'https://pipedapi.in.projectsegfau.lt'
];

export interface SubscriptionEntity {
  channelId: string;
  name: string;
  avatarUrl: string;
  subscriberCountText: string;
  subscribedAt: number;
}

export interface PlaylistEntity {
  id: number;
  name: string;
  isDefaultWatchLater: boolean;
  createdAt: number;
}

export interface PlaylistItemEntity {
  playlistId: number;
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  thumbnailUrl: string;
  durationSeconds: number;
  addedAt: number;
}

export interface WatchHistoryEntity {
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  thumbnailUrl: string;
  durationSeconds: number;
  positionMs: number;
  watchedAt: number;
}

export type DownloadStatus = 'QUEUED' | 'DOWNLOADING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface DownloadEntity {
  id: string;
  videoId: string;
  title: string;
  channelName: string;
  channelId?: string;
  thumbnailUrl: string;
  durationSeconds?: number;
  formatLabel: string;
  isAudioOnly: boolean;
  streamUrl: string;
  mimeType: string;
  totalBytes: number;
  downloadedBytes: number;
  status: DownloadStatus;
  storedOffline?: boolean;
  engine?: 'stream' | 'yt-dlp';
  ytdlpQuality?: string;
  fileName?: string;
  errorMessage?: string | null;
  createdAt: number;
}

export interface SearchHistoryEntity {
  query: string;
  searchedAt: number;
}

export interface UserSettings {
  defaultResolution: PreferredResolution;
  preferredFormat: PreferredFormat;
  sponsorBlockEnabled: boolean;
  sponsorBlockCategories: string[];
  backgroundPlayEnabled: boolean;
  preferIpv4: boolean;
  apiInstanceUrl: string;
  localBridgeUrl?: string;
  themeMode: ThemeMode;
  autoPlayNext: boolean;
}

export interface YouTubeAccountProfile {
  isSignedIn: boolean;
  displayName: string;
  emailOrHandle: string;
  avatarUrl: string;
  lastVerifiedAtMs: number;
}

export interface ImportSummary {
  subscriptionsImported: number;
  playlistsImported: number;
  historyImported: number;
  sourceFormat: string;
}

export type RouteTab = 'home' | 'subscriptions' | 'search' | 'library' | 'settings' | 'channel' | 'auth';

export interface ChannelRouteParams {
  channelId: string;
  channelName: string;
  channelAvatarUrl: string;
}

export interface DirectInputResolution {
  type: 'video' | 'channel' | 'none';
  video?: VideoItem;
  channel?: ChannelInfo;
}

export interface SkippedSegmentNotice {
  segment: SponsorSegment;
  returnPositionMs: number;
}

export interface VideoComment {
  id: string;
  authorName: string;
  authorChannelId: string;
  authorAvatarUrl: string;
  isVerified: boolean;
  isCreator: boolean;
  isPinned: boolean;
  isHearted: boolean;
  heartTooltip?: string;
  text: string;
  publishedText: string;
  likeCountText: string;
  replyCountText: string;
  replyContinuation: string | null;
}

export interface CommentsResponse {
  comments: VideoComment[];
  commentCountText: string;
  nextContinuation: string | null;
  disabled: boolean;
  sortTokens?: {
    top?: string | null;
    newest?: string | null;
  };
}

