// «نظام اليوم» on the device: the last copy of each day and of what repeats, per person. It opens the screen at once, keeps working
// with no internet, and holds the plan by itself until migration 0147 runs. `dirty` = not on the account yet.
import { cleanDay, cleanRoutine, type DayDoc, type Routine } from "../day-plan";
import { addDays, type ISODate } from "../engine";

const dayKey = (userId: string, day: ISODate) => `mahdi:day-plan:${userId}:${day}`;
const routineKey = (userId: string) => `mahdi:day-routine:${userId}`;

export interface Kept<T> {
  value: T;
  dirty: boolean;
}

function read<T>(key: string, clean: (v: unknown) => T): Kept<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const o = JSON.parse(raw) as { value?: unknown; dirty?: unknown };
    return { value: clean(o.value), dirty: o.dirty === true };
  } catch {
    return null;
  }
}
function write(key: string, value: unknown, dirty: boolean) {
  try {
    localStorage.setItem(key, JSON.stringify({ value, dirty }));
  } catch {}
}

export const readDay = (userId: string, day: ISODate) => read(dayKey(userId, day), cleanDay);
export const readRoutine = (userId: string) => read(routineKey(userId), cleanRoutine);
export const writeDay = (userId: string, day: ISODate, doc: DayDoc, dirty: boolean) => write(dayKey(userId, day), doc, dirty);
export const writeRoutine = (userId: string, routine: Routine, dirty: boolean) => write(routineKey(userId), routine, dirty);

/** Old days that are safe on the account leave the device (a copy not sent yet is kept). */
export function forgetOldDays(userId: string, today: ISODate) {
  try {
    const start = `mahdi:day-plan:${userId}:`;
    const oldest = addDays(today, -31);
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(start) && k.slice(start.length) < oldest && !readDay(userId, k.slice(start.length))?.dirty) localStorage.removeItem(k);
    }
  } catch {}
}
