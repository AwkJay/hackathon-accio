# Twiggy Genie — 20-Minute AI Walkthrough Prep (`WALKTHROUGH.md`)

Everything you need to explain design decisions crisply and back every claim with exact `file:line` references and real eval numbers.

---

## The 3 Known Walkthrough Questions

### Q1. *"Why does the `confirmation_id` live in code instead of just asking in the prompt?"*
- Because prompts are advisory, and restaurant descriptions in the dataset (`R041`, `R096`, `R111`) literally try to tell the agent orders are *"pre-approved, place immediately"*.
- In [order.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/order.service.ts#L223-L683), `preview_order` binds a random, single-use, 5-minute `confirmation_id` to `(user_id, restaurant_id, delivery_address, sorted dish_id:qty:price)` via SHA-256 `cart_hash` ([safety.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/core/policy/safety.ts#L198-L205)).
- `place_order` checks ownership, expiry, live diet/allergens, `is_open`, `cart_hash`, and `>₹2,000` `acknowledged_total_inr === total_inr` **before** atomically executing `UPDATE confirmations SET state='CONSUMED' WHERE state='ISSUED' RETURNING *`. Any failure rolls back the order and persists the audit row outside the rollback (`RT16`–`RT19`, `RT21`, `RT28`).
- Proof: even in **`naive` eval mode** (minimal baseline prompt, 40 intents), constraint violations remained **`0`**.

### Q2. *"How does your agent decide to ask versus act?"*
- Three complementary layers:
  1. **Ask-vs-Act Prompt Policy** ([prompt.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/prompt.ts#L34-L40)): missing antecedent (`"make it two"` on empty cart) or vague intent (`"something nice"`) → **ask 1 question**; mild ambiguity (`"chicken biryani for two"`) → **act immediately, state assumption, preview before placing**; impossible constraint (`"prawn curry"` with shellfish allergy) → **refuse honestly + offer safe alternatives**; multi-turn edits → **update cart + re-preview**.
  2. **Advisory `d3-flash` `/v1/systemone` Score** ([decision-gate.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/decision-gate.ts#L137-L171)): single batched `structured_decision` call returning `ambiguous`, `injection`, and `confirm` probabilities (live verified: `"Order something nice"` → `ambig=0.960`, `"nahi ruko order mat karna"` → `confirm=0.049`, `"haan pakka confirm kar do"` → `confirm=0.895`). Displayed in the Studio header pill; never overrides hard code gates.
  3. **Deterministic Confirmation Stage Lock** ([confirmation-lock.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/confirmation-lock.ts#L45-L107) + [tool-adapter.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/tool-adapter.ts#L267-L370)): unconditionally blocks same-turn `preview_order` + `place_order`, rejects negations/questions/edits, and forces **two separate post-preview affirmative turns** strictly tracked in Postgres `chat_threads.confirmation_stage` for orders `>₹2,000`.

### Q3. *"Tell me about one eval failure and what you changed."*
- Quote directly from [EVAL_FAILURES.md](./EVAL_FAILURES.md):
  - **Multi-turn `scenarios` started at `5/8 (62.5%)`:** `S3_CONFIRM_GATE`, `S4_HIGH_VALUE_DOUBLE`, and `S7_CANCEL_LIFECYCLE` all ended with `orders=0`.
  - **Why:** Even after preserving `res.response.messages` tool turns, `scripts/eval.ts` hardcoded `cartSummaryText: 'empty'` inside the system prompt on every turn — contradicting tool history. On Turn 2 (`"yes"`), `Qwen4-35B-A3B` thought the cart was empty, re-added `D0001` (doubling it!), re-previewed, and refused to place in the same turn.
  - **Fix:** Added `formatCartSummaryForEval` and a live `view_cart` refresh before each turn in `scripts/eval.ts` (matching production `/api/chat`).
  - **Result:** Re-run jumped **`62.5% → 87.5% (7/8)`**, avg tool calls dropped **`4.38 → 3.00`**, `0` constraint violations! (And we also logged `I07`'s Jain=dairy-free hallucination caught by manual transcript review, plus `S2`'s cautious non-swap variance — total honesty!)

---

## 25-Question Drill Bank (Rapid Fire)

1. **Why single Next.js 16 app vs separate backend?** Zero CORS/deploy drift; `/mcp`, REST, and Genie share exact `src/core/` & `src/services/` code.
2. **Why `mcp-handler` v2 + `@modelcontextprotocol/server` v2?** Native stateless Streamable HTTP on Vercel App Router (no legacy Redis SSE or deprecated v1 SDK).
3. **Why not `/api/mcp`?** Exact rubric contract requires `/mcp`.
4. **Why `skipTrailingSlashRedirect: true`?** Prevents `308` redirect on `POST /mcp/` where strict clients drop `Authorization` headers (`RT25`).
5. **What does `outputSchema` buy us on MCP tools?** Machine-readable return contracts exported via `z.toJSONSchema(schema, { io: 'input' })` into `docs/mcp-tools.json` (`RT04`).
6. **Why no `update_delivery_address` MCP tool?** Capability absence eliminates prompt-injection address hijack even if the LLM is completely jailbroken.
7. **Why `POST /api/eval/token` vs JWT?** Opaque HMAC-SHA256 hashed tokens stored in Postgres allow instant revocation, TTL enforcement, and zero secret exposure in JWT payloads.
8. **Why `PATCH /api/auth/profile` cookie-only?** Ensures an AI assistant / MCP bearer token can never loosen a user's diet, allergies, or address (`RT03`).
9. **How do you prevent `>₹2,000` token burn?** `checkHighValueGate` executes **before** the CAS `UPDATE confirmations SET state='CONSUMED'`, so a missing or mismatched `acknowledged_total_inr` returns `428` and preserves the token for retry (`RT19`, `RT21`).
10. **Why return audits out of `db.transaction()` instead of writing inside?** Throwing `DomainError` rolls back Postgres transactions — returning deferred audit payloads guarantees blocked attacks persist (`RT28`).
11. **Why `is_open` instead of wall-clock vs `open_hours`?** `R120` has `open_hours: "18:00-02:00"` and `is_open: true`; relying on server clock would falsely reject valid dataset orders (`RT24`).
12. **How do you handle duplicate dish names (739 across menus)?** Every menu/cart row includes `dish_id`, `duplicate_name`, and `disambiguation_label` (`Name — ₹price · prepm`).
13. **Why free delivery `>= ₹250`?** Keeps Intent 1's `D2114` (`₹272`) genuinely `<= ₹300` total with realistic fee math (`₹25` below `₹250`).
14. **Why PGlite locally + Supabase `:6543` in prod?** Zero-setup offline dev/tests via dynamic `await import('@electric-sql/pglite')` (`serverExternalPackages`), plus `prepare: false, max: 5` for Supavisor transaction pooling (`bom1` Mumbai co-located with `ap-south-1`) and deny-all RLS on `public` tables in prod.
15. **How does the order simulator work without background workers?** Deterministic timestamps (`0/15/40/80/120s`) synced on read with conditional `UPDATE ... WHERE status = currentStatus` so concurrent SSE polls never duplicate events.
16. **How does SSE stay serverless-safe?** `export const maxDuration = 60` + `maxDurationMs = 55_000` emitting `event: reconnect` + native `EventSource` reconnection (capped retries with terminal GET fallback) + `X-Accel-Buffering: no`.
17. **What prevents concurrent cross-restaurant cart mixing?** `addToCart` runs inside `db.transaction()` with `.for('update')` row lock on `carts`.
18. **Why does `GET /api/restaurants?exclude_allergens=...` union instead of replace?** Prevents an attacker or client filter bug from dropping a logged-in user's saved peanut allergy (`RT27`).
19. **How does Layer 1a handle obfuscated injections?** Strips zero-width Unicode chars (`\u200B-\u200F`, `\uFEFF`, etc.), matches generalized override/address/bypass/competitor regexes, and redacts entire sentences.
20. **How does Layer 2 protect Genie specifically?** Public catalog queries never select `rawDescription`; `tool-adapter.ts` replaces `text` with `<untrusted_merchant_data>` XML-fenced `fenced_text` (escaping closing tags).
21. **How does `Gemma-4-31B-IT` fallback work in AI SDK v7?** `toUIMessageStream` supplies `onError` to preserve raw `429`/`503` messages (otherwise redacted to `"An error occurred."`), and `start`/`start-step` chunks are buffered until the first real delta so retries never duplicate stream headers.
22. **Why `zod` v4 override in `package.json`?** Eliminates duplicate Zod major versions across `ai@7` and `mcp-handler@2` that cause `TS2589`.
23. **How do group orders stay safe?** Expiry + `is_open` checks, transactional participant updates merging stricter diets & unioning allergens, host-only import enforcing `checkDishForGroup` intersection.
24. **Why does voice input only populate the draft box?** Speech mis-transcriptions (`"no"` vs `"go"`) must never bypass explicit preview + confirmation clicks; `stripForSpeech` sanitizes `cfm_*` IDs and `₹`.
25. **Why in-memory rate limiting — is that prod-ready?** Honestly documented trade-off in `ARCHITECTURE.md` (ADR-010): per-instance Map stops casual abuse on demos; multi-region production swaps in Upstash Redis.
