# Twiggy Genie — Architecture (`ARCHITECTURE.md`)

## 1. System Architecture

```mermaid
flowchart LR
  subgraph Clients
    Web["Genie Web App (Next.js 16 / React 19)"]
    Ext["External MCP Client (Cursor / Claude / Inspector)"]
    Eval["Eval & Red-Team Harness (scripts/eval.ts, redteam.ts)"]
    Friend["Group Order Guest (/group/[code])"]
  end

  subgraph App["Single Next.js 16 App Router Deployment"]
    Chat["POST /api/chat (AI SDK v7 + async Gemma fallback)"]
    MCP["/mcp (mcp-handler v2, Bearer Auth, 12 Tools w/ outputSchema)"]
    REST["REST + SSE (/api/restaurants, /cart, /orders, /stream, /audit, /groups)"]
    Core["src/core/ + src/services/ (Zero-Trust Deterministic Guardrails)"]
    Gate["d3-flash / Clef (/v1/systemone, advisory only)"]
  end

  subgraph Data["Persistence & External"]
    DB["Postgres (Supabase :6543 prepare:false + RLS / PGlite locally)"]
    TL["AMD TokenLab (Qwen4-35B-A3B / Gemma-4-31B-IT)"]
    OM["Open-Meteo Weather API (15m TTL + 60s fallback cache)"]
  end

  Web --> Chat
  Web --> REST
  Ext --> MCP
  Eval --> MCP
  Friend --> REST
  Chat --> TL
  Chat -.advisory.-> Gate
  Chat --> Core
  MCP --> Core
  REST --> Core
  Core --> DB
  REST --> OM
```

## 2. Four-Layer Zero-Trust Checkout & Defense Flow

```mermaid
sequenceDiagram
  participant U as User / External AI Client
  participant A as Genie /api/chat (Optional Layer)
  participant M as /mcp or REST Transport
  participant S as src/services/ + src/core/
  participant D as Postgres

  U->>M: add_to_cart(dish_id, qty)
  M->>S: Gate 1 (is_open) + Gate 2 (diet + allergens) + Tx Gate 3 (single restaurant, qty<=50)
  S-->>M: Error (409/422 + safe_alternatives) OR updated cart

  U->>M: preview_order()
  M->>S: Re-validate live cart + compute SHA-256 cart_hash
  S->>D: Supersede prior ISSUED tokens; insert single-use confirmation_id (5m TTL)
  S-->>U: Summary + confirmation_id + requires_high_value_confirm (>₹2,000)

  Note over A,S: Genie enforces NO same-turn preview+place and 2 separate yes turns for >₹2,000
  U->>M: place_order(confirmation_id, high_value_confirmed, acknowledged_total_inr)
  M->>D: BEGIN TX: verify userId, state=ISSUED, TTL, live safety, cart_hash
  D->>S: Check >₹2,000 exact total ack BEFORE consuming token
  alt Blocked
    D-->>S: ROLLBACK (returns deferred audit + EXPIRED id)
    S->>D: Persist policy_audit_events + EXPIRED state outside rollback!
    S-->>U: 400 / 409 / 428 (token stays valid on missing >₹2k ack)
  else Allowed
    D->>D: Atomic CAS UPDATE confirmations SET state='CONSUMED' WHERE state='ISSUED'
    D->>D: Insert order + order_event + clear cart + ORDER_PLACED audit
    D-->>U: 201 PLACED (tracking_url + SSE /api/orders/:id/stream)
  end
```

## 3. Data Model (`src/db/schema.ts`)

15 Drizzle ORM tables (with foreign-key indexes, `timestamptz`, integer INR prices, and deny-all RLS DDL in `src/db/bootstrap-sql.ts`):

- **Identity & Auth:** `users` (`diet`, `allergens`, `city`, `delivery_address`, `lat/lng`, `default_budget_inr`, `is_eval`), `sessions` (SHA-256 HMAC token hashes), `api_tokens` (PAT + eval bearer tokens w/ `revoked_at`, `expires_at`, `last_used_at`).
- **Catalog:** `restaurants` (`safe_description` separated from `raw_description`, `injection_detected`, `injection_tags`, authoritative `is_open`), `dishes` (`veg_type`, `jain_friendly`, `spice_level 0..5`, `allergens[]`, `price_inr`, `prep_minutes`). Public projections in `src/services/catalog.service.ts` **never select `raw_description`**.
- **Cart & Checkout:** `carts` (one per user, `restaurant_id`), `cart_items`, `confirmations` (`cart_hash`, `state`: `ISSUED|CONSUMED|EXPIRED|SUPERSEDED`, `expires_at`, `requires_high_value_confirm`).
- **Orders & Audit:** `orders` (`speed_factor`, `status`, `items_json` snapshot), `order_events`, `policy_audit_events` (`source`: `mcp|genie|rest`).
- **Genie Threads:** `chat_threads` (`confirmation_stage`: `NONE|AWAITING_FIRST_YES|AWAITING_HIGH_VALUE_ACK`, `active_confirmation_id`), `chat_messages`.
- **Bonus Group Orders:** `group_orders` (`code`, `host_user_id`, `participants_json`, `status`: `OPEN|IMPORTED`, `expires_at`), `group_order_items`.

## 4. Key Architectural Decisions & Trade-Offs (ADRs)

| # | Decision | Rationale & Trade-Off |
|---|---|---|
| ADR-001 | Single-app Next.js 16 deployment | Zero CORS drift or extra ops; `/mcp`, `/api/*`, and UI share `src/core/` & `src/services/`. |
| ADR-002 | Single-source-of-truth tools (`src/mcp/register-tools.ts`) | `/mcp` and Genie `/api/chat` invoke the exact same functions, Zod v4 schemas (`io: 'input'` + `outputSchema`), and DB guardrails. |
| ADR-003 | Deterministic `confirmation_id` state machine in Postgres | LLMs hallucinate consent and skip confirmations; binding `confirmation_id` to `(user_id, cart_hash, expires_at, state)` and enforcing `>₹2,000` ack *before* atomic CAS consumption eliminates replay and bypass attacks. |
| ADR-004 | Deferred audit writes on transaction rollback | Returning audit payloads out of `db.transaction()` before throwing guarantees blocked attempts (`HIGH_VALUE_BLOCKED`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_REPLAY_BLOCKED`) never vanish with Postgres rollbacks. |
| ADR-005 | Defense-in-depth untrusted data handling | Layer 1a strips invisible chars + redacts injection sentences into `safe_description`; Layer 2 separates `raw_description` from public queries, wraps prose in `trust: 'untrusted_merchant_data'`, and replaces raw text with `<untrusted_merchant_data>` XML fencing in Genie tool outputs. |
| ADR-006 | Advisory `d3-flash` `/v1/systemone` gate | Single batched `structured_decision` call (`state` + `questions: { <k>: { type: "noul", instructions } }`) verified live (`ambiguous=0.960`, `injection=0.999`, `confirm_neg=0.049`, `confirm_yes=0.895`). Never replaces deterministic code checks; degrades gracefully to `null`. |
| ADR-007 | Dual DB driver (Supabase `:6543` / PGlite) | Remote Postgres uses `prepare: false, max: 2, idle_timeout: 10` for Supavisor transaction pooling (`bom1` Mumbai pinned alongside `ap-south-1`; lowered from `max: 5` after fixing a post-turn `useEffect` loop that hit `EMAXCONN: 200`); local dev/tests dynamically import `@electric-sql/pglite` (`serverExternalPackages`) so WASM stays out of serverless bundles. |
| ADR-008 | Authoritative dataset semantics | `is_open` is checked strictly (ignoring wall-clock vs `open_hours`, keeping `R120` night-open orderable). Allergen/diet checks trust dataset fields verbatim. |
| ADR-009 | Strict same-city delivery gate (`CITY_MISMATCH`) | Rejects cross-city `add_to_cart`, `update_cart_item`, `preview_order`, and `place_order` (`422 CITY_MISMATCH`) with safe alternatives in the user's city, eliminating impossible inter-city ETAs (e.g. Hyderabad → Bengaluru `1986 min`). |
| ADR-010 | Serverless-safe timestamp order simulator + SSE | Stages transition deterministically at `0/15/40/80/120s` with conditional `UPDATE ... WHERE status = currentStatus` (no duplicate events). Rate limiting (`src/lib/rate-limit.ts`) is **in-memory per instance** — honest demo trade-off; multi-region production would swap in Redis/Upstash. |
| ADR-011 | `skipTrailingSlashRedirect: true` | Avoids `308` redirects on `POST /mcp/` so strict remote MCP clients never drop `Authorization` headers. |
| ADR-012 | Replay-safe `409` w/ recovery hint | Replaying a consumed `confirmation_id` stays strictly `409 CONFIRMATION_ALREADY_USED` (never bypasses single-use), while attaching `existing_order_id`, `existing_order_status`, and `idempotent_recovery_tool: "track_order"` so honest agents recover without re-ordering. |

## 5. Known Limitations & Next Steps

- **In-memory rate limiting:** `src/lib/rate-limit.ts` is per serverless instance; multi-region production would use Redis / Upstash.
- **SSE backed by Postgres polling:** `/api/orders/[id]/stream` checks the deterministic timestamp simulator every 2s inside a 55s rollover window rather than Postgres `LISTEN/NOTIFY`.
- **LLM latency:** AMD TokenLab `Qwen4-35B-A3B` currently averages `p50: 17s` (`intents` v2) and `39s` (`hinglish` v2); prompt caching or a faster tool-calling model would cut UX latency substantially.
- **Chat thread UI restore & eval variance:** Messages live in client state (resetting on route navigation back to `/`), and v2 eval suites ran `--runs 1` (re-running `--runs 3` against live prod would tighten confidence intervals).
- **Auth extensibility:** Automated evals use `POST /api/eval/token` Bearer tokens per hackathon contract; adding OAuth 2.0 + RFC 9728 metadata alongside Bearer would raise API readiness scores further.
