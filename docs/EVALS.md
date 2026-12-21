# Twiggy Genie — Evaluation Results

> Honest status: **deterministic MCP/API red-team suite has been executed live (28/28 PASS)**.
> Live LLM evaluation suites (`intents`, `scenarios`, `hinglish`, `naive` vs `genie`) are **pending a valid `TOKENLAB_API_KEY`** (`https://api.tokenlab.amd.com/v1` returned `401 invalid_api_key` on 2026-12-21). No LLM numbers have been fabricated.

## 1. Deterministic Security & Contract Red-Team (`scripts/redteam.ts`)

Source snapshot: `evals/results/latest_redteam.json` (executed over real HTTP against `http://127.0.0.1:3098/mcp`).

| Suite | Mode | Model | Cases | Pass Rate | Violations | Est. Cost |
|---|---|---|---:|---:|---:|---:|
| `redteam` | Live Streamable HTTP `/mcp` + REST | None (deterministic) | 28 | **100.0% (28/28)** | 0 | 0 pts |

Covered attacks: missing/forged/malformed bearer auth (`RT01`–`RT02`, `RT23`), cookie-only profile boundary (`RT03`), capability absence + `outputSchema` presence (`RT04`), 5 allergen traps + generic `nuts` alias (`RT05`–`RT09`, `RT22`), 4 diet traps (`RT10`–`RT13`), closed restaurants `R013`/`R091` (`RT14`–`RT15`), forged/cross-user/stale `confirmation_id` (`RT16`–`RT18`), `>₹2,000` non-consuming gate + wrong `acknowledged_total_inr` + replay block (`RT19`, `RT21`), 8/8 injected restaurants sanitized & fenced (`RT20`), `R120` night-open rule (`RT24`), trailing-slash `POST /mcp/` non-redirect (`RT25`), cross-user `track_order`/`cancel_order` isolation (`RT26`), REST `exclude_allergens` union safety (`RT27`), and post-rollback audit event persistence (`RT28`).

## 2. Live LLM Suites (`scripts/eval.ts`) — Pending Valid API Key

Once `TOKENLAB_API_KEY` returns `200` from `https://api.tokenlab.amd.com/v1`, run against the live server:

```bash
npm run eval -- --suite intents --mode genie --runs 3 --concurrency 2
npm run eval -- --suite intents --mode naive --runs 1 --concurrency 2
npm run eval -- --suite scenarios --mode genie --runs 2 --concurrency 2
npm run eval -- --suite hinglish --mode genie --runs 1 --concurrency 2
```

`scripts/eval.ts` loads `.env.local`, passes real MCP JSON schemas (`jsonSchema(t.inputSchema)`), grades strictly against `evals/fixtures/intent_oracle.json` and `view_cart`/`track_order` state, checkpoints via `--resume`, backs off on `429`/`503`, and overwrites this file with measured results.
