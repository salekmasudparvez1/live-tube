import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileJson,
  Loader2,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  X
} from 'lucide-react';
import { APK_RELEASE_INFO, APP_VERSION_LABEL } from '../services/storage';
import { checkLocalApkAvailable, usePWAInstall } from '../hooks/usePWAInstall';

interface ApkDownloadModalProps {
  open: boolean;
  onClose: () => void;
  onCopyToast?: (msg: string) => void;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({
  open,
  onClose,
  onCopyToast
}) => {
  const [copied, setCopied] = useState(false);
  const [apkStatus, setApkStatus] = useState<'checking' | 'available' | 'missing'>('checking');
  const { canPromptInstall, isInstalled, isIOS, isAndroid, promptInstall } = usePWAInstall();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setApkStatus('checking');
    checkLocalApkAvailable(APK_RELEASE_INFO.downloadUrl).then((exists) => {
      if (!cancelled) setApkStatus(exists ? 'available' : 'missing');
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(APK_RELEASE_INFO.sha256);
      setCopied(true);
      onCopyToast?.('Copied SHA-256 checksum');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopyToast?.(APK_RELEASE_INFO.sha256);
    }
  };

  const handleInstallApp = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      onCopyToast?.('LiveTube installed to your device');
      onClose();
    } else if (outcome === 'dismissed') {
      onCopyToast?.('Install cancelled — you can install anytime');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto lt-scrollbar rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] shadow-2xl"
      >
        {/* Header */}
        <div className="p-5 pb-4 flex items-start justify-between gap-3 border-b border-[var(--lt-outline-var)]">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="LiveTube icon"
              className="w-11 h-11 rounded-2xl shrink-0 border border-[var(--lt-outline-var)]"
            />
            <div>
              <h2 id="install-modal-title" className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
                Get LiveTube App
              </h2>
              <p className="text-xs text-[var(--lt-on-surface-var)]">
                Hosted directly from this app · {APP_VERSION_LABEL}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Primary: Direct PWA App Install (Zero GitHub dependency) */}
          <div className="p-4 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--lt-on-bg)]">
                <Smartphone className="w-4 h-4 text-[var(--lt-primary)]" />
                <span>Install App (Android, iOS &amp; Desktop)</span>
              </div>
              {isInstalled && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Installed
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
              Install LiveTube directly from this site with its own home-screen icon, full-screen standalone window, offline shell caching, and instant updates.
            </p>

            {isInstalled ? (
              <div className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>LiveTube is installed on this device</span>
              </div>
            ) : canPromptInstall ? (
              <button
                type="button"
                onClick={handleInstallApp}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <Download className="w-4 h-4" />
                <span>Install LiveTube Now</span>
              </button>
            ) : isIOS ? (
              <div className="p-3 rounded-lg bg-[var(--lt-bg)] border border-[var(--lt-outline-var)] text-xs text-[var(--lt-on-surface-var)] space-y-1.5">
                <div className="font-semibold text-[var(--lt-on-bg)]">Install on iPhone / iPad (Safari):</div>
                <div className="flex items-center gap-2">
                  <Share className="w-3.5 h-3.5 text-[var(--lt-tertiary)] shrink-0" />
                  <span>1. Tap the <strong>Share</strong> button in Safari.</span>
                </div>
                <div className="flex items-center gap-2">
                  <PlusSquare className="w-3.5 h-3.5 text-[var(--lt-tertiary)] shrink-0" />
                  <span>2. Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[var(--lt-bg)] border border-[var(--lt-outline-var)] text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
                {isAndroid
                  ? 'Tap your browser menu (⋮) in Chrome or Edge and choose “Install app” or “Add to Home screen” to install LiveTube directly.'
                  : 'Open the browser address bar install icon (or Menu → Install LiveTube) in Chrome, Edge, or Brave to install LiveTube on your device.'}
              </div>
            )}
          </div>

          {/* Secondary: Same-Origin APK File Download */}
          <div className="p-4 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline-var)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--lt-on-bg)]">
                Direct APK File ({APK_RELEASE_INFO.apkFileName})
              </span>
              <span className="text-[11px] font-mono-num text-[var(--lt-on-surface-var)]">
                v{APK_RELEASE_INFO.versionName} · {APK_RELEASE_INFO.sizeApprox}
              </span>
            </div>

            {apkStatus === 'checking' && (
              <div className="flex items-center gap-2 text-xs text-[var(--lt-on-surface-var)] py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking local project download…</span>
              </div>
            )}

            {apkStatus === 'available' && (
              <a
                href={APK_RELEASE_INFO.downloadUrl}
                download={APK_RELEASE_INFO.apkFileName}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <Download className="w-4 h-4" />
                <span>Download APK ({APK_RELEASE_INFO.sizeApprox})</span>
              </a>
            )}

            {apkStatus === 'missing' && (
              <div className="p-3 rounded-lg bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] text-xs text-[var(--lt-on-surface-var)] leading-relaxed">
                No compiled APK binary is uploaded to this project yet. Use <strong>Install App</strong> above to install immediately, or drop a signed APK at <code className="font-mono-num text-[var(--lt-on-bg)]">{APK_RELEASE_INFO.dropInPath}</code> to enable direct file downloads here.
              </div>
            )}

            {/* SHA-256 Checksum & Local Files */}
            <div className="p-3 rounded-lg bg-[var(--lt-surface)] border border-[var(--lt-outline-var)]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--lt-tertiary)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  SHA-256 Checksum
                </span>
                <button
                  type="button"
                  onClick={handleCopySha}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)]"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <code className="block font-mono-num text-[10.5px] text-[var(--lt-on-surface-var)] break-all leading-relaxed">
                {APK_RELEASE_INFO.sha256}
              </code>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={APK_RELEASE_INFO.checksumUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>SHA256SUMS.txt</span>
              </a>
              <a
                href={APK_RELEASE_INFO.metadataUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>version.json</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
