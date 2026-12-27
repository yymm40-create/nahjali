import { beforeEach, describe, expect, it, vi } from "vitest";

// a gift opened on top of a running pass never starts a new fast balance (the owner, 27 December 2026)
const state = vi.hoisted(() => ({ value: { bought: [] as unknown[], extra: [] as unknown[] } }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      const rows = { data: table === "jawad_jobs" ? [] : null, error: null };
      for (const m of ["select", "eq", "not", "like", "order", "limit", "in", "gte", "lte"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: table === "jawad_settings" ? { value: state.value } : null, error: null });
      q.upsert = async (row: { value: typeof state.value }) => ((state.value = row.value), { error: null });
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve(rows).then(ok);
      return q;
    },
  }),
}));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ subTicket: async () => null, subFit: async () => null, subsToday: async () => [] }));

import { takeUnlimited, unlimitedStatus, unlimitedTicket } from "@/lib/jawad/server/unlimited";

const USER = "00000000-0000-4000-8000-000000000001";
const at = (hm: string) => Date.parse(`2026-12-27T${hm}:00+03:00`);
const iso = (hm: string) => new Date(at(hm)).toISOString();
const first = { pass: "seedance25-720", hours: 12, paidAt: iso("14:45"), paymentId: "gift:a", gift: { hours: 8 }, bonusMin: 5 };
const second = { pass: "seedance25-720-30", hours: 12, paidAt: iso("20:03"), paymentId: "gift:b", gift: { hours: 2.77 } };
const use = (paid: string, units: number, fast: boolean, ref: string) => ({ paid, cycle: 0, units, fast, at: paid, ref });
const video = { resolution: "720p", duration: 15 };
const GEN = "byteplus-seedance-2-5";

describe("a gift on top of a running pass", () => {
  beforeEach(() => {
    state.value = { bought: [first, second], extra: [use(first.paidAt, 122, true, "f"), use(first.paidAt, 27, false, "s"), use(second.paidAt, 15, true, "g")] };
  });

  it("goes on slow and free: no new fast balance, nothing from the wallet", async () => {
    const t = await unlimitedTicket(USER, GEN, video, at("21:00"));
    expect(t?.inputs).toMatchObject({ pass: "seedance25-720-30", fast: false, units: 15 });
    expect(t?.holdMs).toBe(10 * 60_000);
    // one after another until it ends, always free
    let now = at("21:00");
    for (const min of [10, 15, 20, 25]) {
      const r = await takeUnlimited(USER, GEN, video, `v${min}`, "hold", now);
      expect(r).toEqual({ free: true, holdMs: min * 60_000 });
      now += r.holdMs;
    }
  });

  it("what was left of the first pass's fast balance still goes fast", async () => {
    expect((await unlimitedTicket(USER, GEN, { resolution: "720p", duration: 8 }, at("21:00")))?.inputs).toMatchObject({ pass: "seedance25-720", fast: true });
  });

  it("the page shows the same: 8 seconds fast on the first, none on the gift", async () => {
    const s = await unlimitedStatus(USER, at("21:00"));
    expect(s.map((x) => [x.pass, x.fastLeft, x.fastCap])).toEqual([["seedance25-720", 8, 130], ["seedance25-720-30", 0, 0]]);
  });

  it("a gift on its own, another quality, or one opened after the first ended keeps its fast balance", async () => {
    state.value = { bought: [second], extra: [] };
    expect((await unlimitedTicket(USER, GEN, video, at("21:00")))?.inputs.fast).toBe(true);
    state.value = { bought: [{ ...first, pass: "seedance25-1080" }, second], extra: [] };
    expect((await unlimitedTicket(USER, GEN, video, at("21:00")))?.inputs).toMatchObject({ pass: "seedance25-720-30", fast: true });
    state.value = { bought: [{ ...first, gift: { hours: 1 }, bonusMin: 0 }, second], extra: [] };
    expect((await unlimitedTicket(USER, GEN, video, at("21:00")))?.inputs.fast).toBe(true);
  });

  it("a pass someone BOUGHT always has its own fast balance", async () => {
    state.value = { bought: [first, { ...second, gift: undefined, paymentId: "pay_1" }], extra: [use(first.paidAt, 130, true, "f"), use(first.paidAt, 30, false, "s")] };
    expect((await unlimitedTicket(USER, GEN, video, at("21:00")))?.inputs).toMatchObject({ pass: "seedance25-720-30", fast: true });
  });
});
