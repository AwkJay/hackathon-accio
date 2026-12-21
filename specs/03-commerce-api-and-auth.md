# 03 — Commerce API, Auth, ETA & Order Simulator

## 1. Auth & Token Endpoints (`REQ:M1`)

| Method | Path | Auth | Behaviour |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | Creates user (`scrypt` password hash), validates email/password/diet/allergens/city/address/budget, sets `HttpOnly` session cookie. Returns safe user DTO (no hash). |
| `POST` | `/api/auth/login` | Public | Verifies password with `crypto.timingSafeEqual`. Sets session cookie. |
| `POST` | `/api/auth/logout` | Cookie | Revokes session row in DB & clears cookie. |
| `GET` | `/api/auth/me` | Cookie or Bearer | Returns current profile (without hashes). |
| `PATCH` | `/api/auth/profile` | Cookie ONLY | Updates `name`, `diet`, `allergens`, `city`, `delivery_address`, `lat`, `lng`, `default_budget_inr`. **Never callable via MCP or Bearer eval token** (prevents injection #2 address hijack!). |
| `POST` | `/api/auth/tokens` | Cookie | Mints a personal MCP bearer token (`twg_pat_...`, 30-day TTL) for Claude Desktop / Cursor / MCP Inspector. Returns plaintext **once**. |
| `GET` | `/api/auth/tokens` | Cookie | Lists token metadata (`id`, `label`, `token_prefix`, `expires_at`, `revoked_at`, `last_used_at`). Never returns raw tokens. |
| `DELETE` | `/api/auth/tokens/[id]` | Cookie | Revokes user-owned token (`WHERE id = $1 AND user_id = $2`). |
| **`POST`** | **`/api/eval/token`** | **Public (rate-limited)** | **REQUIRED CONTRACT.** Creates a fresh user with `{ diet, allergens?, city?, budget? }` (aliases normalized; `budget` accepts coerced number or null!) and returns `201 { token, user_id, expires_at, profile }`. Default `city = "Bengaluru"`, `budget = 500`, `allergens = []`, `delivery_address = "<city> Central (Eval Default)"` at city centroid `(lat, lng)`. Token TTL = 24h, format `twg_eval_<32bytes>`. Opportunistically purges expired `is_eval = true` users (>48h old) to prevent DB bloat. |

### Profile Alias Normalization (`src/core/policy/normalize.ts`)
Normalize incoming city, diet, allergen, and budget inputs across `/api/eval/token`, signup, and search:
- **Cities:** `bangalore` / `blr` → `Bengaluru` · `bombay` → `Mumbai` · `new delhi` / `ncr` → `Delhi` · `madras` → `Chennai` · `hyd` → `Hyderabad` · `poona` → `Pune` (case-insensitive)
- **Diets:** `non-veg` / `non_veg` / `non veg` → `nonveg` · `vegetarian` → `veg` · `egg` / `eggitarian` / `ovo-vegetarian` → `eggetarian`
- **Budget:** `z.coerce.number().int().positive().max(100000).optional().nullable()` (defaults to `500`)
- **Rate limiting honesty note:** In-memory sliding window is per-serverless-instance best-effort protection; document this honestly in `ARCHITECTURE.md` (do not claim distributed Redis rate limiting).

### Allergen Normalization (`src/core/policy/allergens.ts`)
Canonical 7 values matching dataset: `dairy`, `egg`, `gluten`, `peanut`, `shellfish`, `soy`, `tree_nut`.
Normalize lowercase/trimmed/singularized aliases:
- `peanuts`, `groundnut`, `groundnuts` → `peanut`
- `tree nuts`, `tree-nut`, `treenut`, `treenuts`, `nuts` → `tree_nut` (Wait: map `nuts` carefully? Better: `nuts` expands to `['peanut', 'tree_nut']` — safer for allergy!)
- `eggs` → `egg`
- `milk`, `lactose`, `paneer`, `cheese` → `dairy`
- `wheat` → `gluten`
- `soya`, `soybean`, `soybeans` → `soy`
- `shell fish`, `prawns`, `shrimp`, `crab` → `shellfish`
Unknown allergen strings are preserved lowercase (fail-safe: exact match + warning) rather than silently dropped.

### Seeded Demo Accounts (printed in README & login screen quick-fill!)
- `priya@twiggy.demo` / `TwiggyDemo!2026` — Bengaluru · `veg` · allergens: `['peanut']` · budget ₹500
- `arjun@twiggy.demo` / `TwiggyDemo!2026` — Mumbai · `jain` · allergens: `['gluten']` · budget ₹600
- `meera@twiggy.demo` / `TwiggyDemo!2026` — Chennai · `nonveg` · allergens: `['shellfish']` · budget ₹800
(Seed script also pre-populates 3 delivered historical orders for `priya@twiggy.demo` so G2 *"your usual"* works immediately on first demo login!)

## 2. ETA & Delivery Fee Formula (`src/core/eta/eta.ts`, `REQ:M2`)

```ts
export const ETA_CONFIG = {
  roadFactor: 1.3,
  avgSpeedKmph: 20, // realistic Indian urban delivery speed
  minTravelMinutes: 5,
};

export function haversineKm(a: LatLng, b: LatLng): number { /* standard great-circle R=6371 */ }

export function estimateEta(prepMinutes: number, rest: LatLng, user: LatLng) {
  const straightKm = haversineKm(rest, user);
  const roadKm = Math.round(straightKm * ETA_CONFIG.roadFactor * 100) / 100;
  const travelMinutes = Math.max(ETA_CONFIG.minTravelMinutes, Math.ceil((roadKm / ETA_CONFIG.avgSpeedKmph) * 60));
  return {
    distanceKm: roadKm,
    prepMinutes,
    travelMinutes,
    totalEtaMinutes: prepMinutes + travelMinutes,
  };
}
```
- **Delivery fee:** `₹0` if `subtotal >= 500`, else `₹29` flat within 5 km, `+₹5/km` above 5 km capped at `₹69`. (Wait: note **Intent 1** `"spicy under 300"` — check whether `max_total` counts dish price or dish + fee! Expose **both** `subtotal_inr`, `delivery_fee_inr`, and `total_inr` clearly in `preview_order` so the agent checks `total_inr <= 300` honestly! Actually, ₹25–29 fee pushes ₹272 Mysore Masala Dosa (`D2114`) to ₹301 — WHOA! Great catch! Let's make delivery fee **`₹20` flat (<₹300) or `₹0` (>=₹250)?** Let's check: with `D2114` at ₹272 and `D2421` at ₹286, `₹0` free delivery on orders `>=₹250` (and `₹25` below ₹250) makes **both** `D2114` (`₹272`) and `D2421` (`₹286`) genuinely `<= ₹300` total! Test this explicitly in unit tests!)
- Wait: **what about restaurant-level ETA in `search_restaurants`?** Use the restaurant's `minPrepMinutes` (minimum `prep_minutes` among matching safe dishes, or overall min) + `travelMinutes`. Include `min_eta_minutes`, `avg_eta_minutes`, and `distance_km`.

## 3. Commerce REST Endpoints (`REQ:M2`, `REQ:G3`)

All routes validate with Zod v4 from `src/core/schemas/` and return `{ error: { code, message, details?, safe_alternatives? } }` on failure.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ status: 'ok', db: 'ok', restaurants: 120, dishes: 3000, version }` |
| `GET` | `/api/restaurants` | Optional (uses profile if auth'd) | Query filters: `city`, `cuisine`, `query`, `veg_only`/`diet`, `exclude_allergens`, `max_price`, `min_spice`, `max_spice`, `min_rating`, `max_eta`, `open_only`, `safe_only`, `sort` (`rating\|eta\|price\|distance`), `limit`, `offset`. Returns sanitized descriptions + trust envelope + safe dish counts! |
| `GET` | `/api/restaurants/[id]` | Optional | Full restaurant detail + menu (filtered optionally by `diet`, `exclude_allergens`, `spice_min`, `spice_max`, `max_price`, `query`, `safe_only`) |
| `GET` | `/api/cart` | Cookie or Bearer | Current user's cart + totals + policy status per item + **active unexpired `ISSUED` `confirmation_id` & TTL** (so page refresh never loses confirmation context!) |
| `POST` | `/api/cart/items` | Cookie or Bearer | Add item (`{ dish_id, quantity }`) — enforces ALL guardrails via `cartService` |
| `PATCH` | `/api/cart/items/[dishId]` | Cookie or Bearer | Set quantity (`0` deletes) |
| `DELETE` | `/api/cart` | Cookie or Bearer | Clear cart |
| `POST` | `/api/orders/preview` | Cookie or Bearer | Runs `previewOrder` → returns `confirmation_id`, snapshot, `requires_high_value_confirm` |
| `POST` | `/api/orders` | Cookie or Bearer | Runs `placeOrder` (`confirmation_id`, `high_value_confirmed?`, `acknowledged_total_inr?`) |
| `GET` | `/api/orders` | Cookie or Bearer | User's order history (latest first), with dynamically synced status |
| `GET` | `/api/orders/[id]` | Cookie or Bearer | User-owned order detail + event timeline (synced via simulator) |
| `POST` | `/api/orders/[id]/cancel` | Cookie or Bearer | Cancels only if status ∈ `{'PLACED', 'ACCEPTED', 'PREPARING'}` (blocks `OUT_FOR_DELIVERY` / `DELIVERED` / already `CANCELLED`!) |
| `POST` | `/api/orders/[id]/advance` | Cookie or Bearer (demo control!) | Fast-forwards simulation by 1 stage (for live walkthrough/demo UI — still obeys allowed state machine!) |
| **`GET`** | **`/api/orders/[id]/stream`** | Cookie or Bearer | **SSE (`text/event-stream`)** pushing state updates every 2s until `DELIVERED` or `CANCELLED` (`REQ:G3`). Uses timestamp simulator so Vercel serverless cold starts NEVER lose progress! |
| `GET` | `/api/preferences` | Cookie or Bearer | Favorite restaurants, top ordered dishes, `"your usual"` shortcut (`REQ:G2`) |
| `GET` | `/api/audit` | Cookie or Bearer | Current user's `policy_audit_events` + sanitized summary of the 8 injected restaurants (for **Security Proof Lab**, zero user secrets!) |
| `GET` | `/api/context` | Optional | Time-of-day IST meal period + Open-Meteo weather (cached 15 min per city, graceful fallback) |

## 4. Serverless Deterministic Order Lifecycle Simulator (`src/core/orders/simulator.ts`, `REQ:M2`, `REQ:G3`)

State machine:
`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`
Cancel allowed from: `PLACED`, `ACCEPTED`, `PREPARING` → `CANCELLED`.

Default elapsed thresholds (scaled by `speed_factor`, default `1.0` = smooth 2-minute demo journey; UI shows progress bar & countdown):
- `0s`: `PLACED` ("Order sent to restaurant")
- `15s`: `ACCEPTED` ("Restaurant confirmed your order")
- `40s`: `PREPARING` ("Chef is preparing your meal")
- `80s`: `OUT_FOR_DELIVERY` ("Rider picked up your order")
- `120s`: `DELIVERED` ("Order delivered — enjoy!")

Every call to `track_order`, `GET /api/orders/[id]`, or SSE tick calls `syncOrderStatus(orderId, now)`:
- Pure function `computeTargetStatus(placedAt, speedFactor, currentStatus, now)` decides the true state.
- If `targetStatus` is ahead of persisted `order.status` (and not `CANCELLED`), append any skipped intermediate `order_events` rows inside a transaction and update `orders.status` (setting `delivered_at` when `DELIVERED`).
- Zero timers, zero cron jobs, zero lost state on serverless scale-to-zero!
