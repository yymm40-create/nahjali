import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBlock, cleanRoutine, EMPTY_DAY, EMPTY_ROUTINE, ringsOn, startsNow, type Block, type DayDoc, type Routine } from "@/lib/mahdi/day-plan";

// «نظام اليوم»: a reminder when each thing in the hours starts (the owner, 30 December 2026), against a small in-memory database.

type Row = Record<string, unknown>;
const sent: { user: string; title: string; body: string; url: string; tag: string }[] = [];
const habitData = new Map<string, { habits: unknown[]; logs: Record<string, Record<string, number>> }>();

vi.mock("@/lib/mahdi/server/notify", () => ({
  pushToUser: async (_db: unknown, subs: { user_id: string }[], p: { title: string; body: string; url: string; tag: string }) => {
    sent.push({ user: subs[0].user_id, ...p });
    return 1;
  },
}));
vi.mock("@/lib/mahdi/server/bulk", async (orig) => ({ ...(await orig<object>()), addChallenges: async () => {}, loadHabitData: async (_db: unknown, ids: string[]) => new Map(ids.map((id) => [id, habitData.get(id) ?? { habits: [], logs: {} }])) }));

const PK: Record<string, string[]> = { mahdi_push_log: ["user_id", "kind", "day"] };
function makeDb(tables: Record<string, Row[]>, missing: string[] = []) {
  class Q {
    private f: ((r: Row) => boolean)[] = [];
    private op: "select" | "insert" | "delete" = "select";
    private row: Row = {};
    constructor(private t: string) {}
    select() { return this; }
    in(c: string, v: unknown[]) { this.f.push((r) => v.includes(r[c])); return this; }
    gte(c: string, v: string) { this.f.push((r) => String(r[c]) >= v); return this; }
    lte(c: string, v: string) { this.f.push((r) => String(r[c]) <= v); return this; }
    lt(c: string, v: string) { this.f.push((r) => String(r[c]) < v); return this; }
    like(c: string, v: string) { this.f.push((r) => String(r[c]).startsWith(v.replace("%", ""))); return this; }
    order() { return this; }
    range() { return this; }
    delete() { this.op = "delete"; return this; }
    insert(r: Row) { this.op = "insert"; this.row = r; return this; }
    then(ok?: (v: { data: Row[] | null; error: { code: string } | null }) => unknown, no?: (e: unknown) => unknown) {
      const done = (data: Row[] | null, code?: string) => Promise.resolve({ data, error: code ? { code } : null }).then(ok, no);
      if (missing.includes(this.t)) return done(null, "42P01");
      const rows = (tables[this.t] ??= []);
      if (this.op === "insert") {
        if (rows.some((r) => PK[this.t]?.every((k) => r[k] === this.row[k]))) return done(null, "23505");
        rows.push({ ...this.row });
        return done(null);
      }
      const hit = rows.filter((r) => this.f.every((g) => g(r)));
      if (this.op === "delete") tables[this.t] = rows.filter((r) => !hit.includes(r));
      return done(hit);
    }
  }
  return { from: (t: string) => new Q(t) } as unknown as SupabaseClient;
}

const U = "u1";
const DAY = "2026-11-03"; // Tuesday
/** Asia/Riyadh is UTC+3: at("18:00") is six in the evening there. */
const at = (hhmm: string, day = DAY) => new Date(`${day}T${hhmm}:00+03:00`);
const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const idOf = (name: string) => (/^\w+$/.test(name) ? `blk-${name}` : "blk-1");
const b = (name: string, from: string, to: string, more: Partial<Block> = {}): Block => ({ id: idOf(name), title: name, from: min(from), to: min(to), level: 2, days: [], cue: "", habitId: null, list: null, ...more });
const day = (blocks: Block[], more: Partial<DayDoc> = {}): DayDoc => ({ ...EMPTY_DAY, blocks, ...more });
const base = (doc: DayDoc | null, routine: Routine | null = null): Record<string, Row[]> => ({
  mahdi_push_subscriptions: [{ id: "s1", user_id: U, endpoint: "e", p256dh: "p", auth: "a", failures: 0 }],
  mahdi_profiles: [{ user_id: U, time_zone: "Asia/Riyadh" }],
  mahdi_notification_settings: [],
  mahdi_day_plans: doc ? [{ user_id: U, day: DAY, data: doc }] : [],
  mahdi_day_routines: routine ? [{ user_id: U, data: routine }] : [],
  mahdi_day_tasks: [],
  mahdi_push_log: [],
});
const run = async (tables: Record<string, Row[]>, now: Date, missing: string[] = []) => (await import("@/lib/mahdi/server/day-hours")).dispatchDayHours(makeDb(tables, missing), now);
const habit = (reminderTime: string | null, value: number, target = 1) => ({
  habits: [{ id: "h-quran", projectId: "p1", name: "قراءة القرآن", icon: "", category: "", notes: "", reminderTime, sortOrder: 0, versions: [{ effectiveFrom: "2026-09-01", measure: "check", target, unit: "", freq: "daily", days: [], state: "active" }] }],
  logs: (value ? { "h-quran": { [DAY]: value } } : {}) as Record<string, Record<string, number>>,
});

beforeEach(() => {
  sent.length = 0;
  habitData.clear();
});

describe("dispatchDayHours", () => {
  it("tells the person on the very minute, once, and opens the hours", async () => {
    const tables = base(day([b("درس حوزة", "18:00", "19:00")]));
    expect((await run(tables, at("17:59"))).sent).toBe(0);
    expect((await run(tables, at("18:00"))).sent).toBe(1);
    expect(sent[0]).toMatchObject({ user: U, title: "نظام اليوم", body: "حان وقت «درس حوزة»، لين 7:00 م.", url: "/mahdi/day-plan" });
    for (const m of ["18:01", "18:02", "18:03", "18:30"]) await run(tables, at(m));
    expect(sent).toHaveLength(1);
    // the log's `kind` holds 30 characters
    expect(String(tables.mahdi_push_log[0].kind).length).toBeLessThanOrEqual(30);
  });
  it("a minute the scheduler missed is made up for; much later it is not", async () => {
    expect((await run(base(day([b("درس", "18:00", "19:00")])), at("18:03"))).sent).toBe(1);
    expect((await run(base(day([b("درس", "18:00", "19:00")])), at("18:04"))).sent).toBe(0);
  });
  it("moved to a later time after it was told: told again at the new one", async () => {
    const tables = base(day([b("درس", "18:00", "19:00")]));
    await run(tables, at("18:00"));
    tables.mahdi_day_plans[0].data = day([b("درس", "18:30", "19:30")]);
    await run(tables, at("18:30"));
    expect(sent).toHaveLength(2);
  });
  it("what repeats comes on its days, not on a day it was taken off", async () => {
    const routine: Routine = { ...EMPTY_ROUTINE, blocks: [{ ...b("المشي", "19:00", "19:30", { id: "blk-walk", days: [2] }), since: "2026-11-01", until: null }] };
    expect((await run(base(null, routine), at("19:00"))).sent).toBe(1);
    expect((await run(base(day([], { off: ["blk-walk"] }), routine), at("19:00"))).sent).toBe(0);
  });
  it("nothing for what is done, silenced, moved to tomorrow, or when the reminders are off", async () => {
    const one = b("one", "18:00", "19:00");
    for (const doc of [day([one], { marks: { "blk-one": 1 } }), day([one], { marks: { "blk-one": -1 } }), day([one], { moved: ["blk-one"] }), day([{ ...one, mute: true }])]) expect((await run(base(doc), at("18:00"))).sent).toBe(0);
    expect((await run(base(day([one]), { ...EMPTY_ROUTINE, ring: false }), at("18:00"))).sent).toBe(0);
  });
  it("keeps to the quiet hours: the person's own, or 23:00 to 7:00", async () => {
    const early = day([b("early", "06:00", "06:30"), b("noon", "12:00", "12:30")]);
    expect((await run(base(early), at("06:00"))).sent).toBe(0);
    const mine = base(early);
    mine.mahdi_notification_settings = [{ user_id: U, quiet_start: "11:00:00", quiet_end: "13:00:00", habit_reminders: true }];
    expect((await run(mine, at("06:00"))).sent).toBe(1);
    expect((await run(mine, at("12:00"))).sent).toBe(0);
  });
  it("a habit already done today is left alone; one still open is told", async () => {
    const doc = day([b("قراءة القرآن", "18:00", "18:30", { habitId: "h-quran" })]);
    habitData.set(U, habit(null, 1));
    expect((await run(base(doc), at("18:00"))).sent).toBe(0);
    habitData.set(U, habit(null, 0));
    expect((await run(base(doc), at("18:00"))).sent).toBe(1);
  });
  it("never twice for one moment: a habit or a task with its own bell at that minute is told by it", async () => {
    const doc = day([b("قراءة القرآن", "18:00", "18:30", { habitId: "h-quran" })]);
    habitData.set(U, habit("18:00:00", 0));
    expect((await run(base(doc), at("18:00"))).sent).toBe(0);
    habitData.set(U, habit("20:00:00", 0));
    expect((await run(base(doc), at("18:00"))).sent).toBe(1);

    const tied = day([b("درس", "18:00", "19:00", { list: "task" })], { links: { "blk-1": { id: "task-1", kind: "task", title: "درس", from: null } } });
    const task = (at_time: string | null, done_at: string | null) => ({ ...base(tied), mahdi_day_tasks: [{ id: "task-1", at_time, done_at }] });
    expect((await run(task("18:00:00", null), at("18:00"))).sent).toBe(0);
    expect((await run(task(null, "2026-11-03T10:00:00Z"), at("18:00"))).sent).toBe(0);
    expect((await run(task(null, null), at("18:00"))).sent).toBe(1);
  });
  it("the night after belongs to the day it ends: 1:00 is told from yesterday's hours, not from today's morning", async () => {
    const tables = base(day([b("late", "01:00", "01:30")]));
    tables.mahdi_notification_settings = [{ user_id: U, quiet_start: "03:00", quiet_end: "04:00", habit_reminders: true }];
    expect((await run(tables, at("01:00", "2026-11-03"))).sent).toBe(0);
    expect((await run(tables, at("01:00", "2026-11-04"))).sent).toBe(1);
  });
  it("sends nothing when it can't be claimed, and nothing without the tables or a device", async () => {
    const doc = day([b("one", "18:00", "19:00")]);
    expect((await run(base(doc), at("18:00"), ["mahdi_push_log"])).sent).toBe(0);
    expect((await run(base(doc), at("18:00"), ["mahdi_day_plans"])).sent).toBe(0);
    expect((await run({ ...base(doc), mahdi_push_subscriptions: [] }, at("18:00"))).sent).toBe(0);
  });
  it("clears its own old claims, and only its own", async () => {
    const tables = base(null);
    tables.mahdi_push_log = [{ user_id: U, kind: "day:old", day: "2026-10-20" }, { user_id: U, kind: "comeback", day: "2026-10-20" }, { user_id: U, kind: "day:new", day: DAY }];
    await run(tables, at("18:17"));
    expect(tables.mahdi_push_log.map((r) => r.kind)).toEqual(["comeback", "day:new"]);
  });
});

describe("the reminder's own choices", () => {
  it("are on until the person says otherwise, and are kept", () => {
    expect(cleanRoutine({}).ring).toBe(true);
    expect(cleanRoutine({ ring: false }).ring).toBe(false);
    expect(cleanBlock({ ...b("abcd", "10:00", "11:00"), mute: true })?.mute).toBe(true);
    expect(cleanBlock({ ...b("abcd", "10:00", "11:00"), mute: false })).not.toHaveProperty("mute");
  });
  it("a day's list of what rings leaves out what has a bell of its own", () => {
    const plan = { doc: day([b("one", "10:00", "11:00"), b("two", "12:00", "13:00")]), routine: EMPTY_ROUTINE };
    expect(ringsOn(plan, DAY, 290, {}, (x) => x.title === "one").map((x) => x.title)).toEqual(["two"]);
  });
  it("starts now: at its minute, a little late, never before and never across the day's start", () => {
    expect([599, 600, 603, 604].map((m) => startsNow({ from: 600 }, m, 290, 3))).toEqual([false, true, true, false]);
    // 4:49 is the end of the day that starts at 4:50
    expect(startsNow({ from: 289 }, 291, 290, 3)).toBe(false);
  });
});
