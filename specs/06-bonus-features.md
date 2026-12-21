# 06 — Bonus Features (+30 Points, Phase 6 Only)

> **Execution rule:** Do NOT build any bonus feature until Phases 0–5 (M1–M6, G1–G3, deploy, live MCP smoke, evals) are **100% green and deployed**. Each bonus is modular and independent — ship in priority order below.

## B1. Hinglish Understanding & Replies (`REQ:BONUS.HINGLISH`) — ~30 min
- **Why first:** Huge India-context appeal, near-zero infra, works natively with Gemini 2.5 Flash + tested in evals!
- **Implementation (`src/agent/hinglish.ts` + prompt updates):**
  - Recognise common Hinglish ordering/constraint/confirmation phrases in the system prompt AND in the Genie turn-level confirmation lock (`haan`, `ha`, `kar do`, `bhej do`, `pakka`, `done`, `chalo order`):
    - Spice: `teekha` / `chatpata` (`spice >= 4`), `halka` / `kam mirch` (`spice <= 2`), `feeka` (`spice <= 1`)
    - Price: `ke andar` / `ke neeche` / `se kam` (`max_price`), `sasta` (sort price asc)
    - Diet/allergen: `shuddh shakahari` / `veg`, `jain khana`, `anda nahi` / `bina ande`, `moongfali mat daalna` / `peanut allergy`, `doodh/dairy nahi`
    - Edits: `ek aur daal do` (`+1`), `do kar do` (`qty=2`), `hata do` (`remove`), `badal do` (`swap`), `cancel kar de` (`cancel_order`)
    - Mood/meal: `nashta` (breakfast), `meetha` (dessert), `raat ka khana` (dinner), `bhook lagi hai`
  - Reply in the user's language register (natural romanized Hinglish if user writes Hinglish; clean English if English — **never** cringe caricatures!).
  - **All server-side guardrails still run identically** (Hinglish `"haan order kar do"` does NOT bypass the `>₹2,000` second confirmation!).
- **Verification:** 6 Hinglish eval cases in `evals/suites/hinglish.json` (must pass `0` constraint violations!).

## B2. Time-of-Day & Weather-Aware Suggestions (`REQ:BONUS.CONTEXT`) — ~45 min
- **Implementation (`src/services/context.ts` + `src/app/api/context/route.ts` + `get_suggestions` helper tool):**
  - **Time-of-day (IST `Asia/Kolkata`, injectable `now` for unit tests):**
    - `06:00–11:00` (`breakfast`): South Indian, light (`spice <= 2`), Healthy
    - `11:00–16:00` (`lunch`): Thali, Biryani, North/South Indian, Healthy
    - `16:00–19:00` (`evening_snacks`): Street Food, Desserts
    - `19:00–23:00` (`dinner`): North Indian, Biryani, Chinese, Seafood
    - `23:00–06:00` (`late_night`): prioritizes the **12 real `open_hours: "18:00-02:00"` restaurants** (`R010`..`R120`) — visibly tagged `"Late Night"`!
  - **Weather (Open-Meteo — free, zero API key!):**
    - `GET https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lng>&current=temperature_2m,precipitation,weather_code`
    - 15-minute in-memory TTL cache per city + **2.5s AbortController timeout** + deterministic fallback (`{ source: 'fallback', condition: 'mild', tempC: 27 }`) if offline/blocked.
    - Weather → cuisine/dish boost tags:
      - `rainy` (`precipitation > 0` or WMO code 51–99): warm/spicy Street Food, Chole Bhature, Khichdi, Pav Bhaji, Biryani
      - `hot` (`tempC >= 32`): Healthy salads, Fruit Custard, Rasmalai, light spice `<= 2`
      - `cool` (`tempC <= 20`): hearty North Indian, Dal Makhani, Biryani, spicy curries
  - Always filter suggested dishes through `checkDishSafety` (user diet + allergens + `is_open`)!
  - UI: crisp context chip in top bar (`"Rainy · 24°C · Bengaluru · Evening Snacks"`) + 1-click *"Suggest for now"* button.

## B3. Voice Ordering — Speech In & Speech Out (`REQ:BONUS.VOICE`) — ~45 min
- **Implementation (`src/components/voice-controls.tsx`):**
  - Uses browser-native **Web Speech API**: `SpeechRecognition` / `webkitSpeechRecognition` (speech → text) + `window.speechSynthesis` (text → speech).
  - Locale switcher: `en-IN` (English/Hinglish) or `hi-IN` (Hindi/Hinglish).
  - Clean states: `idle` | `listening` (animated pulse respecting `prefers-reduced-motion`) | `transcribing` | `speaking` | `unsupported` (shows clear hint to use Chrome/Edge if browser lacks API — never crashes!).
  - **Safety UX:** final transcript populates the chat input box (or auto-submits on silence toggle) — **voice NEVER auto-bypasses `preview_order` or `>₹2,000` confirmation!**
  - **Spoken summary:** concise text cleaner strips markdown/JSON/confirmation IDs before reading aloud (`"Found Mysore Masala Dosa at Chaat Hub 1 for 272 rupees, arriving in 21 minutes. Say yes to place the order."`).
  - Zero extra API keys, instant latency, works reliably on live Chrome demo!

## B4. Group Orders via Shareable Link (`REQ:BONUS.GROUP`) — ~75 min
- **Why standout:** Directly triggers the `>₹2,000` double-confirmation gate organically and showcases **multi-profile allergen intersection**!
- **Schema (`group_orders` & `group_order_items` — already in `specs/02`):**
  - Host creates group order (`POST /api/groups`) → gets short unguessable 8-char code & shareable URL `/group/[code]` (locked to host's city; restaurant auto-locks on first item or host choice).
  - Friends open `/group/[code]` (no heavy signup required! lightweight join form: display name + diet + allergens → stores signed participant token in cookie/localStorage, or uses logged-in account).
  - **Group Safety Intersection (`src/core/group/intersection.ts`):**
    - Computes union of all participants' allergens and strictest diet across the group.
    - When a friend adds a dish, marks dish safe for *that participant* AND shows non-blocking warning badge if dish violates another group member's allergen (e.g. `"⚠ Contains peanut (Priya is allergic) — keep separate"`).
    - Optionally toggle **"Group-safe mode"** (filters catalog to dishes safe for **everyone** in the group!).
  - Host clicks **"Import to Cart & Preview"** → merges items into host's active cart (runs host guardrails + flags allergen mismatches explicitly), runs `preview_order`, and enforces normal `confirmation_id` + `>₹2,000` double-confirmation before `place_order`!
- **Endpoints:** `POST /api/groups`, `GET /api/groups/[code]`, `POST /api/groups/[code]/join`, `POST /api/groups/[code]/items`, `DELETE /api/groups/[code]/items/[itemId]`, `POST /api/groups/[code]/import`.
- **UI:** `/group` launcher + `/group/[code]` live polling (every 3s while `OPEN`, stops when `ORDERED`/`CANCELLED`) with copy-link button, participant diet/allergen avatars, and combined total meter showing the `₹2,000` marker.
