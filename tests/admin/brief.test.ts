import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// a database that reads nothing but keeps the keys claimed in jawad_settings
const h = vi.hoisted(() => ({ keys: new Set<string>(), sent: [] as string[], fail: false }));
vi.mock("@/lib/supabase/admin", () => {
  const chain = (result: unknown): unknown =>
    new Proxy(() => {}, { get: (_t, p) => (p === "then" ? (ok: (v: unknown) => void) => ok(result) : () => chain(result)) });
  return {
    listAllUsers: async () => [],
    createAdminClient: () => ({
      from: () => ({
        select: () => chain({ data: null, error: { message: "down" } }),
        insert: async (r: { key: string }) => {
          if (h.keys.has(r.key)) return { error: { code: "23505" } };
          h.keys.add(r.key);
          return { error: null };
        },
        delete: () => ({ eq: async (_c: string, k: string) => void h.keys.delete(k) }),
      }),
    }),
  };
});
vi.mock("@/lib/profit", () => ({ computeProfit: async () => Promise.reject(new Error("down")) }));
vi.mock("@/lib/course/telegram", () => ({
  telegramFull: () => true,
  ownerChat: () => "1",
  esc: (s: string) => s,
  tgSend: async (_c: string, t: string) => {
    if (h.fail) throw new Error("telegram down");
    h.sent.push(t);
  },
}));

import { morningBrief, numbersOf } from "@/lib/admin/brief";
import { briefMessage, causeOf, changeText, funnelOf, groupFailures, inSpan, needsOf, partOf, refusingNow, spansOf, yesterday, type Brief, type Numbers } from "@/lib/admin/brief-rules";
import { GUEST_TRY } from "@config/jawad/guest-try";

const plain = (s: string) => s.replace(/\u200e/g, "");
const job = (error_detail: string | null, provider = "fal", error_message: string | null = null) => ({ provider, error_detail, error_message });

const DAY: Numbers = {
  visitors: 320,
  loginVisitors: 60,
  newAccounts: 9,
  newUnknown: 1,
  guest: { made: 27, shown: 25, saved: 8, kept: 6, capped: false },
  firstMakers: 5,
  makers: 21,
  failures: groupFailures([...Array(12)].map(() => job("fal kling 403 User is locked. Reason: Exhausted balance")).concat([job("InvalidParameter: image")]), 37),
  unfinished: 2,
  invites: { joined: 1, paid: 0 },
  film: [],
};
const brief = (over: Partial<Brief> = {}): Brief => {
  const s = spansOf("2026-12-24", 1);
  const money = { income: 14_700, count: 3, kinds: [], peopleCost: 5_000, ownersCost: 500, net: 9_200, unknown: 0 };
  return { days: 1, span: s.now, before: s.before, now: { ...DAY, money }, prev: { ...DAY, visitors: 256, newAccounts: 10, firstMakers: 5, money: { ...money, count: 2, income: 9_800, net: -400 } }, needs: [], unsure: false, ...over };
};

describe("«تقرير الصباح»: the days", () => {
  it("a day runs from midnight to midnight in Riyadh, and yesterday is the last finished one", () => {
    const { now, before } = spansOf("2026-12-24", 1);
    expect(now).toEqual({ from: "2026-12-23T21:00:00.000Z", to: "2026-12-24T21:00:00.000Z", first: "2026-12-24", last: "2026-12-24" });
    expect(before.to).toBe(now.from);
    expect(before.first).toBe("2026-12-23");
    expect(yesterday(Date.parse("2026-12-25T05:00:00Z"))).toBe("2026-12-24");
    // 00:30 in Riyadh is already the next day
    expect(yesterday(Date.parse("2026-12-24T21:30:00Z"))).toBe("2026-12-24");
    expect(yesterday(Date.parse("2026-12-24T20:30:00Z"))).toBe("2026-12-23");
  });
  it("seven days end with the day asked, and the seven before touch them without overlap", () => {
    const { now, before } = spansOf("2026-12-24", 7);
    expect([now.first, now.last, before.first, before.last]).toEqual(["2026-12-18", "2026-12-24", "2026-12-11", "2026-12-17"]);
    expect(inSpan(now.from, now)).toBe(true);
    expect(inSpan(now.from, before)).toBe(false);
    expect(inSpan(now.to, now)).toBe(false);
    // the database writes the same moment another way
    expect(inSpan("2026-12-24T20:59:59.999999+00:00", now)).toBe(true);
    expect(inSpan(null, now)).toBe(false);
  });
});

describe("the change", () => {
  it("reads as a percent, or says what it was when a percent says nothing", () => {
    expect(plain(changeText(125, 100))).toBe("+25%");
    expect(plain(changeText(90, 100))).toBe("-10%");
    expect(changeText(5, 5)).toBe("مثل قبل");
    expect(plain(changeText(5, 0))).toBe("كان 0");
    expect(plain(changeText(50, -20))).toBe("كان -20");
    expect(plain(changeText(-50, 20))).toBe("كان 20");
    expect(plain(changeText(0, 4))).toBe("-100%");
    expect(changeText(null, 4)).toBe("");
    expect(changeText(4, null)).toBe("");
  });
  it("a step is a percent of the one before, never of nothing nor above it", () => {
    expect(partOf(8, 25)).toBe(32);
    expect(partOf(60, 6)).toBeNull();
    expect(partOf(3, 0)).toBeNull();
    expect(partOf(null, 3)).toBeNull();
    const f = funnelOf(brief());
    expect(f[0].part).toBeNull();
    expect(f[1]).toMatchObject({ n: 27, part: 8 });
  });
});

describe("why a generation failed", () => {
  it.each([
    ["fal kling 403 User is locked. Reason: Exhausted balance", "fal", "platform", "fal"],
    ["429 insufficient_quota You exceeded your current quota", "openai", "platform", "openai"],
    ["smart edit prompt: Your credit balance is too low to access the Anthropic API", "byteplus-modelark", "platform", "anthropic"],
    ["401 invalid_api_key", "elevenlabs", "platform", "elevenlabs"],
    ["realface seedance_2_0 402 not enough credits", "realface", "platform", "realface"],
    ["OutputVideoSensitiveContentDetected.PolicyViolation", "byteplus-modelark", "refused", undefined],
    ["400 moderation_blocked rejected by the safety system", "openai", "refused", undefined],
    ["RateLimitExceeded", "byteplus-modelark", "busy", undefined],
    ["fal fal-ai/kling submit 503", "fal", "busy", undefined],
    ["stale in running", "fal", "busy", undefined],
    ["InvalidParameter: the image must be at least 300px", "byteplus-modelark", "prompt", undefined],
    ["fal fal-ai/kling submit 422", "fal", "prompt", undefined],
    ["Object not found", "fal", "other", undefined],
    [null, "fal", "other", undefined],
  ])("%s", (detail, provider, cause, at) => {
    const c = causeOf(job(detail, provider));
    expect(c.cause).toBe(cause);
    expect(c.provider?.id).toBe(at);
  });
  it("«خطأ ٧٨٧» with no other words is the platform's account at the job's own provider", () => {
    expect(causeOf(job(null, "openai", "خطأ ٧٨٧")).provider?.name).toBe("OpenAI");
  });
  it("groups them, the most first, a provider's account at a time", () => {
    const g = groupFailures([job("RateLimit"), job("Exhausted balance"), job("Exhausted balance"), job("insufficient_quota", "openai")], 6);
    expect([g.failed, g.ended]).toEqual([4, 10]);
    expect(g.causes.map((c) => c.count)).toEqual([2, 1, 1]);
    expect(g.causes[0].label).toContain("fal.ai");
  });
});

describe("a provider refusing right now", () => {
  const no = (id: string, at: string) => ({ id, name: id, at });
  it("is one with no work that went through since its last refusal", () => {
    const r = [no("fal", "2026-12-25T01:00:00Z"), no("fal", "2026-12-25T03:00:00Z"), no("openai", "2026-12-25T02:00:00Z")];
    expect(refusingNow(r, [{ id: "fal", at: "2026-12-25T02:00:00Z" }, { id: "openai", at: "2026-12-25T02:30:00Z" }])).toEqual([no("fal", "2026-12-25T03:00:00Z")]);
    expect(refusingNow([], [])).toEqual([]);
  });
});

describe("«يحتاج نظرك اليوم»", () => {
  const quiet: Numbers = { ...DAY, failures: groupFailures([job("RateLimit")], 9), unfinished: 0 };
  it("says nothing when no rule is crossed", () => expect(needsOf(quiet, [])).toEqual([]));
  it("the failure rate: above 20 percent, not at it, and not out of a handful", () => {
    const f = (bad: number, ok: number) => needsOf({ ...quiet, failures: groupFailures(Array(bad).fill(job("RateLimit")), ok) }, []);
    expect(f(2, 8)).toEqual([]);
    expect(f(3, 7)[0]).toContain("3 من 10");
    expect(f(1, 1)).toEqual([]);
  });
  it("visitors without one new account; an account of an unknown site is not a zero, nor is a number not read", () => {
    expect(needsOf({ ...quiet, newAccounts: 0, newUnknown: 0 }, [])[0]).toContain("320 زائر");
    expect(needsOf({ ...quiet, newAccounts: 0, newUnknown: 1 }, [])).toEqual([]);
    expect(needsOf({ ...quiet, newAccounts: null, newUnknown: null }, [])).toEqual([]);
    expect(needsOf({ ...quiet, visitors: 0, newAccounts: 0, newUnknown: 0 }, [])).toEqual([]);
  });
  it("unfinished payments and the free pictures' cap", () => {
    expect(needsOf({ ...quiet, unfinished: 2 }, [])).toEqual(["بدوا الدفع وما كمّلوا: 2"]);
    expect(needsOf({ ...quiet, guest: { ...quiet.guest!, capped: true } }, [])[0]).toContain("وصلت حد اليوم");
  });
  it("three lines at most, the refusing account first", () => {
    const now = Date.parse("2026-12-25T05:00:00Z");
    const all = needsOf({ ...DAY, newAccounts: 0, newUnknown: 0, guest: { ...DAY.guest!, capped: true } }, [{ id: "fal", name: "fal.ai", at: "2026-12-25T02:00:00Z" }], now);
    expect(all).toHaveLength(3);
    expect(all[0]).toContain("fal.ai (آخر رفض قبل 3 ساعات");
    expect(all[0]).toContain("12");
  });
});

describe("the numbers out of the rows", () => {
  const s = spansOf("2026-12-24", 1).now;
  const at = "2026-12-24T10:00:00+00:00";
  const old = "2026-12-20T10:00:00+00:00";
  const order = (id: string, user_id: string, status: string) => ({ id, user_id, email: `${user_id}@x.com`, status, created_at: at });
  const j = (user_id: string, status = "succeeded", created_at = at) => ({ user_id, status, created_at, ...job(null) });
  const raw = {
    visits: [
      { visitor: "a", user_id: null, path: "/jawad-ai", created_at: at },
      { visitor: "a", user_id: "u1", path: "/jawad-ai/images", created_at: at },
      { visitor: "m", user_id: "u2", path: "/mahdi", created_at: at },
      { visitor: "z", user_id: null, path: "/jawad-ai", created_at: old },
    ],
    users: [{ id: "u1", created_at: at }, { id: "u2", created_at: at }, { id: "own", email: "yymm40@gmail.com", created_at: old }],
    jobs: [j("u1"), j("u1", "failed"), j("u3"), j("own"), j("u4", "succeeded", old)],
    first: new Map([["u1", at], ["own", at], ["u4", old]]),
    tries: [{ day: "2026-12-24", value: { rev: 1, tries: Array.from({ length: GUEST_TRY.perDay }, (_, i) => ({ t: `${i}`, id: "g", ip: "", at, s: "ready" as const, prompt: "", saved: i < 2 })) } }],
    // u1 began twice and paid the second; u5 never did
    orders: [order("1", "u1", "started"), order("2", "u1", "confirmed"), order("3", "u5", "started"), order("4", "u5", "started")],
    joins: [{ by: "u9", at, joinedAt: at }, { by: "u9", at: old, joinedAt: old }],
    pays: [],
    uses: [{ day: "2026-12-24", user_id: "u1", feature: "film.home_open" }, { day: "2026-12-24", user_id: "own", feature: "film.home_open" }],
  };
  it("keeps to the span and to الجواد, without the owners' own work", () => {
    const n = numbersOf(raw, s);
    expect(n).toMatchObject({ visitors: 1, newAccounts: 1, newUnknown: 0, firstMakers: 1, makers: 2, unfinished: 1, invites: { joined: 1, paid: 0 } });
    expect(n.guest).toMatchObject({ made: 40, shown: 40, saved: 2, capped: true });
    expect(n.failures).toMatchObject({ failed: 1, ended: 4 });
    expect(n.film?.[0].people).toBe(1);
  });
  it("what could not be read is null, never zero", () => {
    const n = numbersOf({ visits: null, users: null, jobs: null, first: null, tries: null, orders: null, joins: null, pays: null, uses: null }, s);
    expect(Object.values(n).every((v) => v === null)).toBe(true);
  });
});

describe("the message", () => {
  it("is about twelve short lines with the changes, the lines that need him and the link", () => {
    const t = plain(briefMessage(brief({ needs: needsOf(DAY, []) }), "https://x/brief"));
    expect(t).toContain("👀 زوار الجواد: <b>320</b> (+25%)");
    expect(t).toContain("📈 الصافي بالريال: <b>92</b> (كان -4)");
    expect(t).toContain("⚠️ توليدات فشلت: <b>13</b> (مثل قبل) من 50 · أكثر سبب: حساب المنصة عند المزوّد: fal.ai");
    expect(t.endsWith("https://x/brief")).toBe(true);
    expect(t.split("\n").filter(Boolean).length).toBeLessThanOrEqual(14);
    expect(t).not.toContain("وايد");
  });
  it("says a number was not read, and leaves the heading out when nothing needs him", () => {
    const b = brief();
    const t = briefMessage({ ...b, now: { ...b.now, visitors: null, money: null } }, "l");
    expect(t).toContain("زوار الجواد: ما انقرت");
    expect(t).toContain("الدخل بالريال: ما انقرت");
    expect(t).not.toContain("يحتاج نظرك");
  });
});

describe("the morning's message", () => {
  const now = Date.parse("2026-12-25T05:00:00Z");
  beforeEach(() => {
    h.keys.clear();
    h.sent.length = 0;
    h.fail = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  it("goes once a day however often the cron fires, even when nothing could be read", async () => {
    expect(await morningBrief(now)).toBe("sent");
    expect(await morningBrief(now + 60_000)).toBe("already");
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toContain("ما انقرت");
    expect(h.sent[0]).toContain("❓");
    expect(await morningBrief(now + 86400_000)).toBe("sent");
  });
  it("never throws, and a message Telegram refused leaves the day free", async () => {
    h.fail = true;
    expect(await morningBrief(now)).toBe("failed");
    h.fail = false;
    expect(await morningBrief(now)).toBe("sent");
  });
  it("is in the cron list, first in both menus and in the unified panel", () => {
    const read = (p: string) => readFileSync(p, "utf8");
    expect(JSON.parse(read("vercel.json")).crons).toContainEqual({ path: "/api/cron/brief", schedule: "0 5 * * *" });
    expect(read("src/app/admin/AdminNav.tsx").match(/href: "([^"]+)"/)?.[1]).toBe("/admin/brief");
    expect(read("src/components/jawad/admin/AdminNav.tsx").match(/item\("([^"]+)"/)?.[1]).toBe("/jawad-ai/admin/brief");
    expect(read("src/app/jawad-ai/admin/[panel]/page.tsx")).toContain('case "brief"');
  });
});
