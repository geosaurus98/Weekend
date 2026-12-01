/** Minimal GPX parser (track/route points) without DOM dependencies, so it is testable in Node. */
import { haversineKm } from "./distance";

export interface GpxResult {
  points: [number, number][];
  distanceKm: number;
  elevationGainM: number | null;
  name: string | null;
}

export function parseGpx(xml: string): GpxResult {
  const pts: { lat: number; lon: number; ele: number | null }[] = [];
  const re = /<(trkpt|rtept|wpt)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (m[1] === "wpt" && pts.length) continue;
    const attrs = m[2] ?? "";
    const lat = Number(/lat\s*=\s*["']([-\d.]+)["']/.exec(attrs)?.[1]);
    const lon = Number(/lon\s*=\s*["']([-\d.]+)["']/.exec(attrs)?.[1]);
    const ele = m[4] ? /<ele>([-\d.]+)<\/ele>/.exec(m[4])?.[1] : undefined;
    if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push({ lat, lon, ele: ele != null ? Number(ele) : null });
  }
  if (pts.length < 2) throw new Error("No track points found in this GPX file");
  let dist = 0;
  let gain = 0;
  let hasEle = false;
  for (let i = 1; i < pts.length; i++) {
    dist += haversineKm(pts[i - 1]!, pts[i]!);
    const a = pts[i - 1]!.ele;
    const b = pts[i]!.ele;
    if (a != null && b != null) {
      hasEle = true;
      if (b > a) gain += b - a;
    }
  }
  // Downsample long tracks to keep storage small.
  const step = Math.max(1, Math.ceil(pts.length / 800));
  const points = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) => [p.lat, p.lon] as [number, number]);
  const name = /<name>([^<]*)<\/name>/.exec(xml)?.[1]?.trim() ?? null;
  return { points, distanceKm: Math.round(dist * 10) / 10, elevationGainM: hasEle ? Math.round(gain) : null, name };
}
