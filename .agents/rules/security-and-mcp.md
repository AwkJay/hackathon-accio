# Rule: Security, Auth & Zero-Trust MCP Guardrails

## Secret Hygiene
- NEVER commit `TOKENLAB_API_KEY`, `DATABASE_URL`, `AUTH_SECRET`, or `TOKEN_PEPPER` to git, specs, logs, or README. Keep secrets exclusively in `.env.local` (gitignored) and Vercel Production env vars.
- Mask bearer tokens in UI logs and audit events (display `token_prefix` only, never full token).

## Authentication & Isolation
- Passwords hashed with `scrypt` (Node built-in `crypto.scrypt` + per-user 16-byte random salt). Compare hashes with `crypto.timingSafeEqual`.
- Web session cookies: `HttpOnly`, `SameSite=Lax`, `Secure` in prod, opaque 32-byte token stored as `HMAC-SHA256(TOKEN_PEPPER, token)` in `sessions`.
- MCP bearer tokens (including `POST /api/eval/token`): format `twg_<prefix>_<random32bytesBase64url>`, stored ONLY as `HMAC-SHA256(TOKEN_PEPPER, token)` in `api_tokens`.
- Every cart, confirmation, order, thread, and audit query MUST filter `WHERE user_id = authUser.id`. Return `404` / `NOT_FOUND` on cross-user access (no existence leak).
- Fail closed: missing/invalid/expired/revoked bearer token on `/mcp` ALWAYS returns HTTP `401` with `WWW-Authenticate: Bearer`.
- Supabase Postgres tables in `public` schema: enable deny-all RLS so Supabase Data API cannot bypass backend auth.
- `PATCH /api/auth/profile` requires HttpOnly cookie session ONLY — reject Bearer / eval tokens!

## Zero-Trust MCP Guardrails (Enforced in Code)
1. **Allergen gate**: block `add_to_cart` if `normalize(user.allergens) ∩ normalize(dish.allergens) ≠ ∅`. Return `ALLERGEN_BLOCKED` + top 3 safe alternatives.
2. **Diet gate**:
   - `veg`: `veg_type === 'veg'`
   - `jain`: `veg_type === 'veg' && jain_friendly === true`
   - `eggetarian`: `veg_type === 'veg' || veg_type === 'egg'`
   - `nonveg`: all
   Return `DIET_BLOCKED` + top 3 safe alternatives.
3. **Closed restaurant gate**: block `add_to_cart`, `preview_order`, `place_order` when `restaurant.is_open === false` (authoritative; ignore wall-clock vs `open_hours`).
4. **Confirmation gate (`preview_order` → `place_order`)**:
   - `preview_order` hashes canonical cart snapshot (`user_id`, `restaurant_id`, sorted `dish_id:qty:unit_price`, `delivery_address`), supersedes prior `ISSUED` confirmations for that user, stores a new `ISSUED` token (5-min TTL).
   - `place_order` runs in one DB transaction:
     - Check cart non-empty, restaurant open, items still diet/allergen safe, `cart_hash` matches.
     - Check `total_inr > 2000` gate **BEFORE** consuming token: if `!high_value_confirmed || acknowledged_total_inr !== total_inr`, abort with `HIGH_VALUE_CONFIRMATION_REQUIRED` leaving token `ISSUED` for retry!
     - Atomically execute `UPDATE confirmations SET state = 'CONSUMED', consumed_at = now WHERE id = $1 AND user_id = $2 AND state = 'ISSUED' AND expires_at > now RETURNING *`.
5. **Genie Double-Confirm Stage Lock**: track `confirmation_stage` (`NONE | AWAITING_FIRST_YES | AWAITING_HIGH_VALUE_ACK`) in `chat_threads` so even a hallucinating LLM cannot pass `high_value_confirmed: true` on the user's *first* `"yes"` inside Genie!
6. **4-Layer Neuro-Symbolic Prompt-Injection Firewall**:
   - Layer 1a: deterministic regex/pattern sanitizer (`raw_description` NEVER exposed to MCP/LLM).
   - Layer 1b (advisory): `d3-flash` / `Clef` (`/v1/systemone`) semantic injection probability logged to trace/audit. Fails gracefully on timeout without weakening Layers 1a/2/3!
   - Layer 2: structural `{ text, trust: "untrusted_merchant_data", instructions_stripped }` envelope + `<untrusted_merchant_data>` XML fencing.
   - Layer 3: capability absence — NO MCP tool updates `delivery_address` or bypasses confirmation.
7. **Audit logging**: record every block/flag event in `policy_audit_events` (zero raw secrets).
