import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  Heart,
  Loader2,
  MessageSquare,
  Pin,
  RefreshCw,
  SlidersHorizontal,
  ThumbsUp
} from 'lucide-react';
import { VideoComment } from '../types/models';
import { apiFetchComments, apiFetchCommentsContinuation } from '../services/storage';
import { ChannelAvatar } from './VideoCard';

interface CommentsSectionProps {
  videoId: string;
  onSeek: (seconds: number) => void;
  onOpenChannel: (channelId: string, name: string, avatarUrl: string) => void;
}

const TIMESTAMP_RE = /\b(\d{1,2}:)?([0-5]?\d):([0-5]\d)\b/g;

function parseTimestampToSeconds(ts: string): number {
  const parts = ts.split(':').map((p) => parseInt(p, 10) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60 + parts[1];
}

function renderCommentText(text: string, onSeek: (seconds: number) => void): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  TIMESTAMP_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TIMESTAMP_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const label = match[0];
    const sec = parseTimestampToSeconds(label);
    nodes.push(
      <button
        key={`ts_${match.index}`}
        type="button"
        onClick={() => onSeek(sec)}
        className="font-mono-num text-[var(--lt-tertiary)] hover:underline font-medium"
      >
        {label}
      </button>
    );
    lastIndex = match.index + label.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const CommentRow: React.FC<{
  comment: VideoComment;
  isReply?: boolean;
  onSeek: (seconds: number) => void;
  onOpenChannel: (channelId: string, name: string, avatarUrl: string) => void;
}> = ({ comment, isReply = false, onSeek, onOpenChannel }) => {
  const [expanded, setExpanded] = useState(false);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [replies, setReplies] = useState<VideoComment[]>([]);
  const [repliesNext, setRepliesNext] = useState<string | null>(comment.replyContinuation);
  const [repliesLoadedOnce, setRepliesLoadedOnce] = useState(false);

  const isLong = comment.text.length > 280 || comment.text.split('\n').length > 5;

  const loadReplies = async (token: string | null, append = false) => {
    if (!token || repliesLoading) return;
    setRepliesLoading(true);
    try {
      const res = await apiFetchCommentsContinuation(token);
      setReplies((prev) => (append ? [...prev, ...res.comments] : res.comments));
      setRepliesNext(res.nextContinuation);
      setRepliesLoadedOnce(true);
    } catch {
      // ignore silently, keep toggle interactive
    } finally {
      setRepliesLoading(false);
    }
  };

  const handleToggleReplies = () => {
    if (repliesOpen) {
      setRepliesOpen(false);
      return;
    }
    setRepliesOpen(true);
    if (!repliesLoadedOnce && repliesNext) {
      void loadReplies(repliesNext, false);
    }
  };

  const openAuthor = () => {
    if (comment.authorChannelId) {
      onOpenChannel(comment.authorChannelId, comment.authorName, comment.authorAvatarUrl);
    }
  };

  return (
    <div className="flex gap-3">
      <button
        type="button"
        onClick={openAuthor}
        disabled={!comment.authorChannelId}
        className="shrink-0 mt-0.5 disabled:cursor-default"
      >
        <ChannelAvatar
          avatarUrl={comment.authorAvatarUrl}
          channelName={comment.authorName}
          className={isReply ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm'}
        />
      </button>

      <div className="flex-1 min-w-0">
        {comment.isPinned && (
          <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--lt-on-surface-var)] mb-0.5">
            <Pin className="w-3 h-3" />
            <span>Pinned</span>
          </div>
        )}

        <div className="flex items-center flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={openAuthor}
            disabled={!comment.authorChannelId}
            className={`inline-flex items-center gap-1 font-semibold truncate max-w-[220px] ${
              comment.isCreator
                ? 'px-2 py-0.5 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                : 'text-[var(--lt-on-bg)] hover:underline'
            }`}
          >
            <span className="truncate">{comment.authorName}</span>
            {comment.isVerified && <BadgeCheck className="w-3.5 h-3.5 shrink-0 opacity-85" />}
          </button>
          {comment.publishedText && (
            <span className="text-[11px] text-[var(--lt-on-surface-var)]">{comment.publishedText}</span>
          )}
        </div>

        <p
          className={`mt-1 text-[13.5px] leading-relaxed text-[var(--lt-on-bg)] whitespace-pre-wrap break-words ${
            !expanded && isLong ? 'line-clamp-4' : ''
          }`}
        >
          {renderCommentText(comment.text, onSeek)}
        </p>

        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="mt-1 text-xs font-semibold text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
          >
            {expanded ? 'Show less' : 'Read more'}
          </button>
        )}

        <div className="mt-1.5 flex items-center gap-4 text-xs text-[var(--lt-on-surface-var)]">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <ThumbsUp className="w-3.5 h-3.5" />
            {comment.likeCountText && <span>{comment.likeCountText}</span>}
          </span>
          {comment.isHearted && (
            <span
              title={comment.heartTooltip || 'Hearted by creator'}
              className="inline-flex items-center gap-0.5 text-[var(--lt-primary)]"
            >
              <Heart className="w-3.5 h-3.5 fill-current" />
            </span>
          )}
        </div>

        {/* Inline Replies Toggle & Thread */}
        {!isReply && comment.replyContinuation && (
          <div className="mt-1.5">
            <button
              type="button"
              onClick={handleToggleReplies}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-2.5 rounded-full text-xs font-semibold text-[var(--lt-tertiary)] hover:bg-[var(--lt-surface-high)] transition-colors"
            >
              {repliesOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {comment.replyCountText ? `${comment.replyCountText} replies` : 'View replies'}
              </span>
            </button>

            {repliesOpen && (
              <div className="mt-2.5 space-y-3.5 pl-1">
                {replies.map((rep) => (
                  <CommentRow
                    key={rep.id}
                    comment={rep}
                    isReply
                    onSeek={onSeek}
                    onOpenChannel={onOpenChannel}
                  />
                ))}
                {repliesLoading && (
                  <div className="flex items-center gap-2 text-xs text-[var(--lt-on-surface-var)] py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lt-primary)]" />
                    <span>Loading replies…</span>
                  </div>
                )}
                {!repliesLoading && repliesNext && repliesLoadedOnce && (
                  <button
                    type="button"
                    onClick={() => void loadReplies(repliesNext, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-[var(--lt-tertiary)] hover:bg-[var(--lt-surface-high)]"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Show more replies</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  videoId,
  onSeek,
  onOpenChannel
}) => {
  const [sort, setSort] = useState<'top' | 'newest'>('top');
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentCountText, setCommentCountText] = useState('');
  const [nextContinuation, setNextContinuation] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchInitial = useCallback(async (vid: string, sortMode: 'top' | 'newest') => {
    setLoading(true);
    setError(null);
    setComments([]);
    setNextContinuation(null);
    setDisabled(false);
    try {
      const res = await apiFetchComments(vid, sortMode);
      setComments(res.comments || []);
      setCommentCountText(res.commentCountText || '');
      setNextContinuation(res.nextContinuation || null);
      setDisabled(Boolean(res.disabled));
    } catch (e: any) {
      setError(e?.message || 'Unable to load comments right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!videoId) return;
    void fetchInitial(videoId, sort);
  }, [videoId, sort, fetchInitial]);

  const handleLoadMore = async () => {
    if (!nextContinuation || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiFetchCommentsContinuation(nextContinuation);
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const extra = (res.comments || []).filter((c) => !seen.has(c.id));
        return [...prev, ...extra];
      });
      setNextContinuation(res.nextContinuation || null);
    } catch {
      // leave button retryable
    } finally {
      setLoadingMore(false);
    }
  };

  const countLabel =
    commentCountText || (comments.length > 0 ? `${comments.length}+ Comments` : 'Comments');

  return (
    <section className="px-4 lg:px-0 mt-6 pt-5 border-t border-[var(--lt-outline-var)]">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-[var(--lt-on-bg)]" />
          <h2 className="text-base sm:text-lg font-display font-bold text-[var(--lt-on-bg)] tabular-nums">
            {countLabel}
          </h2>
        </div>

        {!disabled && (
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--lt-on-surface-var)] mr-0.5" />
            {(['top', 'newest'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSort(mode)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  sort === mode
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]'
                }`}
              >
                {mode === 'top' ? 'Top' : 'Newest'}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <div className="w-9 h-9 rounded-full lt-skeleton shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-36 rounded lt-skeleton" />
                <div className="h-3.5 w-full rounded lt-skeleton" />
                <div className="h-3.5 w-2/3 rounded lt-skeleton" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="py-8 text-center space-y-3">
          <p className="text-sm text-[var(--lt-error)]">{error}</p>
          <button
            type="button"
            onClick={() => void fetchInitial(videoId, sort)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry comments</span>
          </button>
        </div>
      ) : disabled ? (
        <div className="py-8 text-center text-sm text-[var(--lt-on-surface-var)]">
          Comments are turned off for this video.
        </div>
      ) : comments.length === 0 ? (
        <div className="py-8 text-center text-sm text-[var(--lt-on-surface-var)]">
          No comments yet.
        </div>
      ) : (
        <div className="space-y-5">
          {comments.map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              onSeek={onSeek}
              onOpenChannel={onOpenChannel}
            />
          ))}

          {nextContinuation && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] disabled:opacity-60 transition-colors"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading…</span>
                  </>
                ) : (
                  <span>Load more comments</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
