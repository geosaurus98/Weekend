import { describe, expect, it } from "vitest";
import { CATALOGUE } from "@/lib/data/catalogue";
import { ActivitySchema } from "@/lib/domain/types";

describe("starter catalogue", () => {
  it("validates every record", () => {
    for (const a of CATALOGUE) expect(() => ActivitySchema.parse(a)).not.toThrow();
  });
  it("has unique ids", () => {
    expect(new Set(CATALOGUE.map((a) => a.id)).size).toBe(CATALOGUE.length);
  });
  it("never claims to be verified without a verification date", () => {
    for (const a of CATALOGUE) {
      if (a.confidence === "verified") expect(a.lastVerified).not.toBeNull();
      expect(a.origin).toBe("catalogue");
    }
  });
  it("keeps coordinates in the South Island", () => {
    for (const a of CATALOGUE) {
      expect(a.location.lat).toBeLessThan(-40);
      expect(a.location.lat).toBeGreaterThan(-47);
    }
  });
  it("covers a broad mix of interests", () => {
    const cats = new Set(CATALOGUE.flatMap((a) => a.categories));
    expect(cats.size).toBeGreaterThan(20);
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(50);
  });
  it("links alpine or demanding activities to sources", () => {
    for (const a of CATALOGUE.filter((x) => x.weather.alpine || (x.difficulty ?? 0) >= 4)) {
      expect(a.sources.length).toBeGreaterThan(0);
    }
  });
});
