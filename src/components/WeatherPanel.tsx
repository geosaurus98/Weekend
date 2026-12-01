"use client";

import type { WeatherSnapshot } from "@/lib/domain/types";
import { describeWeatherCode } from "@/lib/weather/codes";
import { freshness } from "@/lib/weather/zones";
import { formatAge, formatNzDate, nzDate, nzTime, sunTimes } from "@/lib/time/nz";
import { useWeekend } from "./store";

export function WeatherPanel({ snapshot, title, compact }: { snapshot: WeatherSnapshot | null | undefined; title?: string; compact?: boolean }) {
  const { weatherStatus, refreshWeather, prefs } = useWeekend();
  const today = nzDate();
  if (!snapshot) {
    const st = sunTimes(today, prefs.home.lat, prefs.home.lon);
    return (
      <div className="card p-4 text-sm" id="weather">
        <div className="flex items-center justify-between gap-2">
          <div className="font-semibold">{title ?? "Weather"}</div>
          <button className="btn-ghost btn-sm" onClick={() => refreshWeather(true)} disabled={weatherStatus.loading}>
            {weatherStatus.loading ? "Loading…" : "Retry"}
          </button>
        </div>
        <p className="mt-1 text-muted">
          {weatherStatus.error ? `${weatherStatus.error}.` : "No forecast loaded yet."} Recommendations treat weather as unknown until a forecast is available.
        </p>
        {st && <p className="mt-1 text-xs text-muted">Sunrise {st.sunrise} · Sunset {st.sunset} (calculated)</p>}
      </div>
    );
  }
  const fresh = freshness(snapshot.fetchedAt);
  const now = Date.now();
  const next = snapshot.hourly.filter((h) => new Date(h.time).getTime() >= now - 3600000).slice(0, 12);
  const cur = snapshot.current ?? (next[0] ? { temperatureC: next[0].temperatureC, weatherCode: next[0].weatherCode, windKmh: next[0].windKmh } : null);
  const d = describeWeatherCode(cur?.weatherCode);
  const todayDaily = snapshot.daily.find((x) => x.date === today);

  return (
    <div className="card overflow-hidden" id="weather">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="text-4xl" aria-hidden>
            {d.icon}
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">{title ?? snapshot.label}</div>
            <div className="font-display text-2xl font-bold">
              {cur?.temperatureC != null ? `${Math.round(cur.temperatureC)}°C` : "—"} <span className="text-base font-medium text-muted">{d.label}</span>
            </div>
            <div className="text-xs text-muted">
              {cur?.windKmh != null && <>Wind {Math.round(cur.windKmh)} km/h · </>}
              {todayDaily?.precipitationProbabilityMax != null && <>Rain {todayDaily.precipitationProbabilityMax}% · </>}
              {todayDaily?.sunrise && todayDaily?.sunset && (
                <>
                  ☀︎ {nzTime(todayDaily.sunrise)}–{nzTime(todayDaily.sunset)}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-muted">
          <div className={fresh === "fresh" ? "" : "font-semibold text-warn"}>
            {snapshot.isDemo ? "Demo forecast (synthetic)" : `${snapshot.provider}, updated ${formatAge(snapshot.fetchedAt)}`}
            {fresh !== "fresh" && " — stale"}
          </div>
          <button className="mt-1 font-semibold text-brand" onClick={() => refreshWeather(true)} disabled={weatherStatus.loading}>
            {weatherStatus.loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>
      {!compact && (
        <>
          <div className="flex gap-3 overflow-x-auto border-t border-line px-4 py-3" aria-label="Hourly forecast">
            {next.map((h) => {
              const c = describeWeatherCode(h.weatherCode);
              return (
                <div key={h.time} className="flex min-w-[52px] flex-col items-center gap-0.5 text-xs">
                  <span className="text-muted">{nzTime(h.time)}</span>
                  <span aria-label={c.label}>{c.icon}</span>
                  <span className="font-semibold">{h.temperatureC != null ? `${Math.round(h.temperatureC)}°` : "—"}</span>
                  <span className="text-brand">{h.precipitationProbability != null ? `${h.precipitationProbability}%` : ""}</span>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-4 gap-2 border-t border-line p-4 text-xs sm:grid-cols-7">
            {snapshot.daily.slice(0, 7).map((x) => {
              const c = describeWeatherCode(x.weatherCode);
              return (
                <div key={x.date} className="rounded-xl bg-surface2 p-2 text-center">
                  <div className="font-semibold">{formatNzDate(x.date).split(" ").slice(0, 2).join(" ")}</div>
                  <div className="text-lg" aria-label={c.label}>
                    {c.icon}
                  </div>
                  <div>
                    {x.tempMaxC != null ? Math.round(x.tempMaxC) : "—"}° / {x.tempMinC != null ? Math.round(x.tempMinC) : "—"}°
                  </div>
                  <div className="text-muted">
                    💧{x.precipitationProbabilityMax ?? "?"}% · 💨{x.gustMaxKmh != null ? Math.round(x.gustMaxKmh) : "?"}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-line px-4 py-2 text-xs text-muted">
            Severe weather warnings aren&apos;t included in this forecast — check{" "}
            <a className="font-semibold text-brand underline" href="https://www.metservice.com/warnings/home" target="_blank" rel="noreferrer">
              MetService warnings
            </a>{" "}
            and{" "}
            <a className="font-semibold text-brand underline" href="https://www.metservice.com/mountains-and-parks" target="_blank" rel="noreferrer">
              mountain forecasts
            </a>
            . {!snapshot.isDemo && "Weather data by Open-Meteo.com."}
          </div>
        </>
      )}
    </div>
  );
}
