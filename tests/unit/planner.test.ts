import { describe, expect, it } from "vitest";
import { CATALOGUE, CATALOGUE_BY_ID } from "@/lib/data/catalogue";
import { autoPlan, validatePlan, planTotalCost, PLAN_STYLES } from "@/lib/planner/planner";
import { buildIcs, foldIcsLine, planToIcs, escapeIcsText } from "@/lib/planner/ics";
import { parseIcs } from "@/lib/events/ics-import";
import { fromNzLocal } from "@/lib/time/nz";
import type { WeekendPlan } from "@/lib/domain/types";
import { ctx, req } from "./helpers";

const FRI = "2026-12-04";

describe("weekend planner", () => {
  for (const style of PLAN_STYLES.map((s) => s.id)) {
    it(`builds a conflict-free ${style} weekend within budget`, () => {
      const plan = autoPlan({ friday: FRI, style, budgetNZD: 150, base: req(), activities: CATALOGUE, ctx: ctx() });
      const acts = plan.items.filter((i) => i.kind === "activity");
      expect(acts.length).toBeGreaterThanOrEqual(2);
      expect(new Set(acts.map((a) => a.activityId)).size).toBe(acts.length);
      const issues = validatePlan(plan, CATALOGUE_BY_ID);
      expect(issues.filter((i) => i.severity === "error")).toEqual([]);
      expect(planTotalCost(plan)).toBeLessThanOrEqual(150);
      expect(plan.items.some((i) => i.kind === "meal")).toBe(true);
    });
  }
  it("relaxing style leaves rest time", () => {
    const plan = autoPlan({ friday: FRI, style: "relaxing", budgetNZD: 100, base: req(), activities: CATALOGUE, ctx: ctx() });
    expect(plan.items.filter((i) => i.kind === "rest").length).toBeGreaterThanOrEqual(2);
  });
  it("keeps locked items and does not double-book them", () => {
    const keep = [{ id: "k", activityId: null, title: "Birthday dinner", start: fromNzLocal("2026-12-05", "18:30").toISOString(), end: fromNzLocal("2026-12-05", "21:30").toISOString(), kind: "custom" as const, costNZD: 50, notes: "", locked: true }];
    const plan = autoPlan({ friday: FRI, style: "balanced", budgetNZD: 200, base: req(), activities: CATALOGUE, ctx: ctx(), keep });
    expect(plan.items.find((i) => i.id === "k")).toBeTruthy();
    expect(validatePlan(plan, CATALOGUE_BY_ID).filter((i) => i.severity === "error")).toEqual([]);
  });
});

describe("plan validation", () => {
  const base = (items: WeekendPlan["items"]): WeekendPlan => ({ id: "p", title: "t", startDate: FRI, endDate: "2026-12-06", style: "balanced", budgetNZD: 50, items, notes: "", createdAt: "", updatedAt: "" });
  const at = (d: string, s: string, e: string) => ({ start: fromNzLocal(d, s).toISOString(), end: fromNzLocal(d, e).toISOString() });

  it("detects overlapping activities", () => {
    const issues = validatePlan(
      base([
        { id: "a", activityId: "botanic-gardens", title: "Gardens", ...at("2026-12-05", "10:00", "12:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
        { id: "b", activityId: "art-gallery", title: "Gallery", ...at("2026-12-05", "11:00", "13:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
      ]),
      CATALOGUE_BY_ID,
    );
    expect(issues.some((i) => i.severity === "error" && /overlaps/.test(i.message))).toBe(true);
  });
  it("detects insufficient travel time between activities", () => {
    const issues = validatePlan(
      base([
        { id: "a", activityId: "botanic-gardens", title: "Gardens", ...at("2026-12-05", "09:00", "11:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
        { id: "b", activityId: "akaroa-day-trip", title: "Akaroa", ...at("2026-12-05", "11:15", "16:00"), kind: "activity", costNZD: 40, notes: "", locked: false },
      ]),
      CATALOGUE_BY_ID,
    );
    expect(issues.some((i) => /travel is roughly/.test(i.message))).toBe(true);
  });
  it("flags budget overruns, closed hours and night hikes", () => {
    const issues = validatePlan(
      base([
        { id: "a", activityId: "art-gallery", title: "Gallery", ...at("2026-12-05", "19:00", "20:00"), kind: "activity", costNZD: 80, notes: "", locked: false },
        { id: "b", activityId: "godley-head-loop", title: "Godley", ...at("2026-12-06", "20:30", "23:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
      ]),
      CATALOGUE_BY_ID,
    );
    const text = issues.map((i) => i.message).join("\n");
    expect(text).toMatch(/over your \$50 budget/);
    expect(text).toMatch(/closed/);
    expect(text).toMatch(/past dark/);
  });
  it("flags two demanding activities on one day", () => {
    const issues = validatePlan(
      base([
        { id: "a", activityId: "mount-herbert", title: "Herbert", ...at("2026-12-05", "07:00", "13:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
        { id: "b", activityId: "christchurch-adventure-park", title: "MTB", ...at("2026-12-05", "14:30", "17:00"), kind: "activity", costNZD: 0, notes: "", locked: false },
      ]),
      CATALOGUE_BY_ID,
    );
    expect(issues.some((i) => /demanding/.test(i.message))).toBe(true);
  });
});

describe("ICS export/import", () => {
  it("escapes and folds lines per RFC 5545", () => {
    expect(escapeIcsText("a,b;c\nd")).toBe("a\\,b\;c\\nd");
    const long = "DESCRIPTION:" + "x".repeat(200);
    const folded = foldIcsLine(long);
    for (const l of folded.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });
  it("exports a plan and round-trips through the importer", () => {
    const plan = autoPlan({ friday: FRI, style: "balanced", budgetNZD: 150, base: req(), activities: CATALOGUE, ctx: ctx() });
    const ics = planToIcs(plan, CATALOGUE_BY_ID);
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("X-WR-TIMEZONE:Pacific/Auckland");
    const parsed = parseIcs(ics);
    const exported = plan.items.filter((i) => i.kind !== "travel" && i.kind !== "rest");
    expect(parsed.length).toBe(exported.length);
    expect(parsed.map((p) => p.start).sort()).toEqual(exported.map((e) => e.start).sort());
  });
  it("parses floating local times as Pacific/Auckland and all-day dates", () => {
    const ics = buildIcs([]).replace(
      "END:VCALENDAR",
      "BEGIN:VEVENT\r\nUID:1\r\nDTSTART;TZID=Pacific/Auckland:20261205T100000\r\nDTEND;TZID=Pacific/Auckland:20261205T120000\r\nSUMMARY:Market\\, Saturday\r\nLOCATION:Lyttelton\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:2\r\nDTSTART;VALUE=DATE:20261206\r\nSUMMARY:All day\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\nEND:VCALENDAR",
    );
    const [a, b] = parseIcs(ics);
    expect(a!.title).toBe("Market, Saturday");
    expect(a!.start).toBe("2026-12-04T21:00:00.000Z");
    expect(b!.start).toBe(fromNzLocal("2026-12-06", "00:00").toISOString());
    expect(b!.cancelled).toBe(true);
  });
});
