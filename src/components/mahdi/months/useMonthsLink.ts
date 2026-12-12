"use client";

// «الرابط» from «عاداتي» back to Rajab: a habit made from the season knows its deed through the plan's links. The plan
// is read from the DEVICE copy (no network call per row); the provider of «الأشهر الثلاثة» keeps that copy current and
// announces every save, so the rows follow at once.

import { useSyncExternalStore } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { cleanPlan, monthsLinkOf, type MonthsPlan } from "@/lib/mahdi/months/plan";
import { CURRENT } from "@/lib/mahdi/months/season";

export const PLAN_EVENT = "mahdi-months-plan";
export const planKeyOf = (uid: string, season: string) => `mahdi-months:${uid}:${season}`;

let cache: { key: string; raw: string | null; plan: MonthsPlan | null } | null = null;

function read(key: string): MonthsPlan | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    /* private window */
  }
  if (cache && cache.key === key && cache.raw === raw) return cache.plan;
  let plan: MonthsPlan | null = null;
  try {
    plan = cleanPlan(JSON.parse(raw ?? "null"));
  } catch {
    plan = null;
  }
  cache = { key, raw, plan };
  return plan;
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(PLAN_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PLAN_EVENT, cb);
  };
}

/** Writes the device copy and tells the open screens. */
export function writeDevicePlan(uid: string, plan: MonthsPlan) {
  try {
    localStorage.setItem(planKeyOf(uid, plan.season), JSON.stringify(plan));
  } catch {
    /* private window */
  }
  queueMicrotask(() => window.dispatchEvent(new Event(PLAN_EVENT)));
}

/** The device copy of the current season's plan (null before it is made, and on the server). */
export function useDevicePlan(): MonthsPlan | null {
  const { state } = useMahdi();
  const key = planKeyOf(state.snap.profile.userId, CURRENT.id);
  return useSyncExternalStore(subscribe, () => read(key), () => null);
}

/** Where a habit opens in Rajab, if it was made from the season. */
export function useMonthsLink(habitId: string) {
  return monthsLinkOf(habitId, useDevicePlan());
}
