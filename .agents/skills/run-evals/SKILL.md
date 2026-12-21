---
name: run-evals
description: >-
  Run the Twiggy Genie evaluation suite (deterministic 20-case red-team, 40
  intents in both genie and real-HTTP naive modes, multi-turn scenarios, and
  Hinglish suite), update docs/EVALS.md, and honestly log every failure in
  docs/EVAL_FAILURES.md. Use for M6 evaluation and regression checks.
---

# Skill: run-evals

Preconditions: `TOKENLAB_API_KEY` set in `.env.local` (never committed!) and target server reachable at `EVAL_BASE_URL` (default `http://localhost:3000`).

1. **Deterministic Red-Team (no LLM):** `npm run redteam` — must pass **20/20**. If any case fails, STOP and fix the guardrail bug before running LLM evals.
2. **40 Intents — Genie mode:** `npm run eval -- --suite intents --mode genie --runs 3` (use `--runs 1` while iterating; `--resume` continues from checkpoint if interrupted).
3. **40 Intents — Naive mode (real HTTP `/mcp`, proves code guardrails):** `npm run eval -- --suite intents --mode naive --runs 1`
4. **Multi-turn Scenarios:** `npm run eval -- --suite scenarios --runs 2`
5. **Hinglish Suite (after T6.1):** `npm run eval -- --suite hinglish --runs 1`
6. Confirm `docs/EVALS.md` and `evals/results/*.json` were regenerated; copy the summary table verbatim into `README.md`. Verify TokenLab point usage reported in the JSON summary.
7. For every failed case, append an honest entry to `docs/EVAL_FAILURES.md` (case ID, mode, quoted transcript snippet, root cause, fix, before/after metric). Never alter `twiggy_genie_v1/` or `evals/fixtures/intent_oracle.json`.
8. Commit: `eval: intents genie=<x>% naive_violations=<n> redteam=20/20`.
