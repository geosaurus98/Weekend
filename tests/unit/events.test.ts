import { describe, expect, it } from "vitest";
import { dedupeEvents, isDuplicateEvent, titleSimilarity } from "@/lib/events/dedupe";
import { eventToActivity, guessCategories, type NormalisedEvent } from "@/lib/events/normalise";
import { parseEventfinda, parseTicketmaster } from "@/lib/events/adapters";
import { demoEvents } from "@/lib/events/demo";
import { expandRecurrence, recursOn } from "@/lib/engine/occurrence";
import { fromNzLocal } from "@/lib/time/nz";

const ev = (over: Partial<NormalisedEvent>): NormalisedEvent => ({
  sourceId: "x:1",
  title: "Robotics Meetup",
  start: fromNzLocal("2026-12-05", "18:00").toISOString(),
  end: fromNzLocal("2026-12-05", "20:00").toISOString(),
  venue: "Tūranga",
  location: { lat: -43.5313, lon: 172.6368 },
  source: { label: "A", type: "feed", url: "https://a.example" },
  ...over,
});

describe("event deduplication", () => {
  it("measures title similarity", () => {
    expect(titleSimilarity("The Beths — Live in Christchurch", "The Beths Live")).toBeGreaterThan(0.6);
    expect(titleSimilarity("Board games night", "Basketball league")).toBeLessThan(0.3);
  });
  it("merges the same event from two sources and keeps both sources", () => {
    const a = eventToActivity(ev({ sourceId: "eventfinda:1", costNZD: { min: 0, max: 0 } }));
    const b = eventToActivity(ev({ sourceId: "ics:abc", title: "Robotics Meetup (Christchurch)", start: fromNzLocal("2026-12-05", "18:15").toISOString(), source: { label: "B", type: "feed", url: "https://b.example" } }));
    expect(isDuplicateEvent(a, b)).toBe(true);
    const merged = dedupeEvents([a, b]);
    expect(merged.length).toBe(1);
    expect(merged[0]!.sources.map((s) => s.label)).toEqual(expect.arrayContaining(["A", "B"]));
    expect(merged[0]!.event!.externalIds).toEqual(expect.arrayContaining(["eventfinda:1", "ics:abc"]));
  });
  it("keeps events on different dates or at distant venues separate", () => {
    const a = eventToActivity(ev({ sourceId: "a" }));
    const otherDay = eventToActivity(ev({ sourceId: "b", start: fromNzLocal("2026-12-12", "18:00").toISOString() }));
    const otherVenue = eventToActivity(ev({ sourceId: "c", location: { lat: -43.4, lon: 172.5 } }));
    expect(dedupeEvents([a, otherDay, otherVenue]).length).toBe(3);
  });
  it("propagates cancellation from any source", () => {
    const a = eventToActivity(ev({ sourceId: "a" }));
    const b = eventToActivity(ev({ sourceId: "b", cancelled: true }));
    expect(dedupeEvents([a, b])[0]!.event!.status).toBe("cancelled");
  });
});

describe("normalisation", () => {
  it("guesses categories from text", () => {
    expect(guessCategories("Arduino robotics workshop")).toEqual(expect.arrayContaining(["tech", "workshops"]));
    expect(guessCategories("Something")).toEqual(["social"]);
  });
  it("marks feed events verified and manual entries as manual", () => {
    expect(eventToActivity(ev({})).confidence).toBe("verified");
    expect(eventToActivity(ev({ source: { label: "Me", type: "manual" } })).confidence).toBe("manual");
  });
  it("labels demo events clearly", () => {
    const d = demoEvents("2026-12-01");
    expect(d.length).toBeGreaterThan(3);
    for (const e of d) {
      expect(e.origin).toBe("demo");
      expect(e.confidence).toBe("demo");
      expect(e.name.startsWith("[Demo]")).toBe(true);
    }
  });
});

describe("adapters", () => {
  it("parses an Eventfinda-style payload defensively", () => {
    const out = parseEventfinda({
      events: [
        { id: 5, name: "Gig", datetime_start: "2026-12-05 20:00:00", datetime_end: "2026-12-05 23:00:00", url: "https://www.eventfinda.co.nz/x", location: { name: "Venue", point: { lat: -43.53, lng: 172.63 } }, category: { name: "Concerts & Gig Guide" }, is_free: true },
        { id: 6, name: "Broken" },
      ],
    });
    expect(out.length).toBe(1);
    expect(out[0]!.start).toBe("2026-12-05T07:00:00.000Z");
    expect(out[0]!.categories).toContain("music");
    expect(out[0]!.costNZD).toEqual({ min: 0, max: 0 });
    expect(parseEventfinda({ nope: true })).toEqual([]);
  });
  it("parses a Ticketmaster-style payload", () => {
    const out = parseTicketmaster({ _embedded: { events: [{ id: "t1", name: "Show", url: "https://t.example", dates: { start: { dateTime: "2026-12-05T07:00:00Z" }, status: { code: "onsale" } }, priceRanges: [{ min: 50, max: 90, currency: "NZD" }], classifications: [{ segment: { name: "Music" } }], _embedded: { venues: [{ name: "Arena", location: { latitude: "-43.54", longitude: "172.6" } }] } }] } });
    expect(out[0]!.costNZD).toEqual({ min: 50, max: 90 });
    expect(out[0]!.location).toEqual({ lat: -43.54, lon: 172.6 });
  });
});

describe("recurrence", () => {
  const rule = { freq: "monthly-nth-weekday" as const, weekdays: ["sun" as const], nth: 1, startTime: "10:00", endTime: "13:00", description: "" };
  it("handles monthly nth weekday", () => {
    expect(recursOn(rule, "2026-12-06")).toBe(true);
    expect(recursOn(rule, "2026-12-13")).toBe(false);
    expect(recursOn({ ...rule, nth: -1 }, "2026-12-27")).toBe(true);
  });
  it("expands weekly rules within a range and marks them unconfirmed", () => {
    const occ = expandRecurrence({ freq: "weekly", weekdays: ["sat"], startTime: "08:00", endTime: "09:00", description: "" }, fromNzLocal("2026-12-01").getTime(), fromNzLocal("2026-12-31").getTime());
    expect(occ.length).toBe(4);
    expect(occ.every((o) => !o.confirmed)).toBe(true);
  });
  it("respects fortnightly anchors and until dates", () => {
    const r = { freq: "fortnightly" as const, weekdays: ["sat" as const], from: "2026-12-05", until: "2026-12-31", startTime: "08:00", endTime: "09:00", description: "" };
    expect(recursOn(r, "2026-12-05")).toBe(true);
    expect(recursOn(r, "2026-12-12")).toBe(false);
    expect(recursOn(r, "2026-12-19")).toBe(true);
    expect(recursOn(r, "2027-01-02")).toBe(false);
  });
});
