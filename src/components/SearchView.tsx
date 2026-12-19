import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  History,
  Link2,
  Loader2,
  Search,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import {
  SEARCH_SORT_FILTERS,
  SEARCH_TYPE_FILTERS,
  SearchHistoryEntity,
  SearchResultItem,
  SearchSortFilter,
  SearchTypeFilter,
  SubscriptionEntity,
  VideoItem
} from '../types/models';
import {
  ChannelResultCard,
  PlaylistResultCard,
  VideoCard,
  VideoCardSkeleton
} from './VideoCard';

const QUICK_DISCOVER_TOPICS = [
  'Music videos',
  'Live news',
  'Tech reviews',
  'Coding tutorials',
  'Gaming highlights',
  'Podcasts',
  'Documentaries',
  'Science explained'
];

interface SearchViewProps {
  query: string;
  suggestions: string[];
  recentSearches: SearchHistoryEntity[];
  results: SearchResultItem[];
  typeFilter: SearchTypeFilter;
  sortFilter: SearchSortFilter;
  isSearching: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  isLoadingSuggestions: boolean;
  hasSearched: boolean;
  isEditingQuery: boolean;
  errorMessage: string | null;
  subscriptions: SubscriptionEntity[];
  onQueryChange: (q: string) => void;
  onSubmitQuery: (q: string) => void;
  onLoadMore: () => void;
  onTypeFilterChange: (t: SearchTypeFilter) => void;
  onSortFilterChange: (s: SearchSortFilter) => void;
  onDeleteRecent: (q: string) => void;
  onClearRecent: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onPlayAudio: (video: VideoItem) => void;
  onOpenChannel: (id: string, name: string, avatar: string) => void;
  onToggleSubscribeChannel: (id: string, name: string, avatar: string, isSub: boolean) => void;
  onWatchLater: (video: VideoItem) => void;
  onShare: (video: VideoItem) => void;
}

function highlightPrefix(text: string, prefix: string): React.ReactNode {
  const p = prefix.trim();
  if (!p) return text;
  const idx = text.toLowerCase().indexOf(p.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {idx > 0 && <strong className="font-bold">{text.slice(0, idx)}</strong>}
      <span className="font-normal">{text.slice(idx, idx + p.length)}</span>
      {idx + p.length < text.length && (
        <strong className="font-bold">{text.slice(idx + p.length)}</strong>
      )}
    </>
  );
}

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  suggestions,
  recentSearches,
  results,
  typeFilter,
  sortFilter,
  isSearching,
  isLoadingMore,
  hasMore,
  isLoadingSuggestions,
  hasSearched,
  isEditingQuery,
  errorMessage,
  subscriptions,
  onQueryChange,
  onSubmitQuery,
  onLoadMore,
  onTypeFilterChange,
  onSortFilterChange,
  onDeleteRecent,
  onClearRecent,
  onPlayVideo,
  onPlayAudio,
  onOpenChannel,
  onToggleSubscribeChannel,
  onWatchLater,
  onShare
}) => {
  const [sortOpen, setSortOpen] = useState(false);
  const showSuggestions = isEditingQuery || (!hasSearched && results.length === 0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !hasMore || isSearching || isLoadingMore || showSuggestions) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, isSearching, isLoadingMore, showSuggestions, onLoadMore, results.length]);

  const trimmed = query.trim();
  const matchingRecents = useMemo(() => {
    if (!trimmed) return recentSearches.slice(0, 10);
    return recentSearches
      .filter((r) => r.query.toLowerCase().includes(trimmed.toLowerCase()))
      .slice(0, 4);
  }, [trimmed, recentSearches]);

  const liveSuggestions = useMemo(() => {
    const recSet = new Set(matchingRecents.map((r) => r.query.toLowerCase()));
    return suggestions.filter((s) => !recSet.has(s.toLowerCase()));
  }, [suggestions, matchingRecents]);

  const dedupedResults = useMemo(() => {
    const seen = new Set<string>();
    return results.filter((item) => {
      const k =
        item.kind === 'video'
          ? `v:${item.video.id}`
          : item.kind === 'channel'
          ? `c:${item.id}`
          : `p:${item.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [results]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 pb-28">
      {/* Inline suggestion progress */}
      {isLoadingSuggestions && showSuggestions && trimmed && (
        <div className="h-[2px] w-full bg-[var(--lt-surface-high)] overflow-hidden mb-2 rounded">
          <div className="h-full w-1/3 bg-[var(--lt-primary)] animate-pulse" />
        </div>
      )}

      {showSuggestions ? (
        <div className="max-w-2xl mx-auto">
          {(/^https?:\/\//i.test(trimmed) ||
            /^(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com)\//i.test(trimmed) ||
            /^@[A-Za-z0-9._-]{2,}$/.test(trimmed)) && (
            <button
              type="button"
              onClick={() => onSubmitQuery(trimmed)}
              className="w-full mb-2 flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-left text-sm text-[var(--lt-tertiary)] font-medium transition-colors"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Open “{trimmed}” directly in LiveTube</span>
            </button>
          )}
          <div className="divide-y divide-[var(--lt-outline-var)]/40">
            {matchingRecents.map((entry) => (
              <div
                key={`rec_${entry.query}`}
                className="flex items-center gap-3 px-2 py-2.5 hover:bg-[var(--lt-surface-high)] rounded-xl transition-colors cursor-pointer"
                onClick={() => onSubmitQuery(entry.query)}
              >
                <History className="w-5 h-5 text-[var(--lt-on-surface-var)] shrink-0 ml-1" />
                <span className="flex-1 text-[15px] text-[var(--lt-on-bg)] truncate">
                  {highlightPrefix(entry.query, trimmed)}
                </span>
                {!trimmed && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRecent(entry.query);
                    }}
                    aria-label={`Remove ${entry.query}`}
                    className="p-1.5 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQueryChange(entry.query);
                  }}
                  aria-label={`Insert ${entry.query}`}
                  className="p-1.5 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                >
                  <ArrowUpLeft className="w-4 h-4" />
                </button>
              </div>
            ))}

            {liveSuggestions.map((sug) => (
              <div
                key={`sug_${sug}`}
                className="flex items-center gap-3 px-2 py-2.5 hover:bg-[var(--lt-surface-high)] rounded-xl transition-colors cursor-pointer"
                onClick={() => onSubmitQuery(sug)}
              >
                <Search className="w-5 h-5 text-[var(--lt-on-bg)] shrink-0 ml-1" />
                <span className="flex-1 text-[15px] text-[var(--lt-on-bg)] truncate">
                  {highlightPrefix(sug, trimmed)}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQueryChange(sug);
                  }}
                  aria-label={`Insert ${sug}`}
                  className="p-1.5 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                >
                  <ArrowUpLeft className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {!trimmed && recentSearches.length > 0 && (
            <div className="flex justify-end mt-2">
              <button
                type="button"
                onClick={onClearRecent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear search history</span>
              </button>
            </div>
          )}

          {!trimmed && (
            <div className="mt-6 pt-5 border-t border-[var(--lt-outline-var)]">
              <h2 className="text-sm font-semibold text-[var(--lt-on-surface-var)] mb-3">
                Explore topics
              </h2>
              <div className="flex flex-wrap gap-2">
                {QUICK_DISCOVER_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onSubmitQuery(topic)}
                    className="px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm font-medium text-[var(--lt-on-bg)] transition-colors"
                  >
                    {topic}
                  </button>
                ))}
              </div>
              <p className="mt-5 text-xs text-[var(--lt-on-surface-var)]">
                Tip: Paste any YouTube video URL, channel URL, or @handle into the search bar to open it directly.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div>
          {/* Filter Chips & Sort */}
          <div className="flex items-center justify-between gap-3 flex-wrap pb-4 mb-5 border-b border-[var(--lt-outline-var)]">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {SEARCH_TYPE_FILTERS.map((f) => {
                const active = typeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onTypeFilterChange(f.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                        : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setSortOpen((p) => !p)}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[13.5px] font-medium text-[var(--lt-on-bg)]"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>
                  Sort: {SEARCH_SORT_FILTERS.find((s) => s.id === sortFilter)?.label}
                </span>
              </button>
              {sortOpen && (
                <div className="absolute right-0 top-10 z-30 w-44 rounded-xl bg-[var(--lt-surface-highest)] border border-[var(--lt-outline-var)] shadow-xl py-1.5">
                  {SEARCH_SORT_FILTERS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSortOpen(false);
                        onSortFilterChange(s.id);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-sm hover:bg-white/10 transition-colors ${
                        sortFilter === s.id
                          ? 'font-semibold text-[var(--lt-primary)]'
                          : 'text-[var(--lt-on-bg)]'
                      }`}
                    >
                      {sortFilter === s.id ? `✓ ${s.label}` : s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {errorMessage && (
            <div className="mb-5 flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[var(--lt-error-container)] text-[var(--lt-on-error-container)] text-sm">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => onSubmitQuery(query)}
                className="px-3 py-1 rounded-lg bg-black/20 font-semibold whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {isSearching ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-7">
              {Array.from({ length: 9 }).map((_, i) => (
                <VideoCardSkeleton key={i} />
              ))}
            </div>
          ) : dedupedResults.length === 0 ? (
            <div className="py-20 text-center">
              <Search className="w-11 h-11 mx-auto text-[var(--lt-on-surface-var)] mb-3" />
              <h2 className="text-lg font-semibold text-[var(--lt-on-bg)]">
                No results found for "{query}"
              </h2>
              <p className="text-sm text-[var(--lt-on-surface-var)] mt-1">
                Try different keywords or paste a direct YouTube link.
              </p>
              <button
                type="button"
                onClick={() => onSubmitQuery(query)}
                className="mt-4 px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90"
              >
                Retry Search
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Channels and Playlists first */}
              {dedupedResults.some((r) => r.kind !== 'video') && (
                <div className="space-y-3">
                  {dedupedResults.map((item) => {
                    if (item.kind === 'channel') {
                      const isSub = subscriptions.some((s) => s.channelId === item.id);
                      return (
                        <ChannelResultCard
                          key={`c_${item.id}`}
                          channel={item}
                          isSubscribed={isSub}
                          onOpenChannel={() => onOpenChannel(item.id, item.name, item.avatarUrl)}
                          onToggleSubscribe={() =>
                            onToggleSubscribeChannel(item.id, item.name, item.avatarUrl, isSub)
                          }
                        />
                      );
                    }
                    if (item.kind === 'playlist') {
                      return (
                        <PlaylistResultCard
                          key={`p_${item.id}`}
                          playlist={item}
                          onClick={() => onSubmitQuery(item.title)}
                        />
                      );
                    }
                    return null;
                  })}
                </div>
              )}

              {/* Video grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-8">
                {dedupedResults.map((item) => {
                  if (item.kind !== 'video') return null;
                  return (
                    <VideoCard
                      key={`v_${item.video.id}`}
                      video={item.video}
                      onPlay={onPlayVideo}
                      onPlayAudio={onPlayAudio}
                      onOpenChannel={onOpenChannel}
                      onWatchLater={onWatchLater}
                      onShare={onShare}
                    />
                  );
                })}
                {isLoadingMore &&
                  Array.from({ length: 3 }).map((_, i) => (
                    <VideoCardSkeleton key={`smore_${i}`} />
                  ))}
              </div>

              <div ref={sentinelRef} className="mt-6 flex flex-col items-center justify-center min-h-[44px]">
                {isLoadingMore ? (
                  <div className="inline-flex items-center gap-2 text-xs text-[var(--lt-on-surface-var)]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading more results…</span>
                  </div>
                ) : hasMore ? (
                  <button
                    type="button"
                    onClick={onLoadMore}
                    className="px-5 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
                  >
                    Load more results
                  </button>
                ) : (
                  <span className="text-xs text-[var(--lt-on-surface-var)]">
                    No more results.
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
