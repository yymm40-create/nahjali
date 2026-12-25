import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONTEST, contestPhase, DEFAULT_CONTEST, entryRefusal, fromRiyadhInput, paidInside, postLink, readContest, toRiyadhInput, whyNotOpen, type ContestSettings } from "@config/contest";
import { memoryDb } from "../helpers/settings-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("../helpers/settings-db").memoryDb> }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.db, listAllUsers: async () => [] }));
vi.mock("@/lib/storage", () => ({ storage: {} }));

import { contestSettings, saveContest, setEntry } from "@/lib/contest/server";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const H = 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const open = (o: Partial<ContestSettings> = {}): ContestSettings => ({ ...DEFAULT_CONTEST, open: true, used: true, prize: "جائزة", startsAt: iso(NOW - H), endsAt: iso(NOW + H), ...o });
const REEL = "https://www.instagram.com/reel/DgIGA2jTbqj/";

describe("the contest's rules", () => {
  it("is closed with no prize and no dates until the owner writes them", () => {
    expect(readContest(null)).toEqual(DEFAULT_CONTEST);
    expect(DEFAULT_CONTEST).toMatchObject({ open: false, prize: "", startsAt: null, endsAt: null, minSar: 10 });
    expect(whyNotOpen(DEFAULT_CONTEST, NOW)).toContain("الجائزة");
    expect(whyNotOpen(open({ startsAt: null }), NOW)).toContain("وقت");
    expect(whyNotOpen(open({ endsAt: iso(NOW - 2 * H) }), NOW)).not.toBe("");
    expect(whyNotOpen(open({ endsAt: iso(NOW - 1) }), NOW)).toContain("فات");
    expect(whyNotOpen(open(), NOW)).toBe("");
  });
  it("phases: the old link-only page, closed, soon, running, ended", () => {
    expect(contestPhase(DEFAULT_CONTEST, NOW)).toBe("legacy");
    expect(contestPhase(open({ open: false }), NOW)).toBe("closed");
    expect(contestPhase(open({ startsAt: iso(NOW + 1) }), NOW)).toBe("soon");
    expect(contestPhase(open(), NOW)).toBe("running");
    expect(contestPhase(open({ endsAt: iso(NOW) }), NOW)).toBe("ended");
  });
  it("one payment of the amount inside the time (several small ones do not add up)", () => {
    const s = open();
    expect(paidInside([{ amount: 1000, at: iso(NOW) }], s)).toBe(true);
    expect(paidInside([{ amount: 999, at: iso(NOW) }], s)).toBe(false);
    expect(paidInside([{ amount: 600, at: iso(NOW) }, { amount: 600, at: iso(NOW) }], s)).toBe(false);
    expect(paidInside([{ amount: 1000, at: iso(NOW - 2 * H) }, { amount: 1000, at: iso(NOW + H) }], s)).toBe(false);
  });
  it("refuses in words until every condition is met", () => {
    const no = { paid: false, link: "" };
    const yes = { paid: true, link: REEL };
    expect(entryRefusal(DEFAULT_CONTEST, no, NOW)).toBe("");
    expect(entryRefusal(open(), yes, NOW)).toBe("");
    expect(entryRefusal(open(), { ...yes, paid: false }, NOW)).toContain("الشحن");
    expect(entryRefusal(open(), { ...yes, link: "" }, NOW)).toContain("رابط");
    expect(entryRefusal(open({ needPay: false, needLink: false }), no, NOW)).toBe("");
    for (const s of [open({ open: false }), open({ startsAt: iso(NOW + 1) }), open({ endsAt: iso(NOW) })]) expect(entryRefusal(s, yes, NOW)).not.toBe("");
  });
  it("takes a post's link on the four networks, tidied", () => {
    expect(postLink("https://www.instagram.com/reel/DgIGA2jTbqj/?igsh=abc")).toBe(REEL);
    expect(postLink("instagram.com/p/DgIGA2jTbqj")).toBe("https://instagram.com/p/DgIGA2jTbqj");
    for (const ok of ["https://www.tiktok.com/@ali.14/video/7312345678901234567", "https://vm.tiktok.com/ZMabc123/", "https://x.com/ali/status/1799999999999999999", "https://twitter.com/ali/status/1", "https://youtu.be/RfifDrRE4Nw", "https://www.youtube.com/shorts/RfifDrRE4Nw", "https://www.youtube.com/watch?v=RfifDrRE4Nw&t=3"]) expect(postLink(ok), ok).not.toBe("");
  });
  it("refuses anything else", () => {
    for (const bad of ["", null, "hello", "javascript:alert(1)", "https://instagram.com/", "https://www.instagram.com/ali", "https://instagram.com.evil.example/p/abc", "https://evil.example/?u=https://x.com/a/status/1", "https://user:pw@x.com/a/status/1", "https://www.youtube.com/@ali", "https://www.youtube.com/watch", "https://facebook.com/reel/1", `${REEL} x`]) expect(postLink(bad), String(bad)).toBe("");
  });
  it("the date boxes are Riyadh time", () => {
    expect(fromRiyadhInput("2026-12-25T15:00")).toBe(iso(NOW));
    expect(toRiyadhInput(iso(NOW))).toBe("2026-12-25T15:00");
    expect(fromRiyadhInput("")).toBeNull();
  });
});

describe("entering, on the server", () => {
  const ME = "11111111-1111-4111-8111-111111111111";
  const VID = "22222222-2222-4222-8222-222222222222";
  const inTime = { title: "مسابقة", prize: "جائزة", startsAt: iso(Date.now() - H), endsAt: iso(Date.now() + H) };
  const entries = () => h.db.table("contest_entries").length;
  const paid = (price_sar: number) => h.db.table("credit_orders").push({ user_id: ME, status: "confirmed", confirmed_by: "moyasar", price_sar, confirmed_at: iso(Date.now()) });
  beforeEach(() => {
    h.db = memoryDb();
    h.db.table("film_assets").push({ id: VID, project_id: "p", kind: "video", status: "approved" });
    h.db.table("film_projects").push({ id: "p", user_id: ME });
  });

  it("never opened: the link-only page as before, no conditions", async () => {
    await setEntry(ME, VID, true);
    expect(entries()).toBe(1);
  });
  it("open: the payment and the link are both needed; the link is kept for the judges and goes with the entry", async () => {
    await saveContest({ ...inTime, open: true }, "owner");
    await expect(setEntry(ME, VID, true, REEL)).rejects.toThrow("الشحن");
    paid(5);
    await expect(setEntry(ME, VID, true, REEL)).rejects.toThrow("الشحن");
    paid(10);
    await expect(setEntry(ME, VID, true, "https://example.com")).rejects.toThrow("رابط");
    expect(entries()).toBe(0);
    await setEntry(ME, VID, true, REEL);
    expect(entries()).toBe(1);
    const link = () => h.db.table("jawad_settings").find((r) => r.key === `${CONTEST.linkPrefix}${VID}`);
    expect(link()?.value).toEqual({ user: ME, url: REEL });
    await setEntry(ME, VID, false);
    expect(entries()).toBe(0);
    expect(link()).toBeUndefined();
  });
  it("closed after it was open: nobody enters", async () => {
    await saveContest({ ...inTime, open: true }, "owner");
    expect(await saveContest({ open: false }, "owner")).toMatchObject({ open: false, used: true });
    await expect(setEntry(ME, VID, true, REEL)).rejects.toThrow("مقفلة");
  });
  it("does not open without the owner's prize and dates, nor with an odd amount", async () => {
    await expect(saveContest({ open: true }, "owner")).rejects.toThrow("الجائزة");
    await expect(saveContest({ minSar: 0 }, "owner")).rejects.toThrow();
    expect(await contestSettings()).toEqual(DEFAULT_CONTEST);
  });
});
