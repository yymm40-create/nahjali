"use client";

// One day of «نظام اليوم», ready to draw and to change. A change is on the screen and on the device at once; the account gets it a
// moment later (the last write wins). What could not be sent stays marked and goes with the next change or the next visit.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { blocksOn, EMPTY_DAY, EMPTY_ROUTINE, lengthOf, nearestFree, PLAN_MAX, type Block, type DayDoc, type Plan, type Routine } from "@/lib/mahdi/day-plan";
import { forgetOldDays, readDay, readRoutine, writeDay, writeRoutine } from "@/lib/mahdi/client/day-plan";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { addDays, dayStartMinute, prayerMinutes, type ISODate } from "@/lib/mahdi/engine";
import { useMahdi } from "../Provider";

const SEND_AFTER = 700;
export const newBlockId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

export function useDayPlan(day: ISODate) {
  const { state } = useMahdi();
  const { userId, timeZone, dayStart } = state.snap.profile;
  const today = state.today;
  const [plan, setPlan] = useState<Plan & { day: ISODate | null }>({ doc: EMPTY_DAY, routine: EMPTY_ROUTINE, day: null });
  const latest = useRef(plan);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: Plan & { day: ISODate | null }) => {
    latest.current = next;
    setPlan(next);
  }, []);

  /** Sends what the device has and the account does not. */
  const send = useCallback(
    async (d: ISODate) => {
      const doc = readDay(userId, d);
      const routine = readRoutine(userId);
      if (!doc?.dirty && !routine?.dirty) return;
      try {
        const json = { day: d, ...(doc?.dirty ? { doc: doc.value } : {}), ...(routine?.dirty ? { routine: routine.value } : {}) };
        // it finishes even when the app is closing; browsers allow that up to 64 KB
        const r = await mahdiFetch<{ ready: boolean }>("/api/mahdi/day-plan", { method: "PUT", keepalive: JSON.stringify(json).length < 30_000, json });
        if (!r.ready) return;
        // still the same as what was sent: it is on the account now
        const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
        const doc2 = readDay(userId, d);
        if (doc?.dirty && doc2 && same(doc.value, doc2.value)) writeDay(userId, d, doc2.value, false);
        const routine2 = readRoutine(userId);
        if (routine?.dirty && routine2 && same(routine.value, routine2.value)) writeRoutine(userId, routine2.value, false);
      } catch {
        // kept on the device, marked
      }
    },
    [userId],
  );

  useEffect(() => {
    let live = true;
    const load = async () => {
      const doc = readDay(userId, day);
      const routine = readRoutine(userId);
      show({ day, doc: doc?.value ?? EMPTY_DAY, routine: routine?.value ?? EMPTY_ROUTINE });
      forgetOldDays(userId, today);
      const before = latest.current;
      try {
        const r = await mahdiFetch<{ ready: boolean; doc: DayDoc | null; routine: Routine | null }>(`/api/mahdi/day-plan?day=${day}`);
        if (!live || !r.ready) return;
        // the account's copy, unless this device has something newer of its own (typed offline, or while this was loading)
        const d2 = readDay(userId, day);
        const r2 = readRoutine(userId);
        const next = { day, doc: d2?.dirty ? d2.value : (r.doc ?? EMPTY_DAY), routine: r2?.dirty ? r2.value : (r.routine ?? EMPTY_ROUTINE) };
        if (!d2?.dirty) writeDay(userId, day, next.doc, false);
        if (!r2?.dirty) writeRoutine(userId, next.routine, false);
        if (latest.current === before || !d2?.dirty) show(next);
        if (d2?.dirty || r2?.dirty) void send(day);
      } catch {
        // offline: the device's copy is on the screen
      }
    };
    const id = setTimeout(load, 0);
    return () => {
      live = false;
      clearTimeout(id);
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void send(day);
      }
    };
  }, [userId, day, today, show, send]);

  // leaving the app: what is waiting goes now
  useEffect(() => {
    const go = () => {
      if (document.visibilityState === "hidden" && timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void send(day);
      }
    };
    document.addEventListener("visibilitychange", go);
    return () => document.removeEventListener("visibilitychange", go);
  }, [day, send]);

  const change = useCallback(
    (fn: (p: Plan) => Plan): Plan => {
      const before = latest.current;
      const next = fn(before);
      if (next.doc !== before.doc) writeDay(userId, day, next.doc, true);
      if (next.routine !== before.routine) writeRoutine(userId, next.routine, true);
      show({ doc: next.doc, routine: next.routine, day });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void send(day);
      }, SEND_AFTER);
      return before;
    },
    [userId, day, show, send],
  );

  /**
   * What did not happen, copied to the next day (at its time, or the nearest free one there). That day is read from the account
   * first, so nothing planned in it is lost. Returns where it went, or null when there is no room or no answer.
   */
  const carry = useCallback(
    async (b: Block): Promise<{ from: number; to: number } | null> => {
      const next = addDays(day, 1);
      const kept = readDay(userId, next);
      let doc = kept?.value ?? null;
      if (!kept?.dirty) {
        try {
          const r = await mahdiFetch<{ ready: boolean; doc: DayDoc | null }>(`/api/mahdi/day-plan?day=${next}`);
          if (r.ready) doc = r.doc;
        } catch {
          return null;
        }
      }
      doc = doc ?? EMPTY_DAY;
      const start = dayStartMinute(timeZone, next, dayStart);
      const there = blocksOn(latest.current.routine, doc, next, start);
      const spot = doc.blocks.length < PLAN_MAX.blocks ? nearestFree(there, b.from, lengthOf(b), start) : null;
      if (!spot) return null;
      writeDay(userId, next, { ...doc, blocks: [...doc.blocks, { ...b, ...spot, id: newBlockId(), days: [] }] }, true);
      void send(next);
      change((p) => ({ ...p, doc: { ...p.doc, moved: [...p.doc.moved, b.id] } }));
      return spot;
    },
    [day, userId, timeZone, dayStart, send, change],
  );

  const startMin = useMemo(() => dayStartMinute(timeZone, day, dayStart), [timeZone, day, dayStart]);
  const pray = useMemo(() => prayerMinutes(timeZone, day, dayStart), [timeZone, day, dayStart]);
  const blocks = useMemo(() => blocksOn(plan.routine, plan.doc, day, startMin), [plan, day, startMin]);
  return { plan, blocks, startMin, pray, loaded: plan.day === day, change, carry };
}
export type DayPlanApi = ReturnType<typeof useDayPlan>;
