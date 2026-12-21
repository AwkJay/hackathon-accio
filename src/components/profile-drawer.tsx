'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { CANONICAL_ALLERGENS, CITIES, DIETS } from '@/core/policy/normalize';
import type { NavUser } from '@/components/app-nav';

export function ProfileDrawer({
  user,
  onClose,
  onSaved,
}: {
  user: NavUser;
  onClose: () => void;
  onSaved: (updated: NavUser) => void;
}) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [address, setAddress] = useState(user.delivery_address);
  const [budget, setBudget] = useState(String(user.default_budget_inr));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(a: string) {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a],
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          city,
          diet,
          allergens,
          delivery_address: address,
          default_budget_inr: Number(budget) || 500,
        }),
      });
      const json = (await res.json()) as { user?: NavUser; error?: { message?: string } };
      if (!res.ok || !json.user) {
        setError(json.error?.message || 'Failed to update profile.');
        return;
      }
      onSaved(json.user);
      onClose();
    } catch {
      setError('Network error saving profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30">
      <div
        role="dialog"
        aria-label="Edit dietary profile"
        className="flex h-full w-full max-w-md flex-col border-l border-hairline bg-surface p-6"
      >
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">
              Dietary & Delivery Profile
            </h2>
            <p className="text-xs text-ink-secondary">
              Cookie-only endpoint — MCP tokens cannot edit this.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile editor"
            className="rounded-lg border border-hairline p-1.5 text-ink-secondary hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={save} className="mt-5 flex-1 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-ink-secondary" htmlFor="prof-name">
              Display Name
            </label>
            <input
              id="prof-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary" htmlFor="prof-city">
                City
              </label>
              <select
                id="prof-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary" htmlFor="prof-diet">
                Diet
              </label>
              <select
                id="prof-diet"
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-secondary">
              Strict Allergens (enforced in Postgres)
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {CANONICAL_ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-xs transition-colors ${
                      active
                        ? 'border-crimson bg-crimson-soft text-crimson font-semibold'
                        : 'border-hairline bg-paper text-ink-secondary hover:border-border-strong'
                    }`}
                  >
                    {active ? `✕ ${a}` : a}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary" htmlFor="prof-budget">
              Default Budget (₹)
            </label>
            <input
              id="prof-budget"
              type="number"
              min={50}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 font-mono text-sm font-tabular"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary" htmlFor="prof-addr">
              Delivery Address
            </label>
            <textarea
              id="prof-addr"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Changing address automatically invalidates any open confirmation_id cart hash.
            </p>
          </div>

          {error && (
            <p className="rounded-lg bg-crimson-soft px-3 py-2 text-xs text-crimson">{error}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-terracotta px-4 py-2.5 text-sm font-semibold text-white hover:bg-terracotta-hover disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </div>
    </div>
  );
}
