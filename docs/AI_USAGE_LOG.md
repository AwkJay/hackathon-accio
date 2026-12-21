# AI Usage Log

Honest log of AI-assisted work across Twiggy Genie milestones (required by README rubric).

| Task | Date | Model / Tool | What Was Generated | What Was Verified / Changed by Hand |
|---|---|---|---|---|
| Plan | 2026-12-21 | Google Antigravity | Spec pack (`SPEC_INDEX.md`, `DESIGN.md`, `TASKS.md`, `specs/01-09`, `.agents/rules/`, `.agents/skills/`, `evals/fixtures/intent_oracle.json`) | Verified all 120 restaurants, 3,000 dishes, 8 injections, 40 intents via Python; caught & fixed dessert oracle bug and 10 architecture flaws |
| T0.1 | 2026-12-21 | Google Antigravity | Next.js 16.5.3 scaffold, `package.json` w/ Zod v4 override, `next.config.ts`, `DESIGN.md` tokens, `.env.example`, `.gitignore` | Verified `context7` docs for `ai@7` (`instructions`, `isStepCount`, `createUIMessageStreamResponse`) and `mcp-handler@2` (`withMcpAuth`, `ctx.http?.authInfo`) |
| T1.1 | 2026-12-21 | Google Antigravity | Pure `src/core/` (`errors`, `normalize`, `safety`, `injection-filter`, `eta`, `simulator`, `intersection`, `schemas`) + 4 unit suites | Verified 33/33 unit tests pass incl. all 8 real injections from `twiggy_genie_v1/restaurants.json` and Intent 1 `₹272` free delivery |
| T1.2 | 2026-12-21 | Google Antigravity | Drizzle schema (15 tables incl. `chat_threads.confirmation_stage`), dual Supabase `:6543`/PGlite client, deny-all RLS DDL, idempotent `scripts/seed.ts` | Verified double-seed on PGlite yields `120 restaurants, 3000 dishes, 8 injections_flagged` and 3 demo accounts + Priya's 3 orders |
| T2.1 | 2026-12-21 | Google Antigravity | `crypto.ts` (`scrypt`, `HMAC-SHA256`, `timingSafeEqual`), `auth.service.ts`, cookie-only `/api/auth/profile`, `/api/eval/token` w/ alias normalization + TTL cleanup | Verified auth integration tests & `PATCH /api/auth/profile` rejects bearer tokens with 401 |
| T2.2 | 2026-12-21 | Google Antigravity | `catalog`, `cart`, `order`, `audit`, `preferences` services + REST routes + SSE `/api/orders/[id]/stream` | Verified 41/41 Vitest tests incl. concurrent confirmation replay race, stale cart hash, expired TTL, non-consuming `>₹2,000` gate, `R120` night hours |
| T3.1 | 2026-12-21 | Google Antigravity | Shared `src/mcp/register-tools.ts` (8 exact + 3 helpers), `src/app/mcp/route.ts`, `scripts/test-mcp.ts`, `scripts/export-schemas.ts` | Caught missing prod secret guard during live `next start` test; verified `OPTIONS 204`, `401`, `Bangalore` alias, and full MCP HTTP lifecycle |
| T3.2 | 2026-12-21 | Google Antigravity | Deterministic 20-case LLM-free `scripts/redteam.ts` | Verified **20/20 PASS** over live HTTP `/mcp` (`evals/results/latest_redteam.json`) |
