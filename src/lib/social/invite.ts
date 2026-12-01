import type { Activity } from "../domain/types";
import { formatNzDate, formatNzInstant, nzDate } from "../time/nz";

export type InviteTone = "casual" | "keen" | "group";

/** Generate a casual invitation message. Nothing is sent automatically. */
export function inviteMessage(a: Activity, opts: { when?: string; tone?: InviteTone; url?: string } = {}): string {
  const when = opts.when ? (opts.when.length > 10 ? formatNzInstant(opts.when) : formatNzDate(opts.when)) : a.event?.start ? formatNzInstant(a.event.start) : "this weekend";
  const cost = a.costNZD ? (a.costNZD.max === 0 ? "It's free" : `Roughly $${a.costNZD.min}–$${a.costNZD.max} each`) : "";
  const tone = opts.tone ?? "casual";
  const opener =
    tone === "keen"
      ? `Keen for ${a.name} ${when}? 🙌`
      : tone === "group"
        ? `Hey all — thinking of doing ${a.name} ${when}. Who's in?`
        : `Hey! Want to come to ${a.name} ${when}?`;
  return [opener, a.summary, cost ? `${cost}.` : "", opts.url ?? ""].filter(Boolean).join(" ").trim();
}

export function shareText(a: Activity): string {
  return `${a.name} — ${a.summary} (${a.location.name}, ${a.location.region})`;
}

export function todayLabel(): string {
  return formatNzDate(nzDate());
}
