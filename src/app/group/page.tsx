'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Users } from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';

interface GroupSummary {
  id: string;
  code: string;
  title: string;
  city: string;
  restaurantId: string;
  status: string;
}

export default function GroupLauncherPage() {
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [restId, setRestId] = useState('R001');
  const [title, setTitle] = useState('Team Lunch');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) {
          setUser(j.user);
          return fetch('/api/groups').then((gr) => (gr.ok ? gr.json() : { groups: [] }));
        }
        return null;
      })
      .then((gj: { groups?: GroupSummary[] } | null) => {
        if (gj?.groups) setGroups(gj.groups);
      });
  }, []);

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ restaurant_id: restId, title }),
    });
    const j = (await res.json()) as { code?: string; error?: { message?: string } };
    if (!res.ok || !j.code) {
      setError(j.error?.message || 'Sign in first to start a group order.');
      return;
    }
    router.push(`/group/${j.code}`);
  }

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <div className="border-b border-hairline pb-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-terracotta">
            Bonus · Group Allergen Intersection
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink">
            Group Orders
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Share a link so friends add dishes with their own diets and allergens.
            Genie flags cross-member allergen conflicts automatically.
          </p>
        </div>

        <form onSubmit={createGroup} className="space-y-3 rounded-xl border border-hairline bg-surface p-5">
          <h2 className="font-display text-lg font-semibold text-ink">Start a new group link</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-ink-secondary" htmlFor="grp-title">
                Group Title
              </label>
              <input
                id="grp-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-ink-secondary" htmlFor="grp-rest">
                Restaurant ID
              </label>
              <input
                id="grp-rest"
                value={restId}
                onChange={(e) => setRestId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-paper px-3 py-2 font-mono text-sm"
                placeholder="R001"
              />
            </div>
          </div>
          {error && <p className="text-xs text-crimson">{error}</p>}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover"
          >
            <Users className="h-3.5 w-3.5" /> Create Shareable Link
          </button>
        </form>

        {groups.length > 0 && (
          <ul className="space-y-2">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/group/${g.code}`}
                  className="flex items-center justify-between rounded-xl border border-hairline bg-surface p-4 hover:border-terracotta"
                >
                  <div>
                    <p className="font-display text-base font-semibold text-ink">{g.title}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      /group/{g.code} · {g.restaurantId} · {g.city}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald">
                    {g.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
