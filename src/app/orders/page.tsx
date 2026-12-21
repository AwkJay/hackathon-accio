import Link from 'next/link';
import { AppNav, type NavUser } from '@/components/app-nav';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';
import { listOrders } from '@/services/order.service';

export const dynamic = 'force-dynamic';

export default async function OrdersPage() {
  let user: NavUser | null = null;
  let orders: Awaited<ReturnType<typeof listOrders>> = [];

  try {
    const db = await getDb();
    const cookieToken = await getSessionCookieToken();
    const fullUser = cookieToken ? await getUserBySessionToken(db, cookieToken) : null;
    user = fullUser;
    orders = fullUser ? await listOrders(db, fullUser.id) : [];
  } catch {
    orders = [];
  }

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="border-b border-hairline pb-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Your Orders</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Every order moves deterministically through{' '}
            <span className="font-mono text-xs">PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED</span>{' '}
            over Server-Sent Events, with cancellation available before dispatch.
          </p>
        </div>

        {!user ? (
          <div className="surface-elevated mt-6 rounded-2xl border border-hairline bg-surface p-8 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-ink">
              Sign in to view your private order history
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs text-ink-secondary">
              Order tracking and cancellation are strictly isolated per authenticated user.
              Sign in as demo user Priya Sharma to inspect 3 delivered Bengaluru orders,
              or connect over remote MCP with a Bearer token from{' '}
              <code className="rounded bg-subtle px-1 py-0.5 font-mono">POST /api/eval/token</code>.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/login"
                className="rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover"
              >
                Sign in
              </Link>
              <Link
                href="/connect"
                className="rounded-lg border border-hairline bg-paper px-4 py-2 text-xs font-medium text-ink hover:border-border-strong"
              >
                MCP connection guide
              </Link>
            </div>
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-hairline bg-surface p-8 text-center">
            <p className="text-sm text-ink-secondary">
              No orders yet. Start in the Genie Studio.
            </p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white"
            >
              Open Studio
            </Link>
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {orders.map((o) => {
              const tone =
                o.status === 'CANCELLED'
                  ? 'bg-crimson-soft text-crimson'
                  : o.status === 'DELIVERED'
                    ? 'bg-emerald-soft text-emerald'
                    : 'bg-subtle text-ink';
              return (
                <li key={o.order_id}>
                  <Link
                    href={`/orders/${o.order_id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface p-4 transition-colors hover:border-terracotta"
                  >
                    <div>
                      <p className="font-mono text-[11px] text-ink-muted">{o.order_id}</p>
                      <h2 className="text-lg font-semibold text-ink">
                        {o.restaurant_name}
                      </h2>
                      <p className="text-xs text-ink-secondary">
                        {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase ${tone}`}>
                        {o.status}
                      </span>
                      <p className="mt-1 font-mono text-sm font-semibold font-tabular text-ink">
                        ₹{o.total_inr}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
