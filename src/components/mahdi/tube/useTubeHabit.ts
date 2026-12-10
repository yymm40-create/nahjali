"use client";

// «عادة المشاهدة»: the person ties «المهدي تيوب» to one of their habits (like the tasbih does); from then on every part
// they finish adds one to that habit's day (a done / not done habit becomes done), with the usual «تراجع». The tie is
// kept on this device, per account.

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { dayGoals, periodGoalsOn, type Instance } from "@/lib/mahdi/engine";
import { t } from "@/lib/mahdi/i18n";
import type { Habit } from "@/lib/mahdi/types";
import { useMahdi } from "../Provider";

const KEY = (user: string) => `mahdi:tube-habit:${user}`;
const EVENT = "mahdi:tube-habit";

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
const read = (user: string) => {
  try {
    return localStorage.getItem(KEY(user));
  } catch {
    return null;
  }
};

export function useTubeHabit() {
  const { state, store, timeline, allHabits, toast } = useMahdi();
  const { today } = state;
  const user = state.snap.profile.userId;
  const habitId = useSyncExternalStore(subscribe, () => read(user), () => null);

  // the habits a finished part can go to: those due today, and this week's / this month's (as the tasbih offers)
  const choices = useMemo(() => {
    const byId = new Map(allHabits.map((h) => [h.id, h]));
    const seen = new Set<string>();
    const out: { habit: Habit; inst: Instance }[] = [];
    for (const inst of [...dayGoals(timeline, today), ...periodGoalsOn(timeline, today)]) {
      const habit = byId.get(inst.itemId);
      if (!habit || seen.has(habit.id)) continue;
      seen.add(habit.id);
      out.push({ habit, inst });
    }
    return out;
  }, [allHabits, timeline, today]);
  const linked = choices.find((c) => c.habit.id === habitId) ?? null;

  const setHabit = useCallback(
    (id: string | null) => {
      try {
        if (id) localStorage.setItem(KEY(user), id);
        else localStorage.removeItem(KEY(user));
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [user],
  );

  /** A part was just finished: one more on the tied habit's day (nothing when no habit is tied, or it is not due today). */
  const count = useCallback(() => {
    if (!linked) return;
    const id = linked.habit.id;
    // the store's latest (two parts may end before the screen catches up)
    const cur = store.getState().logs[id]?.[today] ?? 0;
    const next = linked.inst.measure === "check" ? 1 : cur + 1;
    if (next === cur) return;
    const prev = store.setLog(id, today, next);
    toast(`انحسبت لعادة «${linked.habit.name}»`, { label: t.habit.undo, run: () => store.setLog(id, today, prev) }, `tube-${id}`);
  }, [linked, store, today, toast]);

  return { habits: choices.map((c) => c.habit), linked: linked?.habit ?? null, setHabit, count };
}
