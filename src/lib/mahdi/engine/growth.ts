// «نرجستي وبيتي»: what the person's days build. Only the habits the person CHOSE count: each day with one of them reached grows a
// weekly narcissus (7 steps) and a 30-day house with its garden. Only the choice is stored (../growth-pick.ts): both are worked out again
// from the logs and «أيام العذر» every time, so a day made up later («قضاء»), undone or excused is always counted right. Pure functions.
//
// The owner's rules (28 December 2026):
// - a day done on a healthy plant: one step;
// - the first missed day: thirsty, nothing lost; every further missed day in a row: one step back, never below the bulb;
// - the first day done after a miss only brings the water (the light) back; growing goes on with the next one;
// - the house never goes back: it stops and dims;
// - nothing is built before the first choice; a new choice counts from its own day, and what was built before it stays;
// - an excused day, or a day with none of them due, changes nothing; today is never «missed»: it is still open.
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

/** The habits chosen to build with, from a day on. */
export interface GrowthPick {
  from: ISODate;
  ids: readonly string[];
}

/** The first day that counts: the day of the first choice, renewed every GROWTH_YEAR days. */
export const growthStart = (from: ISODate, today: ISODate): ISODate => addDays(from, Math.floor(Math.max(0, diffDays(today, from)) / GROWTH_YEAR) * GROWTH_YEAR);

/** What a day was for the chosen habits: done when the day's goal of one was reached, or anything was logged that day for a goal of the week or the month. */
export function growthDay(tl: Timeline, items: readonly Item[], d: ISODate, ids: readonly string[]): GrowthDay {
  const goals = dayGoals(tl, d).filter((i) => ids.includes(i.itemId));
  if (goals.some((i) => i.progress >= 1)) return "done";
  const own = new Set(goals.map((i) => i.itemId));
  if (items.some((i) => ids.includes(i.id) && !own.has(i.id) && (i.logs[d] ?? 0) > 0)) return "done";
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

/** The plant and the house as they stand today, from the first choice on (`picks` oldest first; each day by the choice of that day). */
export function growthOf(tl: Timeline, items: readonly Item[], picks: readonly GrowthPick[]): { plant: Growth; house: Growth; today: GrowthDay } {
  const today = tl.ctx.asOf;
  const days: [ISODate, GrowthDay][] = [];
  if (picks.length) {
    let k = 0;
    for (const d of eachDay(maxDate(growthStart(picks[0].from, today), tl.from), today)) {
      while (k + 1 < picks.length && picks[k + 1].from <= d) k++;
      // the day of a change: what the choice before it already built that day stays
      const kept = k > 0 && picks[k].from === d && growthDay(tl, items, d, picks[k - 1].ids) === "done";
      days.push([d, kept ? "done" : growthDay(tl, items, d, picks[k].ids)]);
    }
  }
  return {
    plant: grow(days, today, PLANT_STEPS, true),
    house: grow(days, today, HOUSE_STEPS, false),
    today: days.at(-1)?.[1] ?? "rest",
  };
}
