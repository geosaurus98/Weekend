import { describe, expect, it } from "vitest";
import { addDays, daysBetween, fromNzLocal, nzDate, nzTime, seasonOf, startOfWeek, sunTimes, upcomingFriday, weekdayOf } from "@/lib/time/nz";

describe("Pacific/Auckland time helpers", () => {
  it("converts local summer time (NZDT, UTC+13)", () => {
    expect(fromNzLocal("2026-12-05", "09:00").toISOString()).toBe("2026-12-04T20:00:00.000Z");
  });
  it("converts local winter time (NZST, UTC+12)", () => {
    expect(fromNzLocal("2026-07-04", "09:00").toISOString()).toBe("2026-07-03T21:00:00.000Z");
  });
  it("handles the DST start day (last Sunday of September)", () => {
    // 2026-09-27: clocks go forward at 02:00 → 03:00
    expect(nzTime(fromNzLocal("2026-09-27", "12:00"))).toBe("12:00");
    expect(fromNzLocal("2026-09-27", "12:00").toISOString()).toBe("2026-09-26T23:00:00.000Z");
  });
  it("round-trips instants to local date/time regardless of host TZ", () => {
    const d = fromNzLocal("2026-12-31", "23:30");
    expect(nzDate(d)).toBe("2026-12-31");
    expect(nzTime(d)).toBe("23:30");
  });
  it("uses Monday-start weeks", () => {
    expect(weekdayOf("2026-12-07")).toBe("mon");
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30");
  });
  it("finds this weekend's Friday", () => {
    expect(upcomingFriday("2026-12-01")).toBe("2026-12-04");
    expect(upcomingFriday("2026-12-05")).toBe("2026-12-04");
    expect(upcomingFriday("2026-12-06")).toBe("2026-12-04");
  });
  it("does date arithmetic across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  });
  it("uses southern-hemisphere seasons", () => {
    expect(seasonOf("2026-12-25")).toBe("summer");
    expect(seasonOf("2026-07-01")).toBe("winter");
    expect(seasonOf("2026-04-01")).toBe("autumn");
    expect(seasonOf("2026-10-01")).toBe("spring");
  });
  it("computes plausible Christchurch sunrise/sunset", () => {
    const summer = sunTimes("2026-12-21", -43.53, 172.63)!;
    expect(summer.sunrise >= "05:30" && summer.sunrise <= "06:15").toBe(true);
    expect(summer.sunset >= "21:00" && summer.sunset <= "21:30").toBe(true);
    const winter = sunTimes("2026-06-21", -43.53, 172.63)!;
    expect(winter.sunset >= "16:50" && winter.sunset <= "17:15").toBe(true);
  });
});
