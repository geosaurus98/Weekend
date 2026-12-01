"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import type { Location } from "@/lib/domain/types";

export interface MapMarker {
  id: string;
  lat: number;
  lon: number;
  title: string;
  subtitle: string;
  emoji: string;
  color: string;
  href?: string;
  route?: [number, number][];
}

const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Leaflet map with marker clustering. Imperative inside an effect to stay SSR-safe. */
export default function MapView({ markers, home, focusId, radiusKm }: { markers: MapMarker[]; home: Location; focusId?: string | null; radiusKm?: number | null }) {
  const el = useRef<HTMLDivElement>(null);
  const state = useRef<{ L: typeof import("leaflet"); map: import("leaflet").Map; layer: import("leaflet").LayerGroup; extras: import("leaflet").LayerGroup } | null>(null);

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      (window as unknown as { L: typeof L }).L = L;
      await import("leaflet.markercluster");
      if (disposed || !el.current || state.current) return;
      const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([home.lat, home.lon], 9);
      L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 18 }).addTo(map);
      const layer = (L as unknown as { markerClusterGroup: (o: object) => import("leaflet").LayerGroup }).markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 45,
        iconCreateFunction: (c: { getChildCount: () => number }) => {
          const n = c.getChildCount();
          const size = n < 10 ? 34 : n < 30 ? 40 : 48;
          return L.divIcon({ html: `<div class="marker-cluster-custom" style="width:${size}px;height:${size}px">${n}</div>`, className: "", iconSize: [size, size] });
        },
      });
      layer.addTo(map);
      const extras = L.layerGroup().addTo(map);
      state.current = { L, map, layer, extras };
      render();
    })();
    return () => {
      disposed = true;
      state.current?.map.remove();
      state.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function render() {
    const s = state.current;
    if (!s) return;
    const { L, map, layer, extras } = s;
    layer.clearLayers();
    extras.clearLayers();
    L.marker([home.lat, home.lon], { icon: L.divIcon({ html: `<div class="marker-pin" style="background:#111">🏠</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 15] }), title: home.name }).addTo(extras).bindPopup(`<strong>Start: ${esc(home.name)}</strong>`);
    if (radiusKm) {
      L.circle([home.lat, home.lon], { radius: radiusKm * 1000, color: "#166e54", weight: 1, fillOpacity: 0.04 }).addTo(extras);
    }
    let focusMarker: import("leaflet").Marker | null = null;
    for (const m of markers) {
      const mk = L.marker([m.lat, m.lon], {
        title: m.title,
        icon: L.divIcon({ html: `<div class="marker-pin" style="background:${m.color}">${m.emoji}</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] }),
      });
      mk.bindPopup(`<strong>${esc(m.title)}</strong><br/><span style="font-size:12px">${esc(m.subtitle)}</span>${m.href ? `<br/><a href="${esc(m.href)}">Details →</a>` : ""}`);
      layer.addLayer(mk);
      if (m.route?.length) L.polyline(m.route, { color: m.color, weight: 3 }).addTo(extras);
      if (m.id === focusId) focusMarker = mk;
    }
    if (focusMarker) {
      map.setView(focusMarker.getLatLng(), 13);
      setTimeout(() => focusMarker!.openPopup(), 300);
    }
  }

  useEffect(() => {
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, home, focusId, radiusKm]);

  return <div ref={el} className="h-full min-h-[420px] w-full" role="application" aria-label="Map of activities" />;
}
