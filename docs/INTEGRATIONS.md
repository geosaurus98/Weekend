# Integrations, configuration, costs and limitations

Weekend works fully offline with its built-in catalogue. Everything below is optional.
Status was assessed while building; **the build environment had no access to most external
sites, so vendor terms, pricing and API schemas must be re-checked before relying on them.**

| Source | Status in Weekend | What you need | Notes |
| --- | --- | --- | --- |
| Open-Meteo (weather) | Implemented | Nothing | Free for non-commercial use; attribution (CC BY 4.0). Hourly, daily, sunrise/sunset per weather zone. No official NZ severe-weather warnings — MetService is linked instead. |
| MetService warnings / mountain forecasts | Link only | — | No public API used. |
| Eventfinda | Adapter implemented (untested against live API) | `EVENTFINDA_USERNAME`, `EVENTFINDA_PASSWORD` from an Eventfinda API account | Field mapping written from public docs; verify against live responses. Check their terms on display and caching. |
| Ticketmaster Discovery | Adapter implemented (untested against live API) | `TICKETMASTER_API_KEY` (free developer key) | Mostly large ticketed events. |
| Any iCalendar feed | Implemented | A public `.ics` URL or file | Best route for clubs, venues, universities. Parsed floating/TZID times are treated as Pacific/Auckland. |
| Christchurch City Council, What's On | Link only | — | No verified public API found; use ICS import if a feed exists, or add events manually. |
| Meetup | Not implemented | Meetup Pro + OAuth | API access is a paid tier. |
| Department of Conservation | Not implemented | DOC API key; confirm licence | Catalogue links to DOC and AdventureSmart pages. Automated track/alert sync is planned. |
| Map tiles | Implemented (OpenStreetMap) | Attribution | OSM's tile policy allows light use only. Set `NEXT_PUBLIC_TILE_URL` to a commercial provider for heavy use. |
| Routing | Not implemented | ORS key or self-hosted OSRM | Travel times are curated or heuristic and always labelled approximate. |

## Environment variables

See `.env.example`. Secrets are read server-side only (`/api/events`); never prefix them with `NEXT_PUBLIC_`.

## Costs

All defaults are free. Hosting on Vercel/Netlify/Cloudflare free tiers is sufficient for personal use.

## Known limitations

- Catalogue facts (durations, costs, hours, drive times) are curated estimates, not live-verified; `lastVerified` is empty until you verify a record.
- Track data (distance, elevation) is partial and not current; closures and hazards must be checked with DOC/NZTA/MetService.
- Demo events and demo weather are synthetic and clearly labelled.
- Drive times from outside central Christchurch use a heuristic (straight line × winding factor).
- Recurring events are "usual" times, never confirmed for a date.
- No cross-device sync yet (use JSON backup/restore).
