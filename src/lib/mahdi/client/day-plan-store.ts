// «نظام اليوم» while the app is open: one copy of each day for the whole app, so the clock, the home's line, the tasks, the
// priorities and the habits all see the same hours at once. A change is on the screen and on the device at once; the account gets
// it a moment later (the last write wins). What could not be sent stays marked and goes with the next change or the next visit.
import { EMPTY_DAY, EMPTY_ROUTINE, cleanDay, cleanRoutine, PLAN_MAX, type DayDoc, type Plan, type Routine } from "../day-plan";
import { diffDays, type ISODate } from "../engine";
import { forgetOldDays, readDay, readRoutine, writeDay, writeRoutine, type Kept } from "./day-plan";
import { mahdiFetch } from "./fetch";

const SEND_AFTER = 700;
const ASK_AGAIN = 4_000;

export interface DayState {
  plan: Plan;
  /** this device's copy is read */
  loaded: boolean;
  /** the account answered for this day since the app opened */
  fresh: boolean;
}
export const NOTHING: DayState = { plan: { doc: EMPTY_DAY, routine: EMPTY_ROUTINE }, loaded: false, fresh: false };

const docs = new Map<string, Kept<DayDoc>>();
const routines = new Map<string, Kept<Routine>>();
const answered = new Map<string, number>();
const asking = new Map<string, Promise<boolean>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const views = new Map<string, DayState>();
const listeners = new Set<() => void>();

const keyOf = (userId: string, day: ISODate) => `${userId}:${day}`;
const today0 = (key: string) => key.slice(key.length - 10);

/** Draws a person's days again after a change (each one keeps its object while nothing in it changed). */
function redraw(userId: string) {
  const routine = routines.get(userId)?.value ?? EMPTY_ROUTINE;
  for (const [key, doc] of docs) {
    if (!key.startsWith(`${userId}:`)) continue;
    const was = views.get(key);
    const fresh = answered.has(key);
    if (was && was.plan.doc === doc.value && was.plan.routine === routine && was.fresh === fresh) continue;
    views.set(key, { plan: { doc: doc.value, routine }, loaded: true, fresh });
  }
  listeners.forEach((l) => l());
}

export const subscribeDays = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const dayState = (userId: string, day: ISODate): DayState => views.get(keyOf(userId, day)) ?? NOTHING;

/** A day as this device knows it, opened or not (a day never seen here has only what repeats). */
export const knownDay = (userId: string, day: ISODate): Plan =>
  views.get(keyOf(userId, day))?.plan ?? { doc: readDay(userId, day)?.value ?? EMPTY_DAY, routine: (routines.get(userId) ?? readRoutine(userId))?.value ?? EMPTY_ROUTINE };

function setDoc(userId: string, day: ISODate, value: DayDoc, dirty: boolean) {
  docs.set(keyOf(userId, day), { value, dirty });
  writeDay(userId, day, value, dirty);
}
function setRoutine(userId: string, value: Routine, dirty: boolean) {
  routines.set(userId, { value, dirty });
  writeRoutine(userId, value, dirty);
}

/** Sends what the device has and the account does not. */
async function send(userId: string, day: ISODate) {
  const doc = docs.get(keyOf(userId, day));
  const routine = routines.get(userId);
  if (!doc?.dirty && !routine?.dirty) return;
  try {
    const json = { day, ...(doc?.dirty ? { doc: doc.value } : {}), ...(routine?.dirty ? { routine: routine.value } : {}) };
    // it finishes even when the app is closing; browsers allow that up to 64 KB
    const r = await mahdiFetch<{ ready: boolean }>("/api/mahdi/day-plan", { method: "PUT", keepalive: JSON.stringify(json).length < 30_000, json });
    if (!r.ready) return;
    // still the same as what was sent: it is on the account now
    if (doc?.dirty && docs.get(keyOf(userId, day)) === doc) setDoc(userId, day, doc.value, false);
    if (routine?.dirty && routines.get(userId) === routine) setRoutine(userId, routine.value, false);
  } catch {
    // kept on the device, marked
  }
}
function sendSoon(userId: string, day: ISODate) {
  const key = keyOf(userId, day);
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void send(userId, day);
    }, SEND_AFTER),
  );
}
// leaving the app: what is waiting goes now
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    for (const [key, timer] of timers) {
      clearTimeout(timer);
      timers.delete(key);
      void send(key.slice(0, key.length - 11), today0(key));
    }
  });

/** Opens a day: the device's copy at once, then the account's. Answers whether the account was heard (false: offline). */
export function openDay(userId: string, day: ISODate, today: ISODate): Promise<boolean> {
  const key = keyOf(userId, day);
  if (!docs.has(key)) {
    if (!routines.has(userId)) {
      routines.set(userId, readRoutine(userId) ?? { value: EMPTY_ROUTINE, dirty: false });
      forgetOldDays(userId, today);
    }
    docs.set(key, readDay(userId, day) ?? { value: EMPTY_DAY, dirty: false });
    redraw(userId);
  }
  const running = asking.get(key);
  if (running) return running;
  if (Date.now() - (answered.get(key) ?? 0) < ASK_AGAIN) return Promise.resolve(true);
  if (Math.abs(diffDays(day, today)) > PLAN_MAX.back) return Promise.resolve(false);
  const ask = (async () => {
    const doc = docs.get(key);
    const routine = routines.get(userId);
    try {
      const r = await mahdiFetch<{ ready: boolean; doc: DayDoc | null; routine: Routine | null }>(`/api/mahdi/day-plan?day=${day}`);
      if (!r.ready) return false;
      // the account's copy, unless this device has something newer of its own (typed offline, or while this was loading)
      if (!doc?.dirty && docs.get(key) === doc) setDoc(userId, day, r.doc ? cleanDay(r.doc) : EMPTY_DAY, false);
      if (!routine?.dirty && routines.get(userId) === routine) setRoutine(userId, r.routine ? cleanRoutine(r.routine) : EMPTY_ROUTINE, false);
      answered.set(key, Date.now());
      redraw(userId);
      void send(userId, day);
      return true;
    } catch {
      return false;
    } finally {
      asking.delete(key);
    }
  })();
  asking.set(key, ask);
  return ask;
}

/** Changes an open day. Returns the plan as it was, for «تراجع». */
export function changeDay(userId: string, day: ISODate, fn: (p: Plan) => Plan): Plan {
  const before = dayState(userId, day).plan;
  const next = fn(before);
  if (next.doc !== before.doc) setDoc(userId, day, next.doc, true);
  if (next.routine !== before.routine) setRoutine(userId, next.routine, true);
  redraw(userId);
  sendSoon(userId, day);
  return before;
}
