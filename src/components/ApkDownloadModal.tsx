import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
  Smartphone,
  X
} from 'lucide-react';
import { APK_RELEASE_INFO } from '../services/storage';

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

  if (!open) return null;

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(APK_RELEASE_INFO.sha256);
      setCopied(true);
      onCopyToast?.('Copied APK SHA-256 checksum');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopyToast?.(APK_RELEASE_INFO.sha256);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="apk-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-5 pb-4 flex items-start justify-between gap-3 border-b border-[var(--lt-outline-var)]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--lt-primary)]/15 text-[var(--lt-primary)] flex items-center justify-center shrink-0">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h2 id="apk-modal-title" className="text-lg font-display font-bold text-[var(--lt-on-bg)]">
                Download LiveTube APK
              </h2>
              <p className="text-xs text-[var(--lt-on-surface-var)]">
                Android {APK_RELEASE_INFO.versionName} · {APK_RELEASE_INFO.sizeApprox} · {APK_RELEASE_INFO.minAndroid}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[var(--lt-on-surface-var)] leading-relaxed">
            Install the native Android app for background Media3 playback with the screen off, system Picture-in-Picture, offline downloads, and local Room database privacy.
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)]">
              <div className="text-[var(--lt-on-surface-var)]">File</div>
              <div className="font-mono-num font-semibold text-[var(--lt-on-bg)] mt-0.5 truncate">
                {APK_RELEASE_INFO.apkFileName}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)]">
              <div className="text-[var(--lt-on-surface-var)]">Package ID</div>
              <div className="font-mono-num font-semibold text-[var(--lt-on-bg)] mt-0.5 truncate">
                {APK_RELEASE_INFO.packageId}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--lt-bg)] border border-[var(--lt-outline-var)]">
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

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <a
              href={APK_RELEASE_INFO.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={APK_RELEASE_INFO.apkFileName}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[var(--lt-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <Download className="w-4 h-4" />
              <span>Download APK ({APK_RELEASE_INFO.sizeApprox})</span>
            </a>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={APK_RELEASE_INFO.releasesPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>GitHub Releases</span>
              </a>
              <a
                href={APK_RELEASE_INFO.checksumUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-xs font-semibold text-[var(--lt-on-bg)] transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>SHA256SUMS.txt</span>
              </a>
            </div>
          </div>

          <p className="text-[11px] text-[var(--lt-on-surface-var)] text-center">
            Tip: Enable “Install unknown apps” for your browser on Android to install the APK.
          </p>
        </div>
      </div>
    </div>
  );
};
