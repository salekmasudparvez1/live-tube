import React, { useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { YouTubeAccountProfile } from '../types/models';

interface AuthViewProps {
  profile: YouTubeAccountProfile;
  onSaveProfile: (profile: YouTubeAccountProfile) => void;
  onBack: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ profile, onSaveProfile, onBack }) => {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [handle, setHandle] = useState(profile.emailOrHandle || '');

  return (
    <div className="max-w-lg mx-auto px-4 py-8 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--lt-on-surface-var)] hover:text-[var(--lt-on-bg)] hover:bg-[var(--lt-surface-high)] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div className="rounded-2xl bg-[var(--lt-surface)] border border-[var(--lt-outline-var)] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[var(--lt-tertiary-container)] text-[var(--lt-on-tertiary-container)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-[var(--lt-on-bg)]">
              Local LiveTube Profile
            </h1>
            <div className="flex items-center gap-1.5 text-xs text-[var(--lt-on-surface-var)]">
              <Lock className="w-3 h-3 text-[var(--lt-tertiary)]" />
              <span>Stored privately in this browser</span>
            </div>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[var(--lt-on-surface-var)] leading-relaxed">
          LiveTube works with zero Google login. On web browsers, embedded Google cookie sign-in is blocked by browser security policies, so you can optionally set a local display name for your device profile below. Your subscriptions, playlists, and watch history stay private on this device.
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
