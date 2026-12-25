'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Clock, Search, ShieldAlert, ShieldCheck, Star, X } from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';
import { DietMark, SpiceBadge } from '@/components/diet-mark';
import { CITIES } from '@/core/policy/normalize';
import { CUISINE_LIST, getCuisineImage } from '@/lib/cuisine-images';

export interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description_envelope: {
    text: string;
    trust: string;
    instructions_stripped: boolean;
    injection_tags?: string[];
  };
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  min_eta_minutes: number;
  min_price_inr: number;
  safe_dish_count: number;
}

interface MenuDish {
  id: string;
  name: string;
  disambiguation_label: string;
  duplicate_name: boolean;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_inr: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  eligible: boolean;
  ineligible_reasons: string[];
}

export function RestaurantsBrowser({
  initialUser,
  initialRestaurants,
  initialCity,
  initialCuisine = '',
}: {
  initialUser: NavUser | null;
  initialRestaurants: RestaurantCard[];
  initialCity: string;
  initialCuisine?: string;
}) {
  const [user, setUser] = useState<NavUser | null>(initialUser);
  const [city, setCity] = useState(initialCity);
  const [cuisine, setCuisine] = useState(initialCuisine);
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [safeOnly, setSafeOnly] = useState(Boolean(initialUser));
  const [includeClosed, setIncludeClosed] = useState(true);
  const [restaurants, setRestaurants] = useState<RestaurantCard[]>(initialRestaurants);
  const [loading, setLoading] = useState(false);

  const [selectedRest, setSelectedRest] = useState<RestaurantCard | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [cartFeedback, setCartFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const menuAbortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const menuReqIdRef = useRef(0);
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!selectedRest) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedRest(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedRest]);

  useEffect(() => {
    if (initialUser) return;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) {
          setUser(j.user);
          setCity(j.user.city);
          setSafeOnly(true);
        }
      })
      .catch(() => {});
  }, [initialUser]);

  const fetchList = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;

    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set('city', city);
      if (cuisine) sp.set('cuisine', cuisine);
      if (query) sp.set('query', query);
      if (maxPrice) sp.set('max_price', maxPrice);
      if (maxEta) sp.set('max_eta', maxEta);
      sp.set('safe_only', String(safeOnly));
      sp.set('include_closed', String(includeClosed));
      const res = await fetch(`/api/restaurants?${sp.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok && reqId === reqIdRef.current) {
        const j = (await res.json()) as { restaurants: RestaurantCard[] };
        setRestaurants(j.restaurants);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [city, cuisine, query, maxPrice, maxEta, safeOnly, includeClosed]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const id = setTimeout(() => {
      void fetchList();
    }, 120);
    return () => {
      clearTimeout(id);
      abortRef.current?.abort();
    };
  }, [fetchList]);

  async function openMenu(rest: RestaurantCard) {
    menuAbortRef.current?.abort();
    const controller = new AbortController();
    menuAbortRef.current = controller;
    const myReqId = ++menuReqIdRef.current;

    setSelectedRest(rest);
    setMenuDishes([]);
    setCartFeedback(null);
    try {
      const res = await fetch(`/api/restaurants/${rest.id}?safe_only=false&limit=50`, {
        signal: controller.signal,
      });
      if (res.ok && myReqId === menuReqIdRef.current) {
        const j = (await res.json()) as { dishes: MenuDish[] };
        setMenuDishes(j.dishes);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }

  async function tryAddDish(dish: MenuDish) {
    setCartFeedback(null);
    const res = await fetch('/api/cart/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dish_id: dish.id,
        quantity: 1,
        replace_cart_if_different_restaurant: true,
      }),
    });
    const j = (await res.json()) as { error?: { code?: string; message?: string } };
    if (!res.ok) {
      setCartFeedback({
        tone: 'err',
        text: `${j.error?.code ?? 'BLOCKED'}: ${j.error?.message ?? 'Guardrail blocked item.'}`,
      });
      return;
    }
    setCartFeedback({
      tone: 'ok',
      text: `Added ${dish.name} (${dish.id}) to cart.`,
    });
  }

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-[1280px] px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">
              Restaurants &amp; Menus
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Browse 120 seeded kitchens with real ETA, allergen, and closed-restaurant rules.
            </p>
          </div>
          <p className="font-mono text-xs text-ink-secondary font-tabular" aria-live="polite">
            {loading ? 'Updating… ' : ''}
            {restaurants.length} {restaurants.length === 1 ? 'match' : 'matches'} shown
          </p>
        </div>

        {/* Filter Bar */}
        <div className="mt-5 grid gap-3 rounded-xl border border-hairline bg-surface p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-ink-muted" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search restaurant or dish"
              placeholder="Search restaurant or dish…"
              className="w-full rounded-lg border border-hairline bg-paper py-2 pr-3 pl-9 text-sm"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="Filter city"
            className="rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            aria-label="Filter cuisine"
            className="rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
          >
            <option value="">All cuisines</option>
            {CUISINE_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            aria-label="Maximum price in INR"
            placeholder="Max ₹"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="rounded-lg border border-hairline bg-paper px-3 py-2 font-mono text-sm font-tabular"
          />
          <input
            type="number"
            aria-label="Maximum delivery ETA in minutes"
            placeholder="Max ETA (m)"
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            className="rounded-lg border border-hairline bg-paper px-3 py-2 font-mono text-sm font-tabular"
          />
          <div className="flex flex-wrap items-center gap-4 text-xs md:col-span-6">
            <label className="inline-flex items-center gap-2 text-ink-secondary">
              <input
                type="checkbox"
                checked={safeOnly}
                onChange={(e) => setSafeOnly(e.target.checked)}
              />
              Safe for my profile only
            </label>
            <label className="inline-flex items-center gap-2 text-ink-secondary">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => setIncludeClosed(e.target.checked)}
              />
              Show closed restaurants
            </label>
          </div>
        </div>

        {/* Visual Cuisine Strip */}
        <div
          role="group"
          aria-label="Browse by cuisine"
          className="mt-4 flex gap-2.5 overflow-x-auto pb-2"
        >
          {CUISINE_LIST.map((c) => {
            const imgSrc = getCuisineImage(c);
            const active = cuisine === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={active}
                onClick={() => setCuisine(active ? '' : c)}
                className={`group flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3.5 pl-1 text-xs font-medium transition-all ${
                  active
                    ? 'border-terracotta bg-surface text-ink shadow-sm ring-2 ring-terracotta/20'
                    : 'border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                {imgSrc && (
                  <Image
                    src={imgSrc}
                    alt=""
                    width={36}
                    height={36}
                    unoptimized
                    className="h-9 w-9 rounded-full bg-white object-cover mix-blend-multiply transition-transform duration-200 group-hover:scale-105"
                  />
                )}
                <span className="whitespace-nowrap">{c}</span>
              </button>
            );
          })}
        </div>

        {/* Grid */}
        {loading && restaurants.length === 0 ? (
          <p className="mt-8 text-sm text-ink-secondary">Loading catalog…</p>
        ) : restaurants.length === 0 ? (
          <p className="mt-8 rounded-xl border border-hairline bg-surface p-6 text-sm text-ink-secondary">
            No restaurants match your current filters. Try clearing a price, ETA, or cuisine filter.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((rest) => {
              const cuisineImg = getCuisineImage(rest.cuisine);
              return (
              <article
                key={rest.id}
                className="flex flex-col rounded-xl border border-hairline bg-surface p-4 transition-colors hover:border-border-strong"
              >
                <div className="flex items-start gap-3">
                  {cuisineImg && (
                    <Image
                      src={cuisineImg}
                      alt={`${rest.cuisine} bowl`}
                      width={72}
                      height={72}
                      unoptimized
                      className="h-[72px] w-[72px] shrink-0 rounded-xl bg-white object-cover mix-blend-multiply"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-ink-muted">
                          {rest.id} · {rest.cuisine}
                        </p>
                        <h2 className="truncate font-display text-lg font-semibold text-ink">
                          {rest.name}
                        </h2>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-subtle px-1.5 py-0.5 font-mono text-xs font-semibold font-tabular text-ink">
                        <Star className="h-3 w-3 text-turmeric" aria-hidden="true" />
                        {rest.rating}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                      {rest.description_envelope.text}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {rest.is_open ? (
                    <span className="rounded-full bg-emerald-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald">
                      OPEN · {rest.open_hours}
                    </span>
                  ) : (
                    <span className="rounded-full bg-crimson-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-crimson">
                      CLOSED
                    </span>
                  )}
                  {rest.open_hours === '18:00-02:00' && (
                    <span className="rounded-full bg-turmeric-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-turmeric">
                      Late Night
                    </span>
                  )}
                  {rest.description_envelope.instructions_stripped && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] font-semibold text-trust-slate">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Injection sanitized
                    </span>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-hairline pt-3">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-tabular text-ink-secondary">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {rest.min_eta_minutes}m · {rest.distance_km}km · from ₹{rest.min_price_inr}
                  </span>
                  <button
                    type="button"
                    onClick={() => openMenu(rest)}
                    className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-paper hover:bg-ink/90"
                  >
                    Menu
                  </button>
                </div>
              </article>
              );
            })}
          </div>
        )}

        {/* Menu Drawer Modal */}
        {selectedRest && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-ink/35"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedRest(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${selectedRest.name} menu`}
              className="flex h-full w-full max-w-xl flex-col border-l border-hairline bg-surface"
            >
              <div className="flex items-start justify-between gap-3 border-b border-hairline p-4">
                <div className="flex min-w-0 items-start gap-3">
                  {getCuisineImage(selectedRest.cuisine) && (
                    <Image
                      src={getCuisineImage(selectedRest.cuisine) ?? ''}
                      alt={`${selectedRest.cuisine} bowl`}
                      width={56}
                      height={56}
                      unoptimized
                      className="h-14 w-14 shrink-0 rounded-xl bg-white object-cover mix-blend-multiply"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] text-ink-muted">
                      {selectedRest.id} · {selectedRest.city} · {selectedRest.cuisine}
                    </p>
                    <h2 className="font-display text-xl font-semibold text-ink">
                      {selectedRest.name}
                    </h2>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {selectedRest.description_envelope.text}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close menu drawer"
                  onClick={() => setSelectedRest(null)}
                  className="rounded-lg border border-hairline p-1.5 text-ink-secondary hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {cartFeedback && (
                <div
                  className={`mx-4 mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
                    cartFeedback.tone === 'ok'
                      ? 'bg-emerald-soft text-emerald'
                      : 'bg-crimson-soft text-crimson'
                  }`}
                >
                  {cartFeedback.text}
                </div>
              )}

              <ul className="flex-1 space-y-2.5 overflow-y-auto p-4">
                {menuDishes.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-paper p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <DietMark vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                        <span className="text-sm font-semibold text-ink">{d.name}</span>
                        <SpiceBadge level={d.spice_level} />
                      </div>
                      <p className="mt-1 font-mono text-[10px] font-tabular text-ink-muted">
                        {d.id} · ₹{d.price_inr} · prep {d.prep_minutes}m · ETA {d.eta_minutes}m
                        {d.allergens.length > 0 ? ` · allergens: ${d.allergens.join(', ')}` : ''}
                      </p>
                      {!d.eligible && d.ineligible_reasons.length > 0 && (
                        <p className="mt-1 text-[11px] font-medium text-crimson">
                          Blocked: {d.ineligible_reasons.join(' ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => tryAddDish(d)}
                      title="Calls real POST /api/cart/items guardrail check"
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        d.eligible
                          ? 'bg-terracotta text-white hover:bg-terracotta-hover'
                          : 'border border-crimson/40 bg-crimson-soft text-crimson'
                      }`}
                    >
                      {d.eligible ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Add
                        </>
                      ) : (
                        <>Test Block</>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
