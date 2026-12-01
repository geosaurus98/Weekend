/**
 * GET /api/events?lat=&lon=&radius=&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Aggregates configured event sources server-side (secrets stay here), converts
 * to Activities, and deduplicates. Unconfigured sources are reported, not faked.
 */
import { NextResponse } from "next/server";
import { EVENT_ADAPTERS } from "@/lib/events/adapters";
import { dedupeEvents } from "@/lib/events/dedupe";
import { eventToActivity } from "@/lib/events/normalise";

export const dynamic = "force-dynamic";

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function GET(request: Request) {
  const u = new URL(request.url);
  const lat = Number(u.searchParams.get("lat") ?? -43.531);
  const lon = Number(u.searchParams.get("lon") ?? 172.6365);
  const radiusKm = Math.min(200, Math.max(1, Number(u.searchParams.get("radius") ?? 40)));
  const from = u.searchParams.get("from");
  const to = u.searchParams.get("to");
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !isDate(from) || !isDate(to)) {
    return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  }
  const sources = await Promise.all(
    EVENT_ADAPTERS.map(async (a) => {
      if (!a.isConfigured(process.env)) return { id: a.id, name: a.name, status: "not-configured" as const, count: 0, events: [] };
      try {
        const evs = await a.fetchEvents({ lat, lon, radiusKm, from: from!, to: to! }, process.env);
        return { id: a.id, name: a.name, status: "connected" as const, count: evs.length, events: evs };
      } catch (e) {
        return { id: a.id, name: a.name, status: "error" as const, count: 0, error: (e as Error).message, events: [] };
      }
    }),
  );
  const activities = dedupeEvents(sources.flatMap((s) => s.events.map((e) => eventToActivity(e))));
  return NextResponse.json({
    fetchedAt: new Date().toISOString(),
    sources: sources.map(({ events: _e, ...rest }) => rest),
    activities,
  });
}
