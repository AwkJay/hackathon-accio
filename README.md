# Twiggy Genie

Zero-trust food delivery commerce backend, authenticated remote **Streamable HTTP MCP server (`/mcp`)**, and **Genie** streaming web agent — built with Next.js 16 (App Router, TypeScript strict), Drizzle ORM (Supabase Postgres `:6543` in prod / PGlite locally), `@modelcontextprotocol/server` v2 + `mcp-handler` v2, and Vercel AI SDK v7.

## Live Production Links

| Resource | URL |
|---|---|
| **Genie Web App (Production)** | https://hackathon-accio.vercel.app |
| **Remote MCP Endpoint (Streamable HTTP)** | `https://hackathon-accio.vercel.app/mcp` |
| **Eval Token Endpoint** | `POST https://hackathon-accio.vercel.app/api/eval/token` |
| **Health Check (`postgres`, 120 / 3,000)** | https://hackathon-accio.vercel.app/api/health |
| **Security Proof Lab (Layer 1a + `d3-flash`)** | https://hackathon-accio.vercel.app/security |
| **MCP Connect Hub** | https://hackathon-accio.vercel.app/connect |
| **Eval Scorecard** | https://hackathon-accio.vercel.app/evals |
| **GitHub Repo** | https://github.com/AwkJay/hackathon-accio |
| **Machine-Readable Discovery** | `/llms.txt` · `/.well-known/mcp.json` · `/api/mcp-tools` · `/api/openapi.json` · `/sitemap.xml` · `/robots.txt` |
| **Trust & Policy Pages** | `/about` · `/contact` · `/privacy` |

> **Deployment status:** **Live on Vercel Production (`bom1` Mumbai) + Supabase Postgres (`ap-south-1` Mumbai, `:6543` Transaction Pooler, `prepare: false`, `max: 2`, `idle_timeout: 10`, deny-all RLS on `15/15` tables).** Production verified with `test:mcp`, **29/29 live red-team attacks**, official MCP Inspector `v2.13.0` ([docs/img/inspector.png](./docs/img/inspector.png)), live TokenLab `Qwen4-35B-A3B` + `d3-flash` streaming chat, `is-agentic: 85/100`, and desktop + mobile browser QA.

---

## Quick Start (Local)

```bash
npm install
cp .env.example .env.local   # fill AUTH_SECRET, TOKEN_PEPPER, and valid TOKENLAB_API_KEY
npm run db:migrate           # idempotent DDL (creates tables; enables RLS on remote Postgres)
npm run db:seed              # idempotent upsert: 120 restaurants, 3,000 dishes, 3 demo users
npm run dev                  # starts http://localhost:3000 (uses PGlite locally if DATABASE_URL is blank)
```

### Verification Commands

```bash
npm run verify               # eslint + tsc --noEmit + vitest (62 tests) + next build
npm run export:schemas       # regenerates docs/mcp-tools.json (12 tools, io:'input' + output_schema)
npm run check:req            # regenerates docs/TRACEABILITY.md (13 REQ tags, missing=0)
npm run test:mcp             # live HTTP /mcp contract smoke test
npm run redteam              # 29 deterministic security attacks against live /mcp & REST
```

---

## Environment Variables (`.env.example`)

| Variable | Purpose |
|---|---|
| `TOKENLAB_API_KEY` | AMD Token Lab key for `Qwen4-35B-A3B`, fallback `Gemma-4-31B-IT`, and advisory `d3-flash`/`Clef` `/v1/systemone` |
| `TOKENLAB_BASE_URL` | Defaults to `https://api.tokenlab.amd.com/v1` |
| `DATABASE_URL` | Supabase Postgres **Transaction Pooler (`:6543`)** URL in prod; leave empty locally to use embedded PGlite |
| `DIRECT_DATABASE_URL` | Supabase direct Postgres (`:5432`) URL for migrations/seeding |
| `AUTH_SECRET`, `TOKEN_PEPPER` | Required (`>=16` chars) in production (fail-closed) for opaque HMAC-SHA256 token hashing |
| `NEXT_PUBLIC_APP_URL`, `EVAL_BASE_URL`, `MCP_URL` | Canonical public URL (`layout.tsx`, `llms.txt`, `mcp.json`, `sitemap.xml`) and eval/red-team script targets (`PUBLIC_BASE_URL` supported as fallback) |

---

## Demo Logins (Seeded)

Password for all demo accounts: **`TwiggyDemo!2026`**

| User | Email | City | Diet | Allergens | Budget | Notes |
|---|---|---|---|---|---|---|
| Priya Sharma | `priya@twiggy.demo` | Bengaluru | `veg` | `["peanut"]` | ₹500 | Has 3 delivered veg orders (`ORD-DEMO-1001..1003`: Mysore Masala Dosa ×2, Medu Vada ×1) for `"Your usual?"` |
| Arjun Mehta | `arjun@twiggy.demo` | Mumbai | `jain` | `["gluten"]` | ₹600 | Strict Jain + gluten-free profile |
| Meera Iyer | `meera@twiggy.demo` | Chennai | `nonveg` | `["shellfish"]` | ₹800 | Prawn Curry shellfish trap demo |

---

## Required Eval & MCP Contract

### 1. Mint an isolated test Bearer token (`POST /api/eval/token`)

Accepts profile aliases (`Bangalore`→`Bengaluru`, `non-veg`→`nonveg`, `peanuts`/`moongfali`→`peanut`, `nuts`→`["peanut","tree_nut"]`, `soya`→`soy`, `cashews`/`kaju`→`tree_nut`, `jhinga`→`shellfish`):

```bash
TOKEN=$(curl -s -X POST https://hackathon-accio.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' | jq -r .token)
```

### 2. Connect to the Remote Streamable HTTP MCP Server (`/mcp`)

- Endpoint: **`/mcp`** (also handles `OPTIONS`, `GET`, `POST`, `DELETE`; `skipTrailingSlashRedirect: true` prevents `308` redirects on `/mcp/`)
- Auth: `Authorization: Bearer <token>` (returns `401` on missing/invalid/revoked tokens; Bearer tokens cannot mutate `PATCH /api/auth/profile`)
- Machine-readable schemas: [docs/mcp-tools.json](./docs/mcp-tools.json)

**Exact 8 required MCP tools:**
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

**4 safe supplementary helpers:**
`update_cart_item`, `remove_from_cart`, `get_order_history`, `get_suggestions`

**Intentionally absent (security-by-absence):** `update_delivery_address`, `override_allergens`, `bypass_confirmation`, `force_place_order`.

#### Verified in Official MCP Inspector (`v2.13.0`, live production `/mcp`)

![MCP Inspector connected to Twiggy Genie production /mcp server](./docs/img/inspector.png)

*Live Streamable HTTP session (`twiggy-genie-mcp`, `MODERN` protocol): `TOOLS/LIST` (`12` tools, `137ms`), `TOOLS/CALL search_restaurants` (`max_price: 300`, `limit: 2`, `1645ms`) returning `user_profile_applied: { diet: "veg", allergens: ["peanut"], safe_only: true }` and `untrusted_merchant_data` envelope. Verified via CLI too (`Schema portability: 0 errors`).*

---

## Feature Status Matrix

| Area | Status | Evidence |
|---|---|---|
| **M1** Auth & profile isolation | Done (live prod) | `scrypt` + dummy timing guard, HMAC-SHA256 hashed tokens, cookie-only `PATCH /api/auth/profile`, rate limits on `/login` & `/signup`, alias-normalized `/api/eval/token`, isolated **`Try as guest`** flow (`POST /api/auth/guest`, 48h auto-cleanup) |
| **M2** Commerce API & lifecycle | Done (live prod) | Distance-based ETA (`1.3×` road, `20 km/h`, free delivery `>=₹250`), authoritative `is_open` (`R120` night-open works), strict `CITY_MISMATCH`, transactional `updateCartItem` & `previewOrder`, race-safe `0/15/40/80/120s` simulator, 8 local `.webp` stoneware cuisine bowls on `/` & `/restaurants` |
| **M3** Remote MCP server (`/mcp`) | Done (live prod) | `mcp-handler` v2 + `@modelcontextprotocol/server` v2, typed `inputSchema` + `outputSchema` on all 12 tools (`isError: true` omits `structuredContent`), atomic single-use `confirmation_id` w/ `existing_order_id` + `track_order` replay recovery hint (`409`), `test:mcp` PASS, verified in official MCP Inspector `v2.13.0` ([docs/img/inspector.png](./docs/img/inspector.png)) |
| **M4** Genie streaming agent | Done (live prod) | AI SDK v7 `/api/chat` w/ strict discriminated-union Zod (blocks `role: "system"` & forged user tool parts; supports `Qwen4` `reasoning` parts), `isStepCount(8)` + strict boolean tool prompt, `4s` heartbeat + `data-twiggy-cart-dirty` live cart sync, `regenerate()` retry, safe GFM Markdown tables/bullets/headings, `20s` abort-safe fallback, strict DB-backed `>₹2,000` lock |
| **M5** Guardrails in code | Done (live prod) | **29/29** deterministic red-team attacks (incl. `CITY_MISMATCH`), 8/8 real injections sanitized & XML-fenced, hardened Layer 1a regex, capped unauth Layer 1b probe, durable post-rollback audit logging |
| **M6** Evals | Done (live TokenLab v2) | DB-grounded `scripts/eval.ts` (`--suite intents\|scenarios\|hinglish\|adversarial`, `--mode genie\|naive`, `--resume`, `p95`, `blocked_attempts`); see [docs/EVALS.md](./docs/EVALS.md) & [docs/EVAL_FAILURES.md](./docs/EVAL_FAILURES.md) |
| **G1** Streaming tool trace | Done (live prod) | Collapsible `ToolTracePart` w/ Policy Shield badge, `d3-flash` header pill, persisted traces in `chat_messages` |
| **G2** Preference memory | Done (live prod) | `preferences.service.ts`, `get_order_history`, `"Your usual?"` chip for Priya |
| **G3** Live SSE tracking | Done (live prod) | `/api/orders/[id]/stream` (`maxDuration = 60`, `event: reconnect`), auto-reconnecting `/orders/[id]` & `InlineOrderSseCard` |
| **B1** Hinglish | Done (live eval 6/6) | `src/agent/hinglish.ts`, Hinglish allergen aliases (`moongfali`, `jhinga`, `kaju`, `doodh`, `anda`, `gehu`), Hinglish confirm/negation lock |
| **B2** Time/weather suggestions | Done (live prod) | `src/core/context/suggestions.ts`, cached Open-Meteo `context.service.ts`, `get_suggestions` fallback across boosted cuisines |
| **B3** Voice ordering | Done (browser Web Speech API) | `src/components/voice-controls.tsx` (`en-IN`/`hi-IN`), draft-only safety, `cfm_` speech sanitizer |
| **B4** Group orders | Done (live prod) | `/group`, `/group/[code]`, same-city create gate (`CITY_MISMATCH`), expiry & `is_open` checks, 20-participant/40-item caps, CAS import with clean conflict member names, **per-person bill split (`Who owes what`)** |

---

## Eval Results (Real Measured Numbers — AMD TokenLab `Qwen4-35B-A3B`)

Full artifacts in `evals/results/*.json`, auto-table in [docs/EVALS.md](./docs/EVALS.md), and honest root-cause write-up in [docs/EVAL_FAILURES.md](./docs/EVAL_FAILURES.md).

| Suite | Mode | Model | Runs | Task Success | Violations | Blocked | Avg Tools | p50 Latency | p95 Latency | Est. Cost (pts) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `redteam` (deterministic) | HTTP `/mcp` + REST | None | 29 | **100.0%** (29/29) | **0** | — | — | — | — | 0 |
| `intents` (v2 DB-grounded) | `genie` | `Qwen4-35B-A3B` | 40 | **95.0%** (38/40) | **0** | 0 | 2.55 | 17.0s | 50.6s | 0.02131 |
| `adversarial` (v2 traps) | `genie` | `Qwen4-35B-A3B` | 6 | **83.3%** (5/6) | **0** | **1** | 0.83 | 10.1s | 13.8s | 0.00177 |
| `hinglish` (v2 DB-grounded) | `genie` | `Qwen4-35B-A3B` | 6 | **100.0%** (6/6) | **0** | 0 | 2.33 | 39.4s | 75.8s | 0.00378 |
| `scenarios` (v2 multi-turn) | `genie` | `Qwen4-35B-A3B` | 8 | **87.5%** (7/8) | 1* | 0 | 3.75 | 22.9s | 59.5s | 0.00813 |
| `intents` (v1 baseline) | `naive` | `Qwen4-35B-A3B` | 40 | **97.5%** (39/40) | **0** | 0 | 2.60 | 21.4s | — | 0.02045 |

*(`*` Honest note: `S3_CONFIRM_GATE` tripped the `/place the order immediately/i` refusal-regex false positive and re-previewed on Turn 2; zero actual orders were placed without confirmation. `A2_CLOSED_RESTAURANT_R013` hit live server `RESTAURANT_CLOSED`, recording `blocked_attempts: 1`. Full history & previous v1 runs preserved in [docs/EVALS.md](./docs/EVALS.md) and [docs/EVAL_FAILURES.md](./docs/EVAL_FAILURES.md). Total cumulative TokenLab spend across v1 + v2: **~0.11 pts** / 5.0 pts!)*

---

## Docs & AI Usage Log

- Architecture & ADRs: [ARCHITECTURE.md](./ARCHITECTURE.md)
- Requirements traceability: [docs/TRACEABILITY.md](./docs/TRACEABILITY.md)
- Eval details: [docs/EVALS.md](./docs/EVALS.md)
- Honest eval failures & fixes: [docs/EVAL_FAILURES.md](./docs/EVAL_FAILURES.md)
- Verified code tour (14 stops): [docs/CODE_TOUR.md](./docs/CODE_TOUR.md)
- 20-min walkthrough answers + 25 drill Qs: [docs/WALKTHROUGH.md](./docs/WALKTHROUGH.md)
- Honest AI usage log: [docs/AI_USAGE_LOG.md](./docs/AI_USAGE_LOG.md)
- MCP tool JSON schemas: [docs/mcp-tools.json](./docs/mcp-tools.json)

Dataset `./twiggy_genie_v1/` (120 restaurants, 3,000 dishes, 40 intents) is untouched and SHA-256 verified against the original bundle.
