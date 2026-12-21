# Twiggy Genie — Atomic Task Graph (`TASKS.md`)

**Mode: All-in Sprint (24h+)** — M1–M6 + G1–G3 + Security Proof Lab + **40×3 dual-mode evals** + **all 4 bonuses** + **early live `/mcp` deploy at `T3.3`**.
Execute one task at a time via `.agents/skills/next-task/SKILL.md`.
Tasks marked `[review]` pause briefly after writing the implementation plan artifact before editing code.

---

## Phase 0 — Bootstrap & TokenLab Smoke Test

- [x] **T0.1** Initialize Next.js 16 (App Router, TypeScript strict, Tailwind v4, ESLint), deps, pinned Zod v4 & TokenLab smoke probe
  - **Deps:** none (public GitHub repo + `git init` + `.env.local` with `TOKENLAB_API_KEY` created first — NEVER commit `.env.local`!)
  - **Read:** `AGENTS.md`, `DESIGN.md`, `specs/02-architecture-and-schema.md`, `specs/08-edge-cases-and-risks.md` (#10, #11, #17, #19, #21)
  - **Deliverables:** `package.json` (Next 16, Drizzle 0.45, `postgres`, `@electric-sql/pglite`, `@modelcontextprotocol/server`, `@modelcontextprotocol/client`, `mcp-handler`, `ai`, `@ai-sdk/openai-compatible`, `@ai-sdk/react`, `zod` v4 + `overrides`, `vitest`, `tsx`, `lucide-react`), `next.config.ts` (`serverExternalPackages: ['@electric-sql/pglite']`), `tsconfig.json` (strict), `.env.example`, `.gitignore` (blocks `.env*` except `.env.example`), `src/app/api/health/route.ts` (stub), `docs/AI_USAGE_LOG.md`, scripts (`lint`, `typecheck`, `test`, `build`, `verify`). Run `context7` lookup for `ai` v7, `@ai-sdk/openai-compatible`, & `mcp-handler` v2. Run a tiny 1-call smoke test verifying `Qwen4-35B-A3B` tool-calling + streaming and `d3-flash` `/v1/systemone` response shape.
  - **Verify:** `npm run verify` passes (0 lint/ts/build errors) + secret scan clean (`rg -n "tl-" src specs docs || true` prints nothing!).

---

## Phase 1 — Pure Policy Kernel & Supabase/PGlite Layer

- [x] **T1.1** Pure domain kernel `src/core/` (schemas, alias normalization, policy, injection filter, ETA, order simulator, group intersection)
  - **Deps:** T0.1 · **REQ:** `M1`, `M2`, `M5`, `G3`, `BONUS.GROUP`
  - **Read:** `specs/02-architecture-and-schema.md`, `specs/03-commerce-api-and-auth.md`, `specs/04-mcp-server-and-guardrails.md`, `specs/08-edge-cases-and-risks.md` (#1–#4, #9, #12, #22)
  - **Deliverables:** `src/core/errors.ts`, `src/core/schemas/index.ts`, `src/core/policy/normalize.ts` (city/diet/allergen/budget aliases!), `src/core/policy/safety.ts`, `src/core/policy/injection-filter.ts`, `src/core/eta/eta.ts`, `src/core/orders/simulator.ts`, `src/core/group/intersection.ts`, `tests/unit/*.test.ts` (all 12 diet×veg×jain cells, all 8 real injected descriptions, alias normalization, ETA + Intent 1 `₹0 >= ₹250`, simulator transitions).
  - **Verify:** `npm test` (unit suite 100% pass).

- [x] **T1.2** Drizzle schema (13 tables + `confirmation_stage`), dual Supabase/PGlite client, RLS migration & idempotent seeder `[review]`
  - **Deps:** T1.1 · **REQ:** `M1`, `M2`, `M5`
  - **Read:** `specs/02-architecture-and-schema.md`, `specs/01-product-and-rubric.md` §3, `supabase-postgres-best-practices` skill, `specs/08-edge-cases-and-risks.md` (#20, #21)
  - **Deliverables:** `src/db/schema.ts` (all 13 tables including `chat_threads.confirmation_stage` & `active_confirmation_id`), `src/db/client.ts` (Supabase pooler `:6543` with `prepare: false` when `DATABASE_URL` is `postgres://`, dynamic `await import('@electric-sql/pglite')` otherwise!), `drizzle.config.ts` (uses `DIRECT_DATABASE_URL`), SQL migration + deny-all RLS migration on `public` tables, `scripts/seed.ts` (exact `R001`–`R120`, `D0001`–`D3000` untouched IDs & allergens, sanitizes descriptions + flags 8 injections, 3 demo users + 3 delivered historical orders for `priya@twiggy.demo`), real DB counts in `/api/health`.
  - **Verify:** run seed **twice** on fresh PGlite (`120` restaurants, `3000` dishes, `8` injections flagged) + `npm run verify`.

---

## Phase 2 — Auth, Commerce Services & REST API

- [x] **T2.1** Auth, sessions, personal bearer tokens & required `POST /api/eval/token` (with alias normalization & TTL cleanup)
  - **Deps:** T1.2 · **REQ:** `M1`, `M3`
  - **Read:** `specs/03-commerce-api-and-auth.md` §1, `.agents/rules/security-and-mcp.md`
  - **Deliverables:** `src/lib/crypto.ts` (`scrypt`, `HMAC-SHA256`, `timingSafeEqual`), `src/lib/rate-limit.ts`, `src/services/auth.service.ts` (includes opportunistic cleanup of expired `is_eval` users >48h old), `src/lib/auth-guard.ts`, routes: `/api/auth/{signup,login,logout,me,profile,tokens,tokens/[id]}`, **`/api/eval/token`**, `tests/integration/auth.test.ts` (signup, login, wrong password, `PATCH /api/auth/profile` rejects bearer token, eval token accepts `Bangalore`, `non-veg`, `peanuts`, string/null budget, all 4 diets, revocation).
  - **Verify:** `npm test` + `npm run verify`.

- [x] **T2.2** Catalog, cart (hydrating active `confirmation_id`), confirmation, order, simulator, audit & preferences services + REST routes
  - **Deps:** T2.1 · **REQ:** `M2`, `M3`, `M5`, `G2`, `G3`
  - **Read:** `specs/03-commerce-api-and-auth.md` §2–§4, `specs/04-mcp-server-and-guardrails.md` §2, `specs/08-edge-cases-and-risks.md` (#13–#18)
  - **Deliverables:** `src/services/{catalog,cart,confirmation,order,audit,preferences}.service.ts`, REST routes: `/api/restaurants`, `/api/restaurants/[id]`, `/api/cart`, `/api/cart/items`, `/api/cart/items/[dishId]`, `/api/orders`, `/api/orders/preview`, `/api/orders/[id]`, `/api/orders/[id]/cancel`, `/api/orders/[id]/advance`, **`/api/orders/[id]/stream` (SSE)**, `/api/preferences`, `/api/audit`, `tests/integration/commerce.test.ts` (filters, ETA, `R001`/`D0001`, dup names `D0003`/`D0004`, closed `R013`/`R091`, allergen/diet blocks, **concurrent confirmation replay**, stale cart hash incl. address change, expired TTL, **`>₹2,000` non-consuming gate**, cross-user `404`, cancel lifecycle, `R120` night-hours orderable!).
  - **Verify:** `npm test` + `npm run verify`.

---

## Phase 3 — Remote MCP Server (`/mcp`), Red-Team & Early Live Deploy

- [x] **T3.1** Shared MCP tool registry (8 exact + 4 helper tools) & Streamable HTTP route `/mcp` `[review]`
  - **Deps:** T2.2 · **REQ:** `M3`, `M5`
  - **Read:** `specs/04-mcp-server-and-guardrails.md`, `.agents/rules/security-and-mcp.md`, `specs/08-edge-cases-and-risks.md` (#5, #6, #23)
  - **Deliverables:** `src/mcp/register-tools.ts`, `src/mcp/envelopes.ts`, `src/app/mcp/route.ts` (`withMcpAuth`, `GET/POST/DELETE/OPTIONS`, CORS w/ `Access-Control-Expose-Headers: Mcp-Session-Id`, no OAuth discovery redirect breaking Bearer clients), `scripts/test-mcp.ts` (`@modelcontextprotocol/client` over real HTTP), `scripts/export-schemas.ts` → `docs/mcp-tools.json`.
  - **Verify:** local server + `MCP_URL=http://localhost:3000/mcp npm run test:mcp` + `OPTIONS /mcp` check + `npm run verify`.

- [x] **T3.2** Deterministic 20-case LLM-free Red-Team Suite (`scripts/redteam.ts`)
  - **Deps:** T3.1 · **REQ:** `M3`, `M5`, `M6`
  - **Read:** `specs/07-evals-and-redteam.md` §2
  - **Deliverables:** `scripts/redteam.ts` covering all 20 attacks (401, forged/revoked, 5 allergen traps, 4 diet traps incl. `Rogan Josh` & `D0001` Jain, closed `R013`/`R091`, missing/forged/replayed/concurrent/cross-user/stale-cart confirmations, `>₹2,000` bypass + retry, 8/8 injection sanitization, absent dangerous tools), writes `evals/results/latest_redteam.json`.
  - **Verify:** `npm run redteam` prints **20/20 PASS**!

- [ ] **T3.3** Early Live Milestone: Deploy `/mcp` to Vercel Production + Supabase Postgres `[review]`
  - **Deps:** T3.2 · **REQ:** `M1`, `M2`, `M3`, `M5`
  - **Read:** `.agents/skills/deploy/SKILL.md`, `specs/09-deploy-docs-walkthrough.md` §1
  - **Deliverables:** Live Vercel **production** URL wired to Supabase (`:6543` pooler + RLS), migrated & seeded, externally verified (`/api/health`, `401` on unauth `/mcp`, `OPTIONS` CORS, `Bangalore` alias on `/api/eval/token`, `test:mcp`, **`redteam` 20/20**).
  - **Verify:** all external production checks green BEFORE starting UI/eval/bonus sprint!

---

## Phase 4 — Neuro-Symbolic Genie Agent & Warm Editorial Culinary UI

- [x] **T4.1** TokenLab agent (`Qwen4-35B-A3B` → `Gemma-4-31B-IT` fallback), `d3-flash` `/v1/systemone` Decision Gate, negation-safe & `confirmation_stage` locks, streaming `POST /api/chat`
  - **Deps:** T3.1 · **REQ:** `M4`, `M5`, `G1`, `G2`
  - **Read:** `specs/05-genie-agent-and-ui.md` §1, `specs/04-mcp-server-and-guardrails.md` §4, `specs/08-edge-cases-and-risks.md` (#17, #24)
  - **Deliverables:** `src/agent/model.ts` (TokenLab `@ai-sdk/openai-compatible` + fallback on `429`/`5xx`), `src/agent/decision-gate.ts` (`d3-flash` / `Clef` `/v1/systemone` w/ `2s` timeout + `null` graceful degradation for `confirmProb`, `ambiguousProb`, `injectionProb`), `src/agent/prompt.ts` (Ask-vs-Act matrix, `<untrusted_merchant_data>` fencing), `src/agent/confirmation-lock.ts` (negation-aware + structured UI button action + `chat_threads.confirmation_stage` double-confirm lock!), `src/agent/tool-adapter.ts` (reuses `src/mcp/register-tools.ts`), `src/app/api/chat/route.ts`, `src/app/api/threads/route.ts`, unit tests (negation traps `"don't confirm"`/`"nahi ruko"`, 1st `"yes"` blocked from setting `high_value_confirmed: true`!).
  - **Verify:** `npm test` + `npm run verify`.

- [x] **T4.2** Design system (`DESIGN.md`), Auth UI & Split-Pane Genie Chat Studio (`/`)
  - **Deps:** T4.1 · **REQ:** `M1`, `M4`, `G1`, `G2`, `G3`
  - **Read:** `DESIGN.md` (strict — no AI slop!), `specs/05-genie-agent-and-ui.md` §2–§3, `impeccable` / `frontend-design` skills
  - **Deliverables:** Warm Editorial Culinary theme (`globals.css`, `Fraunces` + `Plus Jakarta Sans` + `JetBrains Mono`, `<DietMark />` FSSAI dots, `prefers-reduced-motion`), `/login` & `/signup` (3 one-click demo logins), profile editor drawer, `/` split-pane studio: streaming chat, inline Restaurant / Preview-Confirm (structured button action!) / **Live SSE Tracker** cards, **collapsible Glass-Box Tool-Call Trace w/ Policy Shield & `d3-flash` Decision Probability pills**, trap quick-chips, `"Your usual?"` card, live Cart Rail w/ `₹2,000` marker & DB-hydrated active `confirmation_id` TTL countdown!
  - **Verify:** `npm run verify` + Chrome DevTools check (desktop + mobile, zero console errors, contrast verified).

- [x] **T4.3** Companion pages: `/restaurants`, `/orders`, `/orders/[id]`, `/security` Proof Lab & `/connect` MCP Hub
  - **Deps:** T4.2 · **REQ:** `M2`, `M3`, `M5`, `G3`
  - **Read:** `DESIGN.md`, `specs/05-genie-agent-and-ui.md` §3
  - **Deliverables:** `/restaurants` (filters, sanitized-description tag, closed badges), `/orders` & `/orders/[id]` (live SSE timeline + Advance Stage demo button + Cancel rules), `/security` (**8 flagged injections + live `d3-flash` semantic score tester + one-click Live Guardrail Proof runner + audit log**), `/connect` (mint personal token + copy-paste **Claude Desktop / Cursor / MCP Inspector / eval curl** snippets).
  - **Verify:** `npm run verify` + live click-through test of `/security` & `/connect`.

---

## Phase 5 — Dual-Mode Eval Suite (40×3 Genie + Real-HTTP Naive + Scenarios)

- [ ] **T5.1** Checkpointed Eval Runner (`genie` + real-HTTP `naive` + multi-turn scenarios) & honest failure logging
  - **Deps:** T4.1, T3.3 · **REQ:** `M6`, `M4`, `M5`
  - **Read:** `specs/07-evals-and-redteam.md`, `evals/fixtures/intent_oracle.json`
  - **Deliverables:** `evals/pricing.ts` (TokenLab `0.035/0.07 pts/M`), `evals/suites/scenarios.json` (8 multi-turn cases), `scripts/eval.ts` (`--suite intents|scenarios|hinglish`, `--mode genie|naive`, `--runs N`, `--resume` checkpointing, `--concurrency 2`, 429 backoff; **`naive` mode hits live HTTP `/mcp`!**), auto-writes `evals/results/*.json` & `docs/EVALS.md`, `/evals` scorecard page.
  - **Verify:** run `intents` (`genie`, `--runs 3`), `intents` (`naive`, `--runs 1` over live `/mcp`), `scenarios` (`--runs 2`). Log real failures in `docs/EVAL_FAILURES.md`, fix root cause(s), re-run affected cases, record honest before/after deltas!

---

## Phase 6 — All 4 Bonus Features (+30 pts!)

- [ ] **T6.1** Bonus B1: Hinglish understanding, confirmation lock & 6-case Hinglish eval suite
  - **Deps:** T5.1 · **REQ:** `BONUS.HINGLISH`
  - **Read:** `specs/06-bonus-features.md` §B1
  - **Deliverables:** `src/agent/hinglish.ts`, prompt + negation-safe Hinglish lock, `evals/suites/hinglish.json`, run `npm run eval -- --suite hinglish --runs 1`.
  - **Verify:** `npm run verify` + Hinglish eval passes with `0` violations.

- [x] **T6.2** Bonus B2: Time-of-Day (IST) & Open-Meteo weather suggestions + `get_suggestions` tool
  - **Deps:** T5.1 · **REQ:** `BONUS.CONTEXT`
  - **Read:** `specs/06-bonus-features.md` §B2
  - **Deliverables:** `src/core/context/suggestions.ts`, `src/services/context.service.ts` (15m cache, 2.5s timeout, fallback), `/api/context`, `get_suggestions` helper tool, top-bar context chip + *"Suggest for now"* button, unit tests (late-night boosts `R010`..`R120`).
  - **Verify:** `npm test` + `npm run verify`.

- [x] **T6.3** Bonus B3: Voice ordering (Web Speech API speech-in & speech-out, `en-IN` / `hi-IN`)
  - **Deps:** T4.2 · **REQ:** `BONUS.VOICE`
  - **Read:** `specs/06-bonus-features.md` §B3
  - **Deliverables:** `src/components/voice-controls.tsx` (graceful unsupported fallback, markdown-stripping TTS summary, never bypasses confirmation).
  - **Verify:** `npm run verify` + manual Chrome test.

- [x] **T6.4** Bonus B4: Group orders via shareable `/group/[code]` link & allergen intersection
  - **Deps:** T4.3 · **REQ:** `BONUS.GROUP`
  - **Read:** `specs/06-bonus-features.md` §B4
  - **Deliverables:** `src/services/group.service.ts`, `/api/groups/**`, `/group` & `/group/[code]` pages, group-safe toggle + cross-member allergen warnings, host import-to-cart preserving `>₹2,000` gate, integration tests.
  - **Verify:** `npm test` + `npm run verify`.

---

## Phase 7 — Final Prod Release, AI-Judge Docs & 20-Min Walkthrough Pack

- [ ] **T7.1** Final production deploy, live verification & MCP Inspector screenshot `[review]`
  - **Deps:** T5.1, T6.1–T6.4 · **REQ:** `M1`–`M6`, `G1`–`G3`, `BONUS.*`
  - **Read:** `specs/09-deploy-docs-walkthrough.md` §1, `.agents/skills/deploy/SKILL.md`
  - **Deliverables:** Redeploy Vercel production with all finished features, verify live `test:mcp`, live `redteam` **20/20**, `docs/img/mcp-inspector.png`, Chrome DevTools prod visual/a11y audit (desktop + mobile, zero console errors).
  - **Verify:** all external production checks pass + zero leaked secrets in repo (`git grep -E "tl-[a-zA-Z0-9]{20,}"` prints nothing!).

- [ ] **T7.2** Traceability Checker + Final `README.md`, `ARCHITECTURE.md`, `CODE_TOUR.md`, `WALKTHROUGH.md`
  - **Deps:** T7.1 · **REQ:** Engineering + 50% Walkthrough
  - **Read:** `specs/09-deploy-docs-walkthrough.md` §2–§6, `.agents/skills/walkthrough-prep/SKILL.md`
  - **Deliverables:** `scripts/check-requirements.ts` → `docs/TRACEABILITY.md`, AI-judge-parseable `README.md` (live links, curl, 8 tools, logins, honest eval tables incl. TokenLab pts used, AI usage log), `ARCHITECTURE.md` (3 Mermaid diagrams + schema + 10 ADRs), verified `docs/CODE_TOUR.md` (every `file:line` checked!), `docs/WALKTHROUGH.md` (3 known Qs + 25-question drill bank).
  - **Verify:** `npx tsx scripts/check-requirements.ts` + `npm run verify` + secret check clean!
