import { beforeEach, describe, expect, it, vi } from "vitest";
import { billedSeconds, cleanWord, COURSE_SAYS, COURSE_SECONDS_USD, courseQuote, readCourseOffer } from "@config/course-seconds";
import { emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";
import { videoCostUsd } from "@config/film";
import { coinsFor } from "@config/coins";

// «ثواني الدورة»: whoever has the anime course open on his account writes its code and gets 10 free seconds of HappyWan at
// 480p, once. The real studio, jobs ledger, wallet and seconds run here on tables in memory; Claude, the generator and the
// passes are fakes, so nothing is paid. (The code here is made up: the real one is only in /admin.)

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  balance: {} as Record<string, number>,
  down: false,
  n: 0,
  sent: [] as Row[],
  asked: 0,
  plan: null as { seconds: number } | null,
  pass: false,
  background: [] as (() => unknown)[],
}));

vi.mock("@/lib/supabase/admin", () => {
  const at = (r: Row, path: string) => path.split("->>").reduce<unknown>((v, k) => (v as Row | null)?.[k], r);
  const from = (table: string) => {
    const rows = () => (h.tables[table] ??= []);
    const tests: ((r: Row) => boolean)[] = [];
    let op = "select";
    let payload: Row = {};
    const run = () => {
      if (h.down) return { data: null, count: null, error: { message: "down" } };
      if (op === "insert") {
        if (rows().some((r) => (table === "jawad_settings" && r.key === payload.key) || (table === "film_jobs" && r.idempotency_key === payload.idempotency_key))) return { data: null, count: null, error: { code: "23505", message: "duplicate" } };
        const row = { id: `${table}-${++h.n}`, created_at: new Date(Date.now() + h.n).toISOString(), ...structuredClone(payload) };
        rows().push(row);
        return { data: row, count: 1, error: null };
      }
      if (op === "upsert") {
        const old = rows().find((r) => r.key === payload.key);
        if (old) Object.assign(old, structuredClone(payload));
        else rows().push(structuredClone(payload));
        return { data: null, count: 1, error: null };
      }
      const hit = rows().filter((r) => tests.every((t) => t(r)));
      if (op === "update") for (const r of hit) Object.assign(r, structuredClone(payload));
      if (op === "delete") h.tables[table] = rows().filter((r) => !hit.includes(r));
      return { data: structuredClone(hit), count: hit.length, error: null };
    };
    // (as the database: a write is decided when it lands, so requests at the same moment really interleave)
    const later = async <T,>(f: () => T) => (await new Promise((r) => setTimeout(r, Math.random() * 3)), f());
    const one = () => {
      const r = run();
      return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data };
    };
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q,
      insert: (v: Row) => ((op = "insert"), (payload = v), q),
      upsert: (v: Row) => ((op = "upsert"), (payload = v), q),
      update: (v: Row) => ((op = "update"), (payload = v), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => (tests.push((r) => (k.includes("->>") ? String(at(r, k)) === String(v) : at(r, k) === v)), q),
      neq: (k: string, v: unknown) => (tests.push((r) => at(r, k) !== v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(at(r, k))), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.replace("%", ""))), q),
      single: () => later(one),
      maybeSingle: () => later(one),
      range: () => q,
      not: () => q,
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => later(run).then(ok, no),
    };
    return q;
  };
  // the wallet's own function in the database: never below zero unless allowed
  const rpc = async (_name: string, a: { p_user: string; p_delta: number; p_ref: string; p_label: string; p_allow_negative: boolean }) => {
    const next = (h.balance[a.p_user] ?? 0) + a.p_delta;
    if (next < 0 && !a.p_allow_negative) return { data: null, error: null };
    h.balance[a.p_user] = next;
    (h.tables.smart_coin_ledger ??= []).push({ user_id: a.p_user, delta: a.p_delta, ref: a.p_ref, label: a.p_label });
    return { data: next, error: null };
  };
  const auth = { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@x.com` } } }) } };
  return { createAdminClient: () => ({ from, rpc, auth }) };
});
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/access", () => ({ unlimitedFor: async () => false, fullAccessOf: async () => null }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ takeUnlimited: async () => ({ free: h.pass, holdMs: 0 }), giveBackUnlimitedFast: async () => {}, passFit: async () => null, unlimitedTicket: async () => (h.pass ? {} : null) }));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ robotSub: async () => null, recordRobotUse: async () => {}, filmTrialRunning: async () => false }));
vi.mock("@/lib/prompt-refund", () => ({ refundPromptOfFilmJob: async () => {}, failureText: String }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/film/team", () => ({ teamPayment: async () => null, giveAttempt: async () => {}, teamSeriesOf: async () => null }));
vi.mock("@/lib/film/admin-access", () => ({ hasAdminAccess: async () => false }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }) }) } }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_BUCKET: "jawad", JAWAD_PUBLIC_BUCKET: "pub", publicUrl: (p: string) => p }));
vi.mock("@/lib/jawad/server/uploads", () => ({ isUuid: () => true }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/editor/first-cut", () => ({ firstCut: () => [] }));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async () => (h.asked++, { data: { prompt: "A quiet shot." }, usage: {} }), claudeCost: () => 0.05, totalTokens: () => 100 }));
vi.mock("@/lib/film/video-plan", () => ({ planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => (h.plan ? { path: "plan.mp4", seconds: h.plan.seconds, legend: "" } : null), scenePlansOf: async () => new Map(), planOf: async () => ({ status: "approved", meta: {} }), makePlan: async () => {} }));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, finalizeKlingDraft: async () => ({}), submitVideo: async (_p: unknown, job: string, _a: string, o: Row) => void h.sent.push({ job, ...o }) }));
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));

const studio = await import("@/lib/film/anime-studio");
const offer = await import("@/lib/film/course-offer");
const ledger = await import("@/lib/film/course-seconds");
const { failJob, succeedJob } = await import("@/lib/film/usage");
type Project = Parameters<typeof studio.animeAction>[0];

const COURSE = "11111111-2222-4333-8444-555555555555";
const WORD = "test-word-7";
const person = (id: string) => ({ id, email: `${id}@x.com` });
const table = (t: string) => (h.tables[t] ??= []);
const jobs = () => table("film_jobs").filter((j) => j.operation === "director_video");
/** The course opens on this account (as a paid order, the second of two and the owner's own list all do). */
const enrol = (id: string, by = "شراء") => table("learn_grants").push({ course_id: COURSE, email: `${id}@x.com`, granted_by: by });
const open = () => offer.setCourseOffer({ on: true, word: WORD, course: COURSE }, "owner");
const redeem = (id = "u1", code: unknown = WORD) => offer.redeemCourseCode(person(id), code);
const said = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const left = async (id = "u1") => ledger.secondsLeft((table("jawad_settings").find((r) => r.key === ledger.secondsKey(id))?.value as never) ?? null);

const element: AnimeElement = { id: "CHR-01", kind: "character", name: "فارس", look: "a boy", about: "", versions: [{ v: 1, note: "" }] };
const scene = (id: string, seconds: number, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01"], refs: ["CHR-01"], model: "happy-wan", mode: "refs", seconds, prompt: "p", promptModel: over.model ?? "happy-wan", ...over }, emptyAnimeState().builder)!;
const load = (id: string) => structuredClone(table("film_projects").find((p) => p.id === id)) as unknown as Project;
const work = async (scenes: AnimeScene[], user = "u1", change: Partial<AnimeState> = {}) => {
  const { id } = await studio.createAnimeProject(person(user), "", "فارس يحمي قريته", {});
  const row = table("film_projects").find((x) => x.id === id)!;
  row.intake = { anime: { ...readAnimeState(row.intake)!, extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], elements: [element], scenes, ...change } };
  return load(id);
};
const press = async (p: Project, input: Row, user = "u1") => {
  const r = await studio.animeAction(load(p.id), person(user), input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const generate = (p: Project, o: Row = {}, id = "EP1-SC01") => press(p, { action: "scene_generate", id, resolution: "480p", ...o });
const start = 100_000;
const spent = (id = "u1") => start - h.balance[id];
const price = (seconds: number, res: "480p" | "720p" = "480p", model: "happy-wan" | "wan-3.0" = "happy-wan") => coinsFor(videoCostUsd(model, res, seconds), "video");

beforeEach(() => Object.assign(h, { tables: {}, balance: { u1: start, u2: start, u3: start }, down: false, sent: [], asked: 0, plan: null, pass: false, background: [] }));

describe("«فعّل الكود»", () => {
  it("does nothing until the owner sets the word and opens it", async () => {
    enrol("u1");
    expect(await said(redeem())).toBe(COURSE_SAYS.off);
    await expect(offer.setCourseOffer({ on: true, word: "", course: COURSE }, "o")).rejects.toThrow("اكتب الكود");
    await expect(offer.setCourseOffer({ on: true, word: WORD, course: "" }, "o")).rejects.toThrow("اختر الدورة");
    expect(await said(redeem("u1", ""))).toBe(COURSE_SAYS.off);
    await offer.setCourseOffer({ on: false, word: WORD, course: COURSE }, "o");
    expect(await said(redeem())).toBe(COURSE_SAYS.off);
    const p = await work([scene("EP1-SC01", 8)]);
    expect((await studio.animeView(p, person("u1"))).course).toBeNull();
  });

  it("no course on the account: refused, with a link to its page, whatever was written", async () => {
    await open();
    for (const code of [WORD, "wrong"]) {
      const e = await redeem("u1", code).catch((x) => x);
      expect(e.message).toBe(COURSE_SAYS.course);
      expect(e.data).toEqual({ link: `/jawad-ai/course/${COURSE}` });
    }
    expect(await left()).toBe(0);
  });

  it("the course open (a buyer, the second of two, an e-mail the owner added): 10 seconds; a wrong word: nothing", async () => {
    await open();
    enrol("u1");
    enrol("u2", "الشخص الثاني");
    expect(await said(redeem("u1", "nope"))).toBe(COURSE_SAYS.word);
    expect(await redeem("u1", ` ${WORD.toUpperCase()} `)).toEqual({ left: 10 });
    expect(await redeem("u2")).toEqual({ left: 10 });
    expect(await offer.courseOfferAdmin()).toMatchObject({ people: 2, seconds: 0 });
  });

  it("once for an account: again, at the same moment, and after its e-mail moves to a new account", async () => {
    await open();
    enrol("u1");
    const all = await Promise.all(Array.from({ length: 6 }, () => said(redeem())));
    expect(all.filter((x) => x === "ok")).toHaveLength(1);
    expect(all.filter((x) => x === COURSE_SAYS.again)).toHaveLength(5);
    expect(await said(redeem())).toBe(COURSE_SAYS.again);
    expect(await left()).toBe(10);
    expect(await said(offer.redeemCourseCode({ id: "new", email: "U1@x.com" }, WORD))).toBe(COURSE_SAYS.again);
    expect(JSON.stringify(table("jawad_settings").find((r) => r.key === ledger.secondsKey("u1")))).not.toContain("x.com");
  });
});

describe("the free seconds in the studio", () => {
  const student = async () => {
    await open();
    enrol("u1");
    await redeem();
  };

  it("one video of 10 seconds takes nothing from the wallet, and its real cost is still on the owner's record", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 10)]);
    expect((await studio.animeView(p, person("u1"))).course).toMatchObject({ state: "have", left: 10 });
    await generate(p, { courseSec: 10 });
    expect(h.sent).toHaveLength(1);
    await succeedJob(String(jobs()[0].id), { costUsd: videoCostUsd("happy-wan", "480p", 10) });
    expect(spent()).toBe(0);
    expect(table("site_free_usage")).toHaveLength(1);
    expect(table("site_costs")).toHaveLength(1);
    expect((await studio.animeView(p, person("u1"))).course).toMatchObject({ state: "used", left: 0 });
    await generate(p);
    expect(spent()).toBe(price(10));
  });

  it("split over scenes, and what goes past the 10 seconds is paid as usual, before and after it is made", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 6), scene("EP1-SC02", 8)]);
    await generate(p, { courseSec: 6 });
    expect(spent()).toBe(0);
    expect(await left()).toBe(4);
    await generate(p, { courseSec: 4 }, "EP1-SC02");
    const half = coinsFor(videoCostUsd("happy-wan", "480p", 4), "video");
    expect(spent()).toBe(half);
    await succeedJob(String(jobs()[1].id), { costUsd: videoCostUsd("happy-wan", "480p", 8) });
    expect(spent()).toBe(half);
    expect(await left()).toBe(0);
  });

  it("«المخرج الذكي»'s one generation and several takes count the same way", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 6), scene("EP1-SC02", 6)]);
    const before = h.asked;
    await press(p, { action: "director_run", episode: "EP1", courseSec: 10 });
    expect(h.asked).toBeGreaterThan(before);
    expect(jobs()).toHaveLength(1);
    expect(String(jobs()[0].idempotency_key)).toMatch(/^course:10\/12:/);
    enrol("u2");
    await redeem("u2");
    const q = await work([scene("EP1-SC01", 4)], "u2");
    await press(q, { action: "scene_generate", id: "EP1-SC01", resolution: "480p", takes: 3, courseSec: 10 }, "u2");
    expect(spent("u2")).toBe(price(2));
  });

  it("another generator or a higher quality is paid as usual and keeps the seconds", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 5, { model: "wan-3.0" }), scene("EP1-SC02", 5)]);
    await generate(p);
    expect(spent()).toBe(price(5, "480p", "wan-3.0"));
    await generate(p, { resolution: "720p" }, "EP1-SC02");
    expect(spent()).toBe(price(5, "480p", "wan-3.0") + price(5, "720p"));
    expect(await left()).toBe(10);
  });

  it("an approved plan's video counts its seconds too, for the provider bills them", async () => {
    await student();
    h.plan = { seconds: 5 };
    const p = await work([scene("EP1-SC01", 5)]);
    await generate(p, { courseSec: 10 });
    expect(h.sent[0]).toMatchObject({ refVideoSec: 5 });
    expect(spent()).toBe(0);
    expect(await left()).toBe(0);
  });

  it("a failed video gives its seconds and its coins back, once", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 12)]);
    await generate(p, { courseSec: 10 });
    expect(spent()).toBe(price(2));
    await Promise.all([failJob(String(jobs()[0].id), "provider"), failJob(String(jobs()[0].id), "provider")]);
    await failJob(String(jobs()[0].id), "provider");
    expect(await left()).toBe(10);
  });

  it("an empty wallet that can't pay the rest: nothing is made, nothing is lost", async () => {
    await student();
    h.balance.u1 = 0;
    const p = await work([scene("EP1-SC01", 12)]);
    expect(await said(generate(p, { courseSec: 10 }))).toContain("خلص رصيدك");
    expect(h.sent).toEqual([]);
    expect(await left()).toBe(10);
  });

  it("two presses at the same moment never take the same second, nor charge what was shown as free", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 10)]);
    const q = await work([scene("EP1-SC01", 10)]);
    const all = await Promise.all([p, q, p, q].map((x) => said(studio.animeAction(load(x.id), person("u1"), { action: "scene_generate", id: "EP1-SC01", resolution: "480p", courseSec: 10 }))));
    expect(all.filter((x) => x === "ok")).toHaveLength(1);
    expect(all.filter((x) => x === COURSE_SAYS.changed)).toHaveLength(3);
    expect(spent()).toBe(0);
    expect(await left()).toBe(0);
  });

  it("the course taken off the account: checked again at every generation, before anything is written or paid", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 8, { prompt: undefined })]);
    h.tables.learn_grants = [];
    expect((await studio.animeView(p, person("u1"))).course).toMatchObject({ state: "closed", left: 0 });
    expect(await said(generate(p, { courseSec: 8 }))).toBe(COURSE_SAYS.changed);
    expect(h.asked).toBe(0);
    expect(h.sent).toEqual([]);
    expect(await left()).toBe(10);
  });

  it("the owner closes the code: nobody new gets in, and who got his seconds keeps them", async () => {
    await student();
    await offer.setCourseOffer({ on: false, word: WORD, course: COURSE }, "o");
    enrol("u2");
    expect(await said(redeem("u2"))).toBe(COURSE_SAYS.off);
    const p = await work([scene("EP1-SC01", 10)]);
    await generate(p, { courseSec: 10 });
    expect(spent()).toBe(0);
  });

  it("a running pass makes the video free by itself: the seconds stay", async () => {
    await student();
    h.pass = true;
    const p = await work([scene("EP1-SC01", 10)]);
    expect((await studio.animeView(p, person("u1"))).course).toMatchObject({ state: "have", pass: true });
    await generate(p);
    expect(spent()).toBe(0);
    expect(await left()).toBe(10);
  });

  it("nobody else's work spends them", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 5)], "u2");
    expect((await studio.animeView(p, person("u1"))).course).toBeNull();
    await generate(p);
    expect(await left()).toBe(10);
  });
});

describe("the counting by itself", () => {
  it("what the button shows: free, part of it, or nothing", () => {
    const g = (seconds: number, over = {}) => ({ model: "happy-wan" as const, seconds, ...over });
    expect(courseQuote([g(10)], "480p", 1, 10)).toEqual({ free: 10, paid: 0, usd: 0 });
    const part = courseQuote([g(6), g(9)], "480p", 1, 10);
    expect(part).toMatchObject({ free: 10, paid: 5 });
    expect(part.usd).toBeCloseTo(videoCostUsd("happy-wan", "480p", 5));
    expect(courseQuote([g(5)], "720p", 1, 10).free).toBe(0);
    expect(courseQuote([{ model: "wan-3.0", seconds: 5 }], "480p", 1, 10).free).toBe(0);
    expect(billedSeconds(g(5, { plan: 5, person: 3.2 }))).toBe(14);
  });
  it("one student costs half a dollar at most", () => expect(COURSE_SECONDS_USD).toBeCloseTo(0.5, 1));
  it("the word is compared without case, spaces or Arabic digits, and opens nothing by itself", () => {
    expect(cleanWord(" Ab ٧\t")).toBe("ab7");
    expect(readCourseOffer({ on: true, word: "abc", course: "x" }).on).toBe(false);
    expect(readCourseOffer(null)).toEqual({ on: false, word: "", course: "" });
  });
});
