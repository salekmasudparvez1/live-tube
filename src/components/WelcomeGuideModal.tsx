import React, { useEffect } from 'react';
import { Bell, Search, ShieldCheck, X } from 'lucide-react';

export const WELCOME_GUIDE_STORAGE_KEY = 'livetube_welcome_seen_v1';

interface WelcomeGuideModalProps {
  open: boolean;
  onClose: () => void;
  onFindChannel: () => void;
}

export const WelcomeGuideModal: React.FC<WelcomeGuideModalProps> = ({
  open,
  onClose,
  onFindChannel
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lt-welcome-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] shadow-2xl overflow-hidden font-['Noto_Sans_Bengali','Plus_Jakarta_Sans',sans-serif]"
      >
        {/* Top Header */}
        <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-3 border-b border-[var(--lt-outline-var)]/70">
          <div className="flex items-center gap-3 min-w-0">
            <svg viewBox="0 0 64 44" className="w-10 h-7 shrink-0" aria-hidden="true">
              <rect width="64" height="44" rx="12" fill="#FF0033" />
              <path d="M25 13l18 9-18 9V13z" fill="#FFFFFF" />
            </svg>
            <div className="min-w-0">
              <h2
                id="lt-welcome-title"
                className="text-lg font-bold text-[var(--lt-on-bg)] leading-snug"
              >
                LiveTube-এ স্বাগতম!
              </h2>
              <p className="text-xs text-[var(--lt-on-surface-var)] mt-0.5">
                ব্যবহার করার সহজ ২টি ধাপ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2 Simple Steps in Bangla */}
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3.5 p-4 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)]">
            <div className="w-9 h-9 rounded-full bg-[var(--lt-primary)] text-white flex items-center justify-center shrink-0 font-bold text-sm">
              ১
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--lt-on-bg)]">
                <Search className="w-4 h-4 text-[var(--lt-primary)] shrink-0" />
                <span>প্রথমে আপনার পছন্দের চ্যানেল খুঁজুন</span>
              </div>
              <p className="text-[13px] text-[var(--lt-on-surface-var)] leading-relaxed mt-1">
                আপনি যে চ্যানেলের ভিডিও দেখতে চান, সার্চ বারে সেই চ্যানেলটির নাম লিখে প্রথমে খুঁজে বের করুন।
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 p-4 rounded-xl bg-[var(--lt-surface-high)] border border-[var(--lt-outline-var)]">
            <div className="w-9 h-9 rounded-full bg-[var(--lt-primary)] text-white flex items-center justify-center shrink-0 font-bold text-sm">
              ২
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--lt-on-bg)]">
                <Bell className="w-4 h-4 text-[var(--lt-primary)] shrink-0" />
                <span>চ্যানেল সাবস্ক্রাইব করুন (লগইন লাগবে না)</span>
              </div>
              <p className="text-[13px] text-[var(--lt-on-surface-var)] leading-relaxed mt-1">
                পছন্দের চ্যানেলগুলো সাবস্ক্রাইব করে রাখুন। এরপর <span className="font-semibold text-[var(--lt-on-bg)]">Subscriptions</span> ট্যাবে গেলেই শুধু ওই চ্যানেলগুলোর ভিডিও দেখতে পাবেন।
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--lt-bg)] text-[12px] text-[var(--lt-on-surface-var)]">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>সাধারণ ভিডিও দেখার জন্য কোনো লগইনের প্রয়োজন নেই — সবকিছু আপনার ডিভাইসেই সেভ থাকে।</span>
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 pb-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-[var(--lt-surface-high)] hover:bg-[var(--lt-surface-highest)] text-sm font-semibold text-[var(--lt-on-bg)] transition-colors"
          >
            বুঝেছি, শুরু করুন
          </button>
          <button
            type="button"
            onClick={onFindChannel}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[var(--lt-primary)] hover:opacity-90 text-sm font-semibold text-white transition-opacity"
          >
            <Search className="w-4 h-4" />
            <span>চ্যানেল খুঁজুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
