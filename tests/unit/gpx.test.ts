import { describe, expect, it } from "vitest";
import { parseGpx } from "@/lib/geo/gpx";

const GPX = `<?xml version="1.0"?><gpx><trk><name>Test climb</name><trkseg>
<trkpt lat="-43.5000" lon="172.6000"><ele>10</ele></trkpt>
<trkpt lat="-43.5100" lon="172.6000"><ele>110</ele></trkpt>
<trkpt lat="-43.5200" lon="172.6000"><ele>60</ele></trkpt>
</trkseg></trk></gpx>`;

describe("GPX import", () => {
  it("parses points, distance and elevation gain", () => {
    const g = parseGpx(GPX);
    expect(g.points).toHaveLength(3);
    expect(g.distanceKm).toBeGreaterThan(2);
    expect(g.distanceKm).toBeLessThan(2.4);
    expect(g.elevationGainM).toBe(100);
    expect(g.name).toBe("Test climb");
  });
  it("rejects files without track points", () => {
    expect(() => parseGpx("<gpx></gpx>")).toThrow(/No track points/);
  });
});
