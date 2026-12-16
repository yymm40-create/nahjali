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

import { UNLIMITED_HOURS, UNLIMITED_PASSES, cycleFast, passCovers, passScale, cycleLimit, passHours, passPrice, unlimitedPass } from "@config/jawad/unlimited";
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
    expect(UNLIMITED_HOURS).toEqual([12, 24, 72, 168, 720]);
    const p = unlimitedPass("seedance25-720")!;
    expect([12, 24, 72, 168, 720].map((h) => passPrice(p, h))).toEqual([125, 249, 669, 1219, 4489]);
    expect(passPrice(p, 1000)).toBeNull();
  });

  it("every pass on sale is sold for all four lengths, and the longer is cheaper per day", () => {
    for (const p of UNLIMITED_PASSES) {
      expect(passHours(p), p.key).toEqual([12, 24, 72, 168, 720]);
      expect(passPrice(p, 72)! / 3, p.key).toBeLessThan(p.price24);
      expect(passPrice(p, 168)! / 7, p.key).toBeLessThan(passPrice(p, 72)! / 3);
      expect(passPrice(p, 720)! / 30, p.key).toBeLessThan(passPrice(p, 168)! / 7);
    }
  });

  it("a generator that makes more than 15 seconds is sold for 30 (45) too, its limit and price in proportion", () => {
    const base = unlimitedPass("seedance25-720")!;
    const long = unlimitedPass("seedance25-720-30")!;
    expect(passScale(base)).toBe(1);
    expect(passScale(long)).toBe(2);
    expect([12, 24, 72, 168].map((h) => passPrice(long, h))).toEqual([250, 499, 1339, 2439]);
    expect(passPrice(long, 720)).toBe(8979);
    expect(cycleLimit("video", 24, passScale(long))).toBe(320);
    expect(cycleFast("video", 24, passScale(long))).toBe(260);
    // who makes what: Seedance 2.5 and Wan 3.0 up to 30 seconds, Happy Wan up to 45, Seedance 2.0 and pictures only the one
    const longest = (id: string) => Math.max(...UNLIMITED_PASSES.filter((p) => p.generatorId === id).map((p) => p.maxSec ?? 15));
    expect(longest("byteplus-seedance-2-5")).toBe(30);
    expect(longest("wan-3-0")).toBe(30);
    expect(longest("happy-wan")).toBe(45);
    expect(longest("byteplus-seedance-2-0")).toBe(15);
    expect(longest("openai-gpt-image-2-6")).toBe(15);
    // a 30-second video is covered by the 30-second pass, not by the 15-second one
    expect(passCovers(long, "byteplus-seedance-2-5", { resolution: "720p", duration: 30 })).toBe(true);
    expect(passCovers(long, "byteplus-seedance-2-5", { resolution: "720p", duration: 31 })).toBe(false);
    expect(passCovers(base, "byteplus-seedance-2-5", { resolution: "720p", duration: 16 })).toBe(false);
    // the longest video a generator makes is as long as the generator allows
    for (const p of UNLIMITED_PASSES.filter((x) => x.kind === "video" && x.maxSec)) {
      const dur = generatorById(p.generatorId)!.options.find((o) => o.key === "duration") as { max?: number } | undefined;
      expect(p.maxSec!, p.key).toBeLessThanOrEqual(dur?.max ?? 0);
    }
  });

  it("PixVerse V7 is sold in 480p and 1080p, for 30 and for 60 seconds (a whole minute), its limit and price in proportion", () => {
    const pv = UNLIMITED_PASSES.filter((p) => p.generatorId === "pixverse-v7");
    expect(pv.map((p) => `${p.quality}/${p.maxSec}`).sort()).toEqual(["1080p/30", "1080p/60", "480p/30", "480p/60"]);
    const min = unlimitedPass("pixverse7-480-60")!;
    expect([12, 24, 72, 168].map((h) => passPrice(min, h))).toEqual([80, 159, 439, 759]);
    expect(passScale(min)).toBe(4);
    expect(cycleLimit("video", 24, passScale(min))).toBe(640);
    expect(passCovers(min, "pixverse-v7", { resolution: "480p", duration: 60 })).toBe(true);
    expect(passCovers(min, "pixverse-v7", { resolution: "720p", duration: 60 })).toBe(false);
    expect(passCovers(unlimitedPass("pixverse7-1080-30")!, "pixverse-v7", { resolution: "1080p", duration: 31 })).toBe(false);
  });

  it("Nano Banana 3 is sold in 1K + 2K and in 4K (never 8K), a day / 3 days / a week", () => {
    const nb = UNLIMITED_PASSES.filter((p) => p.generatorId === "google-nano-banana-3");
    expect(nb.map((p) => `${p.quality}:${[p.price24, p.price72, p.price168].join("/")}`).sort()).toEqual(["1K + 2K:19/39/69", "4K:29/79/139"]);
    const p2 = unlimitedPass("nano3-2k")!;
    expect(passCovers(p2, "google-nano-banana-3", { resolution: "1K", count: 1 })).toBe(true);
    expect(passCovers(p2, "google-nano-banana-3", { resolution: "2K", count: 1 })).toBe(true);
    expect(passCovers(p2, "google-nano-banana-3", { resolution: "4K", count: 1 })).toBe(false);
    expect(passCovers(unlimitedPass("nano3-4k")!, "google-nano-banana-3", { resolution: "8K", count: 1 })).toBe(false);
  });

  it("Happy Wan is sold in its three qualities, for 15, 30 and 45 seconds", () => {
    const hw = UNLIMITED_PASSES.filter((p) => p.generatorId === "happy-wan");
    expect(hw).toHaveLength(9);
    expect([...new Set(hw.map((p) => p.quality))].sort()).toEqual(["1080p", "480p", "720p"]);
    for (const p of hw) {
      expect(passCovers(p, "happy-wan", { resolution: p.quality, duration: p.maxSec ?? 15 })).toBe(true);
      expect(passCovers(p, "happy-wan", { resolution: p.quality, duration: (p.maxSec ?? 15) + 1 })).toBe(false);
    }
    expect(passCovers(unlimitedPass("wan30-720")!, "wan-3-0", { resolution: "720p", duration: 16 })).toBe(false);
  });

  it("a person who uses the WHOLE limit every cycle costs us at most ~10% (a day) or ~20% (3 days, a week) over the price", () => {
    for (const p of UNLIMITED_PASSES) {
      const def = generatorById(p.generatorId)!;
      const usd = def.costUsd({ settings: p.sample, refs: [], prompt: "x" } as never, def.modes[0]) as number;
      const unit = p.kind === "video" ? Number(p.sample.duration) : 1;
      for (const h of [24, 72, 168, 720] as const) {
        const units = cycleLimit(p.kind, h, passScale(p)) * (h / 12);
        const cost = (units / unit) * usd * DEFAULT_PRICING.usdToSar;
        const price = passPrice(p, h)!;
        const loss = 1 - price / cost;
        // (pictures are cheap enough that a day is still a profit)
        expect(loss, `${p.key} ${h}h`).toBeLessThan(h === 24 ? 0.12 : h === 720 ? 0.04 : 0.22);
      }
    }
  });

  it("each cycle's limit: a day and 3 days 160 seconds or 30 pictures, a week 125 or 23; fast is never over the limit", () => {
    expect([cycleLimit("video", 24), cycleLimit("video", 72), cycleLimit("video", 168), cycleLimit("video", 720)]).toEqual([160, 160, 125, 88]);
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
