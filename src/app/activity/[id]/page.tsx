"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useWeekend } from "@/components/store";
import { ActivityArt, ConfidenceBadge, Difficulty, FactorBreakdown, MoreLikeThis } from "@/components/activity";
import { WeatherPanel } from "@/components/WeatherPanel";
import { LogExperienceSheet } from "@/components/LogExperienceSheet";
import { ShareSheet } from "@/components/ShareSheet";
import { BucketForm } from "@/components/BucketForm";
import { AddToPlanSheet } from "@/components/AddToPlanSheet";
import { Empty, Sheet, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { CATEGORY_MAP } from "@/lib/data/categories";
import { addFeedback, toggleSaved, upsertActivity } from "@/lib/db/repo";
import { getDb } from "@/lib/db/database";
import { recommend } from "@/lib/engine/recommend";
import { effectiveHours } from "@/lib/engine/occurrence";
import { estimateTravel, formatKm, haversineKm, travelCostNZD } from "@/lib/geo/distance";
import { formatAge, formatMinutes, formatNzInstant, nzDate, WEEKDAYS } from "@/lib/time/nz";
import { DIFFICULTY_LABEL, bookingLabel, costText, durationText, fieldConfidence, socialLabels } from "@/lib/util/format";
import { WEATHER_ZONES } from "@/lib/weather/zones";
import type { FieldKey } from "@/lib/domain/types";
import { parseGpx } from "@/lib/geo/gpx";

function Fact({ label, children, field, a }: { label: string; children: React.ReactNode; field?: FieldKey; a?: Parameters<typeof fieldConfidence>[0] }) {
  return (
    <div className="rounded-xl bg-surface2 p-3">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
        {label}
        {field && a && <ConfidenceBadge c={fieldConfidence(a, field)} />}
      </div>
      <div className="mt-1 text-sm font-semibold">{children}</div>
    </div>
  );
}

export default function ActivityPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const router = useRouter();
  const w = useWeekend();
  const a = w.activitiesById.get(id);
  const [logOpen, setLogOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [bucketOpen, setBucketOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  const rec = useMemo(() => {
    if (!a || !w.ready) return null;
    const base = w.baseRequest();
    const broad = { ...base, startTime: "06:00", endTime: "23:30", date: nzDate(), strictBudget: false, maxBudget: 2000, maxTravelMinutes: 900, difficulty: { min: 1, max: 5 }, categories: [], setting: "any" as const };
    const r = recommend([a], broad, w.engineContext(), { raw: true });
    return { rec: r.results[0] ?? null, excluded: r.excluded[0] ?? null };
  }, [a, w]);

  if (!w.ready) return <Loading />;
  if (!a)
    return (
      <Empty emoji="🧐" title="Activity not found">
        It may have been a past event or removed. <Link href="/" className="font-semibold text-brand">Back to Discover</Link>
      </Empty>
    );

  const cat = CATEGORY_MAP[a.categories[0]!];
  const travel = estimateTravel(w.prefs.home, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch }, "car");
  const straight = haversineKm(w.prefs.home, a.location);
  const zone = w.weather[a.location.weatherZone];
  const hours = effectiveHours(a);
  const saved = w.savedIds.has(a.id);
  const done = w.history.filter((h) => h.activityId === a.id);
  const outdoorRisky = a.setting !== "indoor" && (a.weather.alpine || (a.difficulty ?? 0) >= 3 || a.track);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <button className="text-sm font-semibold text-brand" onClick={() => router.back()}>
        ← Back
      </button>
      <div className="card overflow-hidden">
        <ActivityArt a={a} className="h-40 md:h-56" />
        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            {a.categories.map((c) => (
              <span key={c}>
                {CATEGORY_MAP[c].emoji} {CATEGORY_MAP[c].label}
              </span>
            ))}
            <ConfidenceBadge c={a.confidence} />
            {a.kind === "recurring" && <span className="pill bg-surface2 normal-case text-ink">Recurring — not confirmed per date</span>}
          </div>
          <h1 className="h1">{a.name}</h1>
          <p className="text-muted">{a.summary}</p>
          {a.description && a.description !== a.summary && <p className="text-sm">{a.description}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              className={`btn ${saved ? "bg-accent/15 text-accent" : "btn-ghost"}`}
              aria-pressed={saved}
              onClick={async () => toast((await toggleSaved(a.id)) ? "Saved" : "Removed from saved")}
            >
              {saved ? "♥ Saved" : "♡ Save"}
            </button>
            <button className="btn-ghost" onClick={() => setBucketOpen(true)}>
              🎯 Add to bucket list
            </button>
            <button className="btn-ghost" onClick={() => setPlanOpen(true)}>
              📅 Add to plan
            </button>
            <button className="btn-primary" onClick={() => setLogOpen(true)}>
              ✓ I did this
            </button>
            <button className="btn-ghost" onClick={() => setShareOpen(true)}>
              ↗ Share / invite
            </button>
            <MoreLikeThis id={a.id} />
            <button
              className="btn-ghost btn-sm"
              onClick={async () => {
                await addFeedback(a.id, "not-interested");
                toast("Got it — we'll show this less");
              }}
            >
              Not interested
            </button>
          </div>
        </div>
      </div>

      {outdoorRisky && (
        <div className="card border-warn/50 bg-warn/10 p-4 text-sm" role="note">
          <div className="font-semibold text-warn">⚠️ Check conditions before you go</div>
          <p className="mt-1">
            A good forecast does not mean a track, river crossing or alpine route is safe. Check official track status, closures and the mountain forecast, tell someone your plans, and turn back if conditions change.
          </p>
          {a.safetyNotes.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {a.safetyNotes.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <a className="text-brand underline" href="https://www.adventuresmart.nz/" target="_blank" rel="noreferrer">
              AdventureSmart
            </a>
            <a className="text-brand underline" href="https://www.metservice.com/mountains-and-parks" target="_blank" rel="noreferrer">
              MetService mountain forecasts
            </a>
            <a className="text-brand underline" href="https://www.doc.govt.nz/" target="_blank" rel="noreferrer">
              DOC
            </a>
            <a className="text-brand underline" href="https://www.journeys.nzta.govt.nz/" target="_blank" rel="noreferrer">
              Road status (NZTA)
            </a>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Fact label="Location" field="location" a={a}>
              {a.location.name}
              <div className="text-xs font-normal text-muted">{a.location.region}{a.location.approximate ? " · approx. point" : ""}</div>
            </Fact>
            <Fact label="Travel (approx.)" field="driveTime" a={a}>
              ~{formatMinutes(travel.minutes)} drive
              <div className="text-xs font-normal text-muted">
                ~{formatKm(travel.km)} by road (est.) · {formatKm(straight)} straight line · {travel.method === "curated" ? "curated estimate" : "heuristic"}
              </div>
            </Fact>
            <Fact label="Duration" field="duration" a={a}>
              {durationText(a.durationHours)}
            </Fact>
            <Fact label="Cost per person" field="cost" a={a}>
              {costText(a.costNZD)}
              <div className="text-xs font-normal text-muted">{a.costNotes ?? `+ ~$${travelCostNZD(travel)} fuel return (est.)`}</div>
            </Fact>
            <Fact label="Difficulty" field="difficulty" a={a}>
              <span className="flex items-center gap-2">
                <Difficulty d={a.difficulty} /> {a.difficulty ? DIFFICULTY_LABEL[a.difficulty] : "Unknown"}
              </span>
            </Fact>
            <Fact label="Booking" field="booking" a={a}>
              {bookingLabel(a.booking)}
            </Fact>
            <Fact label="Weather sensitivity">
              {a.weather.sensitivity === "none" ? "Indoors" : `${a.weather.sensitivity[0]!.toUpperCase()}${a.weather.sensitivity.slice(1)}`}
              <div className="text-xs font-normal text-muted">{[a.weather.windExposed && "wind-exposed", a.weather.needsDaylight && "daylight only", a.weather.alpine && "alpine", a.weather.rainyDayFriendly && "good when wet"].filter(Boolean).join(" · ") || "—"}</div>
            </Fact>
            <Fact label="Social">{socialLabels(a).join(" · ")}</Fact>
            <Fact label="Seasons">{a.seasons.length ? a.seasons.join(", ") : "All year"}</Fact>
            {a.event?.start && (
              <Fact label="When" field="dates" a={a}>
                {formatNzInstant(a.event.start)}
                {a.event.end && <div className="text-xs font-normal text-muted">until {formatNzInstant(a.event.end)}</div>}
              </Fact>
            )}
            {a.event?.recurrence && (
              <Fact label="Usually" field="dates" a={a}>
                {a.event.recurrence.description}
              </Fact>
            )}
            {a.event && (
              <Fact label="Status">
                {a.event.status}
                {a.event.priceText && <div className="text-xs font-normal text-muted">{a.event.priceText}</div>}
                {a.event.ageRestriction && <div className="text-xs font-normal text-muted">{a.event.ageRestriction}</div>}
              </Fact>
            )}
          </div>

          {hours && (
            <div className="card p-4">
              <h2 className="h2 mb-2">Opening hours</h2>
              <ul className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
                {WEEKDAYS.map((d) => (
                  <li key={d} className="flex justify-between gap-2 rounded-lg bg-surface2 px-2 py-1">
                    <span className="font-semibold capitalize">{d}</span>
                    <span>{hours.weekly[d]?.map(([o, c]) => `${o}–${c}`).join(", ") ?? "Closed"}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">{hours.note ?? "Indicative hours."} Check the official source before going.</p>
            </div>
          )}

          {a.track && (
            <div className="card space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="h2">Track details</h2>
                <ConfidenceBadge c={fieldConfidence(a, "track")} />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted">Distance</dt><dd className="font-semibold">{a.track.distanceKm != null ? `${a.track.distanceKm} km` : "Unknown"}</dd></div>
                <div><dt className="text-xs text-muted">Elevation gain</dt><dd className="font-semibold">{a.track.elevationGainM != null ? `${a.track.elevationGainM} m` : "Unknown"}</dd></div>
                <div><dt className="text-xs text-muted">Type</dt><dd className="font-semibold capitalize">{a.track.trackType} · {a.track.grade.replace("-", " ")}</dd></div>
                <div><dt className="text-xs text-muted">Start</dt><dd>{a.track.start ?? "Unknown"}</dd></div>
                <div><dt className="text-xs text-muted">Finish</dt><dd>{a.track.finish ?? "—"}</dd></div>
                <div><dt className="text-xs text-muted">Parking</dt><dd>{a.track.parking ?? "Unknown"}</dd></div>
              </dl>
              {a.track.equipment.length > 0 && (
                <div className="text-sm">
                  <span className="font-semibold">Bring: </span>
                  {a.track.equipment.join(", ")}
                </div>
              )}
              {a.track.hazards.length > 0 && (
                <div className="text-sm">
                  <span className="font-semibold text-warn">Hazards: </span>
                  {a.track.hazards.join("; ")}
                </div>
              )}
              {a.track.seasonalNotes && <p className="text-sm text-muted">{a.track.seasonalNotes}</p>}
              <GpxImport activityId={a.id} />
              <p className="text-xs text-muted">Track data is not live. Recent closures, slips and access changes are only available from official sources.</p>
            </div>
          )}

          {rec?.rec && (
            <div className="card p-4">
              <h2 className="h2 mb-1">Why it scores {rec.rec.score}/100 today</h2>
              <p className="mb-3 text-xs text-muted">Based on your preferences and a broad window today ({w.prefs.home.name} start). Use Find for a specific time.</p>
              <ul className="mb-3 space-y-1 text-sm">
                {rec.rec.reasons.map((r) => (
                  <li key={r.text}>✓ {r.text}</li>
                ))}
                {rec.rec.cautions.map((r) => (
                  <li key={r.text} className="text-warn">
                    ! {r.text}
                  </li>
                ))}
              </ul>
              <FactorBreakdown rec={rec.rec} />
            </div>
          )}
          {!rec?.rec && rec?.excluded && (
            <div className="card p-4 text-sm">
              <h2 className="h2 mb-1">Not a fit today</h2>
              <p className="text-muted">{rec.excluded.reasons.join(" · ")}</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <WeatherPanel snapshot={zone} title={`Weather at destination · ${WEATHER_ZONES[a.location.weatherZone].label}`} compact />
          <div className="card space-y-2 p-4 text-sm">
            <h2 className="h2">Sources</h2>
            <ul className="space-y-1">
              {a.sources.map((s) => (
                <li key={(s.url ?? "") + s.label}>
                  {s.url ? (
                    <a className="font-semibold text-brand underline" href={s.url} target="_blank" rel="noreferrer">
                      {s.label}
                    </a>
                  ) : (
                    s.label
                  )}{" "}
                  <span className="text-xs text-muted">({s.type})</span>
                </li>
              ))}
              {!a.sources.length && <li className="text-muted">No source recorded.</li>}
            </ul>
            <p className="text-xs text-muted">
              Last verified: {a.lastVerified ? formatAge(a.lastVerified) : "not verified"} · Record updated {formatAge(a.updatedAt)}
            </p>
            {a.origin === "catalogue" && (
              <button
                className="btn-ghost btn-sm"
                onClick={async () => {
                  await upsertActivity({ ...a, origin: "user", confidence: "verified", lastVerified: new Date().toISOString() });
                  toast("Marked as verified by you today");
                }}
              >
                I checked this — mark verified
              </button>
            )}
            {(a.origin === "user" || a.origin === "feed") && (
              <button
                className="btn-ghost btn-sm text-bad"
                onClick={async () => {
                  if (!confirm(`Delete "${a.name}" from this device?`)) return;
                  await getDb().activities.delete(a.id);
                  router.push("/");
                }}
              >
                Delete this record
              </button>
            )}
          </div>
          {done.length > 0 && (
            <div className="card p-4 text-sm">
              <h2 className="h2">Your history</h2>
              <ul className="mt-2 space-y-1">
                {done.map((h) => (
                  <li key={h.id}>
                    {h.date} {h.enjoyment ? "★".repeat(h.enjoyment) : ""} {h.notes && <span className="text-muted">— {h.notes}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link href={`/map?focus=${encodeURIComponent(a.id)}`} className="btn-ghost w-full">
            🗺️ Show on map
          </Link>
          <p className="text-xs text-muted">{cat.emoji} {a.tags.map((t) => `#${t}`).join(" ")}</p>
        </div>
      </div>

      <LogExperienceSheet open={logOpen} onClose={() => setLogOpen(false)} activity={a} />
      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} activity={a} />
      <Sheet open={bucketOpen} onClose={() => setBucketOpen(false)} title="Add to bucket list">
        <BucketForm
          initial={{ name: a.name, description: a.summary, type: a.kind === "trip" ? "travel" : a.kind === "event" ? "event" : "activity", category: a.categories[0]!, relatedActivityIds: [a.id], estimatedCostNZD: a.costNZD?.max ?? null, estimatedDurationHours: a.durationHours?.max ?? null, preferredSeasons: a.seasons, location: a.location }}
          onDone={() => setBucketOpen(false)}
        />
      </Sheet>
      <AddToPlanSheet open={planOpen} onClose={() => setPlanOpen(false)} activity={a} />
    </div>
  );
}

function GpxImport({ activityId }: { activityId: string }) {
  const w = useWeekend();
  const a = w.activitiesById.get(activityId)!;
  return (
    <div className="text-sm">
      <label className="font-semibold">
        Import a GPX route{" "}
        <input
          type="file"
          accept=".gpx,application/gpx+xml"
          className="ml-2 text-xs"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const g = parseGpx(await f.text());
              await upsertActivity({
                ...a,
                origin: a.origin === "catalogue" ? "user" : a.origin,
                track: { ...a.track!, route: g.points, distanceKm: a.track?.distanceKm ?? g.distanceKm, elevationGainM: a.track?.elevationGainM ?? g.elevationGainM },
              });
              toast(`Imported ${g.points.length} points (${g.distanceKm} km)`);
            } catch (err) {
              toast((err as Error).message);
            }
          }}
        />
      </label>
      {a.track?.route && <span className="ml-2 text-xs text-good">Route attached ({a.track.route.length} points) — shown on the map</span>}
    </div>
  );
}
