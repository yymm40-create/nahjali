"use client";

// «الأشهر الثلاثة»: what its pages share — the season, «now» in it (re-checked every minute and when the app comes back,
// so «الآن» turns by itself at Maghrib and at Fajr), and the person's plan. The plan is kept on the device first (it works
// before SQL 0139 and offline) and saved to the account too; the newer copy wins.
// The deeds live in «عاداتي» too: a picked daily deed or month counter becomes a habit by itself (one POST a burst, while
// the season has not ended, online), the nights/days and once-in-the-month deeds count in one habit «أعمال رجب الخاصة»,
// and an unpicked deed's habit is archived (with «تراجع»).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import type { ISODate } from "@/lib/mahdi/engine";
import { t } from "@/lib/mahdi/i18n";
import { cleanPlan, droppedLinks, emptyPlan, generalKey, HABITS, liveLinks, missingHabitKeys, targetOf, type MonthsPlan } from "@/lib/mahdi/months/plan";
import { CURRENT, momentOf, type Moment, type Season } from "@/lib/mahdi/months/season";
import type { Habit } from "@/lib/mahdi/types";
import { planKeyOf, writeDevicePlan } from "./useMonthsLink";

interface Months {
  season: Season;
  loaded: boolean;
  /** the account copy is saved (SQL 0139 ran) */
  ready: boolean;
  plan: MonthsPlan;
  save: (next: MonthsPlan | ((p: MonthsPlan) => MonthsPlan)) => void;
  moment: Moment;
  /** the app's day (by «بداية يومي»): the date habits are logged on */
  today: ISODate;
  /** the habit made from a plan key, if it still exists */
  habitOf: (key: string) => Habit | null;
  /** adds to today's value of a key's habit (a counter, «أعمال رجب الخاصة»); kept until the habit is made when it is not yet */
  addTo: (key: string, delta: number) => void;
}

const Ctx = createContext<Months | null>(null);
export const useMonths = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMonths outside MonthsProvider");
  return c;
};

export { planKeyOf };

/** The device copy of a plan (for the home strip, outside the provider). */
export function readDevicePlan(uid: string, season: string): MonthsPlan | null {
  try {
    return cleanPlan(JSON.parse(localStorage.getItem(planKeyOf(uid, season)) ?? "null"));
  } catch {
    return null;
  }
}

/** «now», re-read every 30 s and when the app comes back to the front. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, every);
    const vis = () => document.visibilityState === "visible" && tick();
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [every]);
  return now;
}

export default function MonthsProvider({ children }: { children: React.ReactNode }) {
  const { state, store, toast } = useMahdi();
  const profile = state.snap.profile;
  const uid = profile.userId;
  const season = CURRENT;
  const [plan, setPlan] = useState<MonthsPlan>(() => emptyPlan(season.id));
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const timer = useRef<number | null>(null);
  const now = useNow();

  useEffect(() => {
    let live = true;
    const local = readDevicePlan(uid, season.id);
    mahdiFetch<{ ready: boolean; plan: unknown }>(`/api/mahdi/months?season=${season.id}`)
      .then((r) => ({ ready: r.ready, server: cleanPlan(r.plan) }))
      .catch(() => ({ ready: false, server: null }))
      .then(({ ready, server }) => {
        if (!live) return;
        const best = server && (!local || server.savedAt >= local.savedAt) ? server : local;
        if (best) setPlan(best);
        // the device copy follows the account one (the habit rows read their link back to Rajab from it)
        if (best && best === server) writeDevicePlan(uid, server);
        setReady(ready);
        setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [uid, season.id]);

  const save = useCallback(
    (next: MonthsPlan | ((p: MonthsPlan) => MonthsPlan)) => {
      setPlan((cur) => {
        const v = typeof next === "function" ? next(cur) : next;
        const stamped = { ...v, savedAt: new Date().toISOString() };
        writeDevicePlan(uid, stamped);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          mahdiFetch<{ ready: boolean }>("/api/mahdi/months", { method: "PUT", json: { plan: stamped } })
            .then((r) => setReady(r.ready))
            .catch(() => {});
        }, 800);
        return stamped;
      });
    },
    [uid],
  );

  const moment = useMemo(() => momentOf(season, profile, now, plan.adjust), [season, profile, now, plan.adjust]);
  const habits = state.snap.habits;
  const habitOf = useCallback(
    (k: string) => {
      const id = plan.links[k];
      return (id && habits.find((h) => h.id === id)) || null;
    },
    [plan.links, habits],
  );

  const live = useCallback(
    (k: string) => {
      const h = habitOf(k);
      return h && h.versions.at(-1)?.state !== "archived" ? h : null;
    },
    [habitOf],
  );

  // the deltas waiting for a habit that is being made
  const pending = useRef<Record<string, number>>({});
  const addTo = useCallback(
    (k: string, delta: number) => {
      if (!delta) return;
      const h = live(k);
      if (!h) {
        pending.current[k] = (pending.current[k] ?? 0) + delta;
        return;
      }
      const cur = store.getState().logs[h.id]?.[state.today] ?? 0;
      store.setLog(h.id, state.today, Math.max(0, cur + delta));
    },
    [live, store, state.today],
  );

  // ── the sync with «عاداتي»: debounced, one at a time, never twice the same failed try ──
  const planRef = useRef(plan);
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);
  const busy = useRef(false);
  const failed = useRef(new Set<string>());
  const syncTimer = useRef<number | null>(null);
  const open = moment.phase !== "after";
  const online = state.online;
  const sync = useCallback(async () => {
    if (busy.current) return;
    const p = planRef.current;
    const dropped = droppedLinks(p);
    const missing = missingHabitKeys(p).filter((k) => !failed.current.has(`${k}:${p.links[k] ?? ""}`));
    if (!dropped.length && !missing.length) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    busy.current = true;
    try {
      // an unpicked deed: its habit is archived (the same new version as «أرشف»), the link dropped, with «تراجع»
      if (dropped.length) {
        const habits = store.getState().snap.habits;
        const alive = liveLinks(Object.fromEntries(dropped), habits);
        const archived: [string, string][] = [];
        for (const [k, id] of Object.entries(alive)) {
          try {
            await store.mutate(`/api/mahdi/habits/${id}`, "PATCH", { state: "archived" });
            archived.push([k, id]);
          } catch {
            /* the link is dropped all the same */
          }
        }
        const gone = new Set(dropped.map(([k]) => k));
        save((cur) => ({ ...cur, links: Object.fromEntries(Object.entries(cur.links).filter(([k]) => !gone.has(k) || cur.picks.includes(k))) }));
        if (archived.length) {
          const names = archived.map(([, id]) => habits.find((h) => h.id === id)?.name ?? "").filter(Boolean);
          toast(`طلعت من عاداتك: ${names.join("، ")}`, {
            label: t.habit.undo,
            run: async () => {
              for (const [, id] of archived) await store.mutate(`/api/mahdi/habits/${id}`, "PATCH", { state: "active" }).catch(() => {});
              save((cur) => ({
                ...cur,
                picks: [...cur.picks, ...archived.map(([k]) => k).filter((k) => !cur.picks.includes(k))],
                links: { ...cur.links, ...Object.fromEntries(archived) },
              }));
            },
          });
        }
      }
      // a picked deed with no habit: made now in «شهر رجب»
      if (missing.length) {
        const q = planRef.current;
        try {
          const r = await store.mutate<{ added: Record<string, string>; projectId: string | null }>("/api/mahdi/months/apply", "POST", {
            season: q.season,
            picks: q.picks,
            targets: q.targets,
            counters: q.counters,
            done: q.done,
            adjust: q.adjust,
            links: q.links,
            keys: missing,
            projectId: q.projectId ?? undefined,
          });
          const added = r.added ?? {};
          for (const k of missing) if (!added[k]) failed.current.add(`${k}:${q.links[k] ?? ""}`);
          if (Object.keys(added).length) {
            save((cur) => ({ ...cur, links: { ...cur.links, ...added }, projectId: cur.projectId ?? r.projectId ?? null }));
            const st = store.getState();
            const today = st.today;
            for (const [k, id] of Object.entries(added)) {
              // what was ticked before the habit was there goes into it
              let value = pending.current[k] ?? 0;
              delete pending.current[k];
              const h = HABITS[k];
              if (h && (q.done[generalKey(today)] ?? []).includes(h.itemId)) value = Math.max(value, h.measure === "check" ? 1 : targetOf(q, k));
              if (value > 0) store.setLog(id, today, value);
            }
            const names = Object.values(added).map((id) => st.snap.habits.find((h) => h.id === id)?.name ?? "").filter(Boolean);
            if (names.length) toast(`انضافت لعاداتك: ${names.join("، ")}`);
          }
        } catch {
          for (const k of missing) failed.current.add(`${k}:${q.links[k] ?? ""}`);
        }
      }
    } finally {
      busy.current = false;
    }
  }, [store, toast, save]);

  useEffect(() => {
    if (!loaded || !open || !online || !uid) return;
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => void sync(), 1200);
    return () => {
      if (syncTimer.current) window.clearTimeout(syncTimer.current);
    };
  }, [loaded, open, online, uid, plan.picks, plan.links, plan.done, habits, sync]);

  const value = useMemo<Months>(() => ({ season, loaded, ready, plan, save, moment, today: state.today, habitOf, addTo }), [season, loaded, ready, plan, save, moment, state.today, habitOf, addTo]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
