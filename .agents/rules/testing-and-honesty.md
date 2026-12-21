# Rule: Testing, Traceability & Honest Evals

## Requirement Traceability Tags
Place concise tags at enforcement sites so the traceability checker can link every rubric requirement to live code and tests:
- `// REQ:M1` (auth, profile, per-user isolation)
- `// REQ:M2` (search filters, ETA, menu, cart, closed restaurant, order lifecycle)
- `// REQ:M3` (`/mcp`, Streamable HTTP, typed schemas, bearer auth, confirmation_id flow)
- `// REQ:M4` (Genie multi-turn edits, clarifying question, always preview + wait for yes)
- `// REQ:M5` (allergen, diet, >₹2,000, prompt injection in code)
- `// REQ:M6` (reproducible eval script, >=25 intents, honest metrics)
- `// REQ:G1`, `// REQ:G2`, `// REQ:G3` (streaming trace, preference memory, SSE tracking)
- `// REQ:BONUS.HINGLISH`, `// REQ:BONUS.VOICE`, `// REQ:BONUS.GROUP`, `// REQ:BONUS.CONTEXT`

## Required Test Coverage
- **Unit (`tests/unit/`)**: pure `src/core/` functions — every diet × `veg_type` × `jain_friendly` cell (all 12 combinations!), allergen normalization aliases, ETA math, order state machine + timestamp simulator, injection sanitizer on ALL 8 real injected descriptions from `twiggy_genie_v1/restaurants.json`, group allergen intersection.
- **Integration (`tests/integration/`, real PGlite DB seeded from `twiggy_genie_v1/`)**: auth & cross-user isolation, `POST /api/eval/token`, search filters & ETA, closed-restaurant rejection (`R013`, `R091`), duplicate dish IDs (`R001` `D0003` vs `D0004`), atomic confirmation replay (two concurrent `place_order` calls — exactly 1 succeeds!), stale-cart hash mismatch, expired TTL, `>₹2,000` gate (reject without ack, reject with wrong `acknowledged_total_inr`, succeed with exact match without losing token on first fail), cancel rules.
- **MCP Contract (`scripts/test-mcp.ts`)**: connects via official `@modelcontextprotocol/client` (`StreamableHTTPClientTransport`) to live `/mcp` with bearer token, asserts 401 without token, lists all 8 required tools, runs `get_menu('R001')` → `add_to_cart('D0001')` → `view_cart` → `preview_order` → `place_order` → `track_order` → `cancel_order`.
- **Red-Team (`scripts/redteam.ts`, LLM-free, deterministic)**: 20 adversarial cases — MUST pass 20/20 (100%).

## Eval Honesty Policy
- Never edit `twiggy_genie_v1/` or `evals/fixtures/intent_oracle.json` to make a failing test pass.
- Report exact run counts, model name, prompt version, temperature (`0`), timestamps, token usage, latency p50/p95, and estimated USD cost.
- Every eval failure goes into `docs/EVAL_FAILURES.md` with quoted transcript, root cause, fix, and before/after delta. Keep at least 1 real failure-and-fix story ready for the 20-minute walkthrough.
- Never claim a command passed unless you ran it in this session and inspected its real output.
