/**
 * GET /api/weather?points=id:lat:lon:label,...
 * Server-side proxy to the weather provider so the provider can be swapped,
 * responses cached, and (for keyed providers) secrets kept off the client.
 */
import { NextResponse } from "next/server";
import { buildOpenMeteoUrl, OPEN_METEO_DEFAULT, parseOpenMeteo } from "@/lib/weather/open-meteo";

export const revalidate = 1800;

const MAX_POINTS = 16;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const raw = (url.searchParams.get("points") ?? "").split(",").filter(Boolean).slice(0, MAX_POINTS);
  const points = raw
    .map((p) => {
      const [id, lat, lon, ...label] = p.split(":");
      return { id: id ?? "", lat: Number(lat), lon: Number(lon), label: decodeURIComponent(label.join(":") || id || "") };
    })
    .filter((p) => /^[a-z0-9-]{1,40}$/.test(p.id) && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
  if (!points.length) return NextResponse.json({ error: "No valid points" }, { status: 400 });

  const base = process.env.OPEN_METEO_BASE_URL || OPEN_METEO_DEFAULT;
  const settled = await Promise.allSettled(
    points.map(async (p) => {
      const res = await fetch(buildOpenMeteoUrl(p.lat, p.lon, base), { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseOpenMeteo(await res.json(), p);
    }),
  );
  const snapshots = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const errors = settled.flatMap((s, i) => (s.status === "rejected" ? [{ id: points[i]!.id, error: String((s.reason as Error)?.message ?? s.reason) }] : []));
  return NextResponse.json({ snapshots, errors, attribution: "Weather data by Open-Meteo.com (CC BY 4.0)" }, { status: snapshots.length ? 200 : 502 });
}
