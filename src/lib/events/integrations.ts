/**
 * Registry of event & data sources considered for Weekend, with their support status.
 * Status reflects what this codebase implements — see docs/INTEGRATIONS.md.
 */
export interface IntegrationInfo {
  id: string;
  name: string;
  kind: "events" | "weather" | "outdoors" | "maps";
  support: "implemented" | "ics-import" | "link-only" | "planned";
  needs: string;
  notes: string;
  url: string;
}

export const INTEGRATIONS: IntegrationInfo[] = [
  { id: "open-meteo", name: "Open-Meteo", kind: "weather", support: "implemented", needs: "Nothing (free, non-commercial). Commercial use needs a paid plan.", notes: "Hourly/daily forecasts per weather zone, sunrise/sunset. No official NZ warnings.", url: "https://open-meteo.com/" },
  { id: "metservice", name: "MetService warnings & mountain forecasts", kind: "weather", support: "link-only", needs: "No public API for warnings — linked.", notes: "Linked on outdoor activities and the weather panel.", url: "https://www.metservice.com/warnings/home" },
  { id: "eventfinda", name: "Eventfinda", kind: "events", support: "implemented", needs: "Eventfinda API account (username/password) — EVENTFINDA_USERNAME / EVENTFINDA_PASSWORD.", notes: "Server-side adapter; field mapping should be checked against current API docs.", url: "https://www.eventfinda.co.nz/api/v2/index" },
  { id: "ticketmaster", name: "Ticketmaster Discovery API", kind: "events", support: "implemented", needs: "Free developer key — TICKETMASTER_API_KEY.", notes: "Mostly larger ticketed concerts and sport.", url: "https://developer.ticketmaster.com/" },
  { id: "ics", name: "Any iCalendar (.ics) feed", kind: "events", support: "ics-import", needs: "A public .ics URL or file from a venue, club or council.", notes: "Paste/upload in Events → Import. Recommended for clubs and venues.", url: "https://en.wikipedia.org/wiki/ICalendar" },
  { id: "ccc", name: "Christchurch City Council events", kind: "events", support: "link-only", needs: "No verified public API/feed found from this environment.", notes: "Use ICS import if a calendar feed is offered; otherwise manual entry.", url: "https://ccc.govt.nz/" },
  { id: "whatson", name: "What's On Christchurch / ChristchurchNZ", kind: "events", support: "link-only", needs: "No verified public API.", notes: "Linked for browsing; manual import.", url: "https://www.christchurchnz.com/" },
  { id: "meetup", name: "Meetup", kind: "events", support: "planned", needs: "Meetup GraphQL API requires a Meetup Pro subscription & OAuth.", notes: "Not implemented. Use group links or ICS export from individual groups where offered.", url: "https://www.meetup.com/api/" },
  { id: "doc", name: "Department of Conservation", kind: "outdoors", support: "planned", needs: "DOC publishes datasets (tracks, huts, alerts) via its API/open data — requires an API key; licence terms to be confirmed.", notes: "Catalogue links to DOC pages; automated track/alert sync is a Phase 3 item.", url: "https://api.doc.govt.nz/" },
  { id: "osm", name: "OpenStreetMap tiles", kind: "maps", support: "implemented", needs: "Attribution; light use only under the OSMF tile policy. Use a commercial tile provider for heavier use.", notes: "Configurable via NEXT_PUBLIC_TILE_URL.", url: "https://operations.osmfoundation.org/policies/tiles/" },
  { id: "routing", name: "Routing (OSRM / OpenRouteService)", kind: "maps", support: "planned", needs: "API key (ORS) or self-hosted OSRM.", notes: "Travel times are currently curated or heuristic estimates and labelled approximate.", url: "https://openrouteservice.org/" },
];
