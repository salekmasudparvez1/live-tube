import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  History,
  Link2,
  Mic,
  MicOff,
  Search,
  X
} from 'lucide-react';
import { SearchHistoryEntity } from '../types/models';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface YouTubeSearchBarProps {
  query: string;
  suggestions: string[];
  recentSearches: SearchHistoryEntity[];
  isLoadingSuggestions: boolean;
  showDropdown: boolean;
  onQueryChange: (q: string) => void;
  onSubmit: (q: string) => void;
  onDeleteRecent: (q: string) => void;
  onClearQuery: () => void;
  onFocusChange: (focused: boolean) => void;
}

function isDirectYouTubeInput(value: string): boolean {
  const q = value.trim();
  return (
    /^https?:\/\//i.test(q) ||
    /^(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com)\//i.test(q) ||
    /^@[A-Za-z0-9._-]{2,}$/.test(q)
  );
}

function renderYouTubeHighlight(text: string, prefix: string): React.ReactNode {
  const p = prefix.trim();
  if (!p) return <span className="font-normal">{text}</span>;
  const idx = text.toLowerCase().indexOf(p.toLowerCase());
  if (idx < 0) return <span className="font-semibold">{text}</span>;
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

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const YouTubeSearchBar: React.FC<YouTubeSearchBarProps> = ({
  query,
  suggestions,
  recentSearches,
  isLoadingSuggestions,
  showDropdown,
  onQueryChange,
  onSubmit,
  onDeleteRecent,
  onClearQuery,
  onFocusChange
}) => {
  const [focused, setFocused] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const trimmed = query.trim();
  const isDirect = useMemo(() => isDirectYouTubeInput(trimmed), [trimmed]);

  const dropdownItems = useMemo(() => {
    const recents = trimmed
      ? recentSearches
          .filter((r) => r.query.toLowerCase().includes(trimmed.toLowerCase()))
          .slice(0, 3)
      : recentSearches.slice(0, 8);
    const recSet = new Set(recents.map((r) => r.query.toLowerCase()));
    const live = trimmed
      ? suggestions.filter((s) => !recSet.has(s.toLowerCase())).slice(0, 8)
      : [];
    return [
      ...recents.map((r) => ({ kind: 'history' as const, text: r.query })),
      ...live.map((s) => ({ kind: 'suggestion' as const, text: s }))
    ];
  }, [trimmed, recentSearches, suggestions]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [query, focused, mobileOpen]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
        onFocusChange(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [onFocusChange]);

  // Global "/" keyboard shortcut to focus search bar (just like YouTube)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return;
      e.preventDefault();
      if (window.innerWidth < 640) {
        setMobileOpen(true);
        setFocused(true);
        onFocusChange(true);
        window.setTimeout(() => mobileInputRef.current?.focus(), 40);
      } else {
        desktopInputRef.current?.focus();
        setFocused(true);
        onFocusChange(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onFocusChange]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const startVoiceSearch = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    setVoiceError(null);
    setVoiceTranscript('');
    try {
      const rec = new Ctor();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      setListening(true);

      let finalText = '';
      rec.onresult = (event) => {
        const last = event.results[event.results.length - 1];
        const text = last?.[0]?.transcript || '';
        setVoiceTranscript(text);
        finalText = text;
      };
      rec.onerror = (event) => {
        setVoiceError(
          event.error === 'not-allowed'
            ? 'Microphone access blocked. Allow microphone permission to use voice search.'
            : 'Could not hear that. Try again.'
        );
      };
      rec.onend = () => {
        setListening(false);
        const clean = finalText.trim();
        if (clean) {
          onQueryChange(clean);
          setFocused(false);
          setMobileOpen(false);
          onFocusChange(false);
          onSubmit(clean);
        }
      };
      rec.start();
    } catch {
      setListening(false);
      setVoiceError('Voice search is unavailable in this browser.');
    }
  };

  const stopVoiceSearch = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  };

  const submitValue = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    setFocused(false);
    setMobileOpen(false);
    onFocusChange(false);
    desktopInputRef.current?.blur();
    mobileInputRef.current?.blur();
    onSubmit(clean);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (dropdownItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % dropdownItems.length);
    } else if (e.key === 'ArrowUp') {
      if (dropdownItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? dropdownItems.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setFocused(false);
      setMobileOpen(false);
      onFocusChange(false);
      (e.target as HTMLInputElement).blur();
    } else if (e.key === 'Enter' && activeIndex >= 0 && dropdownItems[activeIndex]) {
      e.preventDefault();
      submitValue(dropdownItems[activeIndex].text);
    }
  };

  const handleInsert = (text: string, focusMobile: boolean) => {
    onQueryChange(text);
    setActiveIndex(-1);
    if (focusMobile) {
      mobileInputRef.current?.focus();
    } else {
      desktopInputRef.current?.focus();
    }
  };

  const renderSuggestionsList = (isMobileOverlay: boolean) => {
    if (!isDirect && dropdownItems.length === 0 && !isLoadingSuggestions) return null;
    return (
      <div
        role="listbox"
        aria-label="Search suggestions"
        className={
          isMobileOverlay
            ? 'flex-1 overflow-y-auto lt-scrollbar bg-[var(--lt-bg)] divide-y divide-[var(--lt-outline-var)]/30'
            : 'absolute left-0 right-0 top-[46px] rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] shadow-2xl py-1.5 z-50 overflow-hidden'
        }
      >
        {isLoadingSuggestions && trimmed && (
          <div className="h-[2px] w-full bg-transparent overflow-hidden">
            <div className="h-full w-1/3 bg-[var(--lt-primary)] animate-pulse" />
          </div>
        )}

        {isDirect && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => submitValue(trimmed)}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm text-[var(--lt-tertiary)] hover:bg-[var(--lt-surface-high)] transition-colors"
          >
            <Link2 className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Open “{trimmed}” directly in LiveTube</span>
          </button>
        )}

        {dropdownItems.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <div
              key={`${item.kind}_${item.text}`}
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => submitValue(item.text)}
              className={`w-full flex items-center gap-3 px-3.5 sm:px-4 py-2.5 text-left text-[14.5px] cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)]'
                  : 'text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]'
              }`}
            >
              {item.kind === 'history' ? (
                <History className="w-4 h-4 text-[var(--lt-on-surface-var)] shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-[var(--lt-on-surface-var)] shrink-0" />
              )}
              <span className="flex-1 truncate">
                {renderYouTubeHighlight(item.text, trimmed)}
              </span>
              {item.kind === 'history' && !trimmed && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteRecent(item.text);
                  }}
                  aria-label={`Remove ${item.text}`}
                  className="px-2 py-0.5 text-[11px] font-medium text-[var(--lt-tertiary)] hover:underline shrink-0"
                >
                  Remove
                </button>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleInsert(item.text, isMobileOverlay);
                }}
                aria-label={`Insert ${item.text}`}
                title="Fill search bar"
                className="p-1 rounded-full text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-white/10 shrink-0"
              >
                <ArrowUpLeft className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <div ref={containerRef} className="relative flex-1 max-w-[640px] flex items-center justify-end sm:justify-center gap-2 mx-1 sm:mx-3">
        {/* Desktop / Tablet YouTube Pill Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitValue(query);
          }}
          className="hidden sm:flex items-center flex-1 max-w-[580px] min-w-0"
        >
          <div
            className={`flex items-center flex-1 h-10 rounded-full bg-[var(--lt-surface)] border transition-all overflow-hidden ${
              focused
                ? 'border-[var(--lt-tertiary)] shadow-inner shadow-black/20'
                : 'border-[var(--lt-outline-var)] hover:border-[var(--lt-outline)]'
            }`}
          >
            <div className={`flex-1 flex items-center min-w-0 ${focused ? 'pl-3.5' : 'pl-4'} pr-1`}>
              {focused && (
                <Search className="w-4 h-4 text-[var(--lt-on-bg)] mr-2.5 shrink-0" />
              )}
              <input
                ref={desktopInputRef}
                type="text"
                value={query}
                onFocus={() => {
                  setFocused(true);
                  onFocusChange(true);
                }}
                onChange={(e) => {
                  onQueryChange(e.target.value);
                  setFocused(true);
                  onFocusChange(true);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Search"
                aria-label="Search YouTube"
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-transparent text-[15px] text-[var(--lt-on-bg)] placeholder:text-[var(--lt-on-surface-var)] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    onClearQuery();
                    desktopInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-high)] hover:text-[var(--lt-on-bg)] shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              aria-label="Search"
              title="Search"
              className="h-full px-5 bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] border-l border-[var(--lt-outline-var)] text-[var(--lt-on-bg)] flex items-center justify-center shrink-0 transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
          </div>

          {focused && showDropdown && renderSuggestionsList(false)}
        </form>

        {/* Desktop Voice Search Button */}
        {speechSupported && (
          <button
            type="button"
            onClick={startVoiceSearch}
            title="Search with your voice"
            aria-label="Search with your voice"
            className="hidden sm:flex w-10 h-10 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] items-center justify-center text-[var(--lt-on-bg)] shrink-0 transition-colors"
          >
            <Mic className="w-[18px] h-[18px]" />
          </button>
        )}

        {/* Mobile Compact Search Trigger (expands to full YouTube search overlay) */}
        <div className="flex sm:hidden items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(true);
              setFocused(true);
              onFocusChange(true);
              window.setTimeout(() => mobileInputRef.current?.focus(), 40);
            }}
            aria-label="Open search"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
          >
            <Search className="w-5 h-5" />
          </button>
          {speechSupported && (
            <button
              type="button"
              onClick={startVoiceSearch}
              aria-label="Search with your voice"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
            >
              <Mic className="w-[19px] h-[19px]" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Full-Screen YouTube Search Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 sm:hidden bg-[var(--lt-bg)] flex flex-col">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitValue(query);
            }}
            className="h-14 px-2 flex items-center gap-1.5 border-b border-[var(--lt-outline-var)] shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setFocused(false);
                onFocusChange(false);
              }}
              aria-label="Back"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 flex items-center h-9 rounded-full bg-[var(--lt-surface-high)] px-3.5 min-w-0">
              <input
                ref={mobileInputRef}
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search LiveTube or paste URL"
                aria-label="Search YouTube"
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-transparent text-[15px] text-[var(--lt-on-bg)] placeholder:text-[var(--lt-on-surface-var)] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    onClearQuery();
                    mobileInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="p-1 text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {speechSupported && !query && (
              <button
                type="button"
                onClick={startVoiceSearch}
                aria-label="Search with your voice"
                className="w-9 h-9 rounded-full bg-[var(--lt-surface-high)] flex items-center justify-center text-[var(--lt-on-bg)] shrink-0"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
            {query && (
              <button
                type="submit"
                aria-label="Search"
                className="w-9 h-9 rounded-full bg-[var(--lt-surface-high)] flex items-center justify-center text-[var(--lt-on-bg)] shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
          </form>
          {renderSuggestionsList(true)}
        </div>
      )}

      {/* Voice Search Listening Modal */}
      {(listening || voiceError) && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            stopVoiceSearch();
            setVoiceError(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 text-center space-y-5 shadow-2xl"
          >
            <div className="flex justify-end -mt-2 -mr-2">
              <button
                type="button"
                onClick={() => {
                  stopVoiceSearch();
                  setVoiceError(null);
                }}
                aria-label="Close voice search"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-high)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-lg font-display font-semibold text-[var(--lt-on-bg)] min-h-[28px]">
              {voiceError ? 'Voice search' : voiceTranscript || 'Listening…'}
            </div>
            {voiceError && (
              <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">{voiceError}</p>
            )}
            <button
              type="button"
              onClick={listening ? stopVoiceSearch : startVoiceSearch}
              className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center text-white transition-all ${
                listening
                  ? 'bg-[var(--lt-primary)] shadow-[0_0_0_12px_rgba(255,0,51,0.22)] animate-pulse'
                  : 'bg-[var(--lt-surface-highest)] hover:bg-[var(--lt-primary)]'
              }`}
              aria-label={listening ? 'Stop listening' : 'Try again'}
            >
              {listening ? <Mic className="w-7 h-7" /> : <MicOff className="w-7 h-7" />}
            </button>
            <p className="text-[11px] text-[var(--lt-on-surface-var)]">
              {listening ? 'Speak now — tap microphone to stop' : 'Tap microphone to try again'}
            </p>
          </div>
        </div>
      )}
    </>
  );
};
