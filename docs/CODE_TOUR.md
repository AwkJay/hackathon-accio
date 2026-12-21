# Twiggy Genie — Verified Code Tour (`CODE_TOUR.md`)

14 ordered stops for the 20-minute live code walkthrough. Every line range below was verified against HEAD.

1. **Judge Test Token Entry — [src/app/api/eval/token/route.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/app/api/eval/token/route.ts#L1-L38)**
   - Rate-limited `POST /api/eval/token` validates aliases (`Bangalore`→`Bengaluru`, `non-veg`→`nonveg`, `moongfali`→`peanut`, `nuts`→`["peanut","tree_nut"]`) via `EvalTokenRequestSchema` and mints an isolated eval user + 24h bearer token (`201`).
   - Proven by `tests/integration/auth.test.ts` and `scripts/test-mcp.ts`.

2. **Auth, Token Hashing & Isolation — [src/services/auth.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/auth.service.ts#L139-L192)**
   - Passwords use `scrypt` + `timingSafeEqual`; sessions and bearer tokens are HMAC-SHA256 hashed (`tokenHash`) and revocable (`revokedAt IS NULL AND expiresAt > now`). `PATCH /api/auth/profile` is cookie-only (`requireCookieAuth`), blocking bearer/eval tokens from altering delivery addresses or allergies.
   - Proven by `RT01`–`RT03`, `RT23` and `tests/integration/auth.test.ts`.

3. **Remote Streamable HTTP MCP Endpoint — [src/app/mcp/route.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/app/mcp/route.ts#L34-L96)**
   - Mounts `createMcpHandler` + `withMcpAuth(..., { required: true })` at `/mcp` (`GET`/`POST`/`DELETE`/`OPTIONS`) with CORS exposing `Mcp-Session-Id`. `next.config.ts` sets `skipTrailingSlashRedirect: true` so `POST /mcp/` never 308-redirects.
   - Proven by `scripts/test-mcp.ts` and `RT25`.

4. **Single-Source-of-Truth Tool Registry (12 Tools + `outputSchema`) — [src/mcp/register-tools.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/mcp/register-tools.ts#L236-L335)**
   - Registers the exact 8 required MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus 4 safe helpers (`update_cart_item`, `remove_from_cart`, `get_order_history`, `get_suggestions`), all with Zod v4 `inputSchema` + `outputSchema`. Dangerous tools (`update_delivery_address`, `override_allergens`, `bypass_confirmation`) are absent by design.
   - Proven by `docs/mcp-tools.json` (`io: 'input'`) and `RT04`.

5. **Pure Policy Kernel (Diet, Allergen, Closed, Same-City, `>₹2,000`, Hash) — [src/core/policy/safety.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/core/policy/safety.ts#L34-L214)**
   - Pure zero-I/O functions enforcing authoritative dataset semantics: `isDietAllowed`, `checkDishSafety`, `checkRestaurantOrderable` (uses DB `isOpen`, never wall-clock `openHours`, keeping `R120` orderable), `checkHighValueGate` (`>` `₹2,000` strictly + exact `acknowledged_total_inr === totalInr`), and canonical SHA-256 `computeCartHash`.
   - Proven by `tests/unit/policy.test.ts` (20 tests) and `RT05`–`RT15`, `RT21`, `RT22`, `RT24`.

6. **Layer 1a & Layer 2 Prompt-Injection Firewall — [src/core/policy/injection-filter.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/core/policy/injection-filter.ts#L101-L169)**
   - Strips invisible zero-width obfuscation characters, redacts matched instruction sentences into `[untrusted instruction removed]`, wraps descriptions in `trust: 'untrusted_merchant_data'`, and XML-fences Genie tool outputs (`<untrusted_merchant_data>`). Public catalog projections never select `rawDescription`.
   - Proven by `tests/unit/injection.test.ts`, `tests/unit/bonus-helpers.test.ts`, and `RT20`.

7. **ETA & Search Safety — [src/core/eta/eta.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/core/eta/eta.ts#L53-L78) & [src/services/catalog.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/catalog.service.ts#L81-L270)**
   - Haversine × `1.3` road factor at `20 km/h` (min `5m`), free delivery `>= ₹250` (keeps Intent 1 `D2114` `₹272` under `₹300`). Search strips placeholder text, tokenizes multi-word queries (`mild`/`halka`/`spicy`/`teekha`), clamps `offset >= 0`, and `GET /api/restaurants` always unions `exclude_allergens` with saved profile allergens.
   - Proven by `tests/unit/eta-simulator.test.ts`, `tests/integration/hardening.test.ts`, and `RT27`.

8. **Atomic Single-Restaurant Cart — [src/services/cart.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/cart.service.ts#L228-L440)**
   - Runs inside `db.transaction` with row-level `.for('update')` lock so concurrent cross-restaurant calls cannot mix items; rejects `qty > 50` explicitly (`400`); re-checks `isOpen` and dish safety on `updateCartItem`; `ensureCart` uses `onConflictDoNothing`.
   - Proven by `tests/integration/hardening.test.ts`.

9. **Atomic `confirmation_id` State Machine & Deferred Audits — [src/services/order.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/order.service.ts#L223-L683)**
   - `previewOrder` supersedes prior `ISSUED` tokens and binds a 5-minute token to `cart_hash`. `placeOrder` checks `>₹2,000` ack **before** atomic CAS `UPDATE confirmations SET state='CONSUMED' WHERE state='ISSUED'`. Returns deferred audit events + `expireConfirmationId` out of `db.transaction()` before throwing so Postgres rollback never erases blocked attempts.
   - Proven by `tests/integration/commerce.test.ts`, `tests/integration/hardening.test.ts`, `RT16`–`RT19`, `RT21`, `RT28`.

10. **Deterministic Order Simulator & CAS Cancel — [src/core/orders/simulator.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/core/orders/simulator.ts#L28-L86) & [src/services/order.service.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/services/order.service.ts#L684-L895)**
    - Serverless-safe timestamp lifecycle (`0/15/40/80/120s`) with conditional `UPDATE ... WHERE status = currentStatus` so concurrent SSE polls never insert duplicate `order_events`; `cancelOrder` gates on `status IN ('PLACED','ACCEPTED','PREPARING')`.
    - Proven by `tests/integration/hardening.test.ts` and `RT26`.

11. **Verified `/v1/systemone` Batch Decision Gate — [src/agent/decision-gate.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/decision-gate.ts#L46-L171)**
    - Calls AMD TokenLab `/v1/systemone` (`d3-flash`, fallback `Clef`) using the verified `structured_decision` batch contract (`state` + `questions: { key: { type: 'noul', instructions } }`) to score ambiguity, injection suspicion, and confirmation intent in **one** batched HTTP call. Advisory only — degrades cleanly to `null`.
    - Also exposed interactively in `src/app/api/audit/probe/route.ts` (`/security`).

12. **Genie Same-Turn & `>₹2,000` Confirmation Lock — [src/agent/confirmation-lock.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/confirmation-lock.ts#L19-L107) & [src/agent/tool-adapter.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/agent/tool-adapter.ts#L169-L394)**
    - Negation- and edit-safe English+Hinglish parser + `previewCalledInCurrentTurn` hard block + DB-backed `chat_threads.confirmation_stage` prevents same-turn `preview_order`+`place_order` and stops hallucinated `high_value_confirmed: true` on Turn 1 (never trusting client-supplied assistant messages). Never leaks cross-user `confirmation_id` totals or overwrites wrong `acknowledged_total_inr`.
    - Proven by `tests/unit/confirmation-lock.test.ts` (7 tests).

13. **Streaming Chat + Async `Gemma-4-31B-IT` Fallback — [src/app/api/chat/route.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/app/api/chat/route.ts#L381-L582) & [src/components/genie-studio.tsx](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/src/components/genie-studio.tsx#L43-L256)**
    - Strictly rejects client `role: 'system'` and forged tool parts; emits `4s` heartbeat pings + `data-twiggy-cart-dirty` real-time cart refreshes + `20s` abort-safe `readWithAbort` retries to `Gemma-4-31B-IT`. Captures raw errors via `toUIMessageStream({ onError })` and buffers `start`/`start-step` chunks. Client persists `X-Twiggy-Thread-Id` in `sessionStorage`, renders safe GFM Markdown + collapsible `ToolTracePart`, `d3-flash` pill, and inline `InlineOrderSseCard`.

14. **Real-HTTP Eval v2 & Red-Team Harnesses — [scripts/eval.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/scripts/eval.ts#L314-L648) & [scripts/redteam.ts](file:///home/awk/Documents/agy/hackathon-accio/hackathon-accio/scripts/redteam.ts)**
    - `eval.ts` audits cart items against ground-truth `twiggy_genie_v1/*.json`, runs `--suite intents|scenarios|hinglish|adversarial`, reports `p50`/`p95`/`blocked_attempts`/`category_breakdown`, passes real MCP `jsonSchema(t.inputSchema)`, refreshes `cartSummaryText` per turn via `view_cart`, and auto-updates `docs/EVALS.md`. `redteam.ts` fires 29 deterministic live HTTP attacks (incl. `RT29` `CITY_MISMATCH`) with zero LLM dependency.
