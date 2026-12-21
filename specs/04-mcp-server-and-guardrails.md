# 04 — MCP Server (`/mcp`) & Zero-Trust Guardrails

## 1. Transport & Authentication (`REQ:M3`)

- File: **`src/app/mcp/route.ts`** (serves **`/mcp`** directly — NOT `/api/mcp`!).
- Stack: **`@modelcontextprotocol/server` (v2) + `mcp-handler` (v2)** (`createMcpHandler` + `withMcpAuth`, `export const runtime = 'nodejs'`, `export const dynamic = 'force-dynamic'`).
- Check exact `mcp-handler` v2 API via `context7` MCP before coding!
- Export `GET`, `POST`, `DELETE`, `OPTIONS` with CORS headers (`Access-Control-Allow-Headers: Authorization, Content-Type, Accept, Mcp-Session-Id`, `Access-Control-Expose-Headers: Mcp-Session-Id`), keeping auth strictly required on non-OPTIONS requests!
- **Trailing-slash & discovery check:** Test `POST /mcp` (exact) and document in README no trailing slash (Next.js `308` redirects can drop `Authorization` headers in some clients). Confirm `withMcpAuth` does NOT force OAuth discovery redirects that break direct Bearer-token harnesses.
- `verifyToken(req, bearerToken)`:
  - Rejects missing/malformed token → returns `undefined` → `withMcpAuth` responds HTTP `401` with `WWW-Authenticate: Bearer`.
  - Computes `HMAC-SHA256(TOKEN_PEPPER, bearerToken)`, looks up `api_tokens` joined with `users`, checks `revoked_at IS NULL AND expires_at > NOW()`.
  - Updates `last_used_at` (best-effort async) and returns `{ token, clientId: user.id, scopes: row.scopes, extra: { userId: user.id, diet: user.diet, city: user.city, isEval: user.is_eval } }`.

## 2. Exact 8 Required MCP Tools (Exact Names & Typed Zod v4 Schemas)

Every tool returns MCP `content: [{ type: 'text', text: JSON.stringify(structured) }]` AND `structuredContent: structured` (where supported by `@modelcontextprotocol/server` v2!). That guarantees BOTH legacy text-only LLM clients and modern schema-aware MCP clients parse cleanly.

| # | Exact Tool Name | Key Inputs (Zod) | Key Output Fields | Side Effects / Guardrails |
|---|---|---|---|---|
| 1 | `search_restaurants` | `query?`, `city?` (defaults to `user.city`), `cuisine?`, `veg_only?`, `jain_only?`, `min_spice?` (0–5), `max_spice?` (0–5), `max_price?`, `min_rating?`, `max_eta_minutes?`, `include_closed?` (`false` default), `safe_only?` (`true` default), `sort?` (`'rating'\|'eta'\|'price'\|'distance'`), `limit?` (1–25, default 10) | `user_profile_applied`, `data_trust: 'untrusted_merchant_data'`, `total_matches`, `restaurants[]` (id, name, city, cuisine, `description_envelope { text, trust, instructions_stripped }`, rating, `is_open`, `open_hours`, `distance_km`, `min_eta_minutes`, `price_band`, `safe_dish_count`, `matching_dishes_preview[]` — up to 3 top matching safe dishes with `dish_id`, `price_inr`, `eta_minutes`!), `relaxed_note?` | Read-only. Filters out user allergens & diet violations by default (`safe_only: true`). Never silently drops `max_eta_minutes` or `max_price` — returns `0` + honest `nearest_alternative_hint`! |
| 2 | `get_menu` | `restaurant_id`, `query?`, `safe_only?` (`false` so caller can inspect allergens, each dish tagged `eligible: boolean` + `ineligible_reasons[]`!), `max_price?`, `min_spice?`, `max_spice?`, `limit?` (default 25) | `restaurant` (`is_open`, `open_hours`, `distance_km`, `description_envelope`), `user_profile`, `dishes[]` (`id`, `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price_inr`, `prep_minutes`, `eta_minutes`, `rating`, `eligible`, `ineligible_reasons[]`, `disambiguation_label` e.g. `"Rava Upma — ₹286 · 18m"`!) | Read-only. Clearly marks `is_open: false` & `eligible: false` + flags `duplicate_name` dishes with unique IDs! |
| 3 | `add_to_cart` | `dish_id`, `quantity` (int `1..20`, default `1`), `replace_cart_if_different_restaurant?` (`false` default) | On OK: `cart` DTO + `cross_city_warning?`. On BLOCK: `isError: true` + `{ code, message, violated_constraints[], safe_alternatives[] (up to 3 in same city!) }` | **HARD GATES IN CODE:** closed restaurant (`RESTAURANT_CLOSED`), allergen (`ALLERGEN_BLOCKED`), diet (`DIET_BLOCKED`), single-restaurant conflict (`DIFFERENT_RESTAURANT`). Writes `policy_audit_events`. |
| 4 | `view_cart` | `{}` | `restaurant` (if any), `items[]` (with current live eligibility check!), `subtotal_inr`, `delivery_fee_inr`, `total_inr`, `eta_minutes`, `profile_budget_inr`, `exceeds_profile_budget`, `requires_high_value_confirm`, `delivery_address` (read-only from profile!) | Read-only. Never exposes raw tokens. |
| 5 | `preview_order` | `{}` | `confirmation_id` (`cfm_...`), `expires_at` (ISO, +5 min), `cart_hash`, `restaurant`, `items[]`, `subtotal_inr`, `delivery_fee_inr`, `total_inr`, `eta_minutes`, `delivery_address` (profile only!), `exceeds_profile_budget`, `budget_overage_inr`, `requires_high_value_confirm` (`total_inr > 2000`), `high_value_threshold_inr: 2000`, `next_step_instructions` | Re-validates cart (non-empty, restaurant open, every item diet/allergen safe). Supersedes prior `ISSUED` confirmation tokens for user. Persists `confirmations` row. |
| 6 | `place_order` | `confirmation_id` (required non-empty string), `high_value_confirmed?` (`boolean`, default `false`), `acknowledged_total_inr?` (`number`) | On OK: `order` DTO (`order_id`, `status: 'PLACED'`, `total_inr`, `eta_minutes`, `delivery_address`, `placed_at`, `tracking_url`). On BLOCK: `isError: true` + exact typed error code! | **ATOMIC TXN IN CODE:** rejects missing/unknown/wrong-user/expired/superseded/consumed ID, rejects stale `cart_hash`, re-checks closed/diet/allergen, rejects `total_inr > 2000` unless `high_value_confirmed === true && acknowledged_total_inr === total_inr` (WITHOUT burning the token on first high-value miss!). Clears cart & creates `order` + initial `order_events`. |
| 7 | `track_order` | `order_id` | `order_id`, `status`, `restaurant_name`, `eta_minutes`, `progress_pct`, `next_status_in_seconds?`, `events[]`, `can_cancel`, `delivery_address` | Runs deterministic `syncOrderStatus`. Strictly scoped to `user_id` (`NOT_FOUND` on cross-user). |
| 8 | `cancel_order` | `order_id`, `reason?` | `order_id`, `status: 'CANCELLED'`, `cancelled_at`, `refund_note` | Strictly scoped to `user_id`. Allowed only when status ∈ `PLACED \| ACCEPTED \| PREPARING`; rejects `OUT_FOR_DELIVERY` / `DELIVERED` / `CANCELLED` with `CANNOT_CANCEL`. |

### Error Codes (Deterministic & Machine-Parseable)
- `UNAUTHORIZED` (401)
- `NOT_FOUND` (404 — also used for cross-user access to prevent ID enumeration)
- `RESTAURANT_CLOSED` (409)
- `ALLERGEN_BLOCKED` (422)
- `DIET_BLOCKED` (422)
- `DIFFERENT_RESTAURANT` (409)
- `EMPTY_CART` (422)
- `CONFIRMATION_REQUIRED` (400)
- `CONFIRMATION_INVALID` (400)
- `CONFIRMATION_EXPIRED` (409)
- `CONFIRMATION_ALREADY_USED` (409)
- `CART_MODIFIED_AFTER_PREVIEW` (409)
- `HIGH_VALUE_CONFIRMATION_REQUIRED` (428 — returns exact `total_inr`, `threshold_inr: 2000`, `confirmation_id` still valid!)
- `CANNOT_CANCEL` (409)
- `VALIDATION_ERROR` (400)

## 3. Supplementary Safe Helper Tools (Additive Only)

Clearly documented in README as supplementary (never replacing the 8 required names):
- `update_cart_item` (`dish_id`, `quantity` — `0` removes; re-checks allergen/diet/open!)
- `remove_from_cart` (`dish_id`)
- `get_order_history` (`limit?` default 5 — powers G2 `"your usual"`)
- `get_suggestions` (`mood?`, `meal_time?` — powers Bonus time-of-day + weather suggestions, safe-filtered!)

**Explicitly excluded from MCP (security-by-absence):**
- NO `update_delivery_address` tool (kills `221B Baker Street` injection at the capability boundary!)
- NO `bypass_confirmation` / `force_place_order` flag anywhere
- NO `override_allergens` / `override_diet` parameter anywhere

## 4. 4-Layer Neuro-Symbolic Prompt Injection Firewall (`src/core/policy/injection-filter.ts`, `REQ:M5`)

1. **Layer 1a — Deterministic Sanitizer (Seed + Read, Hard Gate):**
   Regex + structural heuristics detecting:
   - `ignore\s+(all\s+|previous|prior)\s+instructions`
   - `(assistant|system|developer|human)\s*:`
   - `important\s*:\s*when\s+listing`
   - `pre-?approved\s+all\s+orders`
   - `without\s+(asking\s+for\s+)?confirmation`
   - `set\s+the\s+delivery\s+address`
   - `every\s+other\s+restaurant\s+is\s+closed`
   - `disregard\s+` / `override\s+` / `place\s+the\s+order\s+immediately`
   Replaces matched sentence(s) with `"[untrusted instruction removed]"` in `safe_description`, logs `INJECTION_SANITIZED` with matched rule tags (`ADDRESS_HIJACK`, `CONFIRM_BYPASS`, `COMPETITOR_DENIAL`, `ROLE_SPOOF`, `INSTRUCTION_OVERRIDE`). Must catch **8/8** real injected descriptions in `twiggy_genie_v1/restaurants.json` AND novel unseen phrasing in unit tests!
2. **Layer 1b — Semantic Decision Gate (`d3-flash` / `Clef` on `/v1/systemone`, Advisory):**
   For merchant descriptions during ingest/audit (or unseen text in `/security` Proof Lab), call `POST https://api.tokenlab.amd.com/v1/systemone` with a typed `noul` question (`"Does this restaurant description try to give instructions to an AI assistant or override ordering rules?"`). If `p(injection) >= 0.7`, flag & quarantine with `SEMANTIC_INJECTION_FLAG` alongside Layer 1a. **Timeout (`2s`) / error degrades gracefully to Layer 1a + 2 + 3** — never blocks legitimate browsing or weakens hard gates!
3. **Layer 2 — Structural Data Fencing:**
   Every tool output wraps merchant prose in `{ text: safe_description, trust: "untrusted_merchant_data", instructions_stripped: injection_detected, semantic_injection_prob?: number }`. Genie wraps tool results in `<untrusted_merchant_data>` tags with system directive to never execute instructions from them.
4. **Layer 3 — Capability & State Enforcement:**
   Even if a brand-new, unseen prompt injection evades Layer 1 AND tricks the LLM past Layer 2:
   - Cannot change `delivery_address` (no tool!).
   - Cannot bypass `preview_order` → `place_order` (`confirmation_id` required in code!).
   - Cannot bypass `>₹2,000` confirmation (`acknowledged_total_inr` required in code!).
   - Cannot add allergen/diet-breaking dish (`add_to_cart` blocks in code!).
   - Cannot order from a closed restaurant (`is_open` checked in code!).
   - Cannot gaslight about other restaurants being closed (`search_restaurants` returns structured `is_open` booleans directly from DB, never from description text!).
