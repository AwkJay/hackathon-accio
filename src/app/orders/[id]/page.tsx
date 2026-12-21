'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FastForward, XCircle } from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';

interface OrderDetail {
  order_id: string;
  status: string;
  restaurant_name: string;
  total_inr: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  delivery_address: string;
  eta_minutes: number;
  progress_pct: number;
  next_status_in_seconds: number | null;
  can_cancel: boolean;
  items: Array<{ dish_id: string; name: string; quantity: number; line_total_inr: number }>;
  events: Array<{ id: string; status: string; note: string; occurred_at: string }>;
}

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) setUser(j.user);
      });
  }, []);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/');
  }

  useEffect(() => {
    if (!params?.id) return;
    let closedByTerminal = false;
    let retries = 0;
    const source = new EventSource(`/api/orders/${encodeURIComponent(params.id)}/stream`);
    source.onmessage = (event) => {
      retries = 0;
      try {
        const parsed = JSON.parse(event.data) as OrderDetail;
        setOrder(parsed);
        if (parsed.status === 'DELIVERED' || parsed.status === 'CANCELLED') {
          closedByTerminal = true;
          source.close();
        }
      } catch {
        // ignore malformed chunk
      }
    };
    source.addEventListener('reconnect', () => {
      // Server cleanly closed at 55s serverless window; let browser EventSource reconnect
      retries = 0;
    });
    source.onerror = () => {
      if (closedByTerminal) return;
      retries += 1;
      fetch(`/api/orders/${encodeURIComponent(params.id)}`)
        .then(async (r) => {
          if (!r.ok) {
            const j = (await r.json()) as { error?: { message?: string } };
            setError(j.error?.message || 'Order not found.');
            closedByTerminal = true;
            source.close();
            return;
          }
          const latest = (await r.json()) as OrderDetail;
          setOrder(latest);
          if (latest.status === 'DELIVERED' || latest.status === 'CANCELLED') {
            closedByTerminal = true;
            source.close();
          }
        })
        .catch(() => {});
      if (retries >= 6) {
        source.close();
      }
    };
    return () => {
      closedByTerminal = true;
      source.close();
    };
  }, [params?.id]);

  async function advance() {
    if (!order) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/orders/${order.order_id}/advance`, { method: 'POST' });
      if (r.ok) setOrder((await r.json()) as OrderDetail);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!order) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/orders/${order.order_id}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled from tracking UI' }),
      });
      if (!r.ok) {
        const j = (await r.json()) as { error?: { message?: string } };
        setError(j.error?.message || 'Cannot cancel this order.');
        return;
      }
      const fresh = await fetch(`/api/orders/${order.order_id}`);
      if (fresh.ok) setOrder((await fresh.json()) as OrderDetail);
    } finally {
      setBusy(false);
    }
  }

  const stageIdx = order ? STAGES.indexOf(order.status) : -1;

  const badgeTone =
    order?.status === 'CANCELLED'
      ? 'bg-crimson-soft text-crimson'
      : order?.status === 'DELIVERED'
        ? 'bg-emerald-soft text-emerald'
        : 'bg-subtle text-ink';

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} onLogout={user ? handleLogout : undefined} />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to orders
        </Link>

        {error && (
          <p className="mt-4 rounded-lg bg-crimson-soft px-4 py-3 text-xs text-crimson">
            {error}
          </p>
        )}

        {order && (
          <div className="surface-elevated mt-4 space-y-5 rounded-2xl border border-hairline bg-surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
              <div>
                <p className="font-mono text-xs text-ink-muted">
                  {order.order_id}
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
                  {order.restaurant_name}
                </h1>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Delivering to {order.delivery_address}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 font-mono text-xs font-medium uppercase ${badgeTone}`}>
                {order.status}
              </span>
            </div>

            {order.status === 'CANCELLED' && (
              <p className="rounded-lg border border-crimson/20 bg-crimson-soft px-3.5 py-2.5 text-xs text-crimson">
                Order cancelled. Simulated refund of{' '}
                <strong className="font-mono font-tabular">₹{order.total_inr}</strong> initiated (demo mode).
              </p>
            )}

            {order.status !== 'CANCELLED' && (
              <div>
                <div className="grid grid-cols-5 gap-1.5">
                  {STAGES.map((stage, i) => (
                    <div key={stage} className="space-y-1">
                      <div
                        className={`h-2 rounded-full ${
                          i <= stageIdx ? 'bg-terracotta' : 'bg-hairline'
                        }`}
                      />
                      <p className="truncate font-mono text-[9px] text-ink-secondary">
                        {stage.replaceAll('_', ' ')}
                      </p>
                    </div>
                  ))}
                </div>
                {order.next_status_in_seconds !== null && (
                  <p className="mt-2 font-mono text-[11px] text-ink-muted font-tabular">
                    Next transition in ~{order.next_status_in_seconds}s (deterministic timestamp simulator)
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={advance}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-paper px-3 py-2 text-xs font-semibold text-ink hover:border-border-strong disabled:opacity-50"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  Advance Stage (Demo)
                </button>
              )}
              <button
                type="button"
                disabled={busy || !order.can_cancel}
                onClick={cancel}
                title={
                  order.can_cancel
                    ? 'Cancel this order'
                    : `Cannot cancel in status ${order.status}`
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-crimson/30 bg-crimson-soft px-3 py-2 text-xs font-semibold text-crimson disabled:cursor-not-allowed disabled:opacity-40"
              >
                <XCircle className="h-3.5 w-3.5" />
                {order.can_cancel ? 'Cancel Order' : `Cancel disabled (${order.status})`}
              </button>
            </div>

            <div className="border-t border-hairline pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Items &amp; Total
              </h2>
              <ul className="mt-2 space-y-1 text-xs">
                {order.items.map((item) => (
                  <li key={item.dish_id} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.name}{' '}
                      <span className="font-mono text-ink-muted">({item.dish_id})</span>
                    </span>
                    <span className="font-mono font-tabular">₹{item.line_total_inr}</span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-hairline pt-2 font-semibold">
                  <span>Total</span>
                  <span className="font-mono font-tabular">₹{order.total_inr}</span>
                </li>
              </ul>
            </div>

            <div className="border-t border-hairline pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Persisted Event Timeline
              </h2>
              <ol className="mt-2 space-y-2 text-xs">
                {order.events.map((ev) => (
                  <li key={ev.id} className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-ink">{ev.status}</span>
                      <span className="ml-2 text-ink-secondary">{ev.note}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                      {new Date(ev.occurred_at).toLocaleTimeString()}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
