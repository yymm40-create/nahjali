// «نرجستي وبيتي»: what the person's days build. Each day with at least ONE goal reached grows a weekly narcissus (7 steps) and a
// 30-day house with its garden. Nothing is stored: both are worked out again from the logs and «أيام العذر» every time, so a day made
// up later («قضاء»), undone or excused is always counted right. Pure functions.
//
// The owner's rules (28 December 2026):
// - a day done on a healthy plant: one step;
// - the first missed day: thirsty, nothing lost; every further missed day in a row: one step back, never below the bulb;
// - the first day done after a miss only brings the water (the light) back; growing goes on with the next one;
// - the house never goes back: it stops and dims;
// - an excused day, or a day with nothing due, changes nothing; today is never «missed»: it is still open.
import { addDays, diffDays, eachDay, maxDate, type ISODate } from "./dates";
import type { Timeline } from "./schedule";
import { dayGoals } from "./score";
import type { Item } from "./types";

export const PLANT_STEPS = 7;
export const HOUSE_STEPS = 30;
/** Both start afresh after this many days, well inside the days of logs kept on the device (HISTORY_DAYS), so the start never slides. */
export const GROWTH_YEAR = 365;

export type GrowthDay = "done" | "missed" | "rest";

export interface Growth {
  /** steps done: 0 … PLANT_STEPS or HOUSE_STEPS */
  done: number;
  /** waiting for one day done to get its water (its light) back */
  dry: boolean;
  /** missed days in a row, up to yesterday */
  missed: number;
  full: boolean;
  /** how many were completed so far, this one included once it is full */
  finished: number;
  /** what today did: a step, the water back, or nothing yet */
  today: "grew" | "back" | "none";
}

/** The first day that counts: the feature's first day, renewed every GROWTH_YEAR days. */
export const growthStart = (from: ISODate, today: ISODate): ISODate => addDays(from, Math.floor(Math.max(0, diffDays(today, from)) / GROWTH_YEAR) * GROWTH_YEAR);

/** What a day was: done when one goal of the day was reached, or anything was logged that day for a goal of the week or the month. */
export function growthDay(tl: Timeline, items: readonly Item[], d: ISODate): GrowthDay {
  const goals = dayGoals(tl, d);
  if (goals.some((i) => i.progress >= 1)) return "done";
  const own = new Set(goals.map((i) => i.itemId));
  if (items.some((i) => !own.has(i.id) && (i.logs[d] ?? 0) > 0)) return "done";
  if (!goals.length || tl.ctx.excused?.has(d)) return "rest";
  return "missed";
}

function grow(days: Iterable<[ISODate, GrowthDay]>, today: ISODate, steps: number, goesBack: boolean): Growth {
  let g: Growth = { done: 0, dry: false, missed: 0, full: false, finished: 0, today: "none" };
  for (const [d, kind] of days) {
    // a finished one stays for the rest of its day; the next day starts a new one
    if (g.full) g = { done: 0, dry: false, missed: 0, full: false, finished: g.finished, today: "none" };
    if (kind === "done") {
      if (g.dry) g = { ...g, dry: false, missed: 0, today: d === today ? "back" : "none" };
      else {
        const done = g.done + 1;
        const full = done === steps;
        g = { done, dry: false, missed: 0, full, finished: g.finished + (full ? 1 : 0), today: d === today ? "grew" : "none" };
      }
    } else if (kind === "missed" && d !== today) {
      g = { ...g, done: goesBack && g.dry ? Math.max(0, g.done - 1) : g.done, dry: true, missed: g.missed + 1 };
    }
  }
  return g;
}

/** The plant and the house as they stand today, from the days since `from` (never before the logs on the device). */
export function growthOf(tl: Timeline, items: readonly Item[], from: ISODate): { plant: Growth; house: Growth; today: GrowthDay } {
  const today = tl.ctx.asOf;
  const days: [ISODate, GrowthDay][] = [];
  for (const d of eachDay(maxDate(growthStart(from, today), tl.from), today)) days.push([d, growthDay(tl, items, d)]);
  return {
    plant: grow(days, today, PLANT_STEPS, true),
    house: grow(days, today, HOUSE_STEPS, false),
    today: days.at(-1)?.[1] ?? "rest",
  };
}
