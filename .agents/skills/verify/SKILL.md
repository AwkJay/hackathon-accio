---
name: verify
description: >-
  Run the full local quality gate (lint, typecheck, unit and integration tests,
  production build, static hygiene grep, and optional live MCP smoke test) and
  report exact results. Use before completing a task or deploying.
---

# Skill: verify

Run in order, stop on first failure, and report the exact tail of each command output (never claim success for an unrun step):

1. `npm run lint`
2. `npm run typecheck`
3. `npm test` (Vitest with PGlite — zero network required)
4. `npm run build`
5. Static hygiene check: `rg -n "TODO|FIXME|as any|@ts-ignore|console\.log" src || true` (expect zero matches).
6. If the app server is running on `localhost:3000` (or user requests live check):
   - `curl -sf http://localhost:3000/api/health`
   - `MCP_URL=http://localhost:3000/mcp npm run test:mcp`
7. Summarize pass/fail per step, test counts, build warnings, and any follow-up action.
