# Rule: Layered Architecture & Shared Policy Kernel

## Directory Boundaries
Enforce strict one-way imports so the same safety rules protect REST, MCP, and Genie:

```text
src/core/            # Pure TypeScript domain logic (zero DB, zero HTTP, zero Next.js, zero LLM imports)
  policy/            # checkDishSafety, checkRestaurantOrderable, checkHighValueGate, injectionFilter, normalizeAllergen
  eta/               # haversineKm, estimateEtaMinutes, cityCentroid
  orders/            # ORDER_STATES, ALLOWED_TRANSITIONS, computeSimulatedStatus
  group/             # computeGroupAllergenIntersection
  schemas/           # Shared Zod v4 schemas (source of truth for API, MCP, OpenAPI, docs)
src/db/              # Drizzle schema, dual client (Neon / PGlite), migrations, idempotent seed, repositories/
src/services/        # Orchestration + DB transactions (auth, catalog, cart, order, confirmation, audit, group, preferences)
src/mcp/             # MCP server tool registration (thin wrappers calling src/services/ + untrusted-data envelope)
src/agent/           # System prompt, model factory, MCP-backed tool adapter, ask-vs-act policy helpers, Hinglish/context helpers
src/app/             # Next.js App Router pages, /api/* routes, and /mcp/route.ts (zero business logic here!)
src/components/      # React UI components (no direct DB or secret imports)
scripts/             # seed, migrate, check-requirements, export-schemas, redteam, eval runner
```

## Hard Rules
- `src/app/**/route.ts` and `src/mcp/tools/*.ts` MUST call `src/services/*` — never write raw Drizzle queries or inline policy checks in transport files.
- `src/core/*` MUST remain 100% pure & deterministic (inject `now: Date` as a parameter instead of calling `Date.now()` deep inside helpers).
- **Single source of truth for Zod schemas**: import input/output schemas from `src/core/schemas/` into REST routes, MCP tool definitions, and `scripts/export-schemas.ts`.
- Never import `@electric-sql/pglite` unconditionally in client bundles or Edge routes; keep all DB/MCP/agent routes on Node runtime (`export const runtime = 'nodejs'`).
- Never swallow errors with empty `catch {}`. Return typed domain errors (`DomainError` with `code`, `httpStatus`, `userMessage`, `details`, `safeAlternatives?`).
