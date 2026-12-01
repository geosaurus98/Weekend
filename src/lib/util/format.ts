import type { Activity, Confidence, FieldKey, Range } from "../domain/types";

export function costText(r: Range | null | undefined): string {
  if (!r) return "Cost unknown";
  if (r.max === 0) return "Free";
  if (r.min === r.max) return `$${Math.round(r.min)}`;
  return `$${Math.round(r.min)}–$${Math.round(r.max)}`;
}

export function durationText(r: Range | null | undefined): string {
  if (!r) return "Duration unknown";
  const f = (h: number) => (h >= 24 ? `${Math.round(h / 24)} day${h >= 48 ? "s" : ""}` : h < 1 ? `${Math.round(h * 60)} min` : `${+h.toFixed(1)} h`);
  return r.min === r.max ? f(r.min) : `${f(r.min)}–${f(r.max)}`;
}

export const DIFFICULTY_LABEL = ["", "Very easy", "Easy", "Moderate", "Hard", "Very hard"];

export const CONFIDENCE_INFO: Record<Confidence, { label: string; tone: string; help: string }> = {
  verified: { label: "Verified", tone: "bg-good/15 text-good", help: "Checked against an authoritative source on the date shown." },
  estimate: { label: "Estimate", tone: "bg-warn/15 text-warn", help: "Curated estimate — check official sources before relying on it." },
  unknown: { label: "Unverified", tone: "bg-bad/10 text-bad", help: "We don't have reliable information for this." },
  manual: { label: "Your entry", tone: "bg-brand/15 text-brand", help: "Entered by you." },
  demo: { label: "Demo", tone: "bg-accent/15 text-accent", help: "Fictional demonstration data — not a real event." },
};

export function fieldConfidence(a: Activity, f: FieldKey): Confidence {
  const explicit = a.fieldConfidence[f];
  if (explicit) return explicit;
  if (f === "cost" && !a.costNZD) return "unknown";
  if (f === "duration" && !a.durationHours) return "unknown";
  if (f === "difficulty" && a.difficulty == null) return "unknown";
  return a.confidence;
}

export function socialLabels(a: Activity): string[] {
  const s = a.social;
  return [
    s.solo && "Solo",
    s.friends && "Friends",
    s.couples && "Couples",
    s.groups && "Groups",
    s.meetNewPeople && "Meet new people",
    s.organised && "Organised",
  ].filter(Boolean) as string[];
}

export function bookingLabel(b: Activity["booking"]): string {
  return { none: "No booking needed", recommended: "Booking recommended", required: "Booking required", unknown: "Booking: unknown" }[b];
}
