"use client";

// «نظام اليوم» and the lists of the home, tied both ways (the owner, 30 December 2026: «اللي يحطه في المهام ينحط في الساعات، واللي يحطه في
// الساعات ينحط في المهام»). A block holds a link to its task or priority on that day. A change made in the hours reaches the lists
// through `useKeepLinks`; one made in the lists reaches the hours at once through `useTaskHours`.

import { useEffect, useMemo } from "react";
import {
  adopt, blocksOn, dropBlock, fromHHMM, lengthOf, linkOps, linkTo, nearestFree, PLAN_MAX, putBlock, spotFor, toHHMM, type Block, type ListKind, type TaskLink,
} from "@/lib/mahdi/day-plan";
import { changeDay, dayState, openDay } from "@/lib/mahdi/client/day-plan-store";
import { ApiError, mahdiFetch } from "@/lib/mahdi/client/fetch";
import { addDays, dayStartMinute, type ISODate } from "@/lib/mahdi/engine";
import { t } from "@/lib/mahdi/i18n";
import type { DayTask } from "@/lib/mahdi/types";
import { useMahdi } from "../Provider";
import { newBlockId, useDayPlan, useLiveHabits, type DayPlanApi } from "./useDayPlan";
import { useNowMinute } from "./useNowMinute";

type Span = { from: number; to: number };
type Lists = { tasks?: DayTask[]; upcoming?: DayTask[] };

/** How long a task takes in the hours until the person says otherwise. */
export const TASK_MINUTES = 30;
const URL = "/api/mahdi/tasks";
const kindOf = (x: Pick<DayTask, "priority">): ListKind => (x.priority ? "priority" : "task");
/** A task with a time shares it with its block; the bell of a priority is only a bell. */
const sharedStart = (x: DayTask) => (x.at && !x.priority ? fromHHMM(x.at) : null);

function useTaskCalls() {
  const { store, toast } = useMahdi();
  return useMemo(() => {
    const call = async (method: "POST" | "PATCH" | "DELETE", json: Record<string, unknown>) => {
      const r = await mahdiFetch<Lists>(URL, { method, json });
      if (r.tasks) store.setSnapPart({ tasks: r.tasks });
      return r;
    };
    const show = (id: string, doneAt: string | null) => store.setSnapPart({ tasks: store.getState().snap.tasks.map((x) => (x.id === id ? { ...x, doneAt } : x)) });
    /** Ticks a task from the hours: on the screen at once. */
    const tick = async (id: string, done: boolean) => {
      const was = store.getState().snap.tasks.find((x) => x.id === id)?.doneAt ?? null;
      show(id, done ? new Date().toISOString() : null);
      try {
        await call("PATCH", { id, done });
      } catch (e) {
        // the task was removed from the lists meanwhile: the block stands on its own
        if (e instanceof ApiError && e.status === 404) return;
        show(id, was);
        toast(e instanceof Error ? e.message : t.common.syncFailed);
      }
    };
    return { call, tick };
  }, [store, toast]);
}

// ───────────────────────── the hours → the lists ─────────────────────────

const waiting = new Map<string, ReturnType<typeof setTimeout>>();
let line: Promise<void> = Promise.resolve();

/** Keeps the lists like the hours of a day, a moment after each change (one at a time, for the whole app). */
export function useKeepLinks(day: ISODate, { plan, fresh, startMin }: DayPlanApi) {
  const { state, store } = useMahdi();
  const { today } = state;
  const { tasksReady, profile } = state.snap;
  const { userId } = profile;
  const { call } = useTaskCalls();
  const habits = useLiveHabits(day);
  useEffect(() => {
    if (!fresh || !tasksReady) return;
    // what was put in the hours before the tie: tied once, then kept like the rest
    if (adopt(plan, day, today, habits) !== plan) {
      changeDay(userId, day, (p) => adopt(p, day, today, habits));
      return;
    }
    if (!linkOps(plan, day, today, startMin).length) return;
    const key = `${userId}:${day}`;
    const mine = (id: string | null) => (id && store.getState().snap.habits.some((h) => h.id === id) ? id : null);

    const keep = async () => {
      const change = (blockId: string, link: TaskLink | null, only?: string) =>
        changeDay(userId, day, (p) => (only && p.doc.links[blockId]?.id !== only ? p : linkTo(p, blockId, link)));
      let there: DayTask[] | null = null;
      for (const op of linkOps(dayState(userId, day).plan, day, today, startMin)) {
        try {
          if (op.do === "drop") {
            await call("DELETE", { id: op.link.id });
            change(op.blockId, null, op.link.id);
          } else if (op.do === "edit") {
            const { block, link, title, at } = op;
            await call("PATCH", { id: link.id, ...(title !== undefined ? { title } : {}), ...(at !== undefined ? { at: toHHMM(at) } : {}) }).catch((e) => {
              if (!(e instanceof ApiError && e.status === 404)) throw e;
            });
            change(block.id, { ...link, title: block.title, from: link.from === null ? null : block.from }, link.id);
          } else {
            const { block, kind } = op;
            // read again first: the same one may be there already (written there by hand, or by another of the person's devices)
            let list: DayTask[] = there ?? (await mahdiFetch<Lists>(day === today ? URL : `${URL}?upcoming=1`).then((r) => (day === today ? r.tasks : r.upcoming?.filter((x) => x.date === day)) ?? []));
            const tied = new Set(Object.values(dayState(userId, day).plan.doc.links).map((l) => l.id));
            const same = (x: DayTask) => x.title === block.title && kindOf(x) === kind && !tied.has(x.id);
            let task = list.find(same);
            if (!task) {
              const known = new Set(list.map((x) => x.id));
              const r = await call("POST", { title: block.title, habitId: mine(block.habitId), ...(kind === "priority" ? { priority: true } : day > today ? { date: day } : {}) });
              list = (day === today ? r.tasks : r.upcoming?.filter((x) => x.date === day)) ?? list;
              task = list.find((x) => same(x) && !known.has(x.id));
            }
            there = list;
            if (task) change(block.id, { id: task.id, kind, title: block.title, from: sharedStart(task) });
          }
        } catch (e) {
          // no internet: the next change or the next visit does it
          if (e instanceof ApiError && e.status === 0) return;
        }
      }
    };
    clearTimeout(waiting.get(key));
    waiting.set(
      key,
      setTimeout(() => {
        waiting.delete(key);
        line = line.then(keep).catch(() => {});
      }, 900),
    );
  }, [plan, fresh, tasksReady, day, today, startMin, userId, store, call, habits]);
}

// ───────────────────────── the lists → the hours ─────────────────────────

export function useTaskHours() {
  const { state } = useMahdi();
  const { today } = state;
  const { userId, timeZone, dayStart } = state.snap.profile;
  const api = useDayPlan(today);
  const { plan, blocks, startMin, loaded, change } = api;
  const now = useNowMinute(timeZone);

  const nameOf = (title: string) => title.slice(0, PLAN_MAX.title).trim();
  /** The block of today that is this very thing already, with no task of its own. */
  const twinIn = (list: Block[], links: Record<string, TaskLink>, x: { title: string; habitId: string | null }) =>
    list.find((b) => !links[b.id] && (x.habitId ? b.habitId === x.habitId : b.title === nameOf(x.title)));
  const soon = (Math.ceil((now + 1) / 5) * 5) % 1440;
  const linked = (id: string) => blocks.find((b) => plan.doc.links[b.id]?.id === id) ?? null;

  /** A day's plan as it is now (null: the account did not answer). */
  const read = async (day: ISODate) => {
    if (!(await openDay(userId, day, today)) && day !== today) return null;
    const start = dayStartMinute(timeZone, day, dayStart);
    const p = dayState(userId, day).plan;
    return { plan: p, start, there: blocksOn(p.routine, p.doc, day, start) };
  };
  const find = (r: { plan: typeof plan; there: Block[] }, id: string) => r.there.find((b) => r.plan.doc.links[b.id]?.id === id) ?? null;

  return {
    ...api,
    ready: loaded,
    now,
    /** The block of one of today's tasks. */
    blockOf: linked,
    /** The same, or a block that is this very thing with no task of its own yet (placing the task ties the two). */
    seatOf: (x: DayTask) => linked(x.id) ?? twinIn(blocks, plan.doc.links, x) ?? null,
    /** Where a new thing of today would go: where it already is, at its time (or the nearest free one), or the next free half hour. */
    suggest(x: { title: string; habitId: string | null; at: string | null }): Span | null {
      const twin = twinIn(blocks, plan.doc.links, x);
      if (twin) return { from: twin.from, to: twin.to };
      return spotFor(blocks, x.at ? fromHHMM(x.at) : null, TASK_MINUTES, soon, startMin);
    },
    /** Puts a task in the hours of its day (`span`: the time the person chose), or moves it there. Null: no room, or no answer. */
    async place(task: DayTask, span?: Span): Promise<Block | null> {
      const r = await read(task.date);
      if (!r) return null;
      const own = find(r, task.id);
      const was = own ?? twinIn(r.there, r.plan.doc.links, task) ?? null;
      const at = task.at ? fromHHMM(task.at) : null;
      const spot =
        span ?? (was ? { from: was.from, to: was.to } : spotFor(r.there, at, TASK_MINUTES, task.date === today ? soon : null, r.start));
      if (!spot || (!was && r.plan.doc.blocks.length >= PLAN_MAX.blocks)) return null;
      const kind = kindOf(task);
      const b: Block = { ...(was ?? { id: newBlockId(), title: nameOf(task.title), level: 2, cue: "", habitId: task.habitId }), ...(kind === "priority" && !own ? { level: 1 as const } : {}), from: spot.from, to: spot.to, days: [], list: kind };
      let id = b.id;
      changeDay(userId, task.date, (p) => {
        const next = putBlock(p, b, task.date, () => (id = newBlockId()));
        // the time the person chose becomes the task's time; one found for it leaves the task's own time (and its bell) alone
        return own ? next : linkTo(next, id, { id: task.id, kind, title: b.title, from: sharedStart(task) === null ? null : span ? sharedStart(task) : b.from });
      });
      return { ...b, id };
    },
    /** Out of the hours, still in its list. */
    unplace(task: DayTask) {
      const b = linked(task.id) ?? twinIn(blocks, plan.doc.links, task);
      if (b) change((p) => dropBlock(linkTo(p, b.id, null), b.id, today, "day"));
    },
    /** Ticked (or unticked) in its list. */
    ticked(task: DayTask, done: boolean) {
      const b = linked(task.id);
      if (!b) return;
      change((p) => {
        const { [b.id]: _was, ...marks } = p.doc.marks;
        void _was;
        return { ...p, doc: { ...p.doc, marks: done ? { ...marks, [b.id]: 1 } : marks } };
      });
    },
    /** Removed from its list: out of the hours too, unless it was done (what was done stays counted). Returns the way to keep it. */
    async removed(task: DayTask): Promise<(() => void) | null> {
      const r = await read(task.date);
      const b = r && find(r, task.id);
      if (!r || !b) return null;
      const alone = (p: typeof plan) => putBlock(linkTo(p, b.id, null), { ...b, days: [], list: null }, task.date, newBlockId);
      if (task.doneAt || r.plan.doc.marks[b.id] === 1) {
        changeDay(userId, task.date, alone);
        return null;
      }
      const before = changeDay(userId, task.date, (p) => dropBlock(linkTo(p, b.id, null), b.id, task.date, "day"));
      return () => void changeDay(userId, task.date, () => alone(before));
    },
    /** Renamed, given another time, or moved to another day in its list. */
    async edited(task: DayTask, body: Record<string, unknown>) {
      const r = await read(task.date);
      const b = r && find(r, task.id);
      if (!r || !b) return;
      const link = { ...r.plan.doc.links[b.id] };
      const next: Block = { ...b, days: [] };
      if (typeof body.title === "string") link.title = next.title = nameOf(body.title);
      if ("at" in body && link.kind === "task") {
        const at = typeof body.at === "string" ? fromHHMM(body.at) : null;
        const spot = at === null ? null : spotFor(r.there.filter((x) => x.id !== b.id), at, lengthOf(b), task.date === today ? soon : null, r.start);
        if (spot) Object.assign(next, spot);
        link.from = at === null ? null : next.from;
      }
      if (typeof body.date === "string" && body.date !== task.date) {
        const day = body.date;
        const to = await read(day);
        const spot = to && nearestFree(to.there, next.from, lengthOf(next), to.start);
        if (spot) {
          const id = newBlockId();
          changeDay(userId, day, (p) => linkTo(putBlock(p, { ...next, ...spot, id }, day, newBlockId), id, { ...link, from: link.from === null ? null : spot.from }));
        }
        changeDay(userId, task.date, (p) => dropBlock(linkTo(p, b.id, null), b.id, task.date, "day"));
        return;
      }
      // only what changed: a bell set on a priority leaves the hours alone
      if (next.title === b.title && next.from === b.from && next.to === b.to) return void changeDay(userId, task.date, (p) => linkTo(p, b.id, link));
      let id = b.id;
      changeDay(userId, task.date, (p) => linkTo(putBlock(p, next, task.date, () => (id = newBlockId())), id, link));
    },
  };
}
export type TaskHours = ReturnType<typeof useTaskHours>;

// ───────────────────────── what did not happen, to the next day ─────────────────────────

/**
 * Copies a block to the next day (at its time, or the nearest free one there), and its task with it. That day is read from the
 * account first, so nothing planned in it is lost. Returns where it went, or null when there is no room or no answer.
 */
export function useCarry(day: ISODate) {
  const { state } = useMahdi();
  const { today } = state;
  const { userId, timeZone, dayStart } = state.snap.profile;
  const { call, tick } = useTaskCalls();
  const carry = async (b: Block): Promise<Span | null> => {
    const next = addDays(day, 1);
    if (!(await openDay(userId, next, today))) return null;
    const { plan } = dayState(userId, next);
    const start = dayStartMinute(timeZone, next, dayStart);
    const spot = plan.doc.blocks.length < PLAN_MAX.blocks ? nearestFree(blocksOn(plan.routine, plan.doc, next, start), b.from, lengthOf(b), start) : null;
    if (!spot) return null;
    // a task goes to that day itself; a priority stays in its day's account, and the copy brings a new one on its day
    const link = dayState(userId, day).plan.doc.links[b.id];
    const task = link?.kind === "task" && next >= today ? link : null;
    if (task) {
      try {
        await call("PATCH", { id: task.id, date: next, ...(task.from !== null ? { at: toHHMM(spot.from) } : {}) });
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) return null;
      }
    }
    const id = newBlockId();
    changeDay(userId, next, (p) => {
      const put = putBlock(p, { ...b, ...spot, id, days: [] }, next, newBlockId);
      return task ? linkTo(put, id, { ...task, from: task.from === null ? null : spot.from }) : put;
    });
    changeDay(userId, day, (p) => {
      const q = task ? linkTo(p, b.id, null) : p;
      return { ...q, doc: { ...q.doc, moved: [...q.doc.moved, b.id] } };
    });
    return spot;
  };
  return { carry, tick };
}
