import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

const LLMS_TXT = `# Twiggy Genie

> Zero-trust food delivery commerce backend, authenticated remote Streamable HTTP MCP server (\`/mcp\`), and Genie streaming web agent across 6 Indian cities (120 restaurants, 3,000 dishes).

## When to use this

Use Twiggy Genie when an AI assistant or automated evaluator needs to:
- Search Indian restaurant catalogs and menus with server-side dietary (\`veg\`, \`jain\`, \`eggetarian\`, \`nonveg\`), allergen, spice (0–5), price, rating, and distance-based ETA filtering.
- Safely add dishes to a per-user cart where allergen, diet, closed-restaurant (\`is_open === false\`), and same-city delivery (\`CITY_MISMATCH\`) guardrails are enforced strictly in application code and Postgres transactions.
- Run a two-phase checkout flow: \`preview_order\` mints a single-use, 5-minute, cart-hash-bound \`confirmation_id\`, and \`place_order\` atomically consumes it (requiring \`high_value_confirmed: true\` and exact \`acknowledged_total_inr === total_inr\` for orders strictly above ₹2,000 without consuming the token on missing ack).
- Track or cancel orders across the simulated lifecycle \`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED\`.
- Audit prompt-injection sanitization across 8 poisoned merchant descriptions (Layer 1a deterministic regex + Layer 1b advisory AMD TokenLab \`d3-flash\` \`/v1/systemone\` + Layer 2 structural XML fencing).

## Required Integration Contract

- **Remote MCP Endpoint (Streamable HTTP):** \`${BASE_URL}/mcp\` (supports \`OPTIONS\`, \`GET\`, \`POST\`, \`DELETE\`, \`skipTrailingSlashRedirect: true\`, Bearer auth required).
- **Automated Eval Token Endpoint:** \`POST ${BASE_URL}/api/eval/token\`
  - Request JSON: \`{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": string[], "city": string, "budget"?: number}\`
  - Normalizes aliases (e.g. \`Bangalore\` → \`Bengaluru\`, \`non-veg\` → \`nonveg\`, \`peanuts\`/\`moongfali\` → \`peanut\`, \`nuts\` → \`["peanut","tree_nut"]\`).
  - Response (\`201\`): \`{"token": "twg_eval_...", "user_id": "...", "expires_at": "...", "profile": {...}}\`
- **Public Machine-Readable Metadata:**
  - MCP Server Card: \`${BASE_URL}/.well-known/mcp.json\`
  - Full Zod-Derived Tool Schemas (JSON): \`${BASE_URL}/api/mcp-tools\`
  - OpenAPI 3.1 REST Specification: \`${BASE_URL}/api/openapi.json\`
  - Health Check: \`${BASE_URL}/api/health\`
  - Sitemap: \`${BASE_URL}/sitemap.xml\`

## MCP Tools (8 Required Core + 4 Safe Helpers)

Core required tools:
1. \`search_restaurants\`
2. \`get_menu\`
3. \`add_to_cart\`
4. \`view_cart\`
5. \`preview_order\`
6. \`place_order\`
7. \`track_order\`
8. \`cancel_order\`

Safe supplementary helpers:
9. \`update_cart_item\`
10. \`remove_from_cart\`
11. \`get_order_history\`
12. \`get_suggestions\`

Intentionally absent (security-by-absence): \`update_delivery_address\`, \`override_allergens\`, \`bypass_confirmation\`, \`force_place_order\`.

## Key Web Pages

- [Genie Studio](${BASE_URL}/): Streaming web agent, visible tool-call trace, live cart rail, voice controls, Hinglish support, preference memory.
- [Restaurants & Menus](${BASE_URL}/restaurants): Direct Commerce API filter view with FSSAI veg/egg/Jain marks, ETA, closed badges, and sanitized descriptions.
- [Security Proof Lab](${BASE_URL}/security): Interactive live proofs, unseen prompt-injection inspector (Layer 1a + Layer 1b \`d3-flash\`), 8 sanitized merchant descriptions, and live policy audit log.
- [Orders & Live SSE Tracker](${BASE_URL}/orders): Simulated order lifecycle tracker with Server-Sent Events and cancel controls.
- [Group Orders](${BASE_URL}/group): Shared link ordering with strictest-diet merge and union-allergen conflict checks.
- [Eval & Red-Team Scorecard](${BASE_URL}/evals): Committed deterministic red-team (29/29) and real AMD TokenLab benchmark snapshots.
- [MCP Hub](${BASE_URL}/connect): Personal bearer token minting, Cursor/Claude Desktop JSON config, and eval token \`curl\` contract.
- [About](${BASE_URL}/about) · [Contact](${BASE_URL}/contact) · [Privacy](${BASE_URL}/privacy): Project scope, technical contact (\`demo@twiggy.demo\`), and data handling details.

## Demo Accounts (Password: \`TwiggyDemo!2026\`)

- \`priya@twiggy.demo\` — Bengaluru · \`veg\` · avoids \`peanut\` · ₹500 budget (3 delivered orders)
- \`arjun@twiggy.demo\` — Mumbai · \`jain\` · avoids \`gluten\` · ₹600 budget
- \`meera@twiggy.demo\` — Chennai · \`nonveg\` · avoids \`shellfish\` · ₹800 budget

## Source Code

- Public repo: https://github.com/AwkJay/hackathon-accio
`;

export function GET() {
  return new NextResponse(LLMS_TXT, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
