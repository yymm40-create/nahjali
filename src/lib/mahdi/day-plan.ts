// «نظام اليوم» (the owner, 30 December 2026): the day as a 24-hour clock. A tap on an hour opens its 60 minutes; a stretch of
// minutes or of hours is given something to do, and each hour can be given one of three colours of importance. Nothing has to
// be filled. Pure: the plan's shape, what lands on a day, the clock's arithmetic, the tips and the cleaning of what is sent.
//
// Times are minutes of the clock (0–1439). The clock is a circle, so a stretch may pass midnight (sleep from 22:00 to 4:45 is one
// block). The person's day starts at their «بداية يومي» (Fajr by default): 01:00 belongs to the night after, as everywhere else.

import { addDays, appDayMinute, normalizeTitle, weekday, type ISODate } from "./engine";

export const DAY = 1440;
/** The three colours: 1 = red (الأهم), 2 = yellow (مهم), 3 = blue (خفيف وراحة). */
export type Level = 1 | 2 | 3;
export const LEVELS: readonly { id: Level; name: string; hint: string }[] = [
  { id: 1, name: "الأهم", hint: "لو ما سويت غيره كفى" },
  { id: 2, name: "مهم", hint: "لازم ينعمل اليوم" },
  { id: 3, name: "خفيف", hint: "راحة أو شي يتأجل" },
];

export interface Block {
  id: string;
  title: string;
  /** minutes of the clock; `to` ≤ `from` means it passes midnight */
  from: number;
  to: number;
  level: Level;
  /** weekdays it repeats on (0 = Sunday); empty = this day only */
  days: number[];
  /** «بعد شنو؟»: what it comes after ("بعد صلاة المغرب"): an if-then plan */
  cue: string;
  /** the habit ticked when it is done */
  habitId: string | null;
  /** the list of the home it shows in too («أولويات اليوم», «مهام اليوم»); none = in the hours only */
  list?: ListKind | null;
  /** no reminder at its start */
  mute?: boolean;
}
export type ListKind = "priority" | "task";

/** The task or priority a block is tied to on one day, and what the two had in common when they were last made the same. */
export interface TaskLink {
  id: string;
  kind: ListKind;
  title: string;
  /** the start both share (a task with a time); null = the task has no time of its own to keep up */
  from: number | null;
}

/** A repeating block, with the days it was in force: an edit from today on never rewrites the days that passed. */
export interface RoutineBlock extends Block {
  since: ISODate;
  until: ISODate | null;
}

/** What belongs to one day. */
export interface DayDoc {
  /** the colour of an hour, on this day (0 = taken off, when the routine gives it one) */
  hours: Record<string, Level | 0>;
  blocks: Block[];
  /** how each block went: 1 done, -1 not */
  marks: Record<string, 1 | -1>;
  /** repeating blocks left out of this day */
  off: string[];
  /** blocks that did not happen and were copied to the next day */
  moved: string[];
  /** the task or priority of each block, by the block's id */
  links: Record<string, TaskLink>;
  /** what «تم» on a block added to its habit, so taking it back takes only that */
  gave: Record<string, number>;
}
/** What repeats, and the person's own choices. */
export interface Routine {
  hours: Record<string, Level>;
  blocks: RoutineBlock[];
  /** filled by itself: from the hours to the lists (`out`), and from the lists to the hours (`in`) */
  auto: { out: boolean; in: boolean };
  /** a reminder on the phone when each thing starts */
  ring: boolean;
}

export const EMPTY_DAY: DayDoc = { hours: {}, blocks: [], marks: {}, off: [], moved: [], links: {}, gave: {} };
export const EMPTY_ROUTINE: Routine = { hours: {}, blocks: [], auto: { out: true, in: true }, ring: true };
export const PLAN_MAX = { title: 60, cue: 60, blocks: 80, routine: 200, ahead: 30, back: 30 } as const;
export const MIN_BLOCK = 1;

const mod = (n: number) => ((n % DAY) + DAY) % DAY;
export const lengthOf = (b: Pick<Block, "from" | "to">) => mod(b.to - b.from) || DAY;

// ───────────────────────── the day's blocks ─────────────────────────

export const isRepeating = (b: Pick<Block, "days">) => b.days.length > 0;

export const inForce = (b: RoutineBlock, day: ISODate) => b.since <= day && (!b.until || day <= b.until) && b.days.includes(weekday(day));

/** What lands on a day: its own blocks and the repeating ones, from the day's start to its end. */
export function blocksOn(routine: Routine, doc: DayDoc, day: ISODate, startMin: number): Block[] {
  const repeating = routine.blocks.filter((b) => inForce(b, day) && !doc.off.includes(b.id));
  return [...doc.blocks, ...repeating].sort((a, b) => appDayMinute(a.from, startMin) - appDayMinute(b.from, startMin));
}

export function hourLevel(routine: Routine, doc: DayDoc, hour: number): Level | null {
  const own = doc.hours[hour];
  if (own !== undefined) return own || null;
  return routine.hours[hour] ?? null;
}

/** A stretch as pieces that never pass midnight: [from, to) with to ≤ 1440. */
export function pieces(b: Pick<Block, "from" | "to">): [number, number][] {
  if (b.to > b.from) return [[b.from, b.to]];
  return b.to === 0 ? [[b.from, DAY]] : [[b.from, DAY], [0, b.to]];
}

export const clashes = (a: Pick<Block, "from" | "to">, b: Pick<Block, "from" | "to">) => pieces(a).some(([a0, a1]) => pieces(b).some(([b0, b1]) => a0 < b1 && b0 < a1));

/** The first block already in this stretch (`except`: the one being edited). */
export const clashWith = (blocks: readonly Block[], span: Pick<Block, "from" | "to">, except?: string | null) => blocks.find((b) => b.id !== except && clashes(b, span)) ?? null;

/** The free stretches of the day, in the day's order, as minutes into the day ([start, end) from `startMin` on). */
export function freeSlots(blocks: readonly Block[], startMin: number): [number, number][] {
  const taken = blocks
    .flatMap((b) => {
      const s = appDayMinute(b.from, startMin);
      const e = s + lengthOf(b);
      const end = startMin + DAY;
      // a block that passes the day's own end (sleep past Fajr) also covers the day's first minutes
      return e > end ? [[s, end], [startMin, e - DAY]] : [[s, e]];
    })
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = startMin;
  for (const [s, e] of taken) {
    if (s > at) out.push([at, s]);
    at = Math.max(at, e);
  }
  if (at < startMin + DAY) out.push([at, startMin + DAY]);
  return out;
}

/** The nearest free place for `len` minutes to a wished start (null when the day has none). */
export function nearestFree(blocks: readonly Block[], from: number, len: number, startMin: number, except?: string | null): { from: number; to: number } | null {
  const want = appDayMinute(from, startMin);
  let best: number | null = null;
  for (const [s, e] of freeSlots(blocks.filter((b) => b.id !== except), startMin)) {
    if (e - s < len) continue;
    const at = Math.min(Math.max(want, s), e - len);
    if (best === null || Math.abs(at - want) < Math.abs(best - want)) best = at;
  }
  return best === null ? null : { from: mod(best), to: mod(best + len) };
}

/** The first free place for `len` minutes from a time on (null when nothing is left before the day ends). */
export function nextFree(blocks: readonly Block[], from: number, len: number, startMin: number): { from: number; to: number } | null {
  const want = appDayMinute(from, startMin);
  for (const [s, e] of freeSlots(blocks, startMin)) {
    const at = Math.max(want, s);
    if (e - at >= len) return { from: mod(at), to: mod(at + len) };
  }
  return null;
}

/** Where a task goes: at its time or the free place nearest to it, never in what already passed of today (`soon`, null on another
 *  day). With no time of its own: the first free place from now on, and nowhere on a day to come. */
export function spotFor(blocks: readonly Block[], at: number | null, len: number, soon: number | null, startMin: number): { from: number; to: number } | null {
  if (at === null) return soon === null ? null : nextFree(blocks, soon, len, startMin);
  const passed = (m: number) => soon !== null && appDayMinute(m, startMin) < appDayMinute(soon, startMin);
  if (passed(at)) return nextFree(blocks, soon!, len, startMin);
  const near = nearestFree(blocks, at, len, startMin);
  return near && passed(near.from) ? nextFree(blocks, at, len, startMin) : near;
}

/** The part of a block inside an hour, as minutes of that hour ([a, b), or null). */
export function inHour(b: Pick<Block, "from" | "to">, hour: number): [number, number] | null {
  const h0 = hour * 60;
  for (const [s, e] of pieces(b)) {
    const a = Math.max(s, h0);
    const z = Math.min(e, h0 + 60);
    if (a < z) return [a - h0, z - h0];
  }
  return null;
}

/** The block a minute of the clock falls in. */
export const blockAt = (blocks: readonly Block[], minute: number) => blocks.find((b) => pieces(b).some(([s, e]) => minute >= s && minute < e)) ?? null;

/** The next block after a minute, in the day's order. */
export function nextAfter(blocks: readonly Block[], minute: number, startMin: number): Block | null {
  const now = appDayMinute(minute, startMin);
  return blocks.find((b) => appDayMinute(b.from, startMin) > now) ?? null;
}

/**
 * «زيد 10»: a block runs on, and what comes after moves along only as far as it must: a free stretch swallows the delay. Sleep and
 * what is past the day's end are never pushed. Null when there is no room.
 */
export function runOn(blocks: readonly Block[], id: string, extra: number, startMin: number): Block[] | null {
  const order = [...blocks].sort((a, b) => appDayMinute(a.from, startMin) - appDayMinute(b.from, startMin));
  const i = order.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const out = new Map<string, Block>();
  const first = order[i];
  let end = appDayMinute(first.from, startMin) + lengthOf(first) + extra;
  if (end > startMin + DAY) return null;
  out.set(first.id, { ...first, to: mod(end) });
  for (const b of order.slice(i + 1)) {
    const s = appDayMinute(b.from, startMin);
    if (s >= end) break;
    if (isSleep(b) || isPrayer(b)) return null;
    const e = end + lengthOf(b);
    if (e > startMin + DAY) return null;
    out.set(b.id, { ...b, from: mod(end), to: mod(e) });
    end = e;
  }
  return blocks.map((b) => out.get(b.id) ?? b);
}

// ───────────────────────── changing the plan ─────────────────────────

export interface Plan {
  doc: DayDoc;
  routine: Routine;
}

/** How a block went and the task it is tied to follow it to its new id. */
function follow(was: DayDoc, now: DayDoc, oldId: string, id: string): DayDoc {
  const mark = was.marks[oldId];
  const { [oldId]: link, ...links } = now.links;
  const { [oldId]: added, ...gave } = now.gave;
  return { ...now, marks: mark ? { ...now.marks, [id]: mark } : now.marks, links: link ? { ...links, [id]: link } : links, gave: added ? { ...gave, [id]: added } : gave };
}

/** Saves a block: this day only, or on its weekdays from this day on (the days before keep what they had). */
export function putBlock(plan: Plan, b: Block, day: ISODate, newId: () => string): Plan {
  const cleared = dropBlock(plan, b.id, day, isRepeating(b) ? "always" : "day");
  if (!isRepeating(b)) {
    // a repeating block changed for one day becomes that day's own block, with its own id
    const id = plan.routine.blocks.some((x) => x.id === b.id) ? newId() : b.id;
    return { ...cleared, doc: follow(plan.doc, { ...cleared.doc, blocks: [...cleared.doc.blocks, { ...b, id }] }, b.id, id) };
  }
  const old = plan.routine.blocks.find((x) => x.id === b.id);
  const id = !old || old.since === day ? b.id : newId();
  return { doc: follow(plan.doc, cleared.doc, b.id, id), routine: { ...cleared.routine, blocks: [...cleared.routine.blocks, { ...b, id, since: day, until: null }] } };
}

/** Takes a block off: from this day only, or (a repeating one) from this day on. Its link stays, so its task goes too (`linkTo` null first keeps it). */
export function dropBlock(plan: Plan, id: string, day: ISODate, scope: "day" | "always"): Plan {
  const { [id]: _gone, ...marks } = plan.doc.marks;
  void _gone;
  const doc: DayDoc = { ...plan.doc, blocks: plan.doc.blocks.filter((b) => b.id !== id), marks };
  const r = plan.routine.blocks.find((b) => b.id === id);
  if (!r) return { ...plan, doc };
  if (scope === "day") return { ...plan, doc: { ...doc, off: [...new Set([...doc.off, id])] } };
  const blocks = r.since >= day ? plan.routine.blocks.filter((b) => b.id !== id) : plan.routine.blocks.map((b) => (b.id === id ? { ...b, until: addDays(day, -1) } : b));
  return { doc, routine: { ...plan.routine, blocks } };
}

/** Ties a block to a task or a priority, or (null) lets it go. */
export function linkTo(plan: Plan, blockId: string, link: TaskLink | null): Plan {
  const { [blockId]: _old, ...links } = plan.doc.links;
  void _old;
  return { ...plan, doc: { ...plan.doc, links: link ? { ...links, [blockId]: link } : links } };
}

/** «تراجع»: the plan as it was, with the tasks as they are now (one made or removed since is not forgotten: the next `linkOps` puts it right). */
export function undoTo(now: Plan, before: Plan): Plan {
  const seat = new Map(Object.entries(before.doc.links).map(([blockId, l]) => [l.id, blockId]));
  return { ...before, doc: { ...before.doc, links: Object.fromEntries(Object.entries(now.doc.links).map(([blockId, l]) => [seat.get(l.id) ?? blockId, l])) } };
}

/** The colour of an hour: this day only, or every day. Null takes it off. */
export function paintHour(plan: Plan, hour: number, level: Level | null, every: boolean): Plan {
  const { [hour]: _own, ...hours } = plan.doc.hours;
  const { [hour]: _all, ...always } = plan.routine.hours;
  void _own;
  void _all;
  if (every) return { doc: { ...plan.doc, hours }, routine: { ...plan.routine, hours: level ? { ...always, [hour]: level } : always } };
  const under = plan.routine.hours[hour] ?? null;
  if (level === under) return { ...plan, doc: { ...plan.doc, hours } };
  return { ...plan, doc: { ...plan.doc, hours: { ...hours, [hour]: level ?? 0 } } };
}

// ───────────────────────── the hours, the habits and the lists of the home ─────────────────────────

/** Where a new block shows by itself: what is «الأهم» in the priorities, what is «مهم» in the tasks. A habit has its own place
 *  already, and a prayer, sleep and rest are no tasks. */
export function listOf(b: Pick<Block, "title" | "level" | "habitId">, auto: boolean): ListKind | null {
  if (!auto || b.level === 3 || isSleep(b) || isPrayer(b)) return null;
  return b.level === 1 ? "priority" : b.habitId ? null : "task";
}

/** The habit a thing is named after, however it is written («صلاه الليل» is «صلاة الليل»), or null. */
export function habitNamed(title: string, habits: readonly { id: string; name: string }[]): string | null {
  const key = normalizeTitle(title);
  return (key && habits.find((h) => normalizeTitle(h.name) === key)?.id) || null;
}

/** What a ready day puts in: the frame of a day, not things to do, so it stays in the hours only. */
export const READY_TITLES: ReadonlySet<string> = new Set([
  "صلاة الفجر", "صلاة الظهر والعصر", "صلاة المغرب والعشاء", "نوم", "قيلولة", "تجهيز وفطور", "المدرسة", "الدوام", "غدا وراحة", "مذاكرة",
  "حركة أو رياضة", "وقت الأهل", "تجهيز بكرة", "أهم شي عندي", "مشروعي", "طلعة أو لعب",
]);

/**
 * Things put in the hours before they were tied to the lists say nothing about where else they show: each one is given what a new one
 * gets, its habit by its name and the list of its colour. The same plan back when there is nothing to give.
 */
export function adopt(plan: Plan, day: ISODate, today: ISODate, habits: readonly { id: string; name: string }[]): Plan {
  if (day < today) return plan;
  const give = <B extends Block>(list: B[]): B[] => {
    if (list.every((b) => b.list !== undefined)) return list;
    return list.map((b) => {
      if (b.list !== undefined) return b;
      // one that is done already keeps standing on its own: its habit may not have been logged
      const habitId = b.habitId ?? (plan.doc.marks[b.id] === 1 ? null : habitNamed(b.title, habits));
      return { ...b, habitId, list: READY_TITLES.has(b.title) ? null : listOf({ ...b, habitId }, plan.routine.auto.out) };
    });
  };
  const blocks = give(plan.doc.blocks);
  const always = give(plan.routine.blocks);
  if (blocks === plan.doc.blocks && always === plan.routine.blocks) return plan;
  return {
    doc: blocks === plan.doc.blocks ? plan.doc : { ...plan.doc, blocks },
    routine: always === plan.routine.blocks ? plan.routine : { ...plan.routine, blocks: always },
  };
}

/** How a habit stands on the day: nothing logged, some, all of it, or null (gone, or its goal is not a daily one). */
export type HabitState = "none" | "some" | "full" | null;

/** How each block went, seen from both sides: marked here, ticked in the lists, or its habit filled from the habits. */
export function marksWith(blocks: readonly Block[], doc: Pick<DayDoc, "marks" | "links">, habit: (id: string) => HabitState, ticked: (taskId: string) => boolean): Record<string, 1 | -1> {
  const out: Record<string, 1 | -1> = {};
  // a habit with two times in the day, one of them marked here: the other one waits for its own time
  const byHand = new Set(blocks.filter((b) => b.habitId && doc.marks[b.id] === 1).map((b) => b.habitId));
  for (const b of blocks) {
    const own = doc.marks[b.id];
    const link = doc.links[b.id];
    const h = b.habitId ? habit(b.habitId) : null;
    // marked here, then emptied in the habits: it is open again
    if (own === 1 ? h !== "none" : (link && ticked(link.id)) || (h === "full" && !byHand.has(b.habitId))) out[b.id] = 1;
    else if (own === -1) out[b.id] = -1;
  }
  return out;
}

/** A habit counted in «مرات» up to this goal is told one time at a time (five prayers, eight cups); a bigger one (a hundred times) is one sitting. */
const ONE_BY_ONE = 10;

/**
 * What a habit's day becomes when its block is done (`done`), or no longer done: a yes-no habit is ticked, minutes grow by the block's
 * length, a small count by one, and pages or a big count fill up to the day's goal. Taking it back takes what it gave (`gave`).
 * Null: a goal by the week or the month in pages, where only the person knows how much.
 */
export function habitValue(x: { measure: "check" | "count" | "amount"; unit: string; goal: number | null; had: number; minutes: number; done: boolean; gave?: number }): number | null {
  const step = x.measure === "amount" && /دقيق|دقاي/.test(x.unit) ? x.minutes : x.measure === "count" && (x.goal === null || x.goal <= ONE_BY_ONE) ? 1 : null;
  if (!x.done) return x.measure === "check" ? 0 : Math.max(0, x.had - (x.gave ?? step ?? x.had));
  if (x.measure === "check") return 1;
  if (step !== null) return x.had + step;
  return x.goal === null ? null : Math.max(x.had, x.goal);
}

export type LinkOp =
  | { do: "add"; block: Block; kind: ListKind }
  | { do: "edit"; block: Block; link: TaskLink; title?: string; at?: number }
  | { do: "drop"; blockId: string; link: TaskLink };

/**
 * What the lists need to be like the hours: a block that asks for a list and is not in it, one renamed or moved since, and tasks
 * whose block left the day (or the list). A repeating block and a priority come into the lists on their day, not before.
 */
export function linkOps(plan: Plan, day: ISODate, today: ISODate, startMin: number): LinkOp[] {
  if (day < today) return [];
  const { doc } = plan;
  const ops: LinkOp[] = [];
  const left = new Map(Object.entries(doc.links));
  for (const b of blocksOn(plan.routine, doc, day, startMin)) {
    const link = left.get(b.id);
    left.delete(b.id);
    const kind = b.list ?? null;
    if (link && link.kind === kind) {
      const title = b.title !== link.title ? b.title : undefined;
      const at = link.from !== null && link.from !== b.from ? b.from : undefined;
      if (title !== undefined || at !== undefined) ops.push({ do: "edit", block: b, link, ...(title !== undefined ? { title } : {}), ...(at !== undefined ? { at } : {}) });
      continue;
    }
    if (link) ops.push({ do: "drop", blockId: b.id, link });
    const itsDay = day === today || (kind === "task" && !isRepeating(b));
    if (kind && itsDay && doc.marks[b.id] !== 1 && !doc.moved.includes(b.id)) ops.push({ do: "add", block: b, kind });
  }
  for (const [blockId, link] of left) ops.push({ do: "drop", blockId, link });
  // what goes, goes first: a block that changed its list is out of the old one before it is in the new
  return ops.sort((a, b) => Number(b.do === "drop") - Number(a.do === "drop"));
}

// ───────────────────────── the reminder at its time ─────────────────────────

/**
 * What gets a reminder when it starts on a day: all that is still open (`marks`: how each one went), except what the person silenced
 * and what already has a bell of its own at that very minute (`belled`: a task with a time, a habit with an alert), which is sent by
 * itself. The server (web push) and the phone app both ask here, so the two say the same.
 */
export function ringsOn(plan: Plan, day: ISODate, startMin: number, marks: Record<string, 1 | -1>, belled: (b: Block, link: TaskLink | null) => boolean): Block[] {
  if (!plan.routine.ring) return [];
  return blocksOn(plan.routine, plan.doc, day, startMin).filter((b) => !b.mute && !marks[b.id] && !plan.doc.moved.includes(b.id) && !belled(b, plan.doc.links[b.id] ?? null));
}

/** It started at this minute, or up to `late` minutes ago (a run of the scheduler that was missed), within this same day. */
export function startsNow(b: Pick<Block, "from">, minute: number, startMin: number, late: number): boolean {
  const ago = appDayMinute(minute, startMin) - appDayMinute(b.from, startMin);
  return ago >= 0 && ago <= late;
}

// ───────────────────────── how the day is spent ─────────────────────────

const SLEEP = /نوم|أنام|انام|قيلولة/;
export const isSleep = (b: Pick<Block, "title">) => SLEEP.test(b.title);
/** A prayer holds its time: it is never pushed later, never carried to another day. */
export const isPrayer = (b: Pick<Block, "title">) => /صلاة|صلاه/.test(b.title);

/** Minutes of the day by colour (sleep on its own), and what is free. */
export function balance(blocks: readonly Block[]) {
  const by = { 1: 0, 2: 0, 3: 0, sleep: 0 };
  for (const b of blocks) by[isSleep(b) ? "sleep" : b.level] += lengthOf(b);
  const used = by[1] + by[2] + by[3] + by.sleep;
  return { ...by, used, free: Math.max(0, DAY - used) };
}

/** An hour of the clock is over, `into` minutes into the day. The hour the day starts in (Fajr at 5:13) goes with the morning. */
export const hourGone = (hour: number, into: number, startMin: number) => appDayMinute(hour * 60 + 59, startMin) < into;

/** «محاسبة اليوم»: the part of the planned time that was done, of what has come so far (`now`: minutes into the day; null = all). */
export function review(blocks: readonly Block[], doc: Pick<DayDoc, "marks" | "moved">, startMin: number, now: number | null) {
  const { marks } = doc;
  const mine = blocks.filter((b) => !isSleep(b));
  const came = mine.filter((b) => marks[b.id] || now === null || appDayMinute(b.from, startMin) + lengthOf(b) <= now);
  const minutes = (list: Block[]) => list.reduce((s, b) => s + lengthOf(b), 0);
  const done = came.filter((b) => marks[b.id] === 1);
  return {
    came: came.length,
    done: done.length,
    share: came.length ? minutes(done) / minutes(came) : null,
    top: minutes(done.filter((b) => b.level === 1)),
    /** what came and was not done: it can go to tomorrow (a repeating one comes back by itself) */
    left: came.filter((b) => marks[b.id] !== 1 && !isRepeating(b) && !isPrayer(b) && !doc.moved.includes(b.id)),
  };
}

// ───────────────────────── the tips ─────────────────────────

export interface Tip {
  id: "sleep" | "full" | "long" | "prime" | "cue" | "many" | "steady";
  text: string;
  why: string;
  /** the study it rests on (null: practical advice, said so) */
  source: string | null;
}

/** What is worth saying about this day's plan, the most useful first. Each says why, and on what it rests. */
export function tipsFor(blocks: readonly Block[], levelOf: (hour: number) => Level | null): Tip[] {
  const b = balance(blocks);
  const work = blocks.filter((x) => !isSleep(x));
  const tips: Tip[] = [];
  if (b.sleep > 0 && b.sleep < 7 * 60)
    tips.push({
      id: "sleep",
      text: `نومك في الجدول ${durationText(b.sleep)}. زيده قبل ما تزيد أي شي ثاني.`,
      why: "الموصى به من 8 لين 10 ساعات لعمر 13–18، ومن 9 لين 12 لعمر 6–12، و7 وفوق للكبار.",
      source: "الأكاديمية الأمريكية لطب النوم، 2015 و2016",
    });
  if (b.used > DAY * 0.9)
    tips.push({
      id: "full",
      text: "جدولك مليان. خلّ بين الأشياء فراغ، ولو 10 دقايق.",
      why: "الناس تقدّر وقت شغلها أقل من الواقع: طلاب توقعوا يخلصون بحثهم في 34 يوم وخلصوه في 56. الفراغ يمتص التأخير بدل ما يخرب باقي يومك.",
      source: "Buehler وزملاؤه، 1994",
    });
  const long = work.find((x) => x.level !== 3 && lengthOf(x) > 120 && !/دوام|مدرسة|عمل|جامعة/.test(x.title));
  if (long)
    tips.push({
      id: "long",
      text: `«${long.title}» ${durationText(lengthOf(long))} ورا بعض. قسمها وحط بينها 10 دقايق راحة.`,
      why: "الفواصل القصيرة (لين 10 دقايق) تزيد النشاط وتخفف التعب. أثرها على جودة الشغل الصعب نفسه ما ثبت.",
      source: "Albulescu وزملاؤه، PLOS ONE، 2022",
    });
  const light = work.find((x) => x.level === 3 && pieces(x).some(([s, e]) => Array.from({ length: Math.ceil(e / 60) - Math.floor(s / 60) }, (_, k) => Math.floor(s / 60) + k).some((h) => levelOf(h) === 1)));
  if (light)
    tips.push({
      id: "prime",
      text: `«${light.title}» خفيف، بس حاطه في ساعة حمراء. خلّ الساعة الحمراء لأهم شي.`,
      why: "انت اللي لوّنت هالساعة إنها الأهم. اللي ينحط فيها هو اللي ينجز أكثر.",
      source: null,
    });
  const bare = work.find((x) => x.level === 1 && !x.cue && !isPrayer(x));
  if (bare)
    tips.push({
      id: "cue",
      text: `اربط «${bare.title}» بشي ثابت تسويه كل يوم، وابدأه بعده على طول.`,
      why: "الخطة بصيغة «بعد كذا أسوي كذا» ترفع احتمال إنك تسويها بشكل واضح، أكثر من النية وحدها (94 اختبار).",
      source: "Gollwitzer و Sheeran، 2006",
    });
  if (work.filter((x) => x.level === 1).length > 3)
    tips.push({ id: "many", text: "عندك أكثر من 3 أشياء «الأهم». لو كلها الأهم، ما فيه شي أهم.", why: "اختار 3 بالكثير، والباقي خله «مهم».", source: null });
  const once = work.find((x) => !isRepeating(x) && x.habitId);
  if (once)
    tips.push({
      id: "steady",
      text: `خلّ «${once.title}» كل يوم بنفس الوقت، عشان تصير عادة.`,
      why: "تكرار الشي في نفس الموقف يخليه يصير لحاله. المتوسط كان 66 يوم (من 18 لين 254)، ويوم واحد يفوت ما يخربها.",
      source: "Lally وزملاؤها، 2010",
    });
  return tips;
}

// ───────────────────────── ready days ─────────────────────────

export interface Template {
  id: "school" | "work" | "off";
  name: string;
  hint: string;
  days: number[];
}
export const TEMPLATES: readonly Template[] = [
  { id: "school", name: "يوم مدرسة", hint: "مدرسة، مذاكرة، حركة، ونوم بدري", days: [0, 1, 2, 3, 4] },
  { id: "work", name: "يوم دوام", hint: "أهم شي بعد الفجر، دوام، أهل، ونوم", days: [0, 1, 2, 3, 4] },
  { id: "off", name: "يوم إجازة", hint: "عبادة، مشروعك، طلعة، وراحة", days: [5, 6] },
];

type Draft = Omit<Block, "id" | "days" | "habitId">;
/** A ready day around the prayers of that day (minutes of the clock). Pieces that do not fit are left out, never squeezed. */
export function templateBlocks(id: Template["id"], pray: { fajr: number; dhuhr: number; maghrib: number }): Draft[] {
  const { fajr, dhuhr, maghrib } = pray;
  const b = (title: string, from: number, len: number, level: Level, cue = ""): Draft => ({ title, from: mod(from), to: mod(from + len), level, cue });
  // eight hours before Fajr, kept between 8:45 (or two and a half hours after Maghrib) and 9:30 in the evening
  const early = Math.min(1290, Math.max(1245, maghrib + 150, fajr + DAY - 480));
  const night = (sleepAt: number): Draft => ({ title: "نوم", from: sleepAt, to: fajr, level: 3, cue: "" });
  const list: Record<Template["id"], Draft[]> = {
    school: [
      b("صلاة الفجر", fajr, 20, 1),
      b("تجهيز وفطور", 350, 40, 3),
      b("المدرسة", 405, 390, 2),
      b("غدا وراحة", 810, 60, 3),
      b("قيلولة", 880, 30, 3),
      b("مذاكرة", 930, 60, 1, "بعد القيلولة"),
      b("صلاة المغرب والعشاء", maghrib, 30, 1),
      b("حركة أو رياضة", maghrib + 45, 45, 2, "بعد الصلاة"),
      b("وقت الأهل", maghrib + 95, 45, 2),
      b("تجهيز بكرة", early - 20, 15, 2),
      night(early),
    ],
    work: [
      b("صلاة الفجر", fajr, 20, 1),
      b("أهم شي عندي", fajr + 30, 45, 1, "بعد صلاة الفجر"),
      b("الدوام", 450, 480, 2),
      b("غدا وراحة", 945, 60, 3),
      b("صلاة المغرب والعشاء", maghrib, 30, 1),
      b("حركة أو رياضة", maghrib + 45, 45, 2, "بعد الصلاة"),
      b("وقت الأهل", 1200, 60, 2),
      b("تجهيز بكرة", 1275, 15, 2),
      night(1320),
    ],
    off: [
      b("صلاة الفجر", fajr, 20, 1),
      b("مشروعي", 540, 90, 1, "بعد الفطور"),
      b("صلاة الظهر والعصر", dhuhr, 30, 1),
      b("غدا وراحة", dhuhr + 45, 90, 3),
      b("طلعة أو لعب", 930, 75, 3),
      b("صلاة المغرب والعشاء", maghrib, 30, 1),
      b("وقت الأهل", maghrib + 60, 90, 2),
      b("تجهيز بكرة", 1305, 15, 2),
      night(1335),
    ],
  };
  const out: Draft[] = [];
  // the prayers and sleep hold their place; the rest comes in only where it fits
  const fixed = (x: Draft) => /صلاة|نوم/.test(x.title);
  for (const x of [...list[id].filter(fixed), ...list[id].filter((y) => !fixed(y))]) if (!out.some((y) => clashes(x, y))) out.push(x);
  return out;
}

// ───────────────────────── words ─────────────────────────

/** «7 س 25 د»: a length where there is little room. */
export function shortDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} س` : "", m || !h ? `${m} د` : ""].filter(Boolean).join(" ");
}

/** «4:30 م» */
export function clockText(minute: number): string {
  const m = mod(minute);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}
/** «4 م» */
export const hourText = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? "ص" : "م"}`;
export function durationText(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  const hours = h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  const mins = m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقايق` : `${m} دقيقة`;
  return h && m ? `${hours} و${mins}` : h ? hours : mins;
}
export const toHHMM = (minute: number) => `${String(Math.floor(mod(minute) / 60)).padStart(2, "0")}:${String(mod(minute) % 60).padStart(2, "0")}`;
export function fromHHMM(v: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// ───────────────────────── cleaning what is sent ─────────────────────────

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const ID = /^[\w-]{4,40}$/;
/** a habit of the person's own, or of a challenge («c:») or a group («g:») */
const HABIT = /^([cg]:)?[\w-]{4,40}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const minute = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < DAY ? v : null);
const level = (v: unknown): Level | null => (v === 1 || v === 2 || v === 3 ? v : null);

const isList = (v: unknown): v is ListKind => v === "priority" || v === "task";

function cleanLink(raw: unknown): TaskLink | null {
  const o = obj(raw);
  const title = text(o.title, PLAN_MAX.title);
  return typeof o.id === "string" && ID.test(o.id) && isList(o.kind) && title ? { id: o.id, kind: o.kind, title, from: minute(o.from) } : null;
}

export function cleanBlock(raw: unknown): Block | null {
  const o = obj(raw);
  const title = text(o.title, PLAN_MAX.title);
  const from = minute(o.from);
  const to = minute(o.to);
  if (typeof o.id !== "string" || !ID.test(o.id) || !title || from === null || to === null || from === to) return null;
  const days = Array.isArray(o.days) ? [...new Set(o.days.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort((a, b) => a - b) : [];
  return { id: o.id, title, from, to, level: level(o.level) ?? 2, days, cue: text(o.cue, PLAN_MAX.cue), habitId: typeof o.habitId === "string" && HABIT.test(o.habitId) ? o.habitId : null, ...(isList(o.list) ? { list: o.list } : {}), ...(o.mute === true ? { mute: true } : {}) };
}
const hoursOf = <T extends number>(raw: unknown, ok: (v: unknown) => v is T): Record<string, T> =>
  Object.fromEntries(Object.entries(obj(raw)).filter((e): e is [string, T] => /^(\d|1\d|2[0-3])$/.test(e[0]) && ok(e[1])));

const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, PLAN_MAX.routine);

export function cleanDay(raw: unknown): DayDoc {
  const o = obj(raw);
  const list = (Array.isArray(o.blocks) ? o.blocks : []).slice(0, PLAN_MAX.blocks);
  return {
    hours: hoursOf(o.hours, (v): v is Level | 0 => v === 0 || level(v) !== null),
    blocks: list.map(cleanBlock).filter((b): b is Block => b !== null).map((b) => ({ ...b, days: [] })),
    marks: Object.fromEntries(Object.entries(obj(o.marks)).filter((e): e is [string, 1 | -1] => ID.test(e[0]) && (e[1] === 1 || e[1] === -1)).slice(0, 300)),
    off: ids(o.off),
    moved: ids(o.moved),
    links: Object.fromEntries(
      Object.entries(obj(o.links))
        .map(([k, v]) => [k, cleanLink(v)] as const)
        .filter((e): e is [string, TaskLink] => ID.test(e[0]) && e[1] !== null)
        .slice(0, 300),
    ),
    gave: Object.fromEntries(
      Object.entries(obj(o.gave))
        .filter((e): e is [string, number] => ID.test(e[0]) && typeof e[1] === "number" && e[1] > 0 && e[1] < 1e7)
        .slice(0, 300),
    ),
  };
}
export function cleanRoutine(raw: unknown): Routine {
  const o = obj(raw);
  const blocks = (Array.isArray(o.blocks) ? o.blocks : [])
    .map((x): RoutineBlock | null => {
      const b = cleanBlock(x);
      const { since, until } = obj(x);
      if (!b || !b.days.length || typeof since !== "string" || !ISO.test(since)) return null;
      return { ...b, since, until: typeof until === "string" && ISO.test(until) ? until : null };
    })
    .filter((b): b is RoutineBlock => b !== null);
  const auto = obj(o.auto);
  return { hours: hoursOf(o.hours, (v): v is Level => level(v) !== null), blocks: blocks.slice(-PLAN_MAX.routine), auto: { out: auto.out !== false, in: auto.in !== false }, ring: o.ring !== false };
}
