"use client";

// Ticking a deed of «الأشهر الثلاثة» the one right way: a linked habit through store.setLog (with «تراجع»), a dated item
// in its night/day, a once-in-the-month item once, any other general item as «read today».

import { useCallback } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { t } from "@/lib/mahdi/i18n";
import { versionAt } from "@/lib/mahdi/engine";
import { doneKey, generalKey, HABITS, ONCE, toggleDone } from "@/lib/mahdi/months/plan";
import type { DayTime } from "@/lib/mahdi/months/season";
import { useMonths } from "./MonthsProvider";

export function useDeeds() {
  const { store, state, toast } = useMahdi();
  const m = useMonths();
  const { plan, save, today, habitOf } = m;

  /** the linked habit's target and today's value (null when the key has no live habit) */
  const habitState = useCallback(
    (key: string) => {
      const h = habitOf(key);
      if (!h) return null;
      const v = versionAt({ id: h.id, projectId: h.projectId, versions: h.versions, logs: {} }, today);
      const target = v?.measure === "check" ? 1 : (v?.target ?? 1);
      const value = state.logs[h.id]?.[today] ?? 0;
      return { habit: h, target, value, measure: v?.measure ?? "check", done: value >= target };
    },
    [habitOf, today, state.logs],
  );

  /** sets / adds to a habit's day with the undo toast */
  const logHabit = useCallback(
    (key: string, next: number) => {
      const s = habitState(key);
      if (!s) return;
      const prev = store.setLog(s.habit.id, today, Math.max(0, next));
      toast(t.habit.logged(s.habit.name), { label: t.habit.undo, run: () => store.setLog(s.habit.id, today, prev) }, s.habit.id);
    },
    [habitState, store, today, toast],
  );

  const isDone = useCallback((dk: string, id: string) => (plan.done[dk] ?? []).includes(id), [plan.done]);
  const toggle = useCallback((dk: string, id: string, on?: boolean) => save((p) => toggleDone(p, dk, id, on)), [save]);

  /** a picked habit key: done today? (linked habit, else «read today») */
  const pickDone = useCallback(
    (key: string) => {
      const s = habitState(key);
      if (s) return s.done;
      return isDone(generalKey(today), HABITS[key]?.itemId ?? key);
    },
    [habitState, isDone, today],
  );

  const togglePick = useCallback(
    (key: string) => {
      const s = habitState(key);
      if (s) {
        if (s.measure === "check") logHabit(key, s.done ? 0 : 1);
        else logHabit(key, s.done ? 0 : s.target);
        return;
      }
      toggle(generalKey(today), HABITS[key]?.itemId ?? key);
    },
    [habitState, logHabit, toggle, today],
  );

  const datedKey = (time: DayTime, day: number) => doneKey(time, day);
  const isOnce = (id: string) => (ONCE as readonly string[]).includes(id);

  return { ...m, habitState, logHabit, isDone, toggle, pickDone, togglePick, datedKey, isOnce };
}
