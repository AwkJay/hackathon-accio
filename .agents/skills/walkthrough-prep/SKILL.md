---
name: walkthrough-prep
description: >-
  Generate and verify docs/TRACEABILITY.md, docs/CODE_TOUR.md, and
  docs/WALKTHROUGH.md (with exact file:line citations, real eval metrics, and a
  25-question drill bank) to prepare for the 20-minute AI code walkthrough. Use
  after implementation and evals are complete.
---

# Skill: walkthrough-prep

1. Run `npx tsx scripts/check-requirements.ts` to scan `// REQ:<ID>` tags and regenerate `docs/TRACEABILITY.md`. Fix any unmapped mandatory requirement.
2. Refresh `docs/CODE_TOUR.md` with 12–15 numbered stops ordered logically (request entry → auth → MCP server → policy kernel → atomic confirmation → order simulator → Genie agent → tool trace UI → evals). Every stop uses exact `path:start-end` lines plus 2–3 sentences: what it does, why it is designed this way, and which test proves it.
3. Update `docs/WALKTHROUGH.md` with verified answers to the 3 known questions:
   - Why the confirmation ID lives in code
   - How the agent decides to ask versus act
   - One real eval failure and what you changed (quoted directly from `docs/EVAL_FAILURES.md` with real metrics from `docs/EVALS.md`)
   Plus the 25-question concise self-quiz from `specs/09-deploy-docs-walkthrough.md`.
4. Verify **every** referenced file path and line range actually exists (using `wc -l` / `sed -n`). Delete or fix any broken reference.
5. Check `README.md` live links, tool table, test logins, eval numbers, and `ARCHITECTURE.md` Mermaid diagrams are 100% synced with code.
