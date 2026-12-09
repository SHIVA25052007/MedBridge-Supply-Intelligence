import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';

export const LoginView: React.FC = () => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in was canceled before completion. Please try again when ready.');
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the sign-in popup. Please allow popups for this site and retry.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to sign in with Google. Please check your connection and try again.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Left: Clinical Mission & Capabilities Summary */}
        <div className="lg:col-span-7 p-8 sm:p-10 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between gap-8">
          <div>
            <div className="inline-flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-teal-700" aria-hidden="true" />
              <span className="text-base font-bold tracking-tight text-slate-900 font-display">
                MedBridge Supply Intelligence
              </span>
            </div>

            <h1 className="mt-6 text-2xl sm:text-3xl font-bold text-slate-900 font-display tracking-tight leading-snug">
              Preventing Essential Medicine Stockouts Before They Happen
            </h1>

            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Sign in to access regional multi-facility stock visibility, predictive runway forecasting, expiry-aware redistribution proposals, and verified AI supply decision support.
            </p>
          </div>

          <div className="space-y-4 pt-6 border-t border-slate-200">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Verified Operator Access & Workspace Isolation
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every facility ledger, transfer authorization, and AI intelligence request is authenticated via verified identity tokens.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ArrowLeftRight className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Cold-Chain & Expiry-Constrained Redistribution
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically matches near-expiry surplus lots to imminent facility shortages while enforcing 2–8°C refrigeration and buffer constraints.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Sign-In Action Panel */}
        <div className="lg:col-span-5 p-8 sm:p-10 bg-slate-50/60 flex flex-col justify-center">
          <div className="space-y-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Authorized Personnel Sign-In
              </div>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                Access Regional Network
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Authenticate with your Google Workspace account to open your persisted healthcare supply workspace.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleGoogleSignIn()}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                />
              </svg>
              <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Protected by verified identity sessions, strict server-side authorization checks, and isolated workspace security rules.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
