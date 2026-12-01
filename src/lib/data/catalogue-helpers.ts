import type {
  Activity,
  ActivityInput,
  ActivitySource,
  OpeningHours,
  SocialFit,
  WeatherProfile,
  Weekday,
} from "../domain/types";
import { ActivitySchema } from "../domain/types";

/** Date the starter catalogue was compiled. Facts are curated estimates, not live-verified. */
export const CATALOGUE_COMPILED = "2026-12-01T00:00:00.000Z";

type SocialKey = keyof SocialFit;

/** social("solo friends groups") → SocialFit */
export function social(spec: string): SocialFit {
  const keys = new Set(spec.split(/\s+/).filter(Boolean) as SocialKey[]);
  return {
    solo: keys.has("solo"),
    friends: keys.has("friends"),
    couples: keys.has("couples"),
    groups: keys.has("groups"),
    meetNewPeople: keys.has("meetNewPeople"),
    organised: keys.has("organised"),
  };
}

export function weather(
  sensitivity: WeatherProfile["sensitivity"],
  flags: Partial<Omit<WeatherProfile, "sensitivity">> = {},
): WeatherProfile {
  return {
    sensitivity,
    windExposed: flags.windExposed ?? false,
    needsDaylight: flags.needsDaylight ?? false,
    alpine: flags.alpine ?? false,
    rainyDayFriendly: flags.rainyDayFriendly ?? false,
  };
}

/** Build opening hours: hours("mon-fri 09:00-17:00; sat,sun 10:00-16:00") */
export function hours(spec: string, note?: string): OpeningHours {
  const order: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const weekly: OpeningHours["weekly"] = {};
  for (const part of spec.split(";").map((s) => s.trim()).filter(Boolean)) {
    const [daysSpec, timeSpec] = part.split(/\s+/) as [string, string];
    const [open, close] = timeSpec.split("-") as [string, string];
    const days: Weekday[] = [];
    for (const d of daysSpec.split(",")) {
      if (d === "daily") days.push(...order);
      else if (d.includes("-")) {
        const [a, b] = d.split("-") as [Weekday, Weekday];
        for (let i = order.indexOf(a); i <= order.indexOf(b); i++) days.push(order[i]!);
      } else days.push(d as Weekday);
    }
    for (const day of days) weekly[day] = [...(weekly[day] ?? []), [open, close]];
  }
  return { weekly, note };
}

/** A search link that points at an official domain without guessing deep URLs. */
export function searchSource(label: string, domain: string, query: string): ActivitySource {
  return {
    label,
    url: `https://duckduckgo.com/?q=${encodeURIComponent(`site:${domain} ${query}`)}`,
    type: "search",
  };
}

export function official(label: string, url: string): ActivitySource {
  return { label, url, type: "official" };
}

export function operator(label: string, url: string): ActivitySource {
  return { label, url, type: "operator" };
}

export const DOC = (q: string) => searchSource("Department of Conservation (search)", "doc.govt.nz", q);
export const CCC = (q: string) => searchSource("Christchurch City Council (search)", "ccc.govt.nz", q);
export const MEETUP = (q: string) => searchSource("Meetup groups (search)", "meetup.com", `Christchurch ${q}`);

export type CatalogueEntry = Omit<
  ActivityInput,
  "createdAt" | "updatedAt" | "origin" | "confidence" | "lastVerified"
> &
  Partial<Pick<ActivityInput, "confidence" | "lastVerified">>;

/** Normalise and validate a catalogue entry. Throws on invalid data so bad records fail tests. */
export function entry(e: CatalogueEntry): Activity {
  return ActivitySchema.parse({
    confidence: "estimate",
    lastVerified: null,
    ...e,
    origin: "catalogue",
    createdAt: CATALOGUE_COMPILED,
    updatedAt: CATALOGUE_COMPILED,
  });
}
