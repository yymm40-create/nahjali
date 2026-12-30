import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  adopt, balance, blockAt, blocksOn, clashes, clashWith, cleanDay, cleanRoutine, clockText, dropBlock, durationText, EMPTY_DAY, EMPTY_ROUTINE, freeSlots, habitNamed, habitValue, hourGone, hourLevel, inHour, lengthOf, linkOps, linkTo, listOf, marksWith, nearestFree, nextAfter, nextFree, paintHour, putBlock, READY_TITLES, review, runOn, spotFor,
  templateBlocks, TEMPLATES, tipsFor, undoTo, type Block, type HabitState, type Plan, type TaskLink,
} from "@/lib/mahdi/day-plan";
import { withTied } from "@/lib/mahdi/home-widgets";
import { sector } from "@/components/mahdi/day-plan/geometry";
import { DOORS, parentOf, tabOf, titleOf } from "@/components/mahdi/nav";

// «نظام اليوم»: the owner's rules, 30 December 2026.

const FAJR = 290; // 4:50
const DAY = "2026-11-03"; // Tuesday
let n = 0;
const id = () => `new-${++n}`;
const b = (id: string, from: number, to: number, more: Partial<Block> = {}): Block => ({ id, title: id, from, to, level: 2, days: [], cue: "", habitId: null, ...more });
const empty: Plan = { doc: EMPTY_DAY, routine: EMPTY_ROUTINE };

describe("the clock's arithmetic", () => {
  it("a block may pass midnight, and each hour sees its own part of it", () => {
    const sleep = b("نوم", 1350, 285);
    expect(lengthOf(sleep)).toBe(375);
    expect(inHour(sleep, 22)).toEqual([30, 60]);
    expect(inHour(sleep, 23)).toEqual([0, 60]);
    expect(inHour(sleep, 0)).toEqual([0, 60]);
    expect(inHour(sleep, 4)).toEqual([0, 45]);
    expect(inHour(sleep, 5)).toBeNull();
    expect(inHour(b("last", 1380, 0), 23)).toEqual([0, 60]);
    expect(blockAt([sleep], 10)?.id).toBe("نوم");
    expect(blockAt([sleep], 285)).toBeNull();
  });
  it("two blocks side by side do not clash; a shared minute does, across midnight too", () => {
    expect(clashes(b("a", 600, 660), b("b", 660, 700))).toBe(false);
    expect(clashes(b("a", 600, 661), b("b", 660, 700))).toBe(true);
    expect(clashes(b("a", 1400, 60), b("b", 30, 90))).toBe(true);
    expect(clashWith([b("a", 600, 660)], b("a", 610, 640), "a")).toBeNull();
  });
  it("the free time and the blocks add up to 24 hours, whatever the day's start", () => {
    for (const start of [0, FAJR, 420]) {
      for (const list of [[], [b("a", 600, 660), b("s", 1350, 285)], [b("s", 1350, 400), b("c", 400, 401)], [b("all", 300, 299)]]) {
        const free = freeSlots(list, start).reduce((s, [x, y]) => s + y - x, 0);
        expect(free + list.reduce((s, x) => s + lengthOf(x), 0), `${start}`).toBe(1440);
        expect(balance(list).free).toBe(free);
      }
    }
  });
  it("offers the nearest free place, before or after", () => {
    const list = [b("a", 600, 660), b("c", 690, 720)];
    expect(nearestFree(list, 610, 30, FAJR)).toEqual({ from: 570, to: 600 });
    expect(nearestFree(list, 650, 30, FAJR)).toEqual({ from: 660, to: 690 });
    expect(nearestFree([b("all", 300, 299)], 600, 30, FAJR)).toBeNull();
  });
  it("the hour Fajr falls in is over with the morning, and the night before Fajr is still to come", () => {
    const start = 313; // 5:13
    const at = (h: number, m: number) => h * 60 + m;
    expect([4, 5, 8, 9, 10].map((h) => hourGone(h, at(9, 48), start))).toEqual([false, true, true, false, false]);
    expect(hourGone(9, at(10, 0), start)).toBe(true);
    expect(hourGone(5, at(5, 40), start)).toBe(false);
    // 1:30 at night: midnight's hour is over, 1 is now, 4 is to come
    expect([23, 0, 1, 4].map((h) => hourGone(h, at(25, 30), start))).toEqual([true, true, false, false]);
  });
  it("one in the morning is the night after: it comes last in the day", () => {
    const plan: Plan = { ...empty, doc: { ...EMPTY_DAY, blocks: [b("late", 60, 90), b("noon", 720, 750)] } };
    const list = blocksOn(plan.routine, plan.doc, DAY, FAJR);
    expect(list.map((x) => x.id)).toEqual(["noon", "late"]);
    expect(nextAfter(list, 1300, FAJR)?.id).toBe("late");
  });
});

describe("«زيد ١٠»", () => {
  const at = (list: Block[] | null, k: string) => list!.find((x) => x.id === k)!;
  it("pushes what comes after only as far as it must", () => {
    const r = runOn([b("a", 600, 660), b("b", 660, 690), b("c", 720, 750)], "a", 10, FAJR);
    expect(at(r, "a").to).toBe(670);
    expect([at(r, "b").from, at(r, "b").to]).toEqual([670, 700]);
    expect(at(r, "c").from).toBe(720);
  });
  it("never pushes sleep, and never past the day's end", () => {
    expect(runOn([b("a", 1290, 1350), b("نوم", 1350, 285)], "a", 10, FAJR)).toBeNull();
    expect(runOn([b("a", 200, 285)], "a", 10, FAJR)).toBeNull();
  });
  it("never pushes a prayer off its time, never carries one to tomorrow, and never tells you to tie it to something", () => {
    const list = [b("a", 990, 1046, { level: 1, cue: "x" }), b("صلاة المغرب والعشاء", 1046, 1076, { level: 1 })];
    expect(runOn(list, "a", 10, FAJR)).toBeNull();
    expect(review(list, { marks: {}, moved: [] }, FAJR, null).left.map((x) => x.id)).toEqual(["a"]);
    expect(tipsFor(list, () => null).map((x) => x.id)).not.toContain("cue");
  });
});

describe("changing the plan", () => {
  it("a repeating block lands on its weekdays from that day on, never on days before", () => {
    const p = putBlock(empty, b("r", 600, 660, { days: [2, 3] }), DAY, id);
    expect(blocksOn(p.routine, EMPTY_DAY, DAY, FAJR)).toHaveLength(1);
    expect(blocksOn(p.routine, EMPTY_DAY, "2026-11-04", FAJR)).toHaveLength(1);
    expect(blocksOn(p.routine, EMPTY_DAY, "2026-11-05", FAJR)).toHaveLength(0);
    expect(blocksOn(p.routine, EMPTY_DAY, "2026-10-27", FAJR)).toHaveLength(0);
  });
  it("an edit from a later day leaves the days that passed as they were", () => {
    const p = putBlock(empty, b("r", 600, 660, { days: [2] }), DAY, id);
    const q = putBlock(p, b("r", 700, 760, { days: [2] }), "2026-11-10", id);
    expect(blocksOn(q.routine, EMPTY_DAY, DAY, FAJR).map((x) => x.from)).toEqual([600]);
    expect(blocksOn(q.routine, q.doc, "2026-11-10", FAJR).map((x) => x.from)).toEqual([700]);
    expect(blocksOn(q.routine, EMPTY_DAY, "2026-11-17", FAJR).map((x) => x.from)).toEqual([700]);
  });
  it("«هاليوم بس» changes one day and keeps how it went; the other days keep the repeating one", () => {
    let p = putBlock(empty, b("r", 600, 660, { days: [2, 3] }), DAY, id);
    p = { ...p, doc: { ...p.doc, marks: { r: 1 } } };
    const q = putBlock(p, b("r", 620, 680), DAY, id);
    const today = blocksOn(q.routine, q.doc, DAY, FAJR);
    expect(today.map((x) => x.from)).toEqual([620]);
    expect(today[0].id).not.toBe("r");
    expect(q.doc.marks[today[0].id]).toBe(1);
    expect(blocksOn(q.routine, EMPTY_DAY, "2026-11-04", FAJR).map((x) => x.from)).toEqual([600]);
  });
  it("a block of one day can become a repeating one, once", () => {
    const p = putBlock(putBlock(empty, b("x", 600, 660), DAY, id), b("x", 600, 660, { days: [2] }), DAY, id);
    expect(blocksOn(p.routine, p.doc, DAY, FAJR)).toHaveLength(1);
    expect(p.doc.blocks).toHaveLength(0);
  });
  it("taken off one day, or from this day on", () => {
    const p = putBlock(empty, b("r", 600, 660, { days: [2, 3] }), DAY, id);
    const one = dropBlock(p, "r", "2026-11-04", "day");
    expect(blocksOn(one.routine, one.doc, "2026-11-04", FAJR)).toHaveLength(0);
    expect(blocksOn(one.routine, EMPTY_DAY, "2026-11-10", FAJR)).toHaveLength(1);
    const all = dropBlock(p, "r", "2026-11-04", "always");
    expect(blocksOn(all.routine, EMPTY_DAY, DAY, FAJR)).toHaveLength(1);
    expect(blocksOn(all.routine, EMPTY_DAY, "2026-11-10", FAJR)).toHaveLength(0);
  });
  it("an hour's colour: every day, or this day only, and it can be taken off for one day", () => {
    let p = paintHour(empty, 6, 1, true);
    expect(hourLevel(p.routine, EMPTY_DAY, 6)).toBe(1);
    p = paintHour(p, 6, 3, false);
    expect(hourLevel(p.routine, p.doc, 6)).toBe(3);
    p = paintHour(p, 6, null, false);
    expect(hourLevel(p.routine, p.doc, 6)).toBeNull();
    expect(hourLevel(p.routine, EMPTY_DAY, 6)).toBe(1);
    p = paintHour(p, 6, 1, false);
    expect(p.doc.hours).toEqual({});
  });
});

describe("the end of the day", () => {
  it("counts what has come so far, by its minutes, without sleep", () => {
    const list = [b("a", 600, 660, { level: 1 }), b("c", 700, 730), b("later", 1200, 1260), b("نوم", 1350, 285)];
    const r = review(list, { marks: { a: 1 }, moved: [] }, FAJR, 800);
    expect([r.done, r.came, r.top]).toEqual([1, 2, 60]);
    expect(r.share).toBeCloseTo(60 / 90);
    expect(r.left.map((x) => x.id)).toEqual(["c"]);
    expect(review(list, { marks: { a: 1 }, moved: ["c"] }, FAJR, 800).left).toEqual([]);
    expect(review(list, { marks: {}, moved: [] }, FAJR, null).came).toBe(3);
  });
});

describe("the tips", () => {
  const ids = (list: Block[], level: (h: number) => 1 | 2 | 3 | null = () => null) => tipsFor(list, level).map((x) => x.id);
  it("says something only when it fits this plan", () => {
    expect(ids([b("نوم", 1290, 330, { level: 3 })])).toEqual([]);
    expect(ids([b("نوم", 60, 285)])).toContain("sleep");
    expect(ids([b("مذاكرة", 600, 780)])).toContain("long");
    expect(ids([b("المدرسة", 420, 800)])).not.toContain("long");
    expect(ids([b("ألعاب", 600, 660, { level: 3 })], (h) => (h === 10 ? 1 : null))).toContain("prime");
    expect(ids([b("ألعاب", 600, 660, { level: 3 })], (h) => (h === 11 ? 1 : null))).not.toContain("prime");
    expect(ids([b("مشروعي", 600, 660, { level: 1 })])).toContain("cue");
    expect(ids([b("مشروعي", 600, 660, { level: 1, cue: "بعد الفطور" })])).not.toContain("cue");
  });
  it("every tip says why, and says when it is not a study", () => {
    for (const x of tipsFor([b("ن", 600, 800, { level: 1, habitId: "h" }), b("نوم", 60, 285), b("لعب", 900, 960, { level: 3 })], () => 1)) expect(x.why.length).toBeGreaterThan(10);
    expect(readFileSync("src/components/mahdi/day-plan/DayPlanView.tsx", "utf8")).toContain("نصيحة عملية، مب دراسة");
  });
});

describe("the ready days", () => {
  it("fit round the prayers in winter and in summer, with no clash and with sleep", () => {
    for (const pray of [{ fajr: 300, dhuhr: 705, maghrib: 1030 }, { fajr: 195, dhuhr: 700, maghrib: 1130 }, { fajr: 275, dhuhr: 690, maghrib: 1075 }])
      for (const tp of TEMPLATES) {
        const list = templateBlocks(tp.id, pray).map((d, k) => b(`t${k}`, d.from, d.to, d));
        expect(list.length, tp.id).toBeGreaterThan(5);
        for (const x of list) for (const y of list) if (x !== y) expect(clashes(x, y), `${x.title} / ${y.title}`).toBe(false);
        expect(list.some((x) => x.title === "نوم")).toBe(true);
        expect(list.some((x) => x.title === "صلاة المغرب والعشاء" && x.from === pray.maghrib)).toBe(true);
      }
  });
});

describe("a school day", () => {
  it("has 8 hours of sleep with the nap, wherever Fajr leaves room for it (never under 7)", () => {
    // Fajr and Maghrib in al-Ahsa from September to May
    for (const [fajr, maghrib] of [[245, 1090], [270, 1050], [292, 1046], [305, 1040], [300, 1065], [260, 1085], [215, 1100]] as const) {
      const list = templateBlocks("school", { fajr, dhuhr: 700, maghrib }).map((d, k) => b(`t${k}`, d.from, d.to, d));
      expect(balance(list).sleep, `${fajr}`).toBeGreaterThanOrEqual(fajr < 250 ? 420 : 480);
      expect(list.map((x) => x.title)).toContain("وقت الأهل");
      expect(tipsFor(list, () => null).map((x) => x.id)).not.toContain("sleep");
    }
  });
});

describe("what is sent is checked", () => {
  it("keeps only what a day can hold", () => {
    const d = cleanDay({ hours: { 5: 1, 24: 1, 7: 9, 8: 0 }, blocks: [b("good", 1, 2), { id: "bad!" }, b("zero", 5, 5), b("over", 1, 5000)], marks: { good: 1, x: 3 }, off: ["abcd", 4], moved: "x" });
    expect(d.hours).toEqual({ 5: 1, 8: 0 });
    expect(d.blocks.map((x) => x.id)).toEqual(["good"]);
    expect(d.marks).toEqual({ good: 1 });
    expect(d.off).toEqual(["abcd"]);
    expect(d.moved).toEqual([]);
    expect(cleanDay(null)).toEqual(EMPTY_DAY);
  });
  it("a repeating block needs its days and its first day", () => {
    const r = cleanRoutine({ hours: { 3: 0, 4: 2 }, blocks: [{ ...b("rrrr", 1, 2, { days: [1, 1, 9] }), since: DAY }, { ...b("none", 1, 2), since: DAY }, b("bare", 1, 2, { days: [1] })] });
    expect(r.hours).toEqual({ 4: 2 });
    expect(r.blocks).toEqual([{ ...b("rrrr", 1, 2, { days: [1] }), since: DAY, until: null }]);
  });
  it("the tables are open to their owner only", () => {
    const sql = readFileSync("supabase/migrations/0147_mahdi_day_plan.sql", "utf8");
    expect(sql.match(/enable row level security/g)).toHaveLength(2);
    expect(sql.match(/with check \(user_id = \(select auth\.uid\(\)\)\)/g)).toHaveLength(2);
  });
});

// «يصير بينهم ترابط: اللي يحطه في المهام ينحط في الساعات، واللي يحطه في الساعات ينحط في المهام» (the owner, 30 December 2026)
describe("the hours, the tasks, the priorities and the habits", () => {
  const link = (id: string, title: string, more: Partial<TaskLink> = {}): TaskLink => ({ id, kind: "task", title, from: null, ...more });
  const plan = (blocks: Block[], doc: Partial<Plan["doc"]> = {}, routine: Partial<Plan["routine"]> = {}): Plan => ({ doc: { ...EMPTY_DAY, blocks, ...doc }, routine: { ...EMPTY_ROUTINE, ...routine } });
  const ops = (p: Plan, day = DAY) => linkOps(p, day, DAY, FAJR).map((o) => (o.do === "add" ? `add ${o.kind} ${o.block.id}` : o.do === "edit" ? `edit ${o.link.id} ${o.title ?? "-"} ${o.at ?? "-"}` : `drop ${o.link.id}`));

  it("a new thing goes to the list its colour says, and prayer, sleep, rest and habits stay in the hours", () => {
    expect(listOf(b("مراجعة", 1, 2, { level: 1 }), true)).toBe("priority");
    expect(listOf(b("اتصال", 1, 2), true)).toBe("task");
    expect(listOf(b("راحة", 1, 2, { level: 3 }), true)).toBeNull();
    expect(listOf(b("نوم", 1, 2, { level: 1 }), true)).toBeNull();
    expect(listOf(b("صلاة الظهر", 1, 2, { level: 1 }), true)).toBeNull();
    expect(listOf(b("قرآن", 1, 2, { habitId: "h-quran" }), true)).toBeNull();
    expect(listOf(b("قرآن", 1, 2, { habitId: "h-quran", level: 1 }), true)).toBe("priority");
    expect(listOf(b("مراجعة", 1, 2, { level: 1 }), false)).toBeNull();
  });
  it("brings the lists to what the hours are: once, and again only for what changed", () => {
    const one = b("call", 600, 630, { list: "task" });
    expect(ops(plan([one, b("rest", 700, 730)]))).toEqual(["add task call"]);
    const tied = linkTo(plan([one]), "call", link("T1", "call"));
    expect(ops(tied)).toEqual([]);
    expect(ops(putBlock(tied, { ...one, title: "نادي" }, DAY, id))).toEqual(["edit T1 نادي -"]);
    // a task with no time of its own is not given one (a time there is a bell on the phone)
    expect(ops(putBlock(tied, { ...one, from: 660, to: 690 }, DAY, id))).toEqual([]);
    expect(ops(putBlock(linkTo(tied, "call", link("T1", "call", { from: 600 })), { ...one, from: 660, to: 690 }, DAY, id))).toEqual(["edit T1 - 660"]);
    expect(ops(dropBlock(tied, "call", DAY, "day"))).toEqual(["drop T1"]);
    expect(ops(putBlock(tied, { ...one, list: "priority" }, DAY, id))).toEqual(["drop T1", "add priority call"]);
    expect(ops(putBlock(tied, { ...one, list: null }, DAY, id))).toEqual(["drop T1"]);
  });
  it("what is done, moved on, past, or not of its day yet makes no task", () => {
    const one = b("call", 600, 630, { list: "task" });
    expect(ops(plan([one], { marks: { call: 1 } }))).toEqual([]);
    expect(ops(plan([one], { moved: ["call"] }))).toEqual([]);
    expect(ops(plan([one]), "2026-11-02")).toEqual([]);
    expect(ops(plan([one]), "2026-11-04")).toEqual(["add task call"]);
    expect(ops(plan([{ ...one, list: "priority" }]), "2026-11-04")).toEqual([]);
    const daily = { ...one, days: [0, 1, 2, 3, 4, 5, 6], since: "2026-11-01" as const, until: null };
    expect(ops(plan([], {}, { blocks: [daily] }))).toEqual(["add task call"]);
    expect(ops(plan([], {}, { blocks: [daily] }), "2026-11-04")).toEqual([]);
  });
  it("the task follows its block when the block gets a new id", () => {
    const daily = { ...b("call", 600, 630, { list: "task", days: [0, 1, 2, 3, 4, 5, 6] }), since: "2026-11-01" as const, until: null };
    const p = linkTo(plan([], { marks: { call: 1 }, gave: { call: 3 } }, { blocks: [daily] }), "call", link("T1", "call"));
    const today = putBlock(p, { ...daily, days: [], from: 640, to: 670 }, DAY, () => "todays");
    expect(today.doc.links).toEqual({ todays: link("T1", "call") });
    expect(today.doc.marks).toEqual({ todays: 1 });
    expect(today.doc.gave).toEqual({ todays: 3 });
    expect(ops(today)).toEqual([]);
  });
  it("«تراجع» brings the hours back without losing or doubling a task", () => {
    const one = b("call", 600, 630, { list: "task" });
    // a block added, its task made, then undone: the task goes
    const added = linkTo(plan([one]), "call", link("T1", "call"));
    expect(ops(undoTo(added, plan([])))).toEqual(["drop T1"]);
    // removed, its task removed too, then undone: the task comes back
    const gone = linkTo(dropBlock(added, "call", DAY, "day"), "call", null);
    expect(ops(undoTo(gone, added))).toEqual(["add task call"]);
    // undone before its task was touched: nothing to do
    expect(ops(undoTo(dropBlock(added, "call", DAY, "day"), added))).toEqual([]);
    // it had another id meanwhile
    expect(undoTo(plan([], { links: { other: link("T1", "call") } }), added).doc.links).toEqual({ call: link("T1", "call") });
  });
  it("«تم» is one, whichever side it was said from", () => {
    const read = b("read", 600, 630, { habitId: "h" });
    const again = b("again", 900, 930, { habitId: "h" });
    const call = b("call", 700, 730);
    const seen = (marks: Record<string, 1 | -1>, h: HabitState, ticked = false) =>
      marksWith([read, again, call], { marks, links: { call: link("T1", "call") } }, () => h, (id) => ticked && id === "T1");
    expect(seen({}, "none")).toEqual({});
    expect(seen({}, "full", true)).toEqual({ read: 1, again: 1, call: 1 });
    // one of its two times marked here: the other waits for its own
    expect(seen({ read: 1 }, "full")).toEqual({ read: 1 });
    expect(seen({ read: 1 }, "some")).toEqual({ read: 1 });
    // emptied in the habits: open again
    expect(seen({ read: 1 }, "none")).toEqual({});
    // a habit by the week can't say: the mark stands
    expect(seen({ read: 1, call: -1 }, null)).toEqual({ read: 1, call: -1 });
    expect(seen({ call: -1 }, "none", true)).toEqual({ call: 1 });
  });
  it("things put in before the tie are tied: the habit by its name, the list by its colour", () => {
    const habits = [{ id: "h-night", name: "صلاة الليل" }, { id: "h-walk", name: "المشي" }];
    expect(habitNamed("صلاه  اللّيل", habits)).toBe("h-night");
    expect(habitNamed("صلاة الليل والوتر", habits)).toBeNull();
    expect(habitNamed("  ", habits)).toBeNull();
    const old = plan([b("درس حوزة", 1080, 1140), b("مهم", 900, 930, { level: 1 }), b("ألعاب", 960, 990, { level: 3 }), b("صلاة الليل", 1230, 1240), b("المدرسة", 405, 795), b("chosen", 1000, 1010, { list: null })], {}, { blocks: [{ ...b("المشي", 1150, 1170, { days: [2] }), since: DAY, until: null }] });
    const now = adopt(old, DAY, DAY, habits);
    expect(now.doc.blocks.map((x) => [x.list, x.habitId])).toEqual([["task", null], ["priority", null], [null, null], [null, "h-night"], [null, null], [null, null]]);
    expect(now.routine.blocks[0]).toMatchObject({ list: null, habitId: "h-walk" });
    expect(linkOps(now, DAY, DAY, FAJR).map((o) => o.do === "add" && [o.block.title, o.kind])).toEqual([["درس حوزة", "task"], ["مهم", "priority"]].sort((x, y) => old.doc.blocks.find((q) => q.title === x[0])!.from - old.doc.blocks.find((q) => q.title === y[0])!.from));
    // once, and never a day that passed
    expect(adopt(now, DAY, DAY, habits)).toBe(now);
    expect(adopt(old, DAY, "2026-11-04", habits)).toBe(old);
    // the lists are off, or it is done already: it stays as it is
    expect(adopt(plan([b("x", 900, 930)], {}, { auto: { out: false, in: true } }), DAY, DAY, habits).doc.blocks[0].list).toBeNull();
    expect(adopt(plan([b("المشي", 900, 930)], { marks: { المشي: 1 } }), DAY, DAY, habits).doc.blocks[0].habitId).toBeNull();
  });
  it("every piece of a ready day is known, so none becomes a task", () => {
    for (const pray of [{ fajr: 200, dhuhr: 700, maghrib: 1130 }, { fajr: 310, dhuhr: 710, maghrib: 1010 }, { fajr: 290, dhuhr: 710, maghrib: 1060 }]) {
      for (const tp of TEMPLATES) for (const d of templateBlocks(tp.id, pray)) expect(READY_TITLES.has(d.title), d.title).toBe(true);
    }
  });
  it("what is in the hours and in the lists brings its card to the home", () => {
    const none = { priority: false, task: false };
    expect(withTied(["growth", "habits", "reading", "quick"], none)).toEqual(["growth", "habits", "reading", "quick"]);
    expect(withTied(["growth", "habits", "reading", "quick"], { priority: true, task: true })).toEqual(["growth", "habits", "reading", "priorities", "tasks", "quick"]);
    expect(withTied(["growth", "priorities", "daily", "quick"], { priority: true, task: true })).toEqual(["growth", "priorities", "tasks", "daily", "quick"]);
    expect(withTied(["week"], { priority: false, task: true })).toEqual(["week", "tasks"]);
    expect(withTied(["tasks", "quick"], { priority: true, task: true })).toEqual(["tasks", "priorities", "quick"]);
  });
  it("«تم» gives a habit what was really done, and taking it back takes only that", () => {
    const say = (measure: "check" | "count" | "amount", unit: string, goal: number | null, had: number, done = true, gave?: number) => habitValue({ measure, unit, goal, had, minutes: 20, done, gave });
    expect(say("check", "", 1, 0)).toBe(1);
    expect(say("check", "", 1, 1, false)).toBe(0);
    // minutes: as long as it took
    expect(say("amount", "دقيقة", 30, 5)).toBe(25);
    expect(say("amount", "دقايق", 30, 25, false, 20)).toBe(5);
    // five prayers, eight cups: one at a time, by the week too
    expect(say("count", "", 5, 3)).toBe(4);
    expect(say("count", "", null, 3)).toBe(4);
    expect(say("count", "", 5, 4, false, 1)).toBe(3);
    // pages, and a hundred times: the whole goal, never less than what is there
    expect(say("amount", "صفحة", 10, 4)).toBe(10);
    expect(say("amount", "صفحة", 10, 12)).toBe(12);
    expect(say("count", "", 100, 0)).toBe(100);
    // the four pages read before stay
    expect(say("amount", "صفحة", 10, 10, false, 6)).toBe(4);
    // filled from the habits and taken back here
    expect(say("amount", "صفحة", 10, 10, false)).toBe(0);
    expect(say("count", "", 5, 5, false)).toBe(4);
    // pages by the week: only the person knows
    expect(say("amount", "صفحة", null, 0)).toBeNull();
  });
  it("finds the next free place after a time", () => {
    const day = [b("x", 600, 660), b("y", 670, 700)];
    expect(nextFree(day, 610, 30, FAJR)).toEqual({ from: 700, to: 730 });
    expect(nextFree(day, 660, 10, FAJR)).toEqual({ from: 660, to: 670 });
    expect(nextFree(day, 100, 60, FAJR)).toEqual({ from: 100, to: 160 });
    expect(nextFree([b("sleep", 0, FAJR)], 1430, 30, FAJR)).toBeNull();
  });
  it("gives a task its time, or the nearest free one, never one that passed", () => {
    // 17:15–19:00 is taken and it is 17:45: a task of 18:00 does not go back to 16:45
    const day = [b("x", 1035, 1140), b("play", 1215, 1260)];
    expect(spotFor(day, 1080, 30, 1065, FAJR)).toEqual({ from: 1140, to: 1170 });
    expect(spotFor(day, 1230, 30, 1065, FAJR)).toEqual({ from: 1260, to: 1290 });
    expect(spotFor(day, 1170, 30, 1065, FAJR)).toEqual({ from: 1170, to: 1200 });
    // its time is over, or it has none: from now on
    expect(spotFor(day, 600, 30, 1065, FAJR)).toEqual({ from: 1140, to: 1170 });
    expect(spotFor(day, null, 30, 1065, FAJR)).toEqual({ from: 1140, to: 1170 });
    // another day: at its time, and with no time nowhere yet
    expect(spotFor([], 600, 30, null, FAJR)).toEqual({ from: 600, to: 630 });
    expect(spotFor([], null, 30, null, FAJR)).toBeNull();
  });
  it("keeps the ties and the habits of a challenge or a group when a day is saved", () => {
    const uuid = "3f0c1b8e-6f0a-4a57-9f0e-0d9a3f1c2b4d";
    const d = cleanDay({ blocks: [b("good", 1, 2, { habitId: `c:${uuid}`, list: "task" }), b("odd1", 3, 4, { habitId: "x:bad", list: "zzz" as never })], links: { good: link(uuid, "good", { from: 1 }), bad1: { id: uuid }, "no!": link(uuid, "x") }, gave: { good: 6, bad1: -2, bad2: "7" } });
    expect(d.blocks).toEqual([b("good", 1, 2, { habitId: `c:${uuid}`, list: "task" }), b("odd1", 3, 4)]);
    expect(d.links).toEqual({ good: link(uuid, "good", { from: 1 }) });
    expect(d.gave).toEqual({ good: 6 });
    expect(cleanRoutine({}).auto).toEqual({ out: true, in: true });
    expect(cleanRoutine({ auto: { out: false } }).auto).toEqual({ out: false, in: true });
  });
});

describe("the words and the way in", () => {
  it("tells the time and the length as people say them", () => {
    expect([clockText(0), clockText(750), clockText(995)]).toEqual(["12:00 ص", "12:30 م", "4:35 م"]);
    expect([durationText(60), durationText(120), durationText(25), durationText(75), durationText(660), durationText(5)]).toEqual(["ساعة", "ساعتين", "25 دقيقة", "ساعة و15 دقيقة", "11 ساعة", "5 دقايق"]);
  });
  it("is a part of «اليوم», with a door in «عاداتي» and a line on the home", () => {
    expect(titleOf("/mahdi/day-plan")).toBe("نظام اليوم");
    expect(titleOf("/mahdi/day/2026-11-03")).toBe("يومك");
    expect(tabOf("/mahdi/day-plan")?.label).toBe("اليوم");
    expect(parentOf("/mahdi/day-plan")).toBe("/mahdi");
    expect(DOORS.habits.some((d) => d.href === "/mahdi/day-plan")).toBe(true);
    expect(readFileSync("src/components/mahdi/HomeBoard.tsx", "utf8")).toContain("<DayPlanStrip />");
  });
  it("draws every piece without a broken number", () => {
    for (const span of [0.5, 3, 15, 180, 270, 359, 360]) expect(sector(116, 178, 10, 10 + span)).not.toMatch(/NaN|Infinity/);
  });
});
