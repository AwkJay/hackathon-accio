'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { CITIES, DIETS } from '@/core/policy/normalize';

const DEMO_USERS = [
  {
    email: 'priya@twiggy.demo',
    label: 'Priya Sharma',
    meta: 'Bengaluru · veg · no peanut · ₹500',
  },
  {
    email: 'arjun@twiggy.demo',
    label: 'Arjun Mehta',
    meta: 'Mumbai · jain · no gluten · ₹600',
  },
  {
    email: 'meera@twiggy.demo',
    label: 'Meera Iyer',
    meta: 'Chennai · nonveg · no shellfish · ₹800',
  },
];

export function AuthPanel({
  initialMode = 'login',
  headingLevel = 'h1',
  onSuccess,
}: {
  initialMode?: 'login' | 'signup' | 'guest';
  headingLevel?: 'h1' | 'h2';
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup' | 'guest'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState('');
  const [address, setAddress] = useState('14 Church Street, Bengaluru');
  const [budget, setBudget] = useState('500');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        mode === 'guest'
          ? '/api/auth/guest'
          : mode === 'login'
            ? '/api/auth/login'
            : '/api/auth/signup';
      const payload =
        mode === 'guest'
          ? {
              city,
              diet,
              allergens: allergens
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              budget: Number(budget) || 500,
            }
          : mode === 'login'
            ? { email, password }
            : {
                email,
                password,
                name,
                city,
                diet,
                allergens: allergens
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
                delivery_address: address,
                default_budget_inr: Number(budget) || 500,
              };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message || 'Authentication failed.');
        return;
      }
      onSuccess();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoLogin(demoEmail: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: demoEmail,
          password: 'TwiggyDemo!2026',
        }),
      });
      if (!res.ok) {
        setError('Demo account login failed.');
        return;
      }
      onSuccess();
    } catch {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="surface-elevated w-full max-w-md rounded-2xl border border-hairline bg-surface p-6">
      <div className="flex items-start justify-between border-b border-hairline pb-4">
        <div>
          {headingLevel === 'h1' ? (
            <h1 className="text-[22px] font-semibold tracking-tight text-ink">
              {mode === 'guest'
                ? 'Try Genie as a guest'
                : mode === 'login'
                  ? 'Sign in to Genie'
                  : 'Create your profile'}
            </h1>
          ) : (
            <h2 className="text-[22px] font-semibold tracking-tight text-ink">
              {mode === 'guest'
                ? 'Try Genie as a guest'
                : mode === 'login'
                  ? 'Sign in to Genie'
                  : 'Create your profile'}
            </h2>
          )}
          <p className="mt-1 text-xs text-ink-secondary">
            {mode === 'guest'
              ? 'Isolated cart & profile — no signup needed, auto-deleted after 48h.'
              : 'Start as an isolated guest, pick a demo profile, or sign in.'}
          </p>
        </div>
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />
      </div>

      <div
        role="tablist"
        aria-label="Authentication mode"
        className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-subtle p-1 text-xs font-medium"
      >
        {(
          [
            ['login', 'Sign in'],
            ['guest', 'Try as guest'],
            ['signup', 'Sign up'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => {
              setMode(key);
              setError(null);
            }}
            className={`rounded-md px-2 py-1.5 transition-colors ${
              mode === key
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'login' && (
      <div className="mt-4 space-y-2">
        <p className="text-xs font-medium text-ink-secondary">
          One-click demo accounts
        </p>
        <div className="grid gap-2">
          {DEMO_USERS.map((d) => (
            <button
              key={d.email}
              type="button"
              disabled={loading}
              onClick={() => quickDemoLogin(d.email)}
              className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-paper px-3 py-2.5 text-left transition-colors hover:border-terracotta hover:bg-surface disabled:opacity-60"
            >
              <span className="text-[13px] font-medium text-ink">{d.label}</span>
              <span className="text-[11px] text-ink-secondary">{d.meta}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-ink-muted">
          Password for manual login:{' '}
          <code className="rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink">
            TwiggyDemo!2026
          </code>
        </p>
      </div>
      )}

      <form onSubmit={submitCredentials} className="mt-4 space-y-3 border-t border-hairline pt-4">
        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-name">
              Full name
            </label>
            <input
              id="auth-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink"
              placeholder="Asha Rao"
            />
          </div>
        )}
        {mode !== 'guest' && (
          <>
            <div>
              <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-pw">
                Password
              </label>
              <input
                id="auth-pw"
                type="password"
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink"
                placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
              />
            </div>
          </>
        )}

        {(mode === 'signup' || mode === 'guest') && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-city">
                  City
                </label>
                <select
                  id="auth-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-paper px-2.5 py-2 text-sm text-ink"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-diet">
                  Diet
                </label>
                <select
                  id="auth-diet"
                  value={diet}
                  onChange={(e) => setDiet(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-paper px-2.5 py-2 text-sm text-ink"
                >
                  {DIETS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-all">
                  Allergens (csv)
                </label>
                <input
                  id="auth-all"
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-paper px-2.5 py-2 text-sm text-ink"
                  placeholder="peanut, soy"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-bud">
                  Budget (₹)
                </label>
                <input
                  id="auth-bud"
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-paper px-2.5 py-2 font-mono text-sm font-tabular text-ink"
                />
              </div>
            </div>
            {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-ink-secondary" htmlFor="auth-addr">
                Delivery address
              </label>
              <input
                id="auth-addr"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink"
              />
            </div>
            )}
          </>
        )}

        {error && (
          <p className="rounded-lg border border-crimson/30 bg-crimson-soft px-3 py-2 text-xs text-crimson">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-terracotta px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-terracotta-hover disabled:opacity-60"
        >
          {loading
            ? 'Please wait…'
            : mode === 'guest'
              ? 'Start guest session'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account & start'}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-ink-secondary">
        {mode === 'guest' ? 'No password required — or ' : mode === 'login' ? 'New here? ' : 'Already have an account? '}
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'signup' ? 'login' : mode === 'guest' ? 'login' : 'guest');
            setError(null);
          }}
          className="font-semibold text-terracotta hover:underline"
        >
          {mode === 'login' ? 'Try as guest' : 'Sign in'}
        </button>
      </p>
    </div>
  );
}
