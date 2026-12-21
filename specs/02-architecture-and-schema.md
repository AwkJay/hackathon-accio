# 02 — Architecture & Database Schema

## 1. System Topology (Single Next.js 16 App on Vercel)

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        Web["Genie Web UI<br/>(Warm Editorial Culinary · Tool Trace · Cart · Group · Voice)"]
        Ext["External MCP Clients<br/>(Claude Desktop · Cursor · MCP Inspector · Judge Harness)"]
    end

    subgraph NextApp["Next.js 16 App Router (Vercel Node Runtime)"]
        ChatAPI["POST /api/chat<br/>(AI SDK v7 + Confirmation Stage Lock)"]
        McpRoute["GET/POST/DELETE/OPTIONS /mcp<br/>(mcp-handler v2 + @modelcontextprotocol/server)"]
        RestAPI["/api/auth/* · /api/eval/token · /api/restaurants<br/>/api/cart · /api/orders · /api/orders/[id]/stream (SSE)<br/>/api/groups/* · /api/audit · /api/context · /api/health"]
        AgentLayer["src/agent/<br/>Prompt · Ask-vs-Act · Hinglish · Decision Client"]
        McpLayer["src/mcp/<br/>8 Exact + 4 Helper Tools · Untrusted Envelope"]
        Services["src/services/<br/>Transactional Orchestration"]
        Core["src/core/<br/>Pure Policy Kernel · Aliases · ETA · Simulator · Zod v4"]
    end

    subgraph Data["Persistence & External Services"]
        PG[("Supabase Postgres :6543 Pooler + RLS (prod)<br/>PGlite dynamic import (dev/tests)")]
        LLM["AMD TokenLab /v1/chat/completions<br/>Qwen4-35B-A3B → Gemma-4-31B-IT fallback"]
        Decide["AMD TokenLab /v1/systemone<br/>d3-flash / Clef (advisory probs)"]
        Weather["Open-Meteo API<br/>(15m cache, 2.5s timeout fallback)"]
    end

    Web --> ChatAPI
    Web --> RestAPI
    Ext -->|"Authorization: Bearer twg_..."| McpRoute
    ChatAPI --> AgentLayer
    AgentLayer -->|"shared handlers (no loopback)"| McpLayer
    AgentLayer --> LLM
    AgentLayer -.->|"advisory p(confirm), p(ambiguous)"| Decide
    Services -.->|"advisory p(injection)"| Decide
    McpRoute --> McpLayer
    McpLayer --> Services
    RestAPI --> Services
    Services --> Core
    Services --> PG
    Services --> Weather
```

### Key Architectural Notes
- **Genie ↔ MCP (ADR-002):** `src/mcp/register-tools.ts` defines the 8 exact (+4 helper) tools once and binds them to `ToolContext { userId, source: 'mcp' | 'genie', requestId }`. `/mcp` wraps them in `mcp-handler` v2 over Streamable HTTP; `/api/chat` invokes the **exact same handlers** in-process to avoid Vercel loopback latency/deadlocks. Meanwhile `test:mcp`, `redteam`, AND **`eval --mode naive`** ALL connect over **real HTTP to `/mcp`**!
- **Supabase Pooler + RLS (ADR-009):** Use Supabase Transaction Pooler (`:6543`) with `postgres(DATABASE_URL, { prepare: false })` in runtime routes, `DIRECT_DATABASE_URL` (`:5432`) only in migrations/seed, and enable **deny-all RLS** on every `public` table so Supabase Data API cannot bypass app auth.
- **PGlite Dynamic Import (ADR-007):** Load `@electric-sql/pglite` only via `await import('@electric-sql/pglite')` in non-prod fallback branch + add `serverExternalPackages: ['@electric-sql/pglite']` in `next.config.ts` so WASM never bloats Vercel Lambda bundles!

## 2. Database Schema (Drizzle ORM — Postgres / PGlite)

All money stored as **integer INR (`integer`)**. Seeded catalog IDs stay exact (`R001`–`R120`, `D0001`–`D3000`). Load `supabase-postgres-best-practices` skill before authoring `src/db/schema.ts` and SQL migrations!

### Tables (13 Core + Group)

1. **`users`** — `id`, `email UNIQUE NULL`, `password_hash NULL`, `name`, `is_eval`, `diet`, `allergens text[]`, `city`, `delivery_address`, `lat`, `lng`, `default_budget_inr`, `created_at`
2. **`sessions`** — `id`, `user_id FK`, `token_hash UNIQUE`, `expires_at`, `created_at`
3. **`api_tokens`** — `id`, `user_id FK`, `label`, `token_prefix`, `token_hash UNIQUE`, `scopes text[]`, `expires_at`, `revoked_at NULL`, `last_used_at NULL`, `created_at`
4. **`restaurants`** — `id ('R001'..'R120')`, `name`, `city`, `cuisine`, `raw_description` (NEVER returned to MCP/LLM!), `safe_description`, `injection_detected`, `injection_tags text[]`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band`. Indexes: `(city, is_open)`, `(city, cuisine)`.
5. **`dishes`** — `id ('D0001'..'D3000')`, `restaurant_id FK`, `name`, `veg_type`, `jain_friendly`, `spice_level` (`0..5`!), `allergens text[]`, `price_inr`, `prep_minutes`, `rating`. Indexes: `(restaurant_id)`, `(veg_type, jain_friendly)`, `(price_inr)`, `(spice_level)`.
6. **`carts`** — `id`, `user_id UNIQUE FK`, `restaurant_id FK NULL`, `updated_at`
7. **`cart_items`** — `id`, `cart_id FK`, `dish_id FK`, `quantity CHECK (1..50)`, unique `(cart_id, dish_id)`
8. **`confirmations`** — `id ('cfm_...')`, `user_id FK`, `restaurant_id FK`, `cart_snapshot_json`, `cart_hash`, `total_inr`, `requires_high_value_confirm`, `state ('ISSUED'|'CONSUMED'|'EXPIRED'|'SUPERSEDED')`, `expires_at`, `consumed_at NULL`, `created_at`. Index: `(user_id, state)`.
9. **`orders`** — `id ('ORD-...')`, `user_id FK`, `restaurant_id FK`, `confirmation_id UNIQUE FK`, `status`, `items_json`, `subtotal_inr`, `delivery_fee_inr`, `total_inr`, `delivery_address`, `eta_minutes`, `speed_factor`, `placed_at`, `cancelled_at NULL`, `delivered_at NULL`, `group_order_id NULL`. Index: `(user_id, placed_at DESC)`.
10. **`order_events`** — `id`, `order_id FK`, `status`, `note`, `occurred_at`.
11. **`policy_audit_events`** — `id`, `user_id FK NULL`, `source ('mcp'|'genie'|'rest'|'seed')`, `event_type`, `tool_name NULL`, `target_id NULL`, `details_json` (includes `decision_model_score` when `d3-flash`/`Clef` ran!), `created_at`.
12. **`chat_threads` & `chat_messages`** —
    - `chat_threads`: `id`, `user_id FK`, `title`, **`confirmation_stage ('NONE'|'AWAITING_FIRST_YES'|'AWAITING_HIGH_VALUE_ACK') NOT NULL DEFAULT 'NONE'`**, **`active_confirmation_id text NULL`**, `created_at`, `updated_at` (prevents single-`"yes"` bypass of `>₹2,000` inside Genie!)
    - `chat_messages`: `id`, `thread_id FK`, `role`, `parts_json`, `created_at`
13. **`group_orders` & `group_order_items`** — Phase 6 bonus (`code UNIQUE`, `host_user_id`, `city`, `restaurant_id`, `status`, `participants_json`, `expires_at`).

## 3. Architecture Decision Records (ADRs)

| ADR | Decision | Alternative Rejected | Why |
|---|---|---|---|
| ADR-001 | Single Next.js 16 app on Vercel | Split FastAPI + React + MCP container | Eliminates CORS, free-tier sleep timeouts, and policy drift; single URL for judge |
| ADR-002 | Shared tool handler registry (in-process Genie, HTTP `/mcp` external) | Self-HTTP loopback from `/api/chat` | Same Zod schemas & DB checks without serverless deadlock/latency; HTTP tested via `test:mcp`, `redteam`, and `naive` eval! |
| ADR-003 | `@modelcontextprotocol/server` v2 + `mcp-handler` v2 | Legacy SDK v1 + Redis SSE | Stateless HTTP works natively on Vercel |
| ADR-004 | Opaque HMAC-SHA256 hashed tokens in Postgres | Stateless JWTs | Instant revocation, `last_used_at`, zero leaked profile claims |
| ADR-005 | Timestamp-driven order simulator + `order_events` | In-memory `setInterval` | Survives Vercel cold starts & scale-to-zero |
| ADR-006 | `confirmations` table + `UNIQUE` FK + non-consuming `>₹2,000` check + `chat_threads.confirmation_stage` | LLM-only `"are you sure?"` | Immune to injection, race conditions, replay, expiry, cart tampering, AND hallucinated `high_value_confirmed: true` |
| ADR-007 | PGlite dynamic import in dev/tests + Supabase Postgres in prod | SQLite in tests / Postgres in prod | Same Drizzle PG dialect (`text[]`, `jsonb`, `UPDATE RETURNING`), zero WASM bloat on Vercel |
| ADR-008 | Do NOT mutate dataset `allergens` column | Patching `Gulab Jamun` / `Masala Dosa` | Preserves 100% parity with automated tests checking dataset ground truth |
| ADR-009 | Supabase Transaction Pooler (`:6543`, `prepare: false`) + deny-all RLS | Direct `:5432` without RLS | Prevents serverless connection exhaustion & Data API bypass |
| ADR-010 | Dual-model AMD TokenLab (`Qwen4-35B-A3B` + `d3-flash`/`Clef` `/v1/systemone`) | Single free-tier Gemini key | `0.035/0.07 pts/M` avoids 429 walls + adds calibrated probabilistic decision telemetry beside hard code gates |
