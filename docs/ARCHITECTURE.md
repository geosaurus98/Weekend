# Architecture

- **Next.js (App Router) + React + strict TypeScript + Tailwind.** Pages are client components over a local-first store.
- **`src/lib/domain`** — Zod schemas and inferred types (Activity, Event, OutdoorTrack, WeatherSnapshot, UserPreferences, BucketListItem, CompletedExperience, WeekendPlan, …). Each record carries provenance (`sources`), `confidence` (verified / estimate / unknown / manual / demo), per-field confidence and `lastVerified`.
- **`src/lib/engine`** — framework-free recommendation engine: hard constraints first (time incl. return travel + prep + buffer, strict budget, travel limit, opening hours, daylight, dates, season, difficulty, dislikes), then nine weighted 0–1 factors normalised to a 0–100 score with bonuses, reasons and cautions. Unknown inputs score conservatively and are flagged. Diversity re-ranking uses a seeded PRNG so results are reproducible. Also: presets, Surprise Me, learning (explicit signals only), collections, analytics, bucket-list alignment.
- **`src/lib/weather`** — provider adapter (Open-Meteo), zones for destination weather, suitability scoring (never asserts safety), freshness (fresh / stale / expired).
- **`src/lib/events`** — adapters, ICS import, normalisation, deduplication, demo events, integration registry.
- **`src/lib/planner`** — weekend auto-planner, plan validation (overlaps, travel gaps, hours, weather, daylight, budget, energy), ICS export.
- **`src/lib/db`** — Dexie (IndexedDB) tables, Zod-validated writes, versioned JSON backup/restore.
- **`src/app/api`** — server routes for weather, events, ICS fetch and integration status (secrets stay server-side).
- **Offline:** `public/sw.js` caches the app shell, static assets and map tiles; personal data lives in IndexedDB; weather is cached with timestamps and shown as stale.

## Recommendation algorithm

`score = Σ factor × weight` (default weights 22/15/12/10/10/10/8/8/5, user-editable and normalised) `+ bonuses` (bucket list +6, favourite +3, confirmed event in window +4), ×0.92 for unverified records, clamped 0–100.
