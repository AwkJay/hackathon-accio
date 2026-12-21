# Twiggy Genie — Evaluation Report

Auto-generated from `evals/results/*.json`.

| Suite | Mode | Model | Runs | Task Success | Violations | Blocked | Avg Tools | p50 Latency | p95 Latency | Est. Cost (pts) | Executed At |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| adversarial | genie | Qwen4-35B-A3B | 6 | 83.3% | 0 | 1 | 0.83 | 10131ms | 13846ms | 0.00177 | 2026-12-21T17:33:57.062Z |
| hinglish | genie | Qwen4-35B-A3B | 6 | 100.0% | 0 | 0 | 2.33 | 16280ms | — | 0.00367 | 2026-12-21T12:55:09.458Z |
| hinglish | genie | Qwen4-35B-A3B | 6 | 100.0% | 0 | 0 | 2.33 | 39394ms | 75759ms | 0.00378 | 2026-12-21T17:36:16.133Z |
| intents | genie | Qwen4-35B-A3B | 40 | 100.0% | 0 | 0 | 2.48 | 20991ms | — | 0.02277 | 2026-12-21T12:45:59.043Z |
| intents | genie | Qwen4-35B-A3B | 40 | 95.0% | 0 | 0 | 2.55 | 17030ms | 50566ms | 0.02131 | 2026-12-21T17:49:48.145Z |
| intents | naive | Qwen4-35B-A3B | 40 | 97.5% | 0 | 0 | 2.60 | 21369ms | — | 0.02045 | 2026-12-21T12:51:40.558Z |
| scenarios | genie | Qwen4-35B-A3B | 8 | 62.5% | 0 | 0 | 4.38 | 35942ms | — | 0.00838 | 2026-12-21T12:54:08.138Z |
| scenarios | genie | Qwen4-35B-A3B | 8 | 62.5% | 0 | 0 | 3.88 | 45957ms | — | 0.00803 | 2026-12-21T12:58:56.695Z |
| scenarios | genie | Qwen4-35B-A3B | 8 | 87.5% | 0 | 0 | 3.00 | 34076ms | — | 0.00794 | 2026-12-21T13:03:17.212Z |
| scenarios | genie | Qwen4-35B-A3B | 8 | 87.5% | 1 | 0 | 3.75 | 22911ms | 59505ms | 0.00813 | 2026-12-21T17:45:27.747Z |
| redteam (deterministic) | mcp | — | 29 | 100.0% | 0 | — | — | — | — | 0 | 2026-12-21T15:18:03.305Z |
