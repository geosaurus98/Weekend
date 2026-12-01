"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type {
  Activity,
  ActivityFeedback,
  BucketListItem,
  CompletedExperience,
  RecommendationRequest,
  SavedActivity,
  UserPreferences,
  WeatherSnapshot,
  WeatherZoneId,
  WeekendPlan,
} from "@/lib/domain/types";
import { CATALOGUE } from "@/lib/data/catalogue";
import { defaultPreferences, requestFromDefaults } from "@/lib/data/defaults";
import { getDb } from "@/lib/db/database";
import { cacheWeather, getMeta, getPreferences, savePreferences, setMeta } from "@/lib/db/repo";
import type { EngineContext } from "@/lib/engine/context";
import { demoEvents } from "@/lib/events/demo";
import { dedupeEvents } from "@/lib/events/dedupe";
import { fetchWeather, zonePoints } from "@/lib/weather/client";
import { demoForecast } from "@/lib/weather/demo";
import { freshness } from "@/lib/weather/zones";
import { nzDate } from "@/lib/time/nz";
import { hashString } from "@/lib/util/random";

export interface WeekendState {
  ready: boolean;
  prefs: UserPreferences;
  activities: Activity[];
  activitiesById: Map<string, Activity>;
  history: CompletedExperience[];
  saved: SavedActivity[];
  savedIds: Set<string>;
  bucket: BucketListItem[];
  feedback: ActivityFeedback[];
  plans: WeekendPlan[];
  weather: Partial<Record<WeatherZoneId, WeatherSnapshot>>;
  weatherStatus: { loading: boolean; error: string | null; fetchedAt: string | null; demo: boolean };
  showDemoEvents: boolean;
  online: boolean;
  updatePrefs: (patch: Partial<UserPreferences>) => Promise<void>;
  refreshWeather: (force?: boolean) => Promise<void>;
  setShowDemoEvents: (v: boolean) => Promise<void>;
  setDemoWeather: (v: boolean) => Promise<void>;
  engineContext: (extra?: Partial<EngineContext>) => EngineContext;
  baseRequest: () => RecommendationRequest;
  markShown: (ids: string[]) => void;
}

const Ctx = createContext<WeekendState | null>(null);

const REFRESH_MS = 60 * 60 * 1000;

export function WeekendProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UserPreferences>(() => defaultPreferences());
  const [ready, setReady] = useState(false);
  const [showDemoEvents, setShowDemo] = useState(true);
  const [demoWeather, setDemoWeatherState] = useState(false);
  const [online, setOnline] = useState(true);
  const [weatherStatus, setWeatherStatus] = useState<WeekendState["weatherStatus"]>({ loading: false, error: null, fetchedAt: null, demo: false });
  const recentlyShown = useRef<string[]>([]);

  const dbActivities = useLiveQuery(() => getDb().activities.toArray(), [], []);
  const history = useLiveQuery(() => getDb().history.orderBy("date").reverse().toArray(), [], []);
  const saved = useLiveQuery(() => getDb().saved.toArray(), [], []);
  const bucket = useLiveQuery(() => getDb().bucket.toArray(), [], []);
  const feedback = useLiveQuery(() => getDb().feedback.toArray(), [], []);
  const plans = useLiveQuery(() => getDb().plans.orderBy("startDate").reverse().toArray(), [], []);
  const weatherRows = useLiveQuery(() => getDb().weather.toArray(), [], []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const p = await getPreferences();
        const demo = await getMeta("showDemoEvents", true);
        const dw = await getMeta("demoWeather", false);
        recentlyShown.current = await getMeta<string[]>("recentlyShown", []);
        if (!cancelled) {
          setPrefs(p);
          setShowDemo(demo);
          setDemoWeatherState(dw);
        }
      } catch (e) {
        console.error("Failed to load local data", e);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    return () => {
      cancelled = true;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  // Theme
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === "system") delete root.dataset.theme;
    else root.dataset.theme = prefs.theme;
    try {
      localStorage.setItem("weekend-theme", prefs.theme);
    } catch {
      /* storage may be unavailable */
    }
  }, [prefs.theme]);

  const weather = useMemo(() => {
    const out: Partial<Record<WeatherZoneId, WeatherSnapshot>> = {};
    for (const w of weatherRows) {
      if (demoWeather !== w.isDemo) continue;
      out[w.id as WeatherZoneId] = w;
    }
    return out;
  }, [weatherRows, demoWeather]);

  const refreshWeather = useCallback(
    async (force = false) => {
      const points = zonePoints(prefs.home);
      if (demoWeather) {
        for (const p of points) await cacheWeather(demoForecast(p));
        setWeatherStatus({ loading: false, error: null, fetchedAt: new Date().toISOString(), demo: true });
        return;
      }
      const home = weather[prefs.home.weatherZone];
      if (!force && home && !home.isDemo && Date.now() - new Date(home.fetchedAt).getTime() < REFRESH_MS) {
        setWeatherStatus((s) => ({ ...s, fetchedAt: home.fetchedAt, demo: false }));
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setWeatherStatus((s) => ({ ...s, loading: false, error: "Offline — showing cached forecast", demo: false }));
        return;
      }
      setWeatherStatus((s) => ({ ...s, loading: true, error: null }));
      const { snapshots, error } = await fetchWeather(points);
      for (const s of snapshots) await cacheWeather(s);
      setWeatherStatus({ loading: false, error, fetchedAt: snapshots[0]?.fetchedAt ?? home?.fetchedAt ?? null, demo: false });
    },
    [prefs.home, demoWeather, weather],
  );

  // Fetch on start, and again whenever the home location or demo mode changes.
  const fetchKey = `${ready}|${demoWeather}|${prefs.home.lat.toFixed(3)},${prefs.home.lon.toFixed(3)}`;
  const lastKey = useRef("");
  useEffect(() => {
    if (!ready || lastKey.current === fetchKey) return;
    const first = lastKey.current === "";
    lastKey.current = fetchKey;
    void refreshWeather(!first);
  }, [ready, fetchKey, refreshWeather]);

  const activities = useMemo(() => {
    const today = nzDate();
    const user = dbActivities.filter((a) => a.origin !== "demo");
    const events = dedupeEvents([...user.filter((a) => a.kind === "event"), ...(showDemoEvents ? demoEvents(today) : [])]);
    const nonEvents = user.filter((a) => a.kind !== "event");
    const nowMs = Date.now();
    const upcoming = events.filter((e) => !e.event?.start || new Date(e.event.end ?? e.event.start).getTime() > nowMs - 3600000);
    return [...CATALOGUE, ...nonEvents, ...upcoming];
  }, [dbActivities, showDemoEvents]);

  const activitiesById = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities]);
  const savedIds = useMemo(() => new Set(saved.map((s) => s.activityId)), [saved]);

  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  const updatePrefs = useCallback(async (patch: Partial<UserPreferences>) => {
    const next = await savePreferences({ ...prefsRef.current, ...patch });
    prefsRef.current = next;
    setPrefs(next);
  }, []);

  const engineContext = useCallback(
    (extra: Partial<EngineContext> = {}): EngineContext => ({
      now: Date.now(),
      preferences: prefs,
      history,
      feedback,
      saved,
      bucket,
      weather,
      recentlyShown: recentlyShown.current,
      seed: hashString(nzDate() + (extra.seed ?? "")),
      ...extra,
    }),
    [prefs, history, feedback, saved, bucket, weather],
  );

  const baseRequest = useCallback(() => requestFromDefaults(prefs), [prefs]);

  const markShown = useCallback((ids: string[]) => {
    const next = [...ids, ...recentlyShown.current.filter((x) => !ids.includes(x))].slice(0, 40);
    recentlyShown.current = next;
    void setMeta("recentlyShown", next);
  }, []);

  const value: WeekendState = {
    ready,
    prefs,
    activities,
    activitiesById,
    history,
    saved,
    savedIds,
    bucket,
    feedback,
    plans,
    weather,
    weatherStatus: {
      ...weatherStatus,
      fetchedAt: weatherStatus.fetchedAt ?? weather[prefs.home.weatherZone]?.fetchedAt ?? null,
      demo: demoWeather,
    },
    showDemoEvents,
    online,
    updatePrefs,
    refreshWeather,
    setShowDemoEvents: async (v) => {
      setShowDemo(v);
      await setMeta("showDemoEvents", v);
    },
    setDemoWeather: async (v) => {
      setDemoWeatherState(v);
      await setMeta("demoWeather", v);
    },
    engineContext,
    baseRequest,
    markShown,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWeekend(): WeekendState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWeekend must be used inside WeekendProvider");
  return v;
}

export function useHomeWeather(): { snapshot: WeatherSnapshot | null; state: "fresh" | "stale" | "expired" | "none" } {
  const { weather, prefs } = useWeekend();
  const s = weather[prefs.home.weatherZone] ?? weather.christchurch ?? null;
  return { snapshot: s, state: s ? freshness(s.fetchedAt) : "none" };
}
