import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  balance, blockAt, blocksOn, clashes, clashWith, cleanDay, cleanRoutine, clockText, dropBlock, durationText, EMPTY_DAY, EMPTY_ROUTINE, freeSlots, hourGone, hourLevel, inHour, lengthOf, nearestFree, nextAfter, paintHour, putBlock, review, runOn,
  templateBlocks, TEMPLATES, tipsFor, type Block, type Plan,
} from "@/lib/mahdi/day-plan";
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
