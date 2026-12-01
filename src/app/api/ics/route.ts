/**
 * GET /api/ics?url=https://...  — fetch a public iCalendar feed server-side (avoids browser CORS).
 * Only https URLs, text/calendar-ish content, max 2 MB. Parsing happens client-side.
 */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const MAX = 2 * 1024 * 1024;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("url") ?? "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }
  if (target.protocol !== "https:") return NextResponse.json({ error: "Only https:// calendar URLs are supported" }, { status: 400 });
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(target.hostname) || target.hostname.endsWith(".internal")) {
    return NextResponse.json({ error: "That host isn't allowed" }, { status: 400 });
  }
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(10000), headers: { Accept: "text/calendar, text/plain" }, redirect: "follow" });
    if (!res.ok) return NextResponse.json({ error: `Calendar returned HTTP ${res.status}` }, { status: 502 });
    const text = await res.text();
    if (text.length > MAX) return NextResponse.json({ error: "Calendar is too large" }, { status: 413 });
    if (!text.includes("BEGIN:VCALENDAR")) return NextResponse.json({ error: "That URL isn't an iCalendar feed" }, { status: 422 });
    return new NextResponse(text, { headers: { "Content-Type": "text/calendar; charset=utf-8" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
