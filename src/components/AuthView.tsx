import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react';
import { YouTubeAccountProfile } from '../types/models';
import {
  clearStoredYtCookies,
  getYtSessionSummary,
  saveStoredYtCookies,
  YtSessionSummary
} from '../utils/ytSession';

interface AuthViewProps {
  profile: YouTubeAccountProfile;
  onSaveProfile: (profile: YouTubeAccountProfile) => void;
  onSessionChanged?: (summary: YtSessionSummary) => void;
  onBack: () => void;
}

const BROWSER_OPTIONS: Array<{ id: 'chrome' | 'edge' | 'firefox' | 'brave'; label: string }> = [
  { id: 'chrome', label: 'Chrome' },
  { id: 'edge', label: 'Edge' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'brave', label: 'Brave' }
];

export const AuthView: React.FC<AuthViewProps> = ({
  profile,
  onSaveProfile,
  onSessionChanged,
  onBack
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [handle, setHandle] = useState(profile.emailOrHandle || '');
  const [cookieInput, setCookieInput] = useState('');
  const [sessionSummary, setSessionSummary] = useState<YtSessionSummary>(() => getYtSessionSummary());
  const [cookieStatus, setCookieStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [syncingBrowser, setSyncingBrowser] = useState<string | null>(null);
  const [detectedBrowsers, setDetectedBrowsers] = useState<string[] | null>(null);
  const [showManual, setShowManual] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/browsers', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setDetectedBrowsers(Array.isArray(data.browsers) ? data.browsers : []);
      })
      .catch(() => {
        if (active) setDetectedBrowsers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveCookies = (raw: string, sourceLabel?: string) => {
    setCookieStatus(null);
    try {
      const next = saveStoredYtCookies(raw);
      setSessionSummary(next);
      setCookieInput('');
      setCookieStatus({
        kind: next.hasAuthCookie ? 'success' : 'error',
        text: next.hasAuthCookie
          ? `Signed in via ${sourceLabel || 'YouTube session'} (${next.cookieCount} YouTube-only cookies active).`
          : `Loaded ${next.cookieCount} YouTube cookies, but no signed-in YouTube account cookie was found. Make sure you are signed in to youtube.com first.`
      });
      onSessionChanged?.(next);
    } catch (e: any) {
      setCookieStatus({
        kind: 'error',
        text: e?.message || 'Could not load YouTube session.'
      });
    }
  };

  const handleBrowserSync = async (browserId: 'chrome' | 'edge' | 'firefox' | 'brave', label: string) => {
    setSyncingBrowser(browserId);
    setCookieStatus(null);
    try {
      const r = await fetch(`/api/auth/browser-sync?browser=${encodeURIComponent(browserId)}`, {
        method: 'POST',
        credentials: 'include'
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data?.cookiesText) {
        setCookieStatus({
          kind: 'error',
          text: data?.error || `Could not sign in using ${label}.`
        });
        return;
      }
      handleSaveCookies(String(data.cookiesText), label);
    } catch {
      setCookieStatus({
        kind: 'error',
        text: `Unable to reach local browser sync for ${label}.`
      });
    } finally {
      setSyncingBrowser(null);
    }
  };

  const handleClearCookies = () => {
    clearStoredYtCookies();
    const empty: YtSessionSummary = {
      active: false,
      format: 'none',
      cookieCount: 0,
      hasAuthCookie: false
    };
    setSessionSummary(empty);
    setCookieInput('');
    setCookieStatus({
      kind: 'success',
      text: 'Signed out of YouTube session on this device.'
    });
    onSessionChanged?.(empty);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      handleSaveCookies(text, 'imported file');
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.onerror = () => {
      setCookieStatus({ kind: 'error', text: 'Failed to read selected file.' });
    };
    reader.readAsText(file);
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-8 pb-28 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* Primary Real YouTube Sign-In Card */}
      <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[var(--lt-primary)]/15 text-[var(--lt-primary)] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
                Sign in to YouTube
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-[var(--lt-on-surface-var)]">
                <Lock className="w-3 h-3 text-[var(--lt-tertiary)]" />
                <span>Syncs your real browser login — no password entered here</span>
              </div>
            </div>
          </div>
          {sessionSummary.active && (
            <button
              type="button"
              onClick={handleClearCookies}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-error)]/12 text-[var(--lt-error)] text-xs font-semibold hover:bg-[var(--lt-error)]/20 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Sign out
            </button>
          )}
        </div>

        {sessionSummary.active && sessionSummary.hasAuthCookie && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              YouTube account session active ({sessionSummary.cookieCount} YouTube-only cookies).
            </span>
          </div>
        )}

        {/* Step 1: Real Google/YouTube Login in user's browser */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--lt-on-bg)]">
              1. Sign in on YouTube in your browser
            </span>
            <a
              href="https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
            >
              <span>Open YouTube Login</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
            Google handles your password, 2FA, and passkeys directly on <span className="font-mono-num text-[var(--lt-on-bg)]">accounts.google.com</span>. LiveTube never sees your password.
          </p>
        </div>

        {/* Step 2: One-click Real Browser Cookie Sync (when running locally) */}
        <div className="space-y-2.5 pt-3 border-t border-[var(--lt-outline-var)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--lt-on-bg)]">
            <Globe className="w-3.5 h-3.5 text-[var(--lt-tertiary)]" />
            <span>2. Connect that browser session automatically (no .txt file)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BROWSER_OPTIONS.map((b) => {
              const busy = syncingBrowser === b.id;
              const isDetected = detectedBrowsers ? detectedBrowsers.includes(b.id) : false;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={syncingBrowser !== null}
                  onClick={() => handleBrowserSync(b.id, b.label)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer ${
                    isDetected
                      ? 'bg-[var(--lt-surface-high)] ring-1 ring-emerald-500/50 text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                      : 'bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)]'
                  }`}
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>{busy ? 'Connecting...' : b.label}</span>
                </button>
              );
            })}
          </div>
          {detectedBrowsers && detectedBrowsers.length === 0 ? (
            <p className="text-[11px] text-amber-300/90 leading-relaxed">
              No desktop browser profiles found on this server (expected on cloud / Vercel hosting). Run LiveTube locally on your PC/Mac for one-click browser sign-in without any .txt file.
            </p>
          ) : (
            <p className="text-[11px] text-[var(--lt-on-surface-var)] leading-relaxed">
              Works automatically when running LiveTube locally on your PC/Mac. On cloud/Vercel hosting, browsers strictly block any website from reading YouTube&apos;s <span className="font-mono-num">HttpOnly</span> cookies.
            </p>
          )}
        </div>

        {cookieStatus && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
              cookieStatus.kind === 'success'
                ? 'bg-emerald-500/12 border border-emerald-500/30 text-emerald-300'
                : 'bg-[var(--lt-error)]/12 border border-[var(--lt-error)]/30 text-[var(--lt-error)]'
            }`}
          >
            {cookieStatus.text}
          </div>
        )}

        {/* Collapsible Fallback for Vercel / Cloud Deployments */}
        <div className="pt-2 border-t border-[var(--lt-outline-var)]">
          <button
            type="button"
            onClick={() => setShowManual((s) => !s)}
            className="w-full flex items-center justify-between py-1 text-xs font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] cursor-pointer"
          >
            <span>Advanced: Manual import (for Vercel / cloud hosting)</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${showManual ? 'rotate-180' : ''}`}
            />
          </button>

          {showManual && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import cookies.txt</span>
                </button>
                <span className="text-[11px] text-[var(--lt-on-surface-var)]">
                  Auto-stripped to youtube.com only
                </span>
              </div>
              <textarea
                value={cookieInput}
                onChange={(e) => setCookieInput(e.target.value)}
                rows={3}
                spellCheck={false}
                autoComplete="off"
                placeholder="Or paste YouTube Cookie header / Netscape lines here..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-xs font-mono-num text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)] resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!cookieInput.trim()}
                  onClick={() => handleSaveCookies(cookieInput, 'pasted session')}
                  className="px-4 py-2 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-xs font-bold disabled:opacity-40 hover:opacity-90 cursor-pointer"
                >
                  Save Session
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Local Display Profile Card */}
      <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[var(--lt-tertiary-container)] text-[var(--lt-on-tertiary-container)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
              Local LiveTube Profile
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-[var(--lt-on-surface-var)]">
              <Lock className="w-3 h-3 text-[var(--lt-tertiary)]" />
              <span>Stored privately in this browser</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--lt-on-bg)] mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--lt-on-bg)] mb-1">
              Handle (optional)
            </label>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@handle"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-high)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!displayName.trim()}
            onClick={() => {
              onSaveProfile({
                isSignedIn: true,
                displayName: displayName.trim(),
                emailOrHandle: handle.trim(),
                avatarUrl: '',
                lastVerifiedAtMs: Date.now()
              });
              onBack();
            }}
            className="px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 cursor-pointer"
          >
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
};
