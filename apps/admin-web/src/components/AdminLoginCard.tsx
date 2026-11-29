'use client';

import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { resolveApiBaseUrl, RestaurantApiClient } from '@restaurant/api-client';
import { UserRole } from '@restaurant/shared-types';

const loginClient = new RestaurantApiClient({
  baseUrl: () => resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_URL),
});

export interface AdminSessionUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export function AdminLoginCard({
  onSuccess,
}: {
  onSuccess: (user: AdminSessionUser) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginClient.login({ email: email.trim(), password });
      const userObj: AdminSessionUser = {
        id: String(res.user.id),
        email: String(res.user.email),
        fullName: String(res.user.fullName),
        role: String(res.user.role),
      };
      if (userObj.role !== UserRole.ADMIN && userObj.role !== UserRole.MANAGER) {
        setError(
          `Access denied: "${userObj.role}" accounts cannot sign in to the Administration Portal.`,
        );
        return;
      }
      localStorage.setItem('rp_admin_token', res.accessToken);
      localStorage.setItem('rp_admin_user', JSON.stringify(userObj));
      onSuccess(userObj);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid administrator credentials');
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCredentials() {
    setEmail('admin@saffronkitchen.lk');
    setPassword('Admin123!');
    setError(null);
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-orange-600 text-white flex items-center justify-center shrink-0">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Admin Portal Sign-In</h1>
            <p className="text-xs text-slate-500">
              Saffron & Flame Kitchen · Restricted to Admin & Manager roles
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@saffronkitchen.lk"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-orange-600 text-white py-2.5 font-semibold hover:bg-orange-500 disabled:opacity-50 transition"
          >
            {loading ? 'Verifying Credentials...' : 'Sign In to Admin Portal'}
          </button>
        </form>

        {process.env.NODE_ENV !== 'production' && (
          <div className="border-t border-slate-100 pt-4 flex items-center justify-between text-xs">
            <span className="text-slate-500">Local seeded admin:</span>
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="font-semibold text-orange-600 hover:underline"
            >
              Fill Demo Admin Credentials
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
