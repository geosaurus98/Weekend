"use client";

import { useState } from "react";
import type { Location } from "@/lib/domain/types";
import { PLACES, customLocation } from "@/lib/data/places";
import { haversineKm } from "@/lib/geo/distance";
import { WEATHER_ZONES } from "@/lib/weather/zones";

/** Pick a starting point from a list, enter coordinates, or (optionally) use device location. */
export function LocationPicker({ value, onChange }: { value: Location; onChange: (l: Location) => void }) {
  const [mode, setMode] = useState<"list" | "custom">("list");
  const [lat, setLat] = useState(String(value.lat));
  const [lon, setLon] = useState(String(value.lon));
  const [name, setName] = useState("");
  const [geoError, setGeoError] = useState<string | null>(null);

  function nearestZone(l: Location): Location {
    // Assign the nearest weather zone if within 25 km, otherwise forecast for the point itself.
    let best: { id: Location["weatherZone"]; d: number } = { id: "elsewhere", d: Infinity };
    for (const [id, z] of Object.entries(WEATHER_ZONES)) {
      if (id === "elsewhere") continue;
      const d = haversineKm(l, z);
      if (d < best.d) best = { id: id as Location["weatherZone"], d };
    }
    return { ...l, weatherZone: best.d <= 25 ? best.id : "elsewhere" };
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input max-w-xs"
          aria-label="Starting location"
          value={PLACES.find((p) => p.name === value.name)?.name ?? "__custom"}
          onChange={(e) => {
            if (e.target.value === "__custom") return setMode("custom");
            const p = PLACES.find((x) => x.name === e.target.value);
            if (p) {
              setMode("list");
              onChange(p);
            }
          }}
        >
          {PLACES.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} — {p.region}
            </option>
          ))}
          <option value="__custom">Custom location…</option>
        </select>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={() => {
            setGeoError(null);
            if (!navigator.geolocation) return setGeoError("Location isn't available on this device.");
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                // Round to ~1 km — precise location isn't needed or stored.
                const l = customLocation("Current location (approx.)", +pos.coords.latitude.toFixed(2), +pos.coords.longitude.toFixed(2));
                onChange(nearestZone(l));
              },
              () => setGeoError("Location permission denied — pick a place instead."),
              { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
            );
          }}
        >
          📍 Use my location (optional)
        </button>
      </div>
      {geoError && <p className="text-xs text-warn">{geoError}</p>}
      {(mode === "custom" || !PLACES.some((p) => p.name === value.name)) && (
        <div className="grid grid-cols-[1fr_100px_100px_auto] items-end gap-2">
          <input className="input" placeholder="Name (e.g. Mum's place)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Location name" />
          <input className="input" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} aria-label="Latitude" />
          <input className="input" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} aria-label="Longitude" />
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => {
              const la = Number(lat);
              const lo = Number(lon);
              if (Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) onChange(nearestZone(customLocation(name || "Custom location", la, lo)));
            }}
          >
            Set
          </button>
        </div>
      )}
      <p className="text-xs text-muted">
        Using <strong>{value.name}</strong>. Travel times are approximate (no live routing).
      </p>
    </div>
  );
}
