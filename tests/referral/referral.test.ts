import { beforeEach, describe, expect, it, vi } from "vitest";
import { commissionOf, inReferralWindow, inviteLink, isNewAccount, joinKey, mayRefer, payKey, readReferralSettings, REFERRAL, referrerRows, refName } from "@config/referral";
import type { Payment } from "@/lib/credits/moyasar";
import { memoryDb } from "../helpers/settings-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("../helpers/settings-db").memoryDb>, gifts: [] as { user: string; halalas: number; ref: string; label: string }[], failGift: false, sent: [] as string[] }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.db, listAllUsers: async () => [] }));
vi.mock("@/lib/coins", () => ({
  giftCoinsOnce: async (user: string, halalas: number, ref: string, label: string) => {
    if (h.failGift) throw new Error("wallet down");
    if (h.gifts.some((g) => g.user === user && g.ref === ref)) return false;
    h.gifts.push({ user, halalas, ref, label });
    return true;
  },
}));
vi.mock("@/lib/course/telegram", () => ({ esc: (s: string) => s, ownerChat: () => "1", telegramFull: () => true, tgSend: async (_c: string, t: string) => void h.sent.push(t) }));

import { attachReferrer, myReferrals, payCommission, saveReferralSettings } from "@/lib/referral/server";
import { afterPaid, cardPaymentsOf, payerId } from "@/lib/credits/after-paid";

const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const [ALI, NEW, OTHER] = [id(1), id(2), id(3)];
const DAY = 86400_000;
const NOW = Date.parse("2026-12-25T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const pay = (o: Partial<Payment> = {}): Payment => ({ id: id(9), amount: 5000, currency: "SAR", status: "paid", invoiceId: "", description: "", metadata: { kind: "sub", ref: `${NEW}|film|week` }, createdMs: NOW + DAY, ...o });

describe("the referral's rules", () => {
  it("defaults: on, 20 percent, 90 days; odd values are kept in range", () => {
    expect(readReferralSettings(null)).toEqual({ on: true, percent: 20, windowDays: 90 });
    expect(readReferralSettings({ on: false, percent: 80, windowDays: 0 })).toEqual({ on: false, percent: 50, windowDays: 1 });
    expect(readReferralSettings({ percent: "x", windowDays: null })).toEqual({ on: true, percent: 20, windowDays: 90 });
  });
  it("the share is whole halalas, rounded down", () => {
    expect(commissionOf(2500, 20)).toBe(500);
    expect(commissionOf(999, 20)).toBe(199);
    expect(commissionOf(101, 33)).toBe(33);
    expect(commissionOf(4, 20)).toBe(0);
    expect(commissionOf(5000, 0)).toBe(0);
    expect(commissionOf(-100, 20)).toBe(0);
    expect(commissionOf(NaN, 20)).toBe(0);
  });
  it("the window: from the moment the inviter was saved to N days after joining", () => {
    const join = { at: iso(NOW), joinedAt: iso(NOW - DAY) };
    expect(inReferralWindow(NOW, join, 90)).toBe(true);
    expect(inReferralWindow(NOW - 1, join, 90)).toBe(false);
    expect(inReferralWindow(NOW + 89 * DAY, join, 90)).toBe(true);
    expect(inReferralWindow(NOW + 89 * DAY + 1, join, 90)).toBe(false);
    expect(inReferralWindow(NaN, join, 90)).toBe(false);
  });
  it("only an account of the last 7 days is new", () => {
    expect(isNewAccount(iso(NOW - 7 * DAY), NOW)).toBe(true);
    expect(isNewAccount(iso(NOW - 7 * DAY - 1), NOW)).toBe(false);
    expect(isNewAccount("", NOW)).toBe(false);
  });
  it("never oneself, never each other", () => {
    expect(mayRefer(NEW, ALI)).toBe(true);
    expect(mayRefer(NEW, NEW)).toBe(false);
    expect(mayRefer(NEW, null)).toBe(false);
    expect(mayRefer(NEW, ALI, NEW)).toBe(false);
  });
  it("keys are one per account and one per payment, within the table's 64 characters", () => {
    expect(joinKey(NEW)).toBe(`refby:${NEW}`);
    expect(payKey(id(9))).toBe(`refpay:${id(9)}`);
    expect(payKey(id(9)).length).toBeLessThanOrEqual(64);
  });
  it("reads a username from ?ref= (Arabic too) and nothing else; the link carries it back", () => {
    expect(refName("@Ali_14")).toBe("ali_14");
    expect(refName("instagram.com/x")).toBe("");
    expect(refName("ab")).toBe("");
    expect(refName(undefined)).toBe("");
    const link = new URL(inviteLink("https://www.aljawadai.app", "علي_محمد"));
    expect(link.pathname).toBe("/jawad-ai");
    expect(refName(link.searchParams.get("ref"))).toBe("علي_محمد");
  });
  it("counts people, not payments, and only balance that arrived", () => {
    const c = (user: string, halalas: number, done = true) => ({ by: ALI, user, kind: "sub", amount: halalas * 5, halalas, done });
    expect(referrerRows([{ by: ALI }, { by: ALI }, { by: OTHER }], [c(NEW, 100), c(NEW, 50), c(OTHER, 70, false)])).toEqual([
      { by: ALI, joined: 2, paid: 2, earned: 150 },
      { by: OTHER, joined: 1, paid: 0, earned: 0 },
    ]);
  });
});

describe("on the server", () => {
  beforeEach(async () => {
    h.db = memoryDb();
    h.gifts = [];
    h.sent = [];
    h.failGift = false;
    h.db.table("site_usernames").push({ user_id: ALI, username: "ali_14" }, { user_id: NEW, username: "new_one" });
    await saveReferralSettings({ on: true, percent: 20, windowDays: 90 }, "owner");
  });
  const user = (uid: string, ageDays = 0) => ({ id: uid, created_at: iso(NOW - ageDays * DAY) });
  let n = 0;
  /** a fresh account each time (the module remembers the ones it looked at) */
  const fresh = () => `${String(++n).padStart(8, "0")}-2222-4222-8222-222222222222`;

  it("saves the inviter once; a later link does not replace it", async () => {
    const u = fresh();
    h.db.table("site_usernames").push({ user_id: OTHER, username: "other" });
    expect(await attachReferrer(user(u), "ali_14", NOW)).toBe(true);
    expect(await attachReferrer(user(u), "other", NOW)).toBe(false);
    expect((await myReferrals(ALI)).joined).toBe(1);
    expect((await myReferrals(OTHER)).joined).toBe(0);
  });
  it("not oneself, an unknown name, an old account, or while it is off", async () => {
    expect(await attachReferrer(user(NEW), "new_one", NOW)).toBe(false);
    expect(await attachReferrer(user(fresh()), "nobody_here", NOW)).toBe(false);
    expect(await attachReferrer(user(fresh(), 8), "ali_14", NOW)).toBe(false);
    expect(await attachReferrer(user(fresh()), undefined, NOW)).toBe(false);
    await saveReferralSettings({ on: false }, "owner");
    expect(await attachReferrer(user(fresh()), "ali_14", NOW)).toBe(false);
  });

  const joined = () => h.db.table("jawad_settings").push({ key: joinKey(NEW), value: { by: ALI, at: iso(NOW), joinedAt: iso(NOW) } });

  it("pays the percent once per payment, however many times (and at once) it settles", async () => {
    joined();
    await Promise.all([afterPaid("sub", pay()), afterPaid("sub", pay())]);
    await afterPaid("sub", pay());
    expect(h.gifts).toEqual([{ user: ALI, halalas: 1000, ref: payKey(id(9)), label: expect.stringContaining(REFERRAL.name) }]);
    expect(h.sent).toHaveLength(1);
    await afterPaid("sub", pay({ id: id(8), amount: 999 }));
    expect(await myReferrals(ALI)).toEqual({ by: ALI, joined: 1, paid: 1, earned: 1199 });
  });
  it("nothing for an unpaid payment, one out of the window, no inviter, or while it is off", async () => {
    expect(await payCommission("sub", pay(), NEW, NOW)).toBe(false);
    joined();
    expect(await payCommission("sub", pay({ status: "failed" }), NEW, NOW)).toBe(false);
    expect(await payCommission("sub", pay({ createdMs: NOW + 91 * DAY }), NEW, NOW)).toBe(false);
    expect(await payCommission("sub", pay({ createdMs: NOW - 1 }), NEW, NOW)).toBe(false);
    await saveReferralSettings({ on: false }, "owner");
    expect(await payCommission("sub", pay(), NEW, NOW)).toBe(false);
    expect(h.gifts).toEqual([]);
  });
  it("a wallet that fails never throws, and a later settle finishes the same share", async () => {
    joined();
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.failGift = true;
    await expect(payCommission("sub", pay(), NEW, NOW + DAY)).resolves.toBe(false);
    expect((await myReferrals(ALI)).earned).toBe(0);
    h.failGift = false;
    expect(await payCommission("sub", pay(), NEW, NOW + DAY + 60_000)).toBe(false);
    expect(await payCommission("sub", pay(), NEW, NOW + DAY + 3 * 60_000)).toBe(true);
    expect((await myReferrals(ALI)).earned).toBe(1000);
  });
  it("the owner's numbers are checked", async () => {
    await expect(saveReferralSettings({ percent: 51 }, "o")).rejects.toThrow();
    await expect(saveReferralSettings({ percent: "" }, "o")).rejects.toThrow();
    await expect(saveReferralSettings({ windowDays: 0 }, "o")).rejects.toThrow();
    expect(await saveReferralSettings({ percent: "10" }, "o")).toEqual({ on: true, percent: 10, windowDays: 90 });
  });
  it("finds who paid, and writes the payment down once with its own time", async () => {
    expect(payerId(pay())).toBe(NEW);
    expect(payerId(pay(), ALI)).toBe(ALI);
    expect(payerId(pay(), null)).toBeNull();
    expect(payerId({ metadata: {} })).toBeNull();
    await afterPaid("sub", pay());
    await afterPaid("sub", pay());
    expect(await cardPaymentsOf(NEW)).toEqual([{ amount: 5000, at: iso(NOW + DAY) }]);
  });
});
