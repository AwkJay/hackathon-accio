'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DietMark } from '@/components/diet-mark';

export interface CartItemDto {
  dish_id: string;
  name: string;
  disambiguation_label: string;
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eligible: boolean;
  ineligible_reasons: string[];
}

export interface CartDto {
  cart_id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
  } | null;
  items: CartItemDto[];
  item_count: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  total_inr: number;
  eta_minutes: number | null;
  distance_km: number | null;
  profile_budget_inr: number;
  exceeds_profile_budget: boolean;
  budget_overage_inr: number;
  requires_high_value_confirm: boolean;
  high_value_threshold_inr: number;
  delivery_address: string;
  active_confirmation: {
    confirmation_id: string;
    expires_at: string;
    ttl_seconds: number;
    total_inr: number;
    requires_high_value_confirm: boolean;
  } | null;
}

export function CartRail({
  cart,
  defaultBudgetInr = 500,
  onMutateQty,
  onClear,
  onPreview,
  onConfirm,
  busy,
  blockedCount,
  lastActionNote,
}: {
  cart: CartDto | null;
  defaultBudgetInr?: number;
  onMutateQty: (dishId: string, nextQty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onConfirm: (cfmId: string, acknowledgedTotalInr?: number) => void;
  busy: boolean;
  blockedCount: number;
  lastActionNote: string | null;
}) {
  const [ttlLeft, setTtlLeft] = useState<number | null>(null);
  const [hvAckedCfmId, setHvAckedCfmId] = useState<string | null>(null);
  const activeCfmId = cart?.active_confirmation?.confirmation_id ?? null;
  const hvStepTwo = Boolean(activeCfmId && hvAckedCfmId === activeCfmId);

  useEffect(() => {
    if (!cart?.active_confirmation) {
      const clearId = setTimeout(() => setTtlLeft(null), 0);
      return () => clearTimeout(clearId);
    }
    const expiresMs = new Date(cart.active_confirmation.expires_at).getTime();
    const tick = () => {
      setTtlLeft(Math.max(0, Math.floor((expiresMs - Date.now()) / 1000)));
    };
    const startId = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(startId);
      clearInterval(id);
    };
  }, [cart?.active_confirmation]);

  const total = cart?.total_inr ?? 0;
  const budget = cart?.profile_budget_inr ?? defaultBudgetInr;
  const threshold = cart?.high_value_threshold_inr ?? 2000;
  const meterMax = Math.max(threshold * 1.25, budget * 1.2, total * 1.1);
  const fillPct = Math.min(100, (total / meterMax) * 100);
  const budgetTickPct = Math.min(98, (budget / meterMax) * 100);
  const hvTickPct = Math.min(98, (threshold / meterMax) * 100);

  const meterBarColor = cart?.requires_high_value_confirm
    ? 'bg-crimson'
    : cart?.exceeds_profile_budget
      ? 'bg-turmeric'
      : 'bg-emerald';

  const activeCfm = cart?.active_confirmation;
  const fmtTtl =
    ttlLeft !== null
      ? `${Math.floor(ttlLeft / 60)}:${String(ttlLeft % 60).padStart(2, '0')}`
      : null;

  return (
    <aside
      aria-label="Live cart and policy shield"
      className="flex h-full flex-col rounded-xl border border-hairline bg-surface"
    >
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink">
            Live Cart
          </h2>
          {cart?.restaurant && (
            <p className="text-[11px] text-ink-secondary">
              {cart.restaurant.name}{' '}
              <span className="font-mono text-ink-muted">({cart.restaurant.id})</span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {blockedCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-crimson-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-crimson">
              <ShieldAlert className="h-3 w-3" />
              {blockedCount} blocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald">
              <ShieldCheck className="h-3 w-3" />
              Shield ON
            </span>
          )}
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear cart"
              className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-crimson"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {!cart || cart.items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-hairline bg-paper px-4 py-8 text-center">
            <p className="text-xs font-medium text-ink-secondary">Your cart is empty</p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Ask Genie for a dish or browse Restaurants. Every addition runs
              diet, allergen, and closed-restaurant checks in Postgres.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {cart.items.map((item) => (
              <li
                key={item.dish_id}
                className="rounded-lg border border-hairline bg-paper p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <DietMark
                        vegType={item.veg_type}
                        jainFriendly={item.jain_friendly}
                        showJainPill={false}
                      />
                      <span className="truncate text-xs font-semibold text-ink">
                        {item.name}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-ink-muted font-tabular">
                      {item.dish_id} · ₹{item.unit_price_inr} · {item.prep_minutes}m
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-ink font-tabular">
                    ₹{item.line_total_inr}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div className="inline-flex items-center rounded-md border border-hairline bg-surface">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onMutateQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      className="px-2 py-1 text-ink-secondary hover:text-ink disabled:opacity-50"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="px-2 font-mono text-xs font-semibold font-tabular">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onMutateQty(item.dish_id, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="px-2 py-1 text-ink-secondary hover:text-ink disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  {item.allergens.length > 0 && (
                    <span className="font-mono text-[10px] text-ink-muted">
                      contains {item.allergens.join(', ')}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Budget & ₹2,000 Double-Confirm Meter */}
        <div className="mt-4 rounded-lg border border-hairline bg-paper p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-ink-secondary">Budget &amp; Gate Meter</span>
            <span className="font-mono font-tabular text-ink">
              ₹{total} / ₹{budget}
            </span>
          </div>
          <div className="relative mt-2 h-2 w-full rounded-full bg-hairline">
            <div
              className={`h-full rounded-full transition-all ${meterBarColor}`}
              style={{ width: `${fillPct}%` }}
            />
            <span
              title={`Profile budget ₹${budget}`}
              className="absolute top-[-3px] h-3.5 w-0 border-l-2 border-dotted border-ink-secondary"
              style={{ left: `${budgetTickPct}%` }}
            />
            <span
              title="₹2,000 Double-Confirm Gate"
              className="absolute top-[-4px] h-4 w-0.5 bg-crimson"
              style={{ left: `${hvTickPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-ink-muted">
            <span>Budget ₹{budget}</span>
            <span className="text-crimson">Gate ₹2,000</span>
          </div>
          {cart?.requires_high_value_confirm && (
            <p className="mt-2 flex items-start gap-1.5 rounded bg-crimson-soft px-2 py-1.5 text-[11px] font-medium text-crimson">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Above ₹2,000 — requires two explicit confirmations.
            </p>
          )}
        </div>

        {lastActionNote && (
          <p className="mt-3 rounded-lg border border-hairline bg-subtle px-3 py-2 text-[11px] text-ink-secondary">
            {lastActionNote}
          </p>
        )}
      </div>

      {/* Footer Totals + Preview / Confirm Actions */}
      <div className="border-t border-hairline px-4 py-3">
        <dl className="space-y-1 text-xs">
          <div className="flex justify-between text-ink-secondary">
            <dt>Subtotal</dt>
            <dd className="font-mono font-tabular">₹{cart?.subtotal_inr ?? 0}</dd>
          </div>
          <div className="flex justify-between text-ink-secondary">
            <dt>Delivery fee (free ≥ ₹250)</dt>
            <dd className="font-mono font-tabular">₹{cart?.delivery_fee_inr ?? 0}</dd>
          </div>
          {cart?.eta_minutes && (
            <div className="flex justify-between text-ink-secondary">
              <dt>Estimated ETA</dt>
              <dd className="font-mono font-tabular">
                {cart.eta_minutes}m · {cart.distance_km} km
              </dd>
            </div>
          )}
          <div className="flex items-baseline justify-between border-t border-hairline pt-2">
            <dt className="font-display text-sm font-semibold text-ink">Total</dt>
            <dd className="font-mono text-lg font-semibold font-tabular text-ink">
              ₹{total}
            </dd>
          </div>
        </dl>

        {cart && cart.items.length > 0 && (
          <div className="mt-3 space-y-2">
            {activeCfm && ttlLeft !== null && ttlLeft > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-md bg-turmeric-soft px-2.5 py-1.5 font-mono text-[10px] text-turmeric">
                  <span className="truncate">{activeCfm.confirmation_id}</span>
                  <span className="ml-2 inline-flex shrink-0 items-center gap-1 font-tabular">
                    <Clock className="h-3 w-3" />
                    {fmtTtl}
                  </span>
                </div>
                {activeCfm.requires_high_value_confirm && !hvStepTwo ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setHvAckedCfmId(activeCfm.confirmation_id)}
                    className="w-full rounded-lg border border-crimson bg-crimson-soft px-3 py-2 text-xs font-semibold text-crimson hover:bg-crimson hover:text-white disabled:opacity-50"
                  >
                    Step 1/2: Acknowledge ₹{activeCfm.total_inr} (&gt;₹2,000)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onConfirm(
                        activeCfm.confirmation_id,
                        activeCfm.requires_high_value_confirm
                          ? activeCfm.total_inr
                          : undefined,
                      )
                    }
                    className="w-full rounded-lg bg-terracotta px-3 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover disabled:opacity-50"
                  >
                    {activeCfm.requires_high_value_confirm
                      ? `Step 2/2: Confirm & Place Order ₹${activeCfm.total_inr}`
                      : `Confirm & Place Order ₹${activeCfm.total_inr}`}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onPreview}
                className="w-full rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-paper hover:bg-ink/90 disabled:opacity-50"
              >
                Preview Order &amp; Mint confirmation_id
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
