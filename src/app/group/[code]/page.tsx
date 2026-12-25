'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Copy, ShoppingBag } from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';
import { DietMark } from '@/components/diet-mark';
import { DIETS } from '@/core/policy/normalize';

interface GroupDto {
  code: string;
  title: string;
  city: string;
  status: string;
  restaurant: { id: string; name: string; cuisine: string } | null;
  participants: Array<{ name: string; diet: string; allergens: string[] }>;
  intersection: { strictestDiet: string; unionAllergens: string[] };
  items: Array<{
    id: string;
    member_name: string;
    dish_id: string;
    dish_name: string;
    quantity: number;
    line_total_inr: number;
    safe_for_everyone: boolean;
    conflicting_members: Array<{ name: string; reasons: string[] }>;
  }>;
  member_totals?: Array<{
    member_name: string;
    diet: string;
    item_count: number;
    subtotal_inr: number;
    share_of_subtotal_pct: number;
  }>;
  delivery_fee_inr?: number;
  grand_total_inr?: number;
  total_inr: number;
  requires_high_value_confirm: boolean;
}

interface MenuDish {
  id: string;
  name: string;
  price_inr: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
}

export default function GroupDetailPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [group, setGroup] = useState<GroupDto | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [memberName, setMemberName] = useState('');
  const [memberDiet, setMemberDiet] = useState('veg');
  const [memberAllergens, setMemberAllergens] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const code = params?.code;

  const loadGroup = useCallback(async () => {
    if (!code) return;
    const r = await fetch(`/api/groups/${encodeURIComponent(code)}`);
    if (!r.ok) return;
    const g = (await r.json()) as GroupDto;
    setGroup(g);
    if (g.restaurant && menu.length === 0) {
      const mr = await fetch(`/api/restaurants/${g.restaurant.id}?limit=30`);
      if (mr.ok) {
        const mj = (await mr.json()) as { dishes: MenuDish[] };
        setMenu(mj.dishes);
      }
    }
  }, [code, menu.length]);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) {
          setUser(j.user);
          setMemberName(j.user.name);
          setMemberDiet(j.user.diet);
          setMemberAllergens(j.user.allergens.join(', '));
        }
      });
    const kickoff = setTimeout(() => {
      void loadGroup();
    }, 0);
    const id = setInterval(() => {
      void loadGroup();
    }, 4000);
    return () => {
      clearTimeout(kickoff);
      clearInterval(id);
    };
  }, [loadGroup]);

  async function addDish(dishId: string) {
    if (!memberName.trim() || !params?.code) {
      setNote('Enter your name before adding a dish.');
      return;
    }
    const r = await fetch(`/api/groups/${encodeURIComponent(params.code)}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        member_name: memberName.trim(),
        member_diet: memberDiet,
        member_allergens: memberAllergens
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        dish_id: dishId,
        quantity: 1,
      }),
    });
    if (r.ok) {
      setGroup((await r.json()) as GroupDto);
      setNote('Added to group cart!');
    }
  }

  async function importToHostCart() {
    if (!params?.code) return;
    const r = await fetch(`/api/groups/${encodeURIComponent(params.code)}/import`, {
      method: 'POST',
    });
    const j = (await r.json()) as { imported_count?: number; error?: { message?: string } };
    if (!r.ok) {
      setNote(j.error?.message || 'Sign in as host to import.');
      return;
    }
    router.push('/');
  }

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {group ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
              <div>
                <p className="font-mono text-[11px] text-terracotta">
                  Group Code: {group.code} · {group.restaurant?.name}
                </p>
                <h1 className="mt-1 font-display text-3xl font-semibold text-ink">
                  {group.title}
                </h1>
                <p className="mt-1 font-mono text-xs text-ink-secondary">
                  Strictest diet: <strong className="text-emerald">{group.intersection.strictestDiet}</strong> ·
                  Union allergens:{' '}
                  <strong className="text-crimson">
                    {group.intersection.unionAllergens.join(', ') || 'none'}
                  </strong>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    setNote('Shareable link copied!');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-medium"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </button>
                <button
                  type="button"
                  onClick={importToHostCart}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-terracotta px-3 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover"
                >
                  <ShoppingBag className="h-3.5 w-3.5" /> Import &amp; Preview (₹{group.total_inr})
                </button>
              </div>
            </div>

            {note && (
              <p className="rounded-lg bg-emerald-soft px-3 py-2 text-xs text-emerald">{note}</p>
            )}

            {group.requires_high_value_confirm && (
              <p className="flex items-center gap-2 rounded-lg bg-crimson-soft px-3 py-2 text-xs font-medium text-crimson">
                <AlertTriangle className="h-4 w-4" />
                Combined total ₹{group.total_inr} exceeds ₹2,000 — host checkout will enforce double confirmation.
              </p>
            )}

            <div className="grid gap-6 md:grid-cols-2">
              <section className="space-y-3 rounded-xl border border-hairline bg-surface p-4">
                <h2 className="font-display text-lg font-semibold text-ink">Your Profile</h2>
                <input
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={memberDiet}
                    onChange={(e) => setMemberDiet(e.target.value)}
                    className="rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
                  >
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    value={memberAllergens}
                    onChange={(e) => setMemberAllergens(e.target.value)}
                    placeholder="allergens (csv)"
                    className="rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
                  />
                </div>
                <h3 className="pt-2 text-xs font-semibold text-ink-secondary">
                  Group Cart ({group.items.length})
                </h3>
                <ul className="space-y-2">
                  {group.items.map((item) => (
                    <li key={item.id} className="rounded-lg border border-hairline bg-paper p-2.5 text-xs">
                      <div className="flex justify-between font-medium text-ink">
                        <span>
                          {item.quantity}× {item.dish_name}{' '}
                          <span className="text-ink-muted">({item.member_name})</span>
                        </span>
                        <span className="font-mono font-tabular">₹{item.line_total_inr}</span>
                      </div>
                      {!item.safe_for_everyone && (
                        <p className="mt-1 text-[11px] font-medium text-turmeric">
                          ⚠ Conflicts with:{' '}
                          {item.conflicting_members.map((m) => m.name).join(', ')} — keep separate
                        </p>
                      )}
                    </li>
                  ))}
                </ul>

                {group.member_totals && group.member_totals.length > 0 && (
                  <div className="mt-3 rounded-lg border border-hairline bg-paper p-3">
                    <div className="flex items-baseline justify-between gap-2 pb-2">
                      <h3 className="text-xs font-semibold text-ink">
                        Bill split · Who owes what
                      </h3>
                      <span className="font-mono text-[10px] font-tabular text-ink-muted">
                        + ₹{group.delivery_fee_inr ?? 0} delivery
                      </span>
                    </div>
                    <ul className="divide-y divide-hairline">
                      {group.member_totals.map((m) => (
                        <li
                          key={m.member_name}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium text-ink">{m.member_name}</span>
                            <span className="rounded bg-emerald-soft px-1.5 py-0.5 font-mono text-[10px] capitalize text-emerald">
                              {m.diet}
                            </span>
                            <span className="font-mono text-[10px] text-ink-muted">
                              {m.item_count} {m.item_count === 1 ? 'item' : 'items'}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-baseline gap-2 font-mono font-tabular">
                            <span className="text-[10px] text-ink-muted">
                              {m.share_of_subtotal_pct}%
                            </span>
                            <span className="font-semibold text-ink">₹{m.subtotal_inr}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex items-center justify-between border-t border-hairline pt-2 text-xs font-semibold text-ink">
                      <span>Combined total</span>
                      <span className="font-mono font-tabular">
                        ₹{group.grand_total_inr ?? group.total_inr}
                      </span>
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-2 rounded-xl border border-hairline bg-surface p-4">
                <h2 className="font-display text-lg font-semibold text-ink">Menu</h2>
                <ul className="max-h-[520px] space-y-2 overflow-y-auto">
                  {menu.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-paper p-2.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 font-medium text-ink">
                          <DietMark vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                          {d.name}
                        </div>
                        <p className="font-mono text-[10px] text-ink-muted">
                          {d.id} · ₹{d.price_inr}
                          {d.allergens.length > 0 ? ` · ${d.allergens.join(', ')}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addDish(d.id)}
                        className="rounded-lg bg-ink px-2.5 py-1 text-[11px] font-semibold text-paper"
                      >
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-secondary">Loading group order…</p>
        )}
      </main>
    </div>
  );
}
