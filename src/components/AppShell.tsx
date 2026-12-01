"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WeekendProvider, useHomeWeather, useWeekend } from "./store";
import { describeWeatherCode } from "@/lib/weather/codes";

const NAV = [
  { href: "/", label: "Discover", icon: "🧭", match: (p: string) => p === "/" || p.startsWith("/activity") || p.startsWith("/collections") || p.startsWith("/events") },
  { href: "/map", label: "Map", icon: "🗺️", match: (p: string) => p.startsWith("/map") },
  { href: "/plan", label: "Plan", icon: "📅", match: (p: string) => p.startsWith("/plan") || p.startsWith("/find") || p.startsWith("/surprise") },
  { href: "/bucket", label: "Bucket List", icon: "🎯", match: (p: string) => p.startsWith("/bucket") },
  { href: "/profile", label: "Profile", icon: "👤", match: (p: string) => p.startsWith("/profile") || p.startsWith("/history") },
];

const SECONDARY = [
  { href: "/find", label: "Find something to do", icon: "🔎" },
  { href: "/surprise", label: "Surprise me", icon: "🎲" },
  { href: "/events", label: "Events", icon: "🎟️" },
  { href: "/collections", label: "Collections", icon: "🗂️" },
  { href: "/history", label: "History & stats", icon: "📓" },
];

function WeatherPill() {
  const { snapshot, state } = useHomeWeather();
  const { weatherStatus, online } = useWeekend();
  if (!online)
    return (
      <span className="pill bg-warn/15 text-warn" title="You're offline — showing cached data">
        Offline
      </span>
    );
  if (!snapshot?.current && !snapshot?.hourly.length)
    return <span className="pill bg-surface2 text-muted">{weatherStatus.loading ? "Loading weather…" : "No forecast"}</span>;
  const now = Date.now();
  const h = snapshot.current ?? snapshot.hourly.find((x) => new Date(x.time).getTime() >= now - 3600000) ?? null;
  const t = h && "temperatureC" in h ? h.temperatureC : null;
  const code = h?.weatherCode ?? null;
  const d = describeWeatherCode(code);
  return (
    <Link href="/#weather" className={`pill ${state === "fresh" ? "bg-surface2 text-ink" : "bg-warn/15 text-warn"}`} title={state !== "fresh" ? "Forecast is stale" : d.label}>
      <span aria-hidden>{d.icon}</span>
      {t != null ? `${Math.round(t)}°` : d.label}
      {snapshot.isDemo && <span className="text-accent">demo</span>}
      {state !== "fresh" && <span>· stale</span>}
    </Link>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const { prefs } = useWeekend();
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1500px]">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 border-r border-line px-3 py-5 md:flex">
        <Link href="/" className="mb-4 flex items-center gap-2 px-3">
          <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
          <span className="font-display text-xl font-extrabold tracking-tight">Weekend</span>
        </Link>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${n.match(path) ? "bg-brand text-brandInk" : "hover:bg-surface2"}`}>
            <span aria-hidden>{n.icon}</span>
            {n.label}
          </Link>
        ))}
        <div className="my-3 border-t border-line" />
        {SECONDARY.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path.startsWith(n.href) ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${path.startsWith(n.href) ? "bg-surface2 font-semibold" : "text-muted hover:bg-surface2 hover:text-ink"}`}>
            <span aria-hidden>{n.icon}</span>
            {n.label}
          </Link>
        ))}
        <div className="mt-auto px-3 text-xs text-muted">
          From <span className="font-semibold text-ink">{prefs.home.name}</span>
          <br />
          Data stays on this device.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[500] flex items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur md:px-8" style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}>
          <Link href="/" className="flex items-center gap-2 md:hidden">
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
            <span className="font-display text-lg font-extrabold">Weekend</span>
          </Link>
          <nav aria-label="Quick actions" className="hidden gap-2 md:flex">
            <Link href="/find" className="btn-ghost btn-sm">🔎 Find</Link>
            <Link href="/surprise" className="btn-ghost btn-sm">🎲 Surprise me</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/surprise" className="btn-ghost btn-sm md:hidden" aria-label="Surprise me">🎲</Link>
            <Link href="/find" className="btn-ghost btn-sm md:hidden" aria-label="Find something to do">🔎</Link>
            <WeatherPill />
          </div>
        </header>
        <main className="flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-12 md:pt-6">{children}</main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-[600] grid grid-cols-5 border-t border-line bg-surface/95 backdrop-blur md:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${n.match(path) ? "text-brand" : "text-muted"}`}>
            <span className="text-xl" aria-hidden>
              {n.icon}
            </span>
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <WeekendProvider>
      <Shell>{children}</Shell>
    </WeekendProvider>
  );
}
