import { beforeEach, describe, expect, it, vi } from "vitest";

// The owner gives a person «لامحدود» for a few hours (the owner, 4 Dec 2026: «افتح لها ساعتين لامحدود سيدنس 2.5 في جميع
// فروع الموقع»): no payment, no income, and the same pass everywhere a pass works.
const store = vi.hoisted(() => ({ rows: new Map<string, { value: unknown }>() }));
// a chain that answers any filter (eq, not, order…) and, awaited, gives no rows
const rows = (data: unknown): Record<string, unknown> => {
  const c: Record<string, unknown> = { then: (ok: (v: { data: unknown }) => unknown) => ok({ data }) };
  for (const m of ["eq", "not", "order", "limit", "gte", "lte", "in"]) c[m] = () => c;
  return c;
};
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => (table === "jawad_settings" ? { eq: (_k: string, key: string) => ({ maybeSingle: async () => ({ data: store.rows.get(key) ?? null }) }) } : rows([])),
      upsert: async (row: { key: string; value: unknown }) => {
        store.rows.set(row.key, { value: row.value });
        return { error: null };
      },
    }),
  }),
  listAllUsers: async () => [],
}));

import { giftPass, passTimes, unlimitedTicket, type Bought } from "@/lib/jawad/server/unlimited";

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-04T12:00:00Z");
const bought = () => ((store.rows.get(`unlimited:${USER}`)?.value as { bought: Bought[] } | undefined)?.bought ?? []);

beforeEach(() => store.rows.clear());

describe("a pass the owner gives", () => {
  it("runs for the hours given and stops, on its first cycle, from now", async () => {
    const out = await giftPass(USER, ["seedance25-720", "seedance25-480"], 2, NOW);
    expect(out).toHaveLength(2);
    for (const g of bought()) {
      expect(g.paymentId.startsWith("gift:")).toBe(true);
      expect(g.gift).toEqual({ hours: 2 });
      expect(passTimes(g, NOW + 3600_000).running).toBe(true);
      expect(passTimes(g, NOW + 119 * 60_000).running).toBe(true);
      expect(passTimes(g, NOW + 121 * 60_000).running).toBe(false);
      expect(passTimes(g, NOW + 3600_000).cycle).toBe(0);
    }
    // it ends at the hours given, not at the 12 of a bought pass
    expect(new Date(out[0].until).toISOString()).toBe("2026-12-04T14:00:00.000Z");
  });

  it("covers the generator in both qualities (a pass covers a job only in its own quality)", async () => {
    await giftPass(USER, ["seedance25-720", "seedance25-480"], 2, NOW);
    for (const resolution of ["720p", "480p"]) {
      const t = await unlimitedTicket(USER, "byteplus-seedance-2-5", { resolution, duration: 10 }, NOW + 60_000);
      expect(t, resolution).toBeTruthy();
    }
    // another generator is not covered
    expect(await unlimitedTicket(USER, "byteplus-seedance-2-0", { resolution: "720p", duration: 10 }, NOW + 60_000)).toBeNull();
  });

  it("two passes given together are told apart (their purchase times differ)", async () => {
    await giftPass(USER, ["seedance25-720", "seedance25-480"], 2, NOW);
    const at = bought().map((b) => b.paidAt);
    expect(new Set(at).size).toBe(2);
  });

  it("refuses a pass already running (add minutes to it), an unknown pass, no hours and too many hours", async () => {
    await giftPass(USER, ["seedance25-720"], 2, NOW);
    await expect(giftPass(USER, ["seedance25-720"], 2, NOW + 60_000)).rejects.toThrow(/شغّال/);
    await expect(giftPass(USER, ["nope"], 2, NOW)).rejects.toThrow();
    await expect(giftPass(USER, ["seedance25-480"], 0, NOW)).rejects.toThrow();
    await expect(giftPass(USER, ["seedance25-480"], 49, NOW)).rejects.toThrow();
    await expect(giftPass(USER, [], 2, NOW)).rejects.toThrow();
    await expect(giftPass("not-an-id", ["seedance25-480"], 2, NOW)).rejects.toThrow();
  });
});

describe("the owner's page and route", async () => {
  const { readFileSync } = await import("node:fs");
  it("the route gives by email, and the page has the form that calls it", () => {
    const route = readFileSync("src/app/api/jawad/admin/unlimited/route.ts", "utf8");
    expect(route).toContain('b.action === "gift"');
    expect(route).toContain("requireJawadOwner()");
    expect(readFileSync("src/app/jawad-ai/admin/unlimited/page.tsx", "utf8")).toContain("<GiftPass options={giftOptions} />");
    expect(readFileSync("src/app/jawad-ai/admin/unlimited/RoomActions.tsx", "utf8")).toContain('action: "gift"');
  });
  it("a gift is never counted as an income", () => {
    expect(readFileSync("src/lib/jawad/server/unlimited.ts", "utf8")).toContain("priceSar: b.gift ? 0 : (passPrice(pass, b.hours) ?? 0)");
  });
});
