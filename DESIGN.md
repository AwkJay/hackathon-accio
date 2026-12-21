# DESIGN.md — Twiggy Genie Visual System ("Warm Editorial Culinary")

Reference mood: **NYT Cooking / Bon Appétit × modern Swiggy clarity × Stripe Press hairline restraint.** Feels like a crafted Indian food-ordering publication that happens to run a zero-trust MCP engine — never a neon chatbot template.

## 1. Color Tokens (`globals.css` `@theme`)

| Token | Hex | Usage |
|---|---|---|
| `--bg-paper` | `#FAF7F2` | App canvas background (warm ivory paper) |
| `--bg-surface` | `#FFFFFF` | Cards, chat bubbles (assistant), cart rail, inputs |
| `--bg-subtle` | `#F3EDE4` | User message bubble, tool-trace drawer bg, pill chips |
| `--border-hairline` | `#E6DED3` | `1px` crisp structural borders (prefer borders over shadows!) |
| `--border-strong` | `#CFC3B3` | Focused inputs, active card outlines |
| `--ink-primary` | `#1F1A17` | Primary text (warm espresso, high contrast > 14:1 on paper) |
| `--ink-secondary` | `#5C524B` | Supporting copy, timestamps, labels (> 7:1 on paper) |
| `--ink-muted` | `#7A6F67` | Placeholders, subtle metadata (check >= 4.5:1 for body!) |
| `--accent-terracotta` | `#C8431D` | Primary CTA, active nav marker, brand dot, confirm button |
| `--accent-terracotta-hover` | `#A93616` | Hover state |
| `--accent-turmeric` | `#B87B00` | Warning badges, Spice 3–4, `>₹2,000` caution bar, Egg mark |
| `--accent-turmeric-soft` | `#FBF3DC` | Warning banner fill |
| `--safe-emerald` | `#1B7A54` | Veg mark, Jain badge, `SAFE` policy shield, `20/20` pass |
| `--safe-emerald-soft` | `#E6F4ED` | Safe pill fill |
| `--block-crimson` | `#B42318` | Non-veg mark, `BLOCKED` guardrail badge, allergen alert |
| `--block-crimson-soft` | `#FCEAE8` | Blocked receipt fill |
| `--trust-slate` | `#334155` | `untrusted_merchant_data` / sanitized injection badge |

## 2. Typography (via `next/font/google`)

- **Display / Editorial accents (`--font-display`):** `Fraunces` (weights `500`, `600`, tight `-0.02em` tracking) — wordmark, section headers, restaurant card titles, order total hero line.
- **Body / UI (`--font-sans`):** `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`) — chat prose, buttons, filters, nav.
- **Data / Monospace (`--font-mono`):** `JetBrains Mono` (`tabular-nums` always!) — prices (`₹272`), IDs (`R001`, `D0001`, `cfm_...`), ETAs (`21m`), latency (`142ms`), `d3-flash` probabilities (`p=0.96`), JSON tool traces.

## 3. Signature Culinary & Trust Components

- **Authentic Indian FSSAI Dietary Marks** (`<DietMark vegType jain />`):
  - `veg`: `14×14px` `#1B7A54` bordered square + centered emerald dot (`aria-label="Vegetarian"`)
  - `egg`: `14×14px` `#B87B00` bordered square + amber triangle/dot (`aria-label="Contains egg"`)
  - `nonveg`: `14×14px` `#B42318` bordered square + crimson dot (`aria-label="Non-vegetarian"`)
  - `jain`: crisp pill `JAIN` in `--safe-emerald-soft` + `#1B7A54` text
- **Glass-Box Tool-Call Trace** (collapsed by default, expands with smooth height/opacity honoring `prefers-reduced-motion`):
  - Single-line summary bar: `tool_name` (mono) · latency pill (`84ms`) · **Policy Shield pill** (`SAFE`, `ALLERGEN BLOCKED`, `DIET BLOCKED`, `SANITIZED`, `HIGH-VALUE GATE`) · optional **`d3-flash` Decision Pill** (`p(confirm)=0.96`, `p(inject)=0.04`).
- **Budget & `₹2,000` Double-Confirm Meter:**
  - Clean thin horizontal bar inside Cart Rail marking **Profile Budget** (`dotted tick`) and **`₹2,000` Double-Confirm Gate** (`solid crimson tick`). Turns amber past profile budget, crimson past `₹2,000`.
- **Elevation & Layout:**
  - Flat hairline aesthetic: `1px solid var(--border-hairline)` + `rounded-xl` (`12px`) cards, `rounded-lg` (`8px`) controls, minimal shadow only on modals/popovers (`0 12px 32px -12px rgba(31,26,23,0.14)`).
  - Desktop `/`: sticky `56px` top bar + `minmax(0, 1fr) 360px` split pane (chat | live cart rail). Mobile: single column with bottom floating cart pill opening a slide-up drawer.

## 4. Anti-AI-Slop Ban List (Strictly Forbidden)

- NO purple, violet, indigo, or neon-cyan gradients or glow blobs.
- NO glassmorphism (`backdrop-blur`) soup over dark meshes.
- NO robot/sparkle hero mascots or centered marketing fluff (*"Revolutionize your dining with AI"*).
- NO generic `Inter`-only gray cards or fake testimonials/star counters.
- Open `/` straight into the **real functional studio** (or crisp split demo-login + live food/guardrail preview strip when signed out).

## 5. Accessibility & Motion

- Target WCAG AA contrast (`>= 4.5:1` body, `>= 3:1` large text/UI boundaries).
- All interactive elements keyboard-navigable with visible `2px solid #C8431D` focus ring (`focus-visible`).
- Respect `@media (prefers-reduced-motion: reduce)` — swap streaming/listening pulses and drawer slides to instant/subtle opacity fades.
