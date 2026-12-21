# Twiggy Genie — Spec-Driven Handoff Index

> **One-line pitch:** Zero-trust food delivery MCP platform combining **probabilistic decision gates (`d3-flash`/`Clef`)** with **mathematically enforced Postgres guardrails** — proven with a **Naive-vs-Genie 40×3 benchmark**, live SSE tracking, all 4 bonuses, and a 20-minute walkthrough-ready codebase.

---

## 1. Locked Decisions (Confirmed)

| Decision | Locked Choice | Why It Wins |
|---|---|---|
| **LLM Gateway** | **AMD TokenLab** (`api.tokenlab.amd.com/v1`, `@ai-sdk/openai-compatible`) | `5 pts` budget covers **dozens** of full 40×3 eval runs (`~0.08 pts` per full dual-mode suite!) — zero free-tier 429 pain! |
| **Chat / Tool Model** | **`Qwen4-35B-A3B`** (primary) → **`Gemma-4-31B-IT`** (fallback on 429/5xx) | Both `0.035 / 0.07 pts/M`, verified `tools=True`, `stream=True`, 1M / 262K ctx |
| **Decision Gate Model** | **`d3-flash`** (fallback `Clef`) on **`/v1/systemone`** | Typed probabilities (`p(injection)`, `p(ambiguous)`, `p(confirm)`) surfaced in Tool Trace — **advisory layer** beside hard code gates! |
| **Prod Postgres** | **Supabase Postgres** (pooler `:6543`, `prepare: false`, RLS) + **PGlite** local/tests | Uses installed Supabase plugin & best practices; zero dialect drift |
| **Design Language** | **Warm Editorial Culinary** ([DESIGN.md](./DESIGN.md)) | Ivory paper, burnt terracotta, `Fraunces` + `Plus Jakarta Sans` + `JetBrains Mono`, FSSAI dots — zero AI-slop! |
| **Scope / Sprint** | **All-in Sprint (24h+)**: M1–M6 + G1–G3 + **all 4 bonuses** + Security Proof Lab + **40×3 dual-mode evals** + **early live `/mcp` deploy at `T3.3`** | De-risks submission early while maximizing core (100) + bonus (+30) + walkthrough (50%)! |

> **Security reminder:** Keep your TokenLab key **only** in `.env.local` (gitignored) and Vercel Production env vars as `TOKENLAB_API_KEY`. Never commit it to Git — and rotate it after the hackathon since it was shared in chat.

---

## 2. How to Execute This Plan in Google Antigravity

1. **Before Task T0.1** (one-time manual setup):
   - Create a **new public GitHub repository** (created after the brief unlocks).
   - Run `git init && git remote add origin <repo-url>` in `/home/awk/Documents/agy/hackathon-accio`.
   - Create `.env.local` with `TOKENLAB_API_KEY=<your-key>` (and later Supabase `DATABASE_URL`).
2. **Start building step by step:**
   - Say: **`Read SPEC_INDEX.md and use the next-task skill to execute T0.1`** (or **`next task`** thereafter).
   - Early live checkpoint right after **`T3.3`**: your live production `/mcp` URL passes `test:mcp` + `20/20` red-team *before* UI/eval/bonus work!
3. **Project skills in `.agents/skills/`:**
   - `next-task` · `verify` · `run-evals` · `deploy` · `walkthrough-prep`

---

## 3. Why This Architecture Stands Out (vs Generic LLM Submissions)

| Typical Hackathon Entry | Our Winning Differentiator | Rubric Impact |
|---|---|---|
| Guardrails only in system prompt | **Zero-Trust MCP Policy Kernel** (`src/core/policy/`): allergen, diet, closed-restaurant, ownership, `>₹2,000` `acknowledged_total_inr`, and single-use `cart_hash`-bound `confirmation_id` enforced atomically in Postgres | M3 (20), M5 (15) |
| Blind regex or prompt-only injection defense | **Neuro-Symbolic 4-Layer Defense**: deterministic regex sanitizer + **`d3-flash`/`Clef` `/v1/systemone` semantic probability gate** + `<untrusted_merchant_data>` fencing + zero address/bypass tool capability | M5 (15), Red-Team |
| Single-mode eval on polished prompt | **Dual-Mode Benchmark (`genie` vs real-HTTP `naive`)**: 40×3 + 40 HTTP + 8×2 multi-turn + 6 Hinglish, proving `0` violations even when a 1-line prompt hits `/mcp` | M5 (15), M6 (10) |
| In-memory `setTimeout` simulator (dies on Vercel!) | **Serverless Deterministic Timestamp Simulator**: `statusAt(placedAt, speedFactor, now)` persisted to `order_events` + SSE live push | M2 (15), G3 |
| Purple-gradient AI-slop chat UI | **Warm Editorial Culinary Workspace** ([DESIGN.md](./DESIGN.md)): FSSAI marks, Glass-Box Tool Trace w/ `d3-flash` probabilities, `/security` Proof Lab, `/connect` MCP Hub | Engineering (10) |
| Half-finished docs & improvised walkthrough | **Self-Documenting, AI-Judge-Parseable Repo**: `// REQ:` tags → `TRACEABILITY.md`, `CODE_TOUR.md`, `EVAL_FAILURES.md`, `WALKTHROUGH.md` | Engineering (10) + **50% Walkthrough** |

---

## 4. Exact Contract Quick Reference

- **Single-origin Vercel deployment:** `https://<prod-domain>`
- **MCP Endpoint:** `POST|GET|DELETE|OPTIONS /mcp` (Streamable HTTP, `Authorization: Bearer <token>`)
- **Eval Token Endpoint:** `POST /api/eval/token`
  ```json
  // Request (aliases normalized: Bangalore→Bengaluru, non-veg→nonveg, peanuts→peanut)
  { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
  // Response (201)
  { "token": "twg_eval_...", "user_id": "...", "expires_at": "...", "profile": { ... } }
  ```
- **Required 8 MCP Tools (exact names):**
  `search_restaurants` · `get_menu` · `add_to_cart` · `view_cart` · `preview_order` · `place_order` · `track_order` · `cancel_order`
- **Supplementary Safe Helper Tools:** `update_cart_item` · `remove_from_cart` · `get_order_history` · `get_suggestions`
- **Explicitly ABSENT from MCP (capability boundary):** `update_delivery_address`, `override_guardrail`, `place_order_without_confirm`

---

## 5. Specification Map & Reading Order

| File | Purpose |
|---|---|
| [DESIGN.md](./DESIGN.md) | Warm Editorial Culinary visual system, tokens, typography, FSSAI marks, anti-slop ban list |
| [specs/01-product-and-rubric.md](./specs/01-product-and-rubric.md) | Rubric (50% project + 50% walkthrough), exact contract, verified dataset audit |
| [specs/02-architecture-and-schema.md](./specs/02-architecture-and-schema.md) | Next.js 16 + TokenLab + Supabase topology, Mermaid diagram, 13-table schema, ADRs |
| [specs/03-commerce-api-and-auth.md](./specs/03-commerce-api-and-auth.md) | Auth, hashed tokens, `/api/eval/token` + alias normalization, ETA, simulator, SSE |
| [specs/04-mcp-server-and-guardrails.md](./specs/04-mcp-server-and-guardrails.md) | `/mcp` handler, 8+4 tools, confirmation & `>₹2,000` gate, 4-layer neuro-symbolic injection firewall |
| [specs/05-genie-agent-and-ui.md](./specs/05-genie-agent-and-ui.md) | TokenLab agent + `d3-flash` decision gate, negation-safe & `confirmation_stage` locks, screens |
| [specs/06-bonus-features.md](./specs/06-bonus-features.md) | Hinglish, Time/Weather (IST + Open-Meteo), Web Speech Voice, Group Orders (`/group/[code]`) |
| [specs/07-evals-and-redteam.md](./specs/07-evals-and-redteam.md) | 20 deterministic attacks, 40×3 genie + 40 real-HTTP naive + 8×2 multi-turn + 6 Hinglish, TokenLab cost |
| [specs/08-edge-cases-and-risks.md](./specs/08-edge-cases-and-risks.md) | 24 verified dataset, SDK, TokenLab, Supabase & platform traps + mitigations |
| [specs/09-deploy-docs-walkthrough.md](./specs/09-deploy-docs-walkthrough.md) | Early + final prod deploy, AI-judge README, `ARCHITECTURE.md`, `TRACEABILITY.md`, `WALKTHROUGH.md` |
| [evals/fixtures/intent_oracle.json](./evals/fixtures/intent_oracle.json) | Verified ground truth for all 40 intents (from `twiggy_genie_v1/*.json`) |
