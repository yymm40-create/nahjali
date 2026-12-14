import { beforeEach, describe, expect, it, vi } from "vitest";

// «لامحدود» always on sale (the owner, 14 December 2026): 12 hours, a day, 3 days or a week, each with its price; every 12 hours
// a limit (fast first, then slow one after another), so a person who uses ALL of it costs us a little more than they paid
// (10% for a day, 20% for 3 days and a week) — whoever uses less leaves the margin.
const store = vi.hoisted(() => ({ rows: new Map<string, { value: unknown }>(), jobs: [] as { inputs: unknown }[] }));
const rows = (data: unknown): Record<string, unknown> => {
  const c: Record<string, unknown> = { then: (ok: (v: { data: unknown }) => unknown) => ok({ data }) };
  for (const m of ["eq", "not", "order", "limit", "gte", "lte", "in"]) c[m] = () => c;
  return c;
};
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => (table === "jawad_settings" ? { eq: (_k: string, key: string) => ({ maybeSingle: async () => ({ data: store.rows.get(key) ?? null }) }) } : rows(store.jobs)),
      upsert: async (row: { key: string; value: unknown }) => {
        store.rows.set(row.key, { value: row.value });
        return { error: null };
      },
    }),
  }),
  listAllUsers: async () => [],
}));

import { UNLIMITED_HOURS, UNLIMITED_PASSES, cycleFast, passCovers, cycleLimit, passHours, passPrice, unlimitedPass } from "@config/jawad/unlimited";
import { generatorById } from "@config/jawad/generators";
import { DEFAULT_PRICING } from "@config/coins";
import { passTimes, unlimitedTicket, type Bought } from "@/lib/jawad/server/unlimited";

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-14T12:00:00Z");
const buy = (pass: string, hours: Bought["hours"]) => store.rows.set(`unlimited:${USER}`, { value: { bought: [{ pass, hours, paidAt: new Date(NOW).toISOString(), paymentId: "p1" }], extra: [] } });
/** a job made under the pass in this cycle */
const made = (units: number, fast: boolean, holdUntil?: string) => store.jobs.push({ inputs: { unlimited: { pass: "x", paid: new Date(NOW).toISOString(), fast, units, cycle: 0, ...(holdUntil ? { holdUntil } : {}) } } });

beforeEach(() => {
  store.rows.clear();
  store.jobs.length = 0;
});

describe("the lengths and their prices", () => {
  it("12 hours, a day, 3 days and a week; the 12 hours are half a day", () => {
    expect(UNLIMITED_HOURS).toEqual([12, 24, 72, 168]);
    const p = unlimitedPass("seedance25-720")!;
    expect([12, 24, 72, 168].map((h) => passPrice(p, h))).toEqual([125, 249, 669, 1219]);
    expect(passPrice(p, 720)).toBeNull();
  });

  it("every pass on sale is sold for all four lengths, and the longer is cheaper per day", () => {
    for (const p of UNLIMITED_PASSES) {
      expect(passHours(p), p.key).toEqual([12, 24, 72, 168]);
      expect(passPrice(p, 72)! / 3, p.key).toBeLessThan(p.price24);
      expect(passPrice(p, 168)! / 7, p.key).toBeLessThan(passPrice(p, 72)! / 3);
    }
  });

  it("Happy Wan is sold in its three qualities, its videos up to 45 seconds (the others 15)", () => {
    const hw = UNLIMITED_PASSES.filter((p) => p.generatorId === "happy-wan");
    expect(hw.map((p) => p.quality).sort()).toEqual(["1080p", "480p", "720p"]);
    for (const p of hw) {
      expect(passCovers(p, "happy-wan", { resolution: p.quality, duration: 45 })).toBe(true);
      expect(passCovers(p, "happy-wan", { resolution: p.quality, duration: 46 })).toBe(false);
    }
    expect(passCovers(unlimitedPass("wan30-720")!, "wan-3-0", { resolution: "720p", duration: 16 })).toBe(false);
  });

  it("a person who uses the WHOLE limit every cycle costs us at most ~10% (a day) or ~20% (3 days, a week) over the price", () => {
    for (const p of UNLIMITED_PASSES) {
      const def = generatorById(p.generatorId)!;
      const usd = def.costUsd({ settings: p.sample, refs: [], prompt: "x" } as never, def.modes[0]) as number;
      const unit = p.kind === "video" ? Number(p.sample.duration) : 1;
      for (const h of [24, 72, 168] as const) {
        const units = cycleLimit(p.kind, h) * (h / 12);
        const cost = (units / unit) * usd * DEFAULT_PRICING.usdToSar;
        const price = passPrice(p, h)!;
        const loss = 1 - price / cost;
        // (pictures are cheap enough that a day is still a profit)
        expect(loss, `${p.key} ${h}h`).toBeLessThan(h === 24 ? 0.12 : 0.22);
      }
    }
  });

  it("each cycle's limit: a day and 3 days 160 seconds or 30 pictures, a week 125 or 23; fast is never over the limit", () => {
    expect([cycleLimit("video", 24), cycleLimit("video", 72), cycleLimit("video", 168)]).toEqual([160, 160, 125]);
    expect([cycleLimit("image", 24), cycleLimit("image", 168)]).toEqual([30, 23]);
    expect(cycleFast("video", 24)).toBe(130);
    expect(cycleFast("video", 168)).toBe(125);
    expect(cycleFast("image", 168)).toBe(20);
  });

  it("a week runs a week, on 14 cycles", () => {
    const b: Bought = { pass: "seedance25-720", hours: 168, paidAt: new Date(NOW).toISOString(), paymentId: "p" };
    expect(passTimes(b, NOW + 167 * 3600_000).running).toBe(true);
    expect(passTimes(b, NOW + 168 * 3600_000).running).toBe(false);
    expect(passTimes(b, NOW + 167 * 3600_000).cycle).toBe(13);
  });
});

describe("a cycle: fast, then slow one after another, then paid as usual", () => {
  const S = { resolution: "720p", duration: 15 };

  it("fast while the fast balance covers it", async () => {
    buy("seedance25-720", 24);
    const t = await unlimitedTicket(USER, "byteplus-seedance-2-5", S, NOW + 60_000);
    expect(t?.inputs.fast).toBe(true);
    expect(t?.holdMs).toBe(0);
  });

  it("slow ones wait after the one before them, never all at once", async () => {
    buy("seedance25-720", 24);
    made(125, true);
    // the first slow one waits 10 minutes from now
    const first = await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 10 }, NOW + 60_000);
    expect(first?.inputs.fast).toBe(false);
    expect(first?.holdMs).toBe(10 * 60_000);
    // one already waiting until +40 min: the next waits 15 minutes AFTER it, not from now
    made(10, false, new Date(NOW + 40 * 60_000).toISOString());
    const next = await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 10 }, NOW + 60_000);
    expect(next?.inputs.holdUntil).toBe(new Date(NOW + 55 * 60_000).toISOString());
  });

  it("over the cycle's limit it is not covered (paid as usual)", async () => {
    buy("seedance25-720", 24);
    made(130, true);
    made(15, false);
    // 145 used of 160: a 15-second video fits, a 16th second would not
    expect(await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 15 }, NOW + 60_000)).toBeTruthy();
    made(15, false);
    expect(await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 5 }, NOW + 60_000)).toBeNull();
  });

  it("a week's cycle is all fast and stops at 125 seconds", async () => {
    buy("seedance25-720", 168);
    made(120, true);
    expect((await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 5 }, NOW + 60_000))?.inputs.fast).toBe(true);
    expect(await unlimitedTicket(USER, "byteplus-seedance-2-5", { ...S, duration: 6 }, NOW + 60_000)).toBeNull();
  });
});

describe("the pages", async () => {
  const { readFileSync } = await import("node:fs");
  it("no count-down, the lengths in the sheet, and a generator the owner has not turned on is not sold", () => {
    const kind = readFileSync("src/app/jawad-ai/unlimited/[kind]/page.tsx", "utf8");
    expect(kind).not.toContain("BigClock");
    expect(kind).toContain("g.live");
    expect(readFileSync("src/app/jawad-ai/unlimited/page.tsx", "utf8")).not.toContain("72H ONLY");
    expect(readFileSync("src/components/jawad/UnlimitedBar.tsx", "utf8")).not.toContain("endsAt");
  });
});
