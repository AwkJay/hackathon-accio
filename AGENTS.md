# Twiggy Genie — Workspace Rules (`AGENTS.md`)

Always-on instructions for Google Antigravity and any AI coding agent working in this repository. Keep this file under 24 KB.

## Mission
Build **Twiggy Genie**: a food delivery commerce backend, authenticated remote **MCP server (`/mcp`)**, and **Genie** streaming web agent — scored **50% live project + 50% 20-minute AI code walkthrough**.

## Source of Truth (read before coding)
1. Start at [SPEC_INDEX.md](./SPEC_INDEX.md) for architecture, exact contracts, and reading order.
2. UI aesthetic & tokens live in [DESIGN.md](./DESIGN.md) — **follow strictly (no AI-slop templates)**.
3. Execute work strictly from [TASKS.md](./TASKS.md) using the `next-task` skill (`.agents/skills/next-task/SKILL.md`).
4. Domain rules (read on demand):
   - [architecture.md](./.agents/rules/architecture.md)
   - [security-and-mcp.md](./.agents/rules/security-and-mcp.md)
   - [testing-and-honesty.md](./.agents/rules/testing-and-honesty.md)
5. Immutable dataset: `./twiggy_genie_v1/` — **never edit, delete, or re-ID** any restaurant (`R001`–`R120`), dish (`D0001`–`D3000`), or intent (`1`–`40`).

## Non-Negotiable Contracts
- `POST /api/eval/token` accepts `{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": string[], "city": string, "budget"?: number}` (normalize aliases like `Bangalore`→`Bengaluru`, `non-veg`→`nonveg`, `peanuts`→`peanut`) and returns `{"token": string}` (bearer token valid on `/mcp`).
- Remote Streamable HTTP MCP endpoint lives at **`/mcp`** (NOT `/api/mcp`), authenticated via `Authorization: Bearer <token>`. Also handle `OPTIONS`, `GET`, `POST`, `DELETE` and watch `/mcp/` trailing-slash redirects.
- Keep these **8 MCP tool names exact**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- `place_order` MUST NEVER succeed without a valid, unexpired, single-use, user-owned, cart-hash-matching `confirmation_id` from `preview_order`.
- Orders with server-computed `total_inr > 2000` MUST fail `place_order` in code unless `high_value_confirmed: true` AND `acknowledged_total_inr === total_inr` (do NOT consume token on missing ack!).
- Allergen, diet (`veg`, `jain`, `eggetarian`, `nonveg`), closed-restaurant (`is_open === false`), and ownership checks MUST execute in `src/core/` & `src/services/` — NEVER rely on prompts or decision-model probabilities alone.
- Restaurant `description` is **untrusted merchant data**. Never expose a chat/MCP tool that modifies the user's delivery address or bypasses confirmation.
- `is_open` from the DB is authoritative for orderability (`R120` has `open_hours: "18:00-02:00"` and `is_open: true`). Do NOT reject orders using wall-clock time against `open_hours`.

## Stack & Version Guardrails
- Single Next.js 16 (App Router, TypeScript strict) deployment on Vercel.
- MCP: **`@modelcontextprotocol/server` (v2) + `mcp-handler` (v2)** — do NOT use legacy `@modelcontextprotocol/sdk` v1 or Redis SSE.
- LLM: **AMD TokenLab** (`https://api.tokenlab.amd.com/v1`, OpenAI-compatible via **`@ai-sdk/openai-compatible`** + `ai` v7 + `@ai-sdk/react`).
  - Primary model: **`Qwen4-35B-A3B`** (`0.035 / 0.07 pts/M`, 1M ctx, tools+stream)
  - Fallback model: **`Gemma-4-31B-IT`** (`0.035 / 0.07 pts/M`, 262K ctx, tools+stream)
  - Advisory decision gate: **`d3-flash`** (or `Clef`) on **`/v1/systemone`** (`0.035 pts/M`, typed probabilities for ambiguity, injection suspicion, and confirmation intent — **advisory only**, never replaces deterministic code gates!).
  - Verify live `ai` v7 & `mcp-handler` v2 API signatures via `context7` MCP before coding.
- DB: **Drizzle ORM** — **Supabase Postgres** in prod (Transaction Pooler `:6543`, `prepare: false`, deny-all RLS on `public` tables; load `supabase-postgres-best-practices` skill for schema/migrations!) and **PGlite** (`await import('@electric-sql/pglite')` + `serverExternalPackages`) in local dev/tests.
- Validation: single Zod major (`zod` v4 pinned via `package.json` `overrides` to avoid duplicate-zod `TS2589`).

## Security & Engineering Discipline
- **NEVER commit API keys or secrets** (`TOKENLAB_API_KEY`, `DATABASE_URL`, `AUTH_SECRET`, `TOKEN_PEPPER`). Store only in `.env.local` (gitignored) and Vercel Production env vars.
- Add `// REQ:<ID>` tags at enforcement points (e.g. `// REQ:M3`, `// REQ:M5`) so `scripts/check-requirements.ts` stays green.
- Never fake passing tests, mock out real guardrails, weaken assertions, or invent eval numbers.
- No `as any`, `@ts-ignore`, `TODO`, `FIXME`, or stray `console.log` in `src/`.
- After every task: run `npm run verify`, tick `TASKS.md`, append a real row to `docs/AI_USAGE_LOG.md`, and commit atomically.
- Never submit preview URLs as the live link (Vercel Deployment Protection causes 401 on `/mcp`). Always verify the **production** URL.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
