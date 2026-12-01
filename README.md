# Weekend

A personal activity discovery and weekend-planning app for Christchurch, Canterbury and the wider South Island. It works out what to do with your free time from your interests, time, budget, energy, social mood and the weather — and shows its working.

Local-first: no accounts, no tracking, no ads. Your data lives in your browser (IndexedDB) and works offline.

## Features

| Area | Status |
| --- | --- |
| Discover feed, filters, search, collections | Implemented |
| Find something to do (12 presets, saved defaults, "why excluded") | Implemented |
| Transparent recommendation engine (9 weighted factors, editable weights, hard constraints, diversity) | Implemented |
| Surprise Me (weighted randomness + wildcards) | Implemented |
| Weather (Open-Meteo): current, hourly, daily, sunrise/sunset, destination weather, stale labelling | Implemented |
| Weekend planner (7 styles, validation, manual edit, locks, ICS export) | Implemented |
| Map explorer (Leaflet, clustering, filters, GPX routes) | Implemented |
| Bucket list with automatic "conditions line up" highlights | Implemented |
| Experience log + analytics, photos, learning from ratings | Implemented |
| Events: ICS import, manual entry, dedupe, recurring vs confirmed, demo events | Implemented |
| Eventfinda / Ticketmaster adapters | Partial (written, not tested against live APIs) |
| JSON backup/restore, PWA, offline, light/dark | Implemented |
| DOC track/alert sync, Meetup, live routing | Planned |
| Cross-device sync, Google Calendar write, LifeOS interface | Planned |

Starter catalogue: ~60 Christchurch/Canterbury places, tracks, trips and social activities. **These are curated estimates, not live-verified** — each shows an "Estimate" badge and links to official sources. Alpine and demanding activities always show safety guidance; a good forecast is never presented as proof of safety.

## Setup

```bash
npm install
npm run dev        # http://localhost:3000
```

Checks:

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run test:e2e   # Playwright; builds nothing — run `npm run build` first
```

E2E uses a Chromium binary at `/opt/pw-browsers/chromium` by default; set `CHROMIUM_PATH` to use another, or run `npx playwright install chromium`.

Optional configuration is in `.env.example` (see [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) for APIs, costs and limitations, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design).

## Deployment

Any Node host works (`npm run build && npm start`). Vercel, Netlify and Cloudflare free tiers are enough. Set `EVENTFINDA_*` / `TICKETMASTER_API_KEY` as server environment variables only. HTTPS is required for the service worker and install prompt.

## Install on your phone

1. Deploy over HTTPS and open the URL on your phone.
2. **Android (Chrome):** menu → *Install app* / *Add to Home screen*.
3. **iPhone (Safari):** Share → *Add to Home Screen*.

It then launches full-screen and keeps working offline (cached pages, your data, last forecast marked stale).

## Moving data between devices

Profile → Data & sources → *Export backup*, then *Restore* on the other device. Secure sync is a planned feature.

## Conventions

New Zealand English, NZD, metric, Monday-start weeks, 24-hour time, Pacific/Auckland (all date logic is host-timezone independent and tested across DST).

## Roadmap

See the table above. Next up: DOC dataset integration, live routing, learning-based weekly digest, optional AI planning, encrypted sync.
