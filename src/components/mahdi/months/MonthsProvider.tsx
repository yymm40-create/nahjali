"use client";

// «الأشهر الثلاثة»: what its pages share — the season, «now» in it (re-checked every minute and when the app comes back,
// so «الآن» turns by itself at Maghrib and at Fajr), and the person's plan. The plan is kept on the device first (it works
// before SQL 0139 and offline) and saved to the account too; the newer copy wins.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import type { ISODate } from "@/lib/mahdi/engine";
import { cleanPlan, emptyPlan, type MonthsPlan } from "@/lib/mahdi/months/plan";
import { CURRENT, momentOf, type Moment, type Season } from "@/lib/mahdi/months/season";
import type { Habit } from "@/lib/mahdi/types";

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
}

const Ctx = createContext<Months | null>(null);
export const useMonths = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMonths outside MonthsProvider");
  return c;
};

export const planKeyOf = (uid: string, season: string) => `mahdi-months:${uid}:${season}`;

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
  const { state } = useMahdi();
  const profile = state.snap.profile;
  const uid = profile.userId;
  const season = CURRENT;
  const key = planKeyOf(uid, season.id);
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
        try {
          localStorage.setItem(key, JSON.stringify(stamped));
        } catch {
          /* private window */
        }
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          mahdiFetch<{ ready: boolean }>("/api/mahdi/months", { method: "PUT", json: { plan: stamped } })
            .then((r) => setReady(r.ready))
            .catch(() => {});
        }, 800);
        return stamped;
      });
    },
    [key],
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

  const value = useMemo<Months>(() => ({ season, loaded, ready, plan, save, moment, today: state.today, habitOf }), [season, loaded, ready, plan, save, moment, state.today, habitOf]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
