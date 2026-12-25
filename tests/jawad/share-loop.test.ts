import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_TRY } from "@config/jawad/guest-try";
import { COVER_MAX, coverPath, coverSize, joinHref, readShareEvent, readTryStart, recreateHref, shareDayKey, shareLink, shareText, tallyShares, tryWords } from "@config/jawad/share-loop";
import { shareUrlOf, tryLoginHref } from "@config/jawad/gallery";
import { isFeatureId } from "@config/feature-use";
import { refName } from "@config/referral";
import { memoryDb } from "../helpers/settings-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("../helpers/settings-db").memoryDb> }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.db, listAllUsers: async () => [] }));
import { countShare } from "@/lib/jawad/server/share-loop";
import { saveReferralSettings, shareInviteOf } from "@/lib/referral/server";

const O = "https://www.aljawadai.app";
const SLUG = "AbCdEfGh2345";
const query = (href: string) => Object.fromEntries(new URL(href, O).searchParams);

describe("«اصنع مثلها»", () => {
  it("fills the box with the work's words, without its references' names", () => {
    const refNames = [{ name: "img1", kind: "image" as const }, { name: "img10", kind: "image" as const }];
    expect(tryWords({ prompt: "@img1 يركض مع @img10\n في السوق", refNames })).toBe("يركض مع في السوق");
    // a name nobody attached is the maker's own text
    expect(tryWords({ prompt: "@img1x والبحر", refNames })).toBe("@img1x والبحر");
    expect([...tryWords({ prompt: "ب".repeat(900), refNames: [] })].length).toBe(GUEST_TRY.chars);
  });
  it("comes back from the address as it left, with the maker", () => {
    const href = recreateHref({ prompt: "قطة & كلب = أصحاب؟ 100%", refNames: [], kind: "image" }, "علي_محمد");
    expect(new URL(href, O).pathname).toBe("/jawad-ai");
    expect(readTryStart(query(href))).toEqual({ idea: "قطة & كلب = أصحاب؟ 100%", like: "image" });
    expect(refName(query(href).ref)).toBe("علي_محمد");
  });
  it("a work with no words to show opens the box empty, with its kind", () => {
    const href = recreateHref({ prompt: "", refNames: [], kind: "video" }, null);
    expect(query(href)).toEqual({ like: "video" });
    expect(readTryStart(query(href))).toEqual({ idea: "", like: "video" });
  });
  it("odd addresses ask nothing of the box", () => {
    expect(readTryStart({})).toBeNull();
    expect(readTryStart({ try: ["a", "b"], like: "audio" })).toBeNull();
    expect(readTryStart({ try: "  قطة\u202e\n صغيرة " })).toEqual({ idea: "قطة صغيرة", like: null });
  });
  it("while the free try is closed: the sign-in page keeps its way back and the maker", () => {
    expect(query(joinHref(tryLoginHref("x1"), "ali_14"))).toEqual({ next: "/jawad-ai/images?gallery=x1", ref: "ali_14" });
  });
});

describe("the maker's link", () => {
  it("carries ?ref= only when there is one", () => {
    expect(shareLink(O, shareUrlOf(SLUG), { ref: "ali_14" })).toBe(`${O}/jawad-ai/w/${SLUG}?ref=ali_14`);
    expect(shareLink(O, shareUrlOf(SLUG), null)).toBe(`${O}/jawad-ai/w/${SLUG}`);
    expect(shareLink(O, shareUrlOf(SLUG), { ref: "x.com/y" })).toBe(`${O}/jawad-ai/w/${SLUG}`);
  });
  it("the message opens with the greeting and ends with the link", () => {
    for (const k of ["image", "video"] as const) expect(shareText(k, "L")).toMatch(/^السلام عليكم، .+:\nL$/);
  });
  it("the preview is light, keeps its shape, and is outside /api", () => {
    expect(coverSize(2048, 3072)).toEqual({ width: 800, height: COVER_MAX });
    expect(coverSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(coverSize(null, 5)).toBeNull();
    expect(coverPath(SLUG).startsWith("/jawad-ai/w/")).toBe(true);
  });
});

describe("the count and the invite on the server", () => {
  beforeEach(() => void (h.db = memoryDb()));
  it("reads only its own two events, on a real link's name", () => {
    expect(readShareEvent({ event: "view", slug: SLUG })).toBe("view");
    expect(readShareEvent({ event: "press", slug: SLUG })).toBe("press");
    for (const bad of [null, {}, { event: "rev", slug: SLUG }, { event: "view", slug: "../x" }]) expect(readShareEvent(bad)).toBeNull();
    for (const id of ["studio.share_press", "studio.share_copy", "studio.share_whatsapp"]) expect(isFeatureId(id)).toBe(true);
  });
  it("counts by the Riyadh day and adds the days up", async () => {
    const now = Date.UTC(2026, 11, 25, 9);
    for (const e of ["view", "view", "press"] as const) expect(await countShare(e, now)).toBe(true);
    expect(await countShare("view", now + 86400_000)).toBe(true);
    const rows = h.db.table("jawad_settings");
    expect(rows.map((r) => r.key)).toEqual([shareDayKey("2026-12-25"), shareDayKey("2026-12-26")]);
    expect(rows[0].value).toEqual({ rev: 3, view: 2, press: 1 });
    expect(tallyShares(rows.map((r) => r.value as never))).toEqual({ views: 3, presses: 1 });
  });
  it("two at the same moment are both counted", async () => {
    await Promise.all([countShare("view"), countShare("view")]);
    expect(tallyShares(h.db.table("jawad_settings").map((r) => r.value as never)).views).toBe(2);
  });
  it("the maker's invite: their username and today's numbers; none without a username or while invites are off", async () => {
    h.db.table("site_usernames").push({ user_id: "u1", username: "ali_14" });
    await saveReferralSettings({ on: true, percent: 20, windowDays: 90 }, "owner");
    expect(await shareInviteOf("u1")).toEqual({ ref: "ali_14", percent: 20, windowDays: 90 });
    expect(await shareInviteOf("u2")).toBeNull();
    await saveReferralSettings({ on: false }, "owner");
    expect(await shareInviteOf("u1")).toBeNull();
  });
});
