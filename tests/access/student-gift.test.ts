import { beforeEach, describe, expect, it, vi } from "vitest";
import { codeWelcome, perksByCodes, type CodeRow, type CodeUse } from "@config/access";
import { fakeDb } from "../mahdi/fake-db";

// A code's free limit inside «الطالب الذكي» (migration 0146): per account, for the code's time, spent before the wallet and
// never passed; any doubt means the wallet's ordinary price.

const NOW = Date.parse("2026-12-23T12:00:00Z");
const HOUR = 3600_000;
const code = (o: Partial<CodeRow> = {}): CodeRow => ({ id: "c", label: "ريل", code: "TESTCODE", perms: ["student"], expiresAt: null, validHours: 24, maxUses: null, enabled: true, unlimited: false, giftSar: 0, atCost: false, claudeModel: null, videoGens: null, studentGift: 500, ...o });
const use = (codeId = "c", ago = 0): CodeUse => ({ codeId, email: "a@b.co", at: new Date(NOW - ago).toISOString() });

describe("what the code gives", () => {
  it("24 hours from each person's own entry, or until one fixed end for everyone", () => {
    expect(perksByCodes([code()], [use("c", HOUR)], NOW).student).toEqual({ cap: 500, since: new Date(NOW - HOUR).toISOString(), until: new Date(NOW + 23 * HOUR).toISOString() });
    const end = new Date(NOW + 2 * HOUR).toISOString();
    expect(perksByCodes([code({ validHours: null, expiresAt: end })], [use()], NOW).student?.until).toBe(end);
    // both set: the nearer end
    expect(perksByCodes([code({ expiresAt: end })], [use()], NOW).student?.until).toBe(end);
  });
  it("nothing after its time, when it is off, or for someone who did not enter it", () => {
    expect(perksByCodes([code()], [use("c", 24 * HOUR)], NOW).student).toBeUndefined();
    expect(perksByCodes([code({ enabled: false })], [use()], NOW).student).toBeUndefined();
    expect(perksByCodes([code()], [], NOW).student).toBeUndefined();
    expect(perksByCodes([code({ studentGift: 0 })], [use()], NOW).student).toBeUndefined();
  });
  it("two codes are never added together: the bigger one", () => {
    expect(perksByCodes([code(), code({ id: "d", studentGift: 900 })], [use(), use("d")], NOW).student?.cap).toBe(900);
  });
  it("says so when it is entered", () => {
    const line = codeWelcome(code())[0];
    expect(line).toContain("¤5");
    expect(line).toContain("24 ساعة");
    expect(codeWelcome(code({ studentGift: 0 })).join(" ")).not.toContain("حد مجاني");
  });
});

const h = vi.hoisted(() => ({ db: null as unknown, perks: {} as { student?: { cap: number; since: string; until: string | null } } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.db }));
vi.mock("@/lib/access", async (orig) => ({ ...(await orig<typeof import("@/lib/access")>()), perksOf: async () => h.perks }));

describe("what is left of it", () => {
  const user = { id: "u1", email: "a@b.co" };
  let t: ReturnType<typeof fakeDb>["tables"];
  beforeEach(() => {
    const f = fakeDb();
    h.db = f.db;
    t = f.tables;
    const since = new Date(Date.now() - HOUR).toISOString();
    h.perks = { student: { cap: 500, since, until: new Date(Date.now() + HOUR).toISOString() } };
    t.site_free_usage = [
      { user_id: "u1", ref: "old", label: "الطالب الذكي · قراءة", halalas: 400, created_at: new Date(Date.now() - 5 * HOUR).toISOString() },
      { user_id: "u1", ref: "img", label: "استوديو الصور", halalas: 400, created_at: new Date().toISOString() },
      { user_id: "u2", ref: "x", label: "الطالب الذكي · قراءة", halalas: 400, created_at: new Date().toISOString() },
    ];
  });

  it("counts this section's steps only, this person's only, since they entered the code", async () => {
    const { studentGift, takeGift, giftFor } = await import("@/lib/jawad/student/gift");
    expect((await studentGift(user))?.left).toBe(500);
    expect(await takeGift(user, "j1", "الطالب الذكي · قراءة", 300)).toBe(true);
    expect((await studentGift(user))?.left).toBe(200);
    // what does not fit is not taken, and leaves no trace
    expect(await giftFor(user, 201)).toBeNull();
    expect(await takeGift(user, "j2", "الطالب الذكي · فيديو", 201)).toBe(false);
    expect(t.site_free_usage.some((r) => r.ref === "j2")).toBe(false);
    expect(await takeGift(user, "j3", "الطالب الذكي · رد", 200)).toBe(true);
    expect((await studentGift(user))?.left).toBe(0);
  });

  it("two steps at the same moment never pass the limit", async () => {
    const { takeGift } = await import("@/lib/jawad/student/gift");
    await Promise.all(["a", "b", "c"].map((r) => takeGift(user, r, "الطالب الذكي · فيديو", 300)));
    const used = t.site_free_usage.filter((r) => ["a", "b", "c"].includes(String(r.ref))).reduce((s, r) => s + Number(r.halalas), 0);
    expect(used).toBeLessThanOrEqual(500);
  });

  it("no code, a finished one, or a record that cannot be read: the ordinary price", async () => {
    const { studentGift, takeGift } = await import("@/lib/jawad/student/gift");
    h.perks = {};
    expect(await studentGift(user)).toBeNull();
    expect(await takeGift(user, "z", "الطالب الذكي · رد", 1)).toBe(false);
    h.perks = { student: { cap: 500, since: new Date().toISOString(), until: new Date(Date.now() - 1).toISOString() } };
    expect(await studentGift(user)).toBeNull();
    h.perks = { student: { cap: 500, since: new Date().toISOString(), until: null } };
    h.db = { from: () => ({ select: () => ({ eq: () => ({ gte: () => ({ limit: async () => ({ data: null, error: { code: "42P01" } }) }) }) }) }) };
    expect((await studentGift(user))?.left).toBe(0);
  });
});

describe("a code said in a reel: more people than one read brings", () => {
  const user = { id: "u1", email: "a@b.co" };
  const seed = (o: Record<string, unknown> = {}) => {
    const f = fakeDb();
    const from = f.db.from.bind(f.db);
    // the database gives at most 1000 rows to one read
    f.db.from = ((table: string) => {
      const q = from(table as never) as unknown as { run: () => { data: unknown } };
      const run = q.run.bind(q);
      q.run = () => {
        const r = run();
        return Array.isArray(r.data) ? { ...r, data: r.data.slice(0, 1000) } : r;
      };
      return q;
    }) as never;
    h.db = f.db;
    f.tables.site_codes = [{ id: "c", label: "ريل", code: "TESTCODE", perms: ["student"], expires_at: null, valid_hours: 24, max_uses: null, enabled: true, unlimited: false, student_gift_halalas: 500, ...o }];
    f.tables.site_code_uses = Array.from({ length: 1200 }, (_, i) => ({ code_id: "c", email: `p${i}@x.co`, at: new Date().toISOString() }));
    return f;
  };

  it("someone who entered it before, after a thousand others, is known", async () => {
    const { redeemCode } = await import("@/lib/redeem-code");
    const f = seed();
    f.tables.site_code_uses.push({ code_id: "c", email: user.email, at: new Date(Date.now() - HOUR).toISOString() });
    expect(await redeemCode(user, "testcode")).toMatchObject({ ok: true, first: false });
    expect(f.tables.site_code_uses).toHaveLength(1201);
  });

  it("a limit of people above a thousand still holds", async () => {
    const { redeemCode } = await import("@/lib/redeem-code");
    seed({ max_uses: 1200 });
    await expect(redeemCode(user, "TESTCODE")).rejects.toThrow("أقصى عدد");
    seed({ max_uses: 1201 });
    expect(await redeemCode(user, "TESTCODE")).toMatchObject({ ok: true, first: true });
  });
});
