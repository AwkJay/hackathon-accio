'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppNav, type NavUser } from '@/components/app-nav';

interface OrderSummary {
  order_id: string;
  status: string;
  restaurant_name: string;
  total_inr: number;
  eta_minutes: number;
  placed_at: string;
  items: Array<{ name: string; quantity: number }>;
}

export default function OrdersPage() {
  const [user, setUser] = useState<NavUser | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) setUser(j.user);
      });
    fetch('/api/orders')
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((j: { orders?: OrderSummary[] }) => setOrders(j.orders ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="border-b border-hairline pb-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-terracotta">
            Live Order History
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink">Your Orders</h1>
        </div>

        {loading ? (
          <p className="mt-6 text-sm text-ink-secondary">Loading orders…</p>
        ) : orders.length === 0 ? (
          <div className="mt-6 rounded-xl border border-hairline bg-surface p-8 text-center">
            <p className="text-sm text-ink-secondary">
              {user ? 'No orders yet. Start in the Genie Studio!' : 'Sign in to view your orders.'}
            </p>
            <Link
              href={user ? '/' : '/login'}
              className="mt-4 inline-block rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white"
            >
              {user ? 'Open Studio' : 'Sign in'}
            </Link>
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {orders.map((o) => (
              <li key={o.order_id}>
                <Link
                  href={`/orders/${o.order_id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface p-4 transition-colors hover:border-terracotta"
                >
                  <div>
                    <p className="font-mono text-[11px] text-ink-muted">{o.order_id}</p>
                    <h2 className="font-display text-lg font-semibold text-ink">
                      {o.restaurant_name}
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-full bg-subtle px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink">
                      {o.status}
                    </span>
                    <p className="mt-1 font-mono text-sm font-semibold font-tabular text-ink">
                      ₹{o.total_inr}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
