import type { LatLon, Location, Transport, TravelEstimate } from "../domain/types";

const R = 6371; // km

/** Great-circle (straight-line) distance in km. NOT a driving distance. */
export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Central Christchurch (Cathedral Square), the reference point for curated drive times. */
export const CHRISTCHURCH: Location = {
  name: "Christchurch Central",
  region: "Christchurch",
  lat: -43.531,
  lon: 172.6365,
  approximate: true,
  weatherZone: "christchurch",
};

/** Curated drive times apply when the origin is within this radius of central Christchurch. */
const CURATED_RADIUS_KM = 12;

/**
 * Estimate one-way travel. Without a routing service, we use either a curated
 * drive time (when starting in Christchurch) or a heuristic based on straight-line
 * distance × a road-winding factor and typical speeds. Always approximate.
 */
export function estimateTravel(
  origin: LatLon,
  dest: LatLon & { driveMinutesFromChristchurch?: number | null },
  mode: Transport = "car",
): TravelEstimate {
  const straight = haversineKm(origin, dest);
  const roadFactor = straight < 10 ? 1.35 : straight < 60 ? 1.3 : 1.4;
  const km = straight * roadFactor;

  if (mode === "car") {
    const fromChch = haversineKm(origin, CHRISTCHURCH) <= CURATED_RADIUS_KM;
    if (fromChch && dest.driveMinutesFromChristchurch != null) {
      // Adjust curated time slightly for origin offset within the city.
      const offset = haversineKm(origin, CHRISTCHURCH) * 1.5;
      const curated = Math.max(3, dest.driveMinutesFromChristchurch + (straight < 5 ? -offset / 2 : offset / 3));
      return { minutes: Math.round(curated), km: round1(km), method: "curated", mode, approximate: true };
    }
    const speed = km < 8 ? 30 : km < 25 ? 45 : km < 80 ? 70 : 80; // km/h
    return { minutes: Math.round((km / speed) * 60 + 3), km: round1(km), method: "heuristic", mode, approximate: true };
  }
  const speeds: Record<Exclude<Transport, "car">, number> = { public: 18, bike: 15, walk: 4.5 };
  const overhead = mode === "public" ? 15 : 0;
  return {
    minutes: Math.round((km / speeds[mode]) * 60 + overhead),
    km: round1(km),
    method: "heuristic",
    mode,
    approximate: true,
  };
}

/** Rough return-trip fuel/fare cost per person, NZD (estimate). */
export function travelCostNZD(t: TravelEstimate, people = 1): number {
  const returnKm = t.km * 2;
  switch (t.mode) {
    case "car":
      // ~NZD 0.25/km fuel for a typical petrol car, shared between occupants.
      return Math.round((returnKm * 0.25) / Math.max(1, people));
    case "public":
      return 6; // approx. return Metro fare with a card — verify current fares
    default:
      return 0;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function formatKm(km: number): string {
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}
