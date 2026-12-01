"use client";

import { useEffect, useMemo, useState } from "react";
import type { Activity, CategoryId } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { ActivityCard } from "@/components/activity";
import { Empty, Field, Section, Sheet, Toggle, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { CATEGORIES } from "@/lib/data/categories";
import { parseIcs } from "@/lib/events/ics-import";
import { eventToActivity } from "@/lib/events/normalise";
import { dedupeEvents } from "@/lib/events/dedupe";
import { INTEGRATIONS } from "@/lib/events/integrations";
import { getDb } from "@/lib/db/database";
import { getMeta, setMeta, upsertActivities } from "@/lib/db/repo";
import { PLACES } from "@/lib/data/places";
import { addDays, formatAge, formatNzLongDate, fromNzLocal, nzDate } from "@/lib/time/nz";

interface SourceStatus {
  id: string;
  name: string;
  status: "connected" | "not-configured" | "error";
  count: number;
  error?: string;
}

async function importEvents(list: Activity[]): Promise<number> {
  const existing = await getDb().activities.where("kind").equals("event").toArray();
  const merged = dedupeEvents([...existing, ...list]);
  await upsertActivities(merged);
  // Remove records absorbed into another during dedupe.
  const keep = new Set(merged.map((m) => m.id));
  await getDb().activities.bulkDelete(existing.filter((e) => !keep.has(e.id)).map((e) => e.id));
  return list.length;
}

export default function EventsPage() {
  const w = useWeekend();
  const [syncing, setSyncing] = useState(false);
  const [sources, setSources] = useState<SourceStatus[] | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [icsUrl, setIcsUrl] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [range, setRange] = useState<7 | 14 | 31>(14);

  useEffect(() => {
    void getMeta<string | null>("eventsLastSync", null).then(setLastSync);
  }, []);

  const events = useMemo(() => {
    const end = fromNzLocal(addDays(nzDate(), range), "00:00").getTime();
    return w.activities
      .filter((a) => a.kind === "event" && a.event?.start && new Date(a.event.start).getTime() < end)
      .sort((a, b) => a.event!.start!.localeCompare(b.event!.start!));
  }, [w.activities, range]);
  const recurring = w.activities.filter((a) => a.kind === "recurring");
  const byDay = useMemo(() => {
    const m = new Map<string, Activity[]>();
    for (const e of events) {
      const d = nzDate(e.event!.start!);
      m.set(d, [...(m.get(d) ?? []), e]);
    }
    return [...m];
  }, [events]);

  if (!w.ready) return <Loading />;

  async function sync() {
    setSyncing(true);
    try {
      const from = nzDate();
      const res = await fetch(`/api/events?lat=${w.prefs.home.lat}&lon=${w.prefs.home.lon}&radius=60&from=${from}&to=${addDays(from, 31)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { sources: SourceStatus[]; activities: Activity[]; fetchedAt: string };
      setSources(json.sources);
      if (json.activities.length) await importEvents(json.activities);
      await setMeta("eventsLastSync", json.fetchedAt);
      setLastSync(json.fetchedAt);
      toast(json.activities.length ? `Synced ${json.activities.length} events` : "No connected sources returned events");
    } catch (e) {
      toast(`Sync failed: ${(e as Error).message}. Showing cached events.`);
    } finally {
      setSyncing(false);
    }
  }

  async function importIcsText(text: string, label: string, url?: string) {
    const parsed = parseIcs(text, label, url);
    const now = Date.now();
    const upcoming = parsed.filter((p) => new Date(p.end ?? p.start).getTime() > now - 86400000);
    if (!upcoming.length) return toast("No upcoming events found in that calendar");
    const n = await importEvents(upcoming.map((p) => ({ ...eventToActivity(p), origin: "import" as const })));
    toast(`Imported ${n} events`);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Events</h1>
          <p className="text-muted">
            From connected sources, imported calendars and your own entries. Last synced: {lastSync ? formatAge(lastSync) : "never"}
            {lastSync && Date.now() - new Date(lastSync).getTime() > 86400000 && <span className="font-semibold text-warn"> (stale)</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => setManualOpen(true)}>
            + Add event
          </button>
          <button className="btn-primary" onClick={sync} disabled={syncing || !w.online}>
            {syncing ? "Syncing…" : "↻ Sync sources"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([7, 14, 31] as const).map((r) => (
          <button key={r} className={`chip ${range === r ? "chip-on" : ""}`} onClick={() => setRange(r)}>
            Next {r} days
          </button>
        ))}
        <span className="ml-auto">
          <Toggle label="Show demo events" checked={w.showDemoEvents} onChange={(v) => void w.setShowDemoEvents(v)} />
        </span>
      </div>

      {byDay.length ? (
        byDay.map(([d, list]) => (
          <Section key={d} title={formatNzLongDate(d)}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((a) => (
                <ActivityCard key={a.id} a={a} compact />
              ))}
            </div>
          </Section>
        ))
      ) : (
        <Empty emoji="🎟️" title="No upcoming events loaded">
          Sync a configured source, import an .ics calendar, or add events manually.
        </Empty>
      )}

      <Section title="Regular happenings (not confirmed per date)">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {recurring.map((a) => (
            <ActivityCard key={a.id} a={a} compact />
          ))}
        </div>
      </Section>

      <Section title="Import a calendar (.ics)">
        <div className="card space-y-3 p-4">
          <p className="text-sm text-muted">Many venues, clubs, universities and councils publish iCalendar feeds. Import from a URL or upload a file — duplicates are merged automatically.</p>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await fetch(`/api/ics?url=${encodeURIComponent(icsUrl)}`);
                if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`);
                await importIcsText(await res.text(), new URL(icsUrl).hostname, icsUrl);
                setIcsUrl("");
              } catch (err) {
                toast(`Import failed: ${(err as Error).message}`);
              }
            }}
          >
            <input className="input flex-1" type="url" placeholder="https://example.org/events.ics" value={icsUrl} onChange={(e) => setIcsUrl(e.target.value)} required aria-label="Calendar URL" />
            <button className="btn-primary">Import URL</button>
          </form>
          <label className="text-sm font-semibold">
            Or upload a file{" "}
            <input
              type="file"
              accept=".ics,text/calendar"
              className="ml-2 text-xs"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await importIcsText(await f.text(), f.name);
              }}
            />
          </label>
        </div>
      </Section>

      <Section title="Sources & integrations">
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Support</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Needs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {INTEGRATIONS.map((i) => {
                const s = sources?.find((x) => x.id === i.id);
                return (
                  <tr key={i.id}>
                    <td className="px-4 py-2 font-semibold">
                      <a href={i.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {i.name}
                      </a>
                    </td>
                    <td className="px-4 py-2">{i.support}</td>
                    <td className="px-4 py-2">{s ? `${s.status}${s.error ? ` (${s.error})` : ""}${s.status === "connected" ? ` · ${s.count}` : ""}` : "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted">{i.needs}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Sheet open={manualOpen} onClose={() => setManualOpen(false)} title="Add an event">
        <ManualEventForm onDone={() => setManualOpen(false)} />
      </Sheet>
    </div>
  );
}

function ManualEventForm({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(nzDate());
  const [start, setStart] = useState("19:00");
  const [end, setEnd] = useState("21:00");
  const [venue, setVenue] = useState("");
  const [place, setPlace] = useState(PLACES[0]!.name);
  const [price, setPrice] = useState("");
  const [url, setUrl] = useState("");
  const [cats, setCats] = useState<CategoryId[]>([]);
  const [desc, setDesc] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const p = PLACES.find((x) => x.name === place)!;
        const s = fromNzLocal(date, start);
        let en = fromNzLocal(date, end);
        if (en <= s) en = new Date(en.getTime() + 86400000);
        const cost = price === "" ? null : { min: Number(price), max: Number(price) };
        const a = eventToActivity({
          sourceId: `manual:${Date.now()}`,
          title,
          description: desc,
          start: s.toISOString(),
          end: en.toISOString(),
          venue: venue || p.name,
          location: { ...p, name: venue || p.name },
          categories: cats.length ? cats : undefined,
          costNZD: cost,
          priceText: cost ? (cost.max === 0 ? "Free" : `$${cost.max}`) : null,
          url: url || undefined,
          ticketUrl: url || undefined,
          source: { label: "Added by you", type: "manual", url: url || undefined },
        });
        await upsertActivities([{ ...a, location: { ...a.location, approximate: true } }]);
        toast("Event added");
        onDone();
      }}
    >
      <Field label="Title">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Date">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Start">
          <input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="End">
          <input type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Venue">
          <input className="input" value={venue} onChange={(e) => setVenue(e.target.value)} />
        </Field>
        <Field label="Area">
          <select className="input" value={place} onChange={(e) => setPlace(e.target.value)}>
            {PLACES.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Price (NZD)">
          <input type="number" min={0} className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Unknown" />
        </Field>
        <Field label="Link">
          <input type="url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
      </div>
      <div>
        <span className="label">Categories (optional — guessed from the title otherwise)</span>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className={`chip ${cats.includes(c.id) ? "chip-on" : ""}`} onClick={() => setCats((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}>
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      </div>
      <Field label="Description">
        <textarea className="input" value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary">Add event</button>
      </div>
    </form>
  );
}
