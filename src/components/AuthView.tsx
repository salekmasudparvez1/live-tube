import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload
} from 'lucide-react';
import { YouTubeAccountProfile } from '../types/models';
import {
  clearStoredYtCookies,
  getCleanedCookiesForDownload,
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

const BROWSER_COMMANDS: Array<{ label: string; cmd: string }> = [
  {
    label: 'Chrome',
    cmd: 'yt-dlp --cookies-from-browser chrome --cookies youtube-cookies.txt "https://www.youtube.com"'
  },
  {
    label: 'Edge',
    cmd: 'yt-dlp --cookies-from-browser edge --cookies youtube-cookies.txt "https://www.youtube.com"'
  },
  {
    label: 'Firefox',
    cmd: 'yt-dlp --cookies-from-browser firefox --cookies youtube-cookies.txt "https://www.youtube.com"'
  }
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
  const [copiedBrowser, setCopiedBrowser] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveCookies = (raw: string) => {
    setCookieStatus(null);
    try {
      const next = saveStoredYtCookies(raw);
      setSessionSummary(next);
      setCookieInput('');
      const kb = next.compactBytes ? `${(next.compactBytes / 1024).toFixed(1)} KB` : '';
      const strippedNote =
        next.removedCount && next.removedCount > 0
          ? ` Automatically removed ${next.removedCount} unrelated/duplicate entries.`
          : '';
      setCookieStatus({
        kind: 'success',
        text: next.hasAuthCookie
          ? `Saved ${next.cookieCount} YouTube-only cookies${kb ? ` (${kb})` : ''}.${strippedNote}`
          : `Saved ${next.cookieCount} YouTube cookies${kb ? ` (${kb})` : ''}, though no signed-in auth cookie (SAPISID / SID) was detected.${strippedNote}`
      });
      onSessionChanged?.(next);
    } catch (e: any) {
      setCookieStatus({
        kind: 'error',
        text: e?.message || 'Could not parse YouTube cookies.'
      });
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
      text: 'YouTube session cookies removed from this device.'
    });
    onSessionChanged?.(empty);
  };

  const handleDownloadCleanedFile = () => {
    const cleaned = getCleanedCookiesForDownload();
    if (!cleaned) return;
    const blob = new Blob([cleaned], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'youtube-cookies.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyCommand = async (label: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedBrowser(label);
      window.setTimeout(() => setCopiedBrowser(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      handleSaveCookies(text);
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
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* YouTube Session Cookies Card (for age-restricted playback + yt-dlp downloads) */}
      <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[var(--lt-primary-container)] text-[var(--lt-on-primary-container)] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
                YouTube Session (Cookies)
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-[var(--lt-on-surface-var)]">
                <Lock className="w-3 h-3 text-[var(--lt-tertiary)]" />
                <span>Auto-filtered to youtube.com only</span>
              </div>
            </div>
          </div>
          {sessionSummary.active && (
            <button
              type="button"
              onClick={handleClearCookies}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-error)]/12 text-[var(--lt-error)] text-xs font-semibold hover:bg-[var(--lt-error)]/20 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>

        <p className="text-xs sm:text-sm text-[var(--lt-on-surface-var)] leading-relaxed">
          Upload any Netscape <span className="font-mono-num text-[var(--lt-on-bg)]">cookies.txt</span> export (up to 2 MB) or paste a Cookie header. LiveTube automatically strips out all other sites (Gmail, Facebook, trackers, duplicates) inside your browser and keeps only compact <span className="font-mono-num text-[var(--lt-on-bg)]">youtube.com</span> session cookies.
        </p>

        {sessionSummary.active && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Active: {sessionSummary.cookieCount} YouTube cookies
                {sessionSummary.compactBytes ? ` (${(sessionSummary.compactBytes / 1024).toFixed(1)} KB)` : ''}. Raw values hidden.
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadCleanedFile}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-semibold shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>Clean .txt</span>
            </button>
          </div>
        )}

        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200/90 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>
            Web browsers forbid websites from reading YouTube cookies automatically for security. Use a secondary YouTube account, never share your cookie file, and export only <span className="font-mono-num">youtube.com</span> when possible.
          </span>
        </div>

        <div className="space-y-3">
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload &amp; auto-clean cookies.txt</span>
            </button>
            <span className="text-[11px] text-[var(--lt-on-surface-var)]">
              or paste below
            </span>
          </div>

          <textarea
            value={cookieInput}
            onChange={(e) => setCookieInput(e.target.value)}
            rows={4}
            spellCheck={false}
            autoComplete="off"
            placeholder={'# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\t...\n\n(Full browser exports are auto-cleaned to youtube.com only)'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-xs font-mono-num text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)] resize-y"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={!cookieInput.trim()}
              onClick={() => handleSaveCookies(cookieInput)}
              className="px-5 py-2 rounded-full bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-xs font-bold disabled:opacity-40 hover:opacity-90"
            >
              Clean &amp; Save Session
            </button>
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
        </div>

        {/* One-click copy commands for auto-extracting cookies from a local browser via yt-dlp */}
        <div className="pt-3 border-t border-[var(--lt-outline-var)] space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--lt-on-bg)]">
            <Terminal className="w-3.5 h-3.5 text-[var(--lt-tertiary)]" />
            <span>Auto-export from your computer browser (yt-dlp)</span>
          </div>
          <p className="text-[11px] text-[var(--lt-on-surface-var)] leading-relaxed">
            Copy one command below and run it on your own PC to generate a clean <span className="font-mono-num text-[var(--lt-on-bg)]">youtube-cookies.txt</span>, then upload it above.
          </p>
          <div className="flex flex-wrap gap-2">
            {BROWSER_COMMANDS.map((item) => {
              const isCopied = copiedBrowser === item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleCopyCommand(item.label, item.cmd)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[11px] font-semibold text-[var(--lt-on-bg)] transition-colors"
                >
                  {isCopied ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{isCopied ? `Copied ${item.label} command` : `Copy ${item.label}`}</span>
                </button>
              );
            })}
          </div>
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

        <p className="text-xs sm:text-sm text-[var(--lt-on-surface-var)] leading-relaxed">
          Optionally set a local display name for your device profile. Your subscriptions, playlists, and watch history stay private on this device.
        </p>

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
            className="px-4 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-high)]"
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
            className="px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90"
          >
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
};
