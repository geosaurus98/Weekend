import { NextResponse } from "next/server";
import { EVENT_ADAPTERS } from "@/lib/events/adapters";

export const dynamic = "force-dynamic";

/** Which server-side integrations are configured (never returns secret values). */
export function GET() {
  return NextResponse.json({
    events: EVENT_ADAPTERS.map((a) => ({ id: a.id, name: a.name, configured: a.isConfigured(process.env) })),
    weather: { provider: "Open-Meteo", base: process.env.OPEN_METEO_BASE_URL ? "custom" : "default" },
  });
}
