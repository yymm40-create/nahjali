"use client";

// One day of «نظام اليوم», ready to draw and to change (the copy itself: src/lib/mahdi/client/day-plan-store.ts).

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { blocksOn, marksWith, type Block, type HabitState, type Plan } from "@/lib/mahdi/day-plan";
import { changeDay, dayState, NOTHING, openDay, subscribeDays } from "@/lib/mahdi/client/day-plan-store";
import { habitStatus } from "@/lib/mahdi/client/derive";
import { dayStartMinute, prayerMinutes, versionAt, type ISODate } from "@/lib/mahdi/engine";
import type { Habit } from "@/lib/mahdi/types";
import { useMahdi } from "../Provider";
import { usePriorityDone } from "../usePriorityDone";

export const newBlockId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

function useDayState(day: ISODate) {
  const { state } = useMahdi();
  const { userId } = state.snap.profile;
  const { today } = state;
  useEffect(() => void openDay(userId, day, today), [userId, day, today]);
  return useSyncExternalStore(subscribeDays, () => dayState(userId, day), () => NOTHING);
}

/** The weekdays a habit comes back on in the hours: its own days, or every day. A goal by the week or the month has none (this day only). */
export function habitDays(habit: Habit, day: ISODate): number[] {
  const v = versionAt({ ...habit, logs: {} }, day);
  if (!v || v.freq === "weekly" || v.freq === "monthly") return [];
  return v.freq === "days" && v.days.length ? [...v.days].sort((a, b) => a - b) : [0, 1, 2, 3, 4, 5, 6];
}

/** The habits a thing in the hours can be tied to on a day: the ones that are going on. */
export function useLiveHabits(day: ISODate): Habit[] {
  const { allHabits } = useMahdi();
  return useMemo(() => allHabits.filter((h) => habitStatus(h, day) === "active"), [allHabits, day]);
}

/** A habit's block today, if it has one (light: every row of habits asks). */
export function useHabitBlock(habitId: string): Block | null {
  const { state } = useMahdi();
  const { plan } = useDayState(state.today);
  return useMemo(() => blocksOn(plan.routine, plan.doc, state.today, 0).find((b) => b.habitId === habitId) ?? null, [plan, state.today, habitId]);
}

export function useDayPlan(day: ISODate) {
  const { state } = useMahdi();
  const { userId, timeZone, dayStart } = state.snap.profile;
  const { plan, loaded, fresh } = useDayState(day);
  const change = useCallback((fn: (p: Plan) => Plan) => changeDay(userId, day, fn), [userId, day]);
  const startMin = useMemo(() => dayStartMinute(timeZone, day, dayStart), [timeZone, day, dayStart]);
  const pray = useMemo(() => prayerMinutes(timeZone, day, dayStart), [timeZone, day, dayStart]);
  const blocks = useMemo(() => blocksOn(plan.routine, plan.doc, day, startMin), [plan, day, startMin]);
  return { plan, blocks, startMin, pray, loaded, fresh, change };
}
export type DayPlanApi = ReturnType<typeof useDayPlan>;

/** How each block of the day went, whichever side it was done from: the hours, the tasks and priorities, or the habits. */
export function useDayMarks({ plan, blocks }: Pick<DayPlanApi, "plan" | "blocks">, day: ISODate) {
  const { state, allHabits } = useMahdi();
  const { logs, today } = state;
  const { tasks } = state.snap;
  const { want } = usePriorityDone();
  return useMemo(() => {
    if (day > today) return plan.doc.marks;
    const habit = (id: string): HabitState => {
      const h = allHabits.find((x) => x.id === id);
      const w = h ? want(h, day) : null;
      if (w === null) return null;
      const v = logs[id]?.[day] ?? 0;
      return v <= 0 ? "none" : v >= w ? "full" : "some";
    };
    return marksWith(blocks, plan.doc, habit, (id) => tasks.some((x) => x.id === id && x.doneAt));
  }, [blocks, plan, day, today, allHabits, want, logs, tasks]);
}
