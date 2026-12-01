/**
 * DEMONSTRATION events — fictional, clearly labelled, generated relative to the
 * current date so the event features can be explored without any API keys.
 * They are never mixed with real events unless "Show demo events" is enabled.
 */
import type { Activity } from "../domain/types";
import { addDays, fromNzLocal, upcomingFriday } from "../time/nz";
import { eventToActivity, type NormalisedEvent } from "./normalise";

const DEMO_SOURCE = { label: "Demo data (fictional)", type: "demo" as const };

export function demoEvents(today: string): Activity[] {
  const fri = upcomingFriday(today);
  const sat = addDays(fri, 1);
  const sun = addDays(fri, 2);
  const mk = (id: string, title: string, date: string, s: string, e: string, extra: Partial<NormalisedEvent>): NormalisedEvent => ({
    sourceId: `demo:${id}:${date}`,
    title: `[Demo] ${title}`,
    start: fromNzLocal(date, s).toISOString(),
    end: fromNzLocal(date, e).toISOString(),
    source: DEMO_SOURCE,
    isDemo: true,
    ...extra,
  });
  const list: NormalisedEvent[] = [
    mk("robotics", "Robotics & Embedded Show-and-Tell", fri, "18:30", "21:00", {
      description: "Fictional demo meetup: lightning talks on hobby robotics, microcontrollers and 3D printing.",
      venue: "Demo Hall, Central City",
      location: { lat: -43.5335, lon: 172.6375 },
      categories: ["tech", "social"],
      costNZD: { min: 0, max: 0 },
      priceText: "Free",
    }),
    mk("boardgames", "Saturday Board Game Social", sat, "14:00", "18:00", {
      description: "Fictional demo event: open table board games, newcomers welcome.",
      venue: "Demo Café, Sydenham",
      location: { lat: -43.548, lon: 172.637 },
      categories: ["games", "social"],
      costNZD: { min: 5, max: 5 },
      priceText: "$5 table fee",
    }),
    mk("gig", "Indie Rock Night", sat, "20:00", "23:30", {
      description: "Fictional demo gig with three local bands.",
      venue: "Demo Live Venue",
      location: { lat: -43.5345, lon: 172.6395 },
      categories: ["music"],
      costNZD: { min: 25, max: 35 },
      priceText: "$25–$35",
      ticketUrl: "https://example.com/demo-tickets",
    }),
    mk("planting", "Port Hills Community Planting Morning", sun, "09:30", "12:30", {
      description: "Fictional demo volunteering event: native planting, outdoor, gloves provided.",
      venue: "Demo Reserve, Port Hills",
      location: { lat: -43.59, lon: 172.655, weatherZone: "port-hills" },
      categories: ["volunteering", "nature", "social"],
      costNZD: { min: 0, max: 0 },
      priceText: "Free",
    }),
    mk("basketball", "Social 3x3 Basketball Drop-in", sun, "15:00", "17:00", {
      description: "Fictional demo sports session, mixed ability.",
      venue: "Demo Recreation Centre",
      location: { lat: -43.52, lon: 172.58 },
      categories: ["sport", "social", "fitness"],
      costNZD: { min: 5, max: 5 },
      priceText: "$5",
    }),
    mk("festival", "Summer Lantern Festival", addDays(sat, 7), "17:00", "22:00", {
      description: "Fictional demo festival in the park with food trucks and live music.",
      venue: "Demo Park",
      location: { lat: -43.531, lon: 172.62 },
      categories: ["festivals", "food", "music"],
      costNZD: { min: 0, max: 30 },
      priceText: "Free entry",
    }),
  ];
  return list.map((e) => eventToActivity(e, fromNzLocal(today, "00:00").toISOString()));
}
