import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { DEMO_OPERATOR_ROLES } from '../utils/validation';

export interface DemoOperator {
  operatorId: string;
  displayName: string;
  role: string;
}

export interface DemoSession {
  token: string;
  operator: DemoOperator;
}

interface LoginViewProps {
  onLoginSuccess: (session: DemoSession) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [displayName, setDisplayName] = useState('Dr. Samira Khan');
  const [role, setRole] = useState<string>(DEMO_OPERATOR_ROLES[0]);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDemoSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setError('Please enter an operator name (at least 2 characters).');
      return;
    }

    setSigningIn(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: trimmed,
          role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.token || !data?.operator) {
        throw new Error(data?.error || 'Unable to start demo session.');
      }
      onLoginSuccess({
        token: data.token,
        operator: data.operator,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to start demo session. Please check your connection and retry.'
      );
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
              Sign in to the demo operations console to inspect regional multi-facility stock levels, forecast stockout runways, execute expiry-aware redistribution proposals, and run AI supply decision analysis.
            </p>
          </div>

          <div className="space-y-4 pt-6 border-t border-slate-200">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Signed Operator Session & Protected AI Endpoints
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Demo sign-in issues a server-signed HMAC session token to authorize AI decision intelligence, semantic matching, and deep supply research calls.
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

        {/* Right: Demo Sign-In Action Panel */}
        <div className="lg:col-span-5 p-8 sm:p-10 bg-slate-50/60 flex flex-col justify-center">
          <form onSubmit={(e) => void handleDemoSignIn(e)} className="space-y-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Demo Operator Sign-In
              </div>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                Access Regional Network
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Enter an operator profile or use the pre-configured pharmacist credentials to launch the interactive simulation.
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

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="demo-operator-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Operator Name
                </label>
                <input
                  id="demo-operator-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  placeholder="Dr. Samira Khan"
                />
              </div>

              <div>
                <label
                  htmlFor="demo-operator-role"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Clinical Role
                </label>
                <select
                  id="demo-operator-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {DEMO_OPERATOR_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{signingIn ? 'Starting Demo Session...' : 'Enter Demo Workspace'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Demo mode runs with pre-seeded regional facility inventory and enforces server-side session token verification on AI routes.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};
