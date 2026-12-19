import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Globe,
  HardDriveDownload,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Upload,
  UserCircle2
} from 'lucide-react';
import {
  DEFAULT_PIPED_INSTANCES,
  PREFERRED_FORMATS,
  PREFERRED_RESOLUTIONS,
  SPONSOR_CATEGORIES,
  ThemeMode,
  UserSettings,
  YouTubeAccountProfile
} from '../types/models';
import {
  APK_RELEASE_INFO,
  APP_VERSION,
  APP_VERSION_LABEL,
  apiRunDiagnostics
} from '../services/storage';
import { YtDlpStatus, checkLocalBridgeStatus } from '../services/offlineStorage';
import { checkLocalApkAvailable, usePWAInstall } from '../hooks/usePWAInstall';
import { downloadTextFile } from '../utils/format';
import { ChannelAvatar } from './VideoCard';

interface SettingsViewProps {
  settings: UserSettings;
  authProfile: YouTubeAccountProfile;
  ytDlpStatus?: YtDlpStatus;
  onRefreshYtDlp?: (bridgeUrl?: string) => Promise<YtDlpStatus>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onToggleSponsorCategory: (key: string) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onExportFullJson: () => string;
  onExportNewPipeJson: () => string;
  onImportRawText: (rawText: string) => string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  authProfile,
  ytDlpStatus,
  onRefreshYtDlp,
  onUpdateSettings,
  onToggleSponsorCategory,
  onOpenAuth,
  onSignOut,
  onExportFullJson,
  onExportNewPipeJson,
  onImportRawText
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [testing, setTesting] = useState(false);
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [showCustomInstance, setShowCustomInstance] = useState(false);
  const [customUrl, setCustomUrl] = useState(settings.apiInstanceUrl);
  const [bridgeInput, setBridgeInput] = useState(settings.localBridgeUrl || 'http://127.0.0.1:3847');
  const [bridgeTesting, setBridgeTesting] = useState(false);
  const [bridgeMsg, setBridgeMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [apkAvailable, setApkAvailable] = useState(false);
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  useEffect(() => {
    let active = true;
    checkLocalApkAvailable(APK_RELEASE_INFO.downloadUrl).then((ok) => {
      if (active) setApkAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const runDiagnostics = async () => {
    setTesting(true);
    setDiagMessage(null);
    try {
      const res = await apiRunDiagnostics(settings.apiInstanceUrl);
      const ytText = res.youtube.ok
        ? `YouTube HTTPS OK (${res.youtube.latencyMs}ms)`
        : `YouTube failed: ${res.youtube.error}`;
      const instText = res.instance.ok
        ? `API Instance OK (${res.instance.latencyMs}ms)`
        : `Instance error: ${res.instance.error}`;
      setDiagMessage(`${ytText} · ${instText} · ${res.runtime}`);
    } catch (e: any) {
      setDiagMessage(`Diagnostics error: ${e?.message || 'Network unavailable'}`);
    } finally {
      setTesting(false);
    }
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const msg = onImportRawText(String(reader.result || ''));
        setBackupMessage(msg);
      } catch (e: any) {
        setBackupMessage(`Import failed: ${e?.message || 'Invalid file'}`);
      }
    };
    reader.onerror = () => setBackupMessage('Failed to read selected file.');
    reader.readAsText(file);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-28 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl sm:text-2xl font-display font-bold text-[var(--lt-on-bg)]">
          Settings & Diagnostics
        </h1>
        <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)]">
          LiveTube {APP_VERSION_LABEL}
        </span>
      </div>

      {/* Account Card */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)]">
        <div className="flex items-center gap-3.5">
          {authProfile.isSignedIn && authProfile.avatarUrl ? (
            <ChannelAvatar avatarUrl={authProfile.avatarUrl} channelName={authProfile.displayName} className="w-11 h-11" />
          ) : (
            <UserCircle2 className="w-11 h-11 text-[var(--lt-primary)] shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-[var(--lt-on-bg)]">
              {authProfile.isSignedIn ? authProfile.displayName || 'Local Profile' : 'Local Profile'}
            </h2>
            <p className="text-xs text-[var(--lt-on-surface-var)]">
              {authProfile.isSignedIn
                ? authProfile.emailOrHandle || 'Active local profile on this browser'
                : 'Zero-login privacy mode enabled. Subscriptions & history stay on this device.'}
            </p>
          </div>
          {authProfile.isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--lt-outline)] text-xs font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90 shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Profile / Info</span>
            </button>
          )}
        </div>
      </section>

      {/* Local yt-dlp Server & Bridge (Downloadable) */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDriveDownload className="w-5 h-5 text-[var(--lt-primary)] shrink-0" />
            <div>
              <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)] leading-tight">
                Local yt-dlp Server & Downloads
              </h2>
              <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">
                Download real MP4/M4A directly from your own computer without YouTube cloud bot-checks.
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-[var(--lt-on-surface-var)] whitespace-nowrap shrink-0">
            {ytDlpStatus?.mode === 'local-bridge'
              ? `Bridge connected · ${ytDlpStatus.version || 'ready'}`
              : ytDlpStatus?.available
                ? `Server yt-dlp · ${ytDlpStatus.version || 'ready'}`
                : 'Built-in stream mode'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <a
            href="/downloads/livetube-local-bridge.mjs"
            download="livetube-local-bridge.mjs"
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--lt-on-bg)] text-[var(--lt-bg)] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Bridge Script (.mjs)</span>
          </a>
          <a
            href="/downloads/start-bridge.bat"
            download="start-bridge.bat"
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Terminal className="w-4 h-4" />
            <span>Windows (.bat)</span>
          </a>
          <a
            href="/downloads/start-bridge.sh"
            download="start-bridge.sh"
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Terminal className="w-4 h-4" />
            <span>Mac / Linux (.sh)</span>
          </a>
        </div>

        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--lt-surface-high)] text-xs font-mono-num text-[var(--lt-on-bg)]">
          <span className="truncate">node livetube-local-bridge.mjs</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText('node livetube-local-bridge.mjs').catch(() => {});
              setCopiedCmd(true);
              window.setTimeout(() => setCopiedCmd(false), 1800);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--lt-bg)] text-[var(--lt-on-bg)] font-sans text-[11px] font-semibold shrink-0 hover:opacity-80"
          >
            <Copy className="w-3 h-3" />
            <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={bridgeInput}
            onChange={(e) => setBridgeInput(e.target.value)}
            placeholder="http://127.0.0.1:3847"
            aria-label="Local yt-dlp Bridge URL"
            className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-xs font-mono-num text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
          />
          <button
            type="button"
            disabled={bridgeTesting}
            onClick={async () => {
              const clean = bridgeInput.trim().replace(/\/+$/, '');
              setBridgeTesting(true);
              setBridgeMsg(null);
              onUpdateSettings({ localBridgeUrl: clean });
              const res = onRefreshYtDlp
                ? await onRefreshYtDlp(clean)
                : await checkLocalBridgeStatus(clean);
              if (res.mode === 'local-bridge' && res.available) {
                setBridgeMsg(`Connected to your local yt-dlp bridge (${res.version || 'ready'}) — downloads now use your home IP!`);
              } else {
                setBridgeMsg('Local bridge not detected. Download and run livetube-local-bridge.mjs, then tap Test Connection.');
              }
              setBridgeTesting(false);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {bridgeTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            <span>Test Connection</span>
          </button>
        </div>

        {bridgeMsg && (
          <p className="text-xs text-[var(--lt-tertiary)] leading-relaxed">{bridgeMsg}</p>
        )}

        <p className="text-[11px] text-[var(--lt-on-surface-var)] leading-relaxed">
          Full project local run: <span className="font-mono-num text-[var(--lt-on-bg)]">npm run local</span> (or double-click <span className="font-mono-num text-[var(--lt-on-bg)]">start-local.bat</span> / <span className="font-mono-num text-[var(--lt-on-bg)]">start-local.sh</span>).
        </p>
      </section>

      {/* Network & Streaming Engine Diagnostics */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[var(--lt-tertiary)]" />
          <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            Network & Range Proxy Engine
          </h2>
        </div>

        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[var(--lt-tertiary-container)] text-[var(--lt-on-tertiary-container)]">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div className="text-xs sm:text-sm">
            <div className="font-semibold">LiveTube Stream Proxy Active ({APP_VERSION})</div>
            <div className="opacity-85">
              HTTP Range (206) seeking · InnerTube + Piped fallback · TLS 1.2 / 1.3
            </div>
          </div>
        </div>

        <ToggleRow
          title="Prefer IPv4 (Compatibility Flag)"
          subtitle="Saved with your backup JSON for syncing preferences with the Android app."
          checked={settings.preferIpv4}
          onChange={(v) => onUpdateSettings({ preferIpv4: v })}
        />

        <button
          type="button"
          onClick={runDiagnostics}
          disabled={testing}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
        >
          {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
          <span>Test YouTube HTTPS & API Instance</span>
        </button>

        {diagMessage && (
          <p className="text-xs font-mono-num text-[var(--lt-tertiary)]">{diagMessage}</p>
        )}
      </section>

      {/* Playback Quality & Format */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
          Playback & Quality
        </h2>

        <div>
          <div className="text-sm font-semibold text-[var(--lt-on-bg)] mb-2">
            Preferred Video Codec / Format
          </div>
          <div className="flex flex-wrap gap-2">
            {PREFERRED_FORMATS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onUpdateSettings({ preferredFormat: fmt.id })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  settings.preferredFormat === fmt.id
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-[var(--lt-on-surface-var)]">
            {PREFERRED_FORMATS.find((f) => f.id === settings.preferredFormat)?.hint}
          </p>
        </div>

        <div>
          <div className="text-sm font-semibold text-[var(--lt-on-bg)] mb-2">
            Default Resolution Cap
          </div>
          <div className="flex flex-wrap gap-2">
            {PREFERRED_RESOLUTIONS.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => onUpdateSettings({ defaultResolution: res.id })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-mono-num transition-colors ${
                  settings.defaultResolution === res.id
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                }`}
              >
                {res.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--lt-outline-var)] space-y-4">
          <ToggleRow
            title="Background Audio Playback"
            subtitle="Keep audio playing in the mini-player while browsing feeds or search."
            checked={settings.backgroundPlayEnabled}
            onChange={(v) => onUpdateSettings({ backgroundPlayEnabled: v })}
          />
          <ToggleRow
            title="Auto-Play Next Video"
            subtitle="Automatically play the top Up Next video when playback finishes."
            checked={settings.autoPlayNext}
            onChange={(v) => onUpdateSettings({ autoPlayNext: v })}
          />
        </div>
      </section>

      {/* SponsorBlock */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <ToggleRow
          title="SponsorBlock Auto-Skip"
          subtitle="Automatically skip sponsored segments and render markers on the seek bar."
          checked={settings.sponsorBlockEnabled}
          onChange={(v) => onUpdateSettings({ sponsorBlockEnabled: v })}
        />
        {settings.sponsorBlockEnabled && (
          <div className="flex flex-wrap gap-2 pt-1">
            {SPONSOR_CATEGORIES.map((cat) => {
              const active = settings.sponsorBlockCategories.includes(cat.apiKey);
              return (
                <button
                  key={cat.apiKey}
                  type="button"
                  onClick={() => onToggleSponsorCategory(cat.apiKey)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                      : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-surface-var)] hover:bg-[var(--lt-surface-highest)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{cat.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* API Instance & Theme */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div>
          <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            Streaming API & Fallback Instance
          </h2>
          <p className="text-xs text-[var(--lt-on-surface-var)] mt-1">
            Primary: YouTube InnerTube (direct) · Backup: {settings.apiInstanceUrl}
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {DEFAULT_PIPED_INSTANCES.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => onUpdateSettings({ apiInstanceUrl: url })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  settings.apiInstanceUrl === url
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                }`}
              >
                {url.replace('https://', '')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setCustomUrl(settings.apiInstanceUrl);
              setShowCustomInstance(true);
            }}
            className="mt-3 px-4 py-1.5 rounded-full border border-[var(--lt-outline)] text-xs font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
          >
            Set Custom HTTPS Instance
          </button>
        </div>

        <div className="pt-4 border-t border-[var(--lt-outline-var)]">
          <div className="text-sm font-semibold text-[var(--lt-on-bg)] mb-2">Appearance</div>
          <div className="flex gap-2">
            {(['DARK', 'LIGHT', 'SYSTEM'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ themeMode: mode })}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  settings.themeMode === mode
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                }`}
              >
                {mode.charAt(0) + mode.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Backup & Export / Import */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-3">
        <div className="flex items-center gap-2.5">
          <DatabaseBackup className="w-5 h-5 text-[var(--lt-primary)]" />
          <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            Backup & Export (Local JSON)
          </h2>
        </div>
        <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
          Export your entire local database or NewPipe/BravePipe-compatible subscriptions JSON. Import JSON backups or YouTube Takeout CSV anytime.
        </p>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => {
              downloadTextFile('livetube_backup.json', onExportFullJson());
              setBackupMessage('Full LiveTube backup exported successfully.');
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90"
          >
            <Download className="w-4 h-4" />
            <span>Export Full Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadTextFile('livetube_subscriptions_newpipe.json', onExportNewPipeJson());
              setBackupMessage('NewPipe/BravePipe-compatible subscriptions exported.');
            }}
            className="w-full px-4 py-2.5 rounded-full border border-[var(--lt-outline)] text-sm font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
          >
            Export Subscriptions (NewPipe/BravePipe JSON)
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-[var(--lt-outline)] text-sm font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
          >
            <Upload className="w-4 h-4" />
            <span>Import Backup / Subscriptions (.json / .csv)</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportFile(f);
              e.target.value = '';
            }}
          />
        </div>

        {backupMessage && (
          <p className="text-xs font-medium text-[var(--lt-tertiary)] pt-1">{backupMessage}</p>
        )}
      </section>

      {/* Install App & Local APK Card */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-[var(--lt-primary)]" />
            <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
              Install LiveTube App
            </h2>
          </div>
          <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)]">
            {APP_VERSION_LABEL} · Direct Host
          </span>
        </div>
        <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
          Install LiveTube straight from this site onto Android, iOS, or Desktop as a standalone app — no external store or GitHub release download needed.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          {isInstalled ? (
            <div className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Installed on this device</span>
            </div>
          ) : canPromptInstall ? (
            <button
              type="button"
              onClick={() => {
                promptInstall();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90"
            >
              <Download className="w-4 h-4" />
              <span>Install App Now</span>
            </button>
          ) : (
            <div className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] text-xs text-[var(--lt-on-surface-var)]">
              {isIOS
                ? 'In Safari, tap Share → Add to Home Screen to install LiveTube.'
                : 'In Chrome/Edge, open the browser menu (⋮) and select “Install app” or “Add to Home screen”.'}
            </div>
          )}

          {apkAvailable && (
            <a
              href={APK_RELEASE_INFO.downloadUrl}
              download={APK_RELEASE_INFO.apkFileName}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-[var(--lt-outline)] text-sm font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
            >
              <Download className="w-4 h-4" />
              <span>Download APK</span>
            </a>
          )}
        </div>
        {!apkAvailable && (
          <p className="text-[11px] text-[var(--lt-on-surface-var)]">
            Direct APK slot ready at <code className="font-mono-num text-[var(--lt-on-bg)]">{APK_RELEASE_INFO.dropInPath}</code> — drop a signed APK there to enable file downloads automatically.
          </p>
        )}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--lt-on-surface-var)] pt-1">
          <span className="font-mono-num truncate">SHA-256: {APK_RELEASE_INFO.sha256.slice(0, 18)}…</span>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={APK_RELEASE_INFO.metadataUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] font-medium hover:underline"
            >
              version.json
            </a>
            <a
              href={APK_RELEASE_INFO.checksumUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--lt-tertiary)] font-semibold hover:underline"
            >
              SHA256SUMS.txt
            </a>
          </div>
        </div>
      </section>

      {/* What's New in v1.1 */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-3">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-[var(--lt-secondary)]" />
          <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            Release Notes · {APP_VERSION_LABEL}
          </h2>
        </div>
        <ul className="text-xs sm:text-sm text-[var(--lt-on-surface-var)] space-y-1.5 list-disc pl-5">
          <li>Upgraded streaming engine with HTTP Range (206) proxy for smooth native seeking and reliable audio-only background play.</li>
          <li>Smart automatic failover to YouTube No-Cookie Embed & Standard Embed with IFrame state sync for SponsorBlock auto-skip and Auto-Play Next.</li>
          <li>YouTube Pro desktop sidebar (collapsible expanded/compact rail), theater mode, keyboard shortcuts, and chapter jump extraction.</li>
          <li>Full local JSON backup compatibility with LiveTube Android, NewPipe/BravePipe JSON, and YouTube Takeout CSV.</li>
        </ul>
      </section>

      {/* About & Developer Signature Card */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            About & Developer
          </h2>
          <span className="text-xs font-semibold text-[var(--lt-primary)]">Made by Parvez</span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-[var(--lt-primary)] text-white flex items-center justify-center font-bold text-sm shrink-0">
            SMP
          </div>
          <div>
            <div className="text-base font-bold text-[var(--lt-on-bg)]">Salek Masud Parvez</div>
            <div className="text-xs text-[var(--lt-on-surface-var)]">
              AI Engineer · Bangladesh (BD) · LiveTube {APP_VERSION_LABEL}
            </div>
          </div>
        </div>

        <p className="text-xs italic text-[var(--lt-on-surface-var)]">
          This app was made by Parvez.
        </p>

        <div className="space-y-2.5">
          <a
            href="mailto:salekmasudparvez@gmail.com?subject=LiveTube%20Feedback"
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm text-[var(--lt-on-bg)] transition-colors"
          >
            <Mail className="w-4 h-4 text-[var(--lt-primary)] shrink-0" />
            <span>salekmasudparvez@gmail.com</span>
          </a>
          <a
            href="https://salekmasudparvez.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90"
          >
            <Globe className="w-4 h-4" />
            <span>Portfolio: salekmasudparvez.vercel.app</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {showCustomInstance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] p-6 shadow-2xl">
            <h3 className="text-lg font-display font-bold text-[var(--lt-on-bg)] mb-3">
              Custom Piped API URL
            </h3>
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://pipedapi.kavin.rocks"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomInstance(false)}
                className="px-4 py-2 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!customUrl.trim().startsWith('https://')}
                onClick={() => {
                  onUpdateSettings({ apiInstanceUrl: customUrl.trim().replace(/\/+$/, '') });
                  setShowCustomInstance(false);
                }}
                className="px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ToggleRow: React.FC<{
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ title, subtitle, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0">
      <div className="text-sm font-semibold text-[var(--lt-on-bg)]">{title}</div>
      <div className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">{subtitle}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
        checked ? 'bg-[var(--lt-primary)]' : 'bg-[var(--lt-outline)]'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);
