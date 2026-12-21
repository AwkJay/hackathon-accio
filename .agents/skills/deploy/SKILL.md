---
name: deploy
description: >-
  Deploy Twiggy Genie to Vercel production with Supabase Postgres (pooler
  :6543 + RLS), run idempotent migrations and seeding, and externally
  smoke-test /api/health, /api/eval/token, /mcp (including OPTIONS/trailing
  slash), and the 20-case red-team suite. Use at T3.3 (early MCP deploy) and
  T7.1 (final submission deploy).
---

# Skill: deploy

1. Run the `verify` skill first. Never deploy a failing build.
2. Verify Production env vars exist in Vercel (never preview-only):
   - `DATABASE_URL` (Supabase **Transaction Pooler `:6543`** URL!)
   - `DIRECT_DATABASE_URL` (Supabase direct `:5432`, used only by `db:migrate` / `db:seed`!)
   - `AUTH_SECRET`, `TOKEN_PEPPER`
   - `TOKENLAB_API_KEY`, `TOKENLAB_BASE_URL` (`https://api.tokenlab.amd.com/v1`), `GENIE_MODEL` (`Qwen4-35B-A3B`), `GENIE_FALLBACK_MODEL` (`Gemma-4-31B-IT`), `DECISION_MODEL` (`d3-flash`)
   - `PUBLIC_BASE_URL`, `NEXT_PUBLIC_APP_URL`
3. Run idempotent migration (including deny-all RLS SQL) and seed against production Supabase DB:
   - `DIRECT_DATABASE_URL="$PROD_DIRECT_URL" npm run db:migrate`
   - `DIRECT_DATABASE_URL="$PROD_DIRECT_URL" npm run db:seed`
4. Deploy production: `vercel deploy --prod`. Capture the **production** URL (NEVER preview — Vercel Deployment Protection returns HTTP 401 on `/mcp`).
5. External smoke test against `$URL`:
   - `curl -sf "$URL/api/health"` (expect `restaurants: 120`, `dishes: 3000`)
   - Confirm `curl -s -o /dev/null -w "%{http_code}\n" "$URL/mcp"` prints `401`
   - Confirm `OPTIONS "$URL/mcp"` returns CORS headers including `Mcp-Session-Id` in `Access-Control-Expose-Headers`
   - `TOKEN=$(curl -sf -X POST "$URL/api/eval/token" -H 'content-type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bangalore","budget":500}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.token)")` (also verifies alias `Bangalore→Bengaluru`!)
   - `MCP_URL="$URL/mcp" MCP_TOKEN="$TOKEN" npm run test:mcp`
   - `EVAL_BASE_URL="$URL" npm run redteam` (expect **20/20**)
6. At `T7.1`: connect MCP Inspector (`npx @modelcontextprotocol/inspector@latest`) to `$URL/mcp` (Streamable HTTP + Bearer `$TOKEN`) and save screenshot to `docs/img/mcp-inspector.png`.
7. Update the Live Links table in `README.md` and commit.
