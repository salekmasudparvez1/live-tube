import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Globe,
  HardDriveDownload,
  Loader2,
  Mail,
  Server,
  Smartphone,
  Sparkles,
  Upload
} from 'lucide-react';
import {
  DEFAULT_PIPED_INSTANCES,
  PREFERRED_FORMATS,
  PREFERRED_RESOLUTIONS,
  SPONSOR_CATEGORIES,
  ThemeMode,
  UserSettings
} from '../types/models';
import {
  APK_RELEASE_INFO,
  APP_VERSION_LABEL,
  apiRunDiagnostics
} from '../services/storage';
import { YtDlpStatus, checkLocalBridgeStatus } from '../services/offlineStorage';
import { checkLocalApkAvailable, usePWAInstall } from '../hooks/usePWAInstall';
import { downloadTextFile } from '../utils/format';

interface InstanceInfo {
  name: string;
  mode: 'self-hosted' | 'serverless';
  ytDlpAvailable: boolean;
  ytDlpVersion: string | null;
  ffmpegAvailable: boolean;
  hasServerCookies: boolean;
  hasProxy: boolean;
  visitorSessionReady: boolean;
  pipedCompatUrl: string;
}

interface SettingsViewProps {
  settings: UserSettings;
  ytDlpStatus?: YtDlpStatus;
  onRefreshYtDlp?: (bridgeUrl?: string) => Promise<YtDlpStatus>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onToggleSponsorCategory: (key: string) => void;
  onExportFullJson: () => string;
  onExportNewPipeJson: () => string;
  onImportRawText: (rawText: string) => string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  ytDlpStatus,
  onRefreshYtDlp,
  onUpdateSettings,
  onToggleSponsorCategory,
  onExportFullJson,
  onExportNewPipeJson,
  onImportRawText
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [testing, setTesting] = useState(false);
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [diagOk, setDiagOk] = useState<boolean | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [showCustomInstance, setShowCustomInstance] = useState(false);
  const [customUrl, setCustomUrl] = useState(
    settings.apiInstanceUrl === 'self' ? '' : settings.apiInstanceUrl
  );
  const [apkAvailable, setApkAvailable] = useState(false);
  const [instanceInfo, setInstanceInfo] = useState<InstanceInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  useEffect(() => {
    let active = true;
    checkLocalApkAvailable(APK_RELEASE_INFO.downloadUrl).then((ok) => {
      if (active) setApkAvailable(ok);
    });
    fetch('/api/instance/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setInstanceInfo(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const runDiagnostics = async () => {
    setTesting(true);
    setDiagMessage(null);
    setDiagOk(null);
    try {
      const [res] = await Promise.all([
        apiRunDiagnostics(settings.apiInstanceUrl),
        onRefreshYtDlp ? onRefreshYtDlp('') : checkLocalBridgeStatus('')
      ]);
      const ok = Boolean(res.youtube.ok && res.instance.ok);
      setDiagOk(ok);
      const ytText = res.youtube.ok
        ? `YouTube reachable (${res.youtube.latencyMs}ms)`
        : `YouTube error: ${res.youtube.error}`;
      const instText =
        settings.apiInstanceUrl === 'self'
          ? 'Self-instance ready'
          : res.instance.ok
          ? `Backup reachable (${res.instance.latencyMs}ms)`
          : `Backup unavailable: ${res.instance.error}`;
      setDiagMessage(`${ytText} · ${instText}`);
    } catch (e: any) {
      setDiagOk(false);
      setDiagMessage(e?.message || 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleCopySelfUrl = async () => {
    const url =
      instanceInfo?.pipedCompatUrl ||
      (typeof window !== 'undefined' ? `${window.location.origin}/api/piped` : '/api/piped');
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors inside restricted iframes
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

  const selfModeLabel =
    instanceInfo?.mode === 'self-hosted'
      ? 'Self-hosted server'
      : 'Cloud serverless';
  const pipedCompatUrl =
    instanceInfo?.pipedCompatUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/api/piped` : '/api/piped');
  const activeInstanceLabel =
    settings.apiInstanceUrl === 'self'
      ? 'This Server (Built-in)'
      : settings.apiInstanceUrl.replace('https://', '');

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-28 space-y-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[var(--lt-on-bg)]">
            Settings
          </h1>
          <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">
            Self-hosted streaming, quality, and backups
          </p>
        </div>
        <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)]">
          LiveTube {APP_VERSION_LABEL}
        </span>
      </div>

      {/* Self-Hosted YouTube Instance */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Server className="w-5 h-5 text-[var(--lt-primary)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-display font-semibold text-[var(--lt-on-bg)] leading-tight">
                Your Self-Hosted YouTube Instance
              </h2>
              <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">
                {selfModeLabel} · Direct streaming, search, playlists, and Piped-compatible API
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-emerald-400 shrink-0">Active</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[var(--lt-surface-high)]">
            <div className="text-[var(--lt-on-surface-var)]">Video extractor</div>
            <div className="font-semibold text-[var(--lt-on-bg)] mt-0.5 truncate">
              {instanceInfo?.ytDlpAvailable || ytDlpStatus?.ytDlpAvailable
                ? `InnerTube + yt-dlp ${instanceInfo?.ytDlpVersion || ytDlpStatus?.version || ''}`.trim()
                : 'Built-in InnerTube'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--lt-surface-high)]">
            <div className="text-[var(--lt-on-surface-var)]">HD downloads</div>
            <div className="font-semibold text-[var(--lt-on-bg)] mt-0.5">
              {instanceInfo?.ffmpegAvailable || ytDlpStatus?.ffmpegAvailable
                ? 'Ready (1080p MP4)'
                : 'Direct stream'}
            </div>
          </div>
        </div>

        {/* Copyable Piped-compatible endpoint for external apps */}
        <div className="flex items-center gap-2 p-2.5 pl-3.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline-var)]">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-[var(--lt-on-surface-var)]">
              Self-hosted Piped API URL
            </div>
            <div className="text-xs font-mono-num text-[var(--lt-on-bg)] truncate">
              {pipedCompatUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopySelfUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-medium text-[var(--lt-on-bg)] shrink-0 cursor-pointer"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* Source selection */}
        <div className="space-y-2 pt-1">
          <div className="text-xs text-[var(--lt-on-surface-var)]">
            Active source: <span className="font-medium text-[var(--lt-on-bg)]">{activeInstanceLabel}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DEFAULT_PIPED_INSTANCES.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => onUpdateSettings({ apiInstanceUrl: url })}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  settings.apiInstanceUrl === url
                    ? 'bg-[var(--lt-on-bg)] text-[var(--lt-bg)]'
                    : 'bg-[var(--lt-surface-high)] text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-highest)]'
                }`}
              >
                {url === 'self' ? 'This Server (Recommended)' : url.replace('https://', '')}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCustomUrl(settings.apiInstanceUrl === 'self' ? '' : settings.apiInstanceUrl);
                setShowCustomInstance(true);
              }}
              className="px-3.5 py-2 rounded-lg border border-[var(--lt-outline)] text-xs font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] cursor-pointer"
            >
              Custom HTTPS URL
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={testing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-[var(--lt-on-bg)] text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            <span>Test Connection</span>
          </button>
          {diagMessage && (
            <span
              className={`text-xs ${
                diagOk === false ? 'text-[var(--lt-error)]' : 'text-emerald-400'
              }`}
            >
              {diagMessage}
            </span>
          )}
        </div>
      </section>

      {/* Playback Quality & Format */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <h2 className="text-base sm:text-lg font-display font-semibold text-[var(--lt-on-bg)]">
          Playback & Quality
        </h2>

        <div>
          <div className="text-sm font-semibold text-[var(--lt-on-bg)] mb-2">
            Video Format
          </div>
          <div className="flex flex-wrap gap-2">
            {PREFERRED_FORMATS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onUpdateSettings({ preferredFormat: fmt.id })}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
            Default Resolution
          </div>
          <div className="flex flex-wrap gap-2">
            {PREFERRED_RESOLUTIONS.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => onUpdateSettings({ defaultResolution: res.id })}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold font-mono-num transition-colors cursor-pointer ${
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
            title="Background Audio"
            subtitle="Keep playing in the mini-player while browsing."
            checked={settings.backgroundPlayEnabled}
            onChange={(v) => onUpdateSettings({ backgroundPlayEnabled: v })}
          />
          <ToggleRow
            title="Auto-Play Next"
            subtitle="Automatically play the next video in queue when playback ends."
            checked={settings.autoPlayNext}
            onChange={(v) => onUpdateSettings({ autoPlayNext: v })}
          />
        </div>
      </section>

      {/* SponsorBlock & Appearance */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <ToggleRow
          title="SponsorBlock Auto-Skip"
          subtitle="Skip sponsored segments automatically during playback."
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
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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

        <div className="pt-4 border-t border-[var(--lt-outline-var)]">
          <div className="text-sm font-semibold text-[var(--lt-on-bg)] mb-2">Appearance</div>
          <div className="flex gap-2">
            {(['DARK', 'LIGHT', 'SYSTEM'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ themeMode: mode })}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
          <h2 className="text-base sm:text-lg font-display font-semibold text-[var(--lt-on-bg)]">
            Backup & Restore
          </h2>
        </div>
        <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
          Export your subscriptions, playlists, and history as JSON, or import backups and YouTube Takeout CSV files.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              downloadTextFile('livetube_backup.json', onExportFullJson());
              setBackupMessage('Backup exported.');
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Full Backup</span>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadTextFile('livetube_subscriptions_newpipe.json', onExportNewPipeJson());
              setBackupMessage('NewPipe subscriptions exported.');
            }}
            className="px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] cursor-pointer"
          >
            NewPipe JSON
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import File</span>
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
          <p className="text-xs font-medium text-emerald-400 pt-1">{backupMessage}</p>
        )}
      </section>

      {/* Install App */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-[var(--lt-primary)]" />
            <h2 className="text-base sm:text-lg font-display font-semibold text-[var(--lt-on-bg)]">
              Install App
            </h2>
          </div>
          <span className="text-xs font-mono-num text-[var(--lt-on-surface-var)]">
            {APP_VERSION_LABEL}
          </span>
        </div>
        <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
          Install LiveTube onto your phone or desktop for a standalone app experience.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          {isInstalled ? (
            <div className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Installed on this device</span>
            </div>
          ) : canPromptInstall ? (
            <button
              type="button"
              onClick={() => {
                promptInstall();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <HardDriveDownload className="w-4 h-4" />
              <span>Install LiveTube</span>
            </button>
          ) : (
            <div className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] text-xs text-[var(--lt-on-surface-var)]">
              {isIOS
                ? 'In Safari, tap Share → Add to Home Screen.'
                : 'In Chrome or Edge, open the browser menu (⋮) and choose “Install app”.'}
            </div>
          )}

          {apkAvailable && (
            <a
              href={APK_RELEASE_INFO.downloadUrl}
              download={APK_RELEASE_INFO.apkFileName}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--lt-outline)] text-xs font-semibold text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)]"
            >
              <Download className="w-4 h-4" />
              <span>Download APK</span>
            </a>
          )}
        </div>
      </section>

      {/* What's New */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-2.5">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-[var(--lt-secondary)]" />
          <h2 className="text-base font-display font-semibold text-[var(--lt-on-bg)]">
            What&apos;s New · {APP_VERSION_LABEL}
          </h2>
        </div>
        <ul className="text-xs text-[var(--lt-on-surface-var)] space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>Built-in self-hosted YouTube instance with Piped-compatible API at <span className="font-mono-num text-[var(--lt-on-bg)]">/api/piped</span>.</li>
          <li>Instant autoplay player with automatic local yt-dlp fallback and no premature error screens.</li>
          <li>Playlist queue navigation, theater mode, keyboard shortcuts, and SponsorBlock auto-skip.</li>
        </ul>
      </section>

      {/* About & Developer Signature Card */}
      <section className="p-5 rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-display font-semibold text-[var(--lt-on-bg)]">
            About & Developer
          </h2>
          <span className="text-xs font-semibold text-[var(--lt-primary)]">Made by Parvez</span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-[var(--lt-primary)] text-white flex items-center justify-center font-bold text-sm shrink-0">
            SMP
          </div>
          <div>
            <div className="text-sm font-bold text-[var(--lt-on-bg)]">Salek Masud Parvez</div>
            <div className="text-xs text-[var(--lt-on-surface-var)]">
              AI Engineer · Bangladesh (BD) · LiveTube {APP_VERSION_LABEL}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <a
            href="mailto:salekmasudparvez@gmail.com?subject=LiveTube%20Feedback"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-medium text-[var(--lt-on-bg)] transition-colors"
          >
            <Mail className="w-4 h-4 text-[var(--lt-primary)] shrink-0" />
            <span>salekmasudparvez@gmail.com</span>
          </a>
          <a
            href="https://salekmasudparvez.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--lt-primary)] text-white text-xs font-semibold hover:opacity-90"
          >
            <Globe className="w-4 h-4" />
            <span>salekmasudparvez.vercel.app</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {showCustomInstance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] p-6 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-display font-bold text-[var(--lt-on-bg)]">
                Custom Backup Instance URL
              </h3>
              <p className="text-xs text-[var(--lt-on-surface-var)] mt-1">
                Optional external Piped HTTPS endpoint used only if this server cannot fetch a video.
              </p>
            </div>
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://api.piped.private.coffee"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline)] text-sm text-[var(--lt-on-bg)] focus:outline-none focus:ring-2 focus:ring-[var(--lt-tertiary)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomInstance(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-[var(--lt-on-surface-var)] hover:bg-white/10 cursor-pointer"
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
                className="px-5 py-2 rounded-full bg-[var(--lt-primary)] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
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
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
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
