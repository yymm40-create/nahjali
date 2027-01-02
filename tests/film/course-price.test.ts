import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { coinsFor, costHalalas, courseHalalas, sellHalalas, setPricing, type Pricing } from "@config/coins";
import { COURSE_PRICE_SAYS, FILMED_PRICES, FILMED_SECONDS, filmedNow, type CoursePriceView } from "@config/course-price";
import { COURSE_SAYS } from "@config/course-trial";
import { VIDEO_MODELS, videoCostUsd, type VideoModel, type VideoResolution } from "@config/film";
import { ANIME_MODELS, emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";

// «سعر الدورة»: whoever has the course open on his account and wrote its code pays the generator's cost + 40٪ for a video in
// «ستوديو الأنمي». The buttons' prices are counted as the page counts them, then pressed: the real studio, director, jobs
// ledger and wallet run here on tables in memory; Claude, the painter and the generators are fakes, so nothing is paid.
// (The codes here are made up: the real ones are only in /admin.)

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  balance: {} as Record<string, number>,
  n: 0,
  sent: [] as Row[],
  asked: 0,
  /** the approved plan video of every scene and group, in seconds */
  plan: 0,
  /** the accounts that pay the bare cost, and the open ones */
  atCost: [] as string[],
  open: [] as string[],
  /** a running pass or plan: its generator, its quality, and the seconds left in it */
  pass: null as { generator: string; resolution: string; left: number } | null,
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
    const later = async <T,>(f: () => T) => (await new Promise((r) => setTimeout(r, Math.random() * 2)), f());
    const one = () => ((r) => ({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }))(run());
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, range: () => q, not: () => q,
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
vi.mock("@/lib/access", () => ({ unlimitedFor: async (e: string) => h.open.includes(e), fullAccessOf: async (e: string) => ({ perks: { atCost: h.atCost.includes(e) } }) }));
vi.mock("@/lib/jawad/server/unlimited", () => {
  const free = (g: string, s: Row) => !!h.pass && h.pass.generator === g && h.pass.resolution === s.resolution && Number(s.duration) <= h.pass.left;
  return {
    unlimitedTicket: async (_u: string, g: string, s: Row) => (free(g, s) ? {} : null),
    takeUnlimited: async (_u: string, g: string, s: Row) => (free(g, s) ? ((h.pass!.left -= Number(s.duration)), { free: true, holdMs: 0 }) : { free: false, holdMs: 0 }),
    passFit: async (_u: string, g: string, s: Row) => (h.pass?.generator === g && h.pass.resolution !== s.resolution ? { resolution: h.pass.resolution } : null),
    unlimitedStatus: async () => (h.pass ? [{ pass: "test-pass", kind: "video", generatorId: h.pass.generator, left: h.pass.left }] : []),
    giveBackUnlimitedFast: async () => {},
  };
});
vi.mock("@/lib/jawad/server/subscriptions", () => ({ robotSub: async () => null, recordRobotUse: async () => {}, settleRobotUse: async () => {}, filmTrialRunning: async () => false }));
vi.mock("@/lib/prompt-refund", () => ({ refundPromptOfFilmJob: async () => {}, failureText: String }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/film/team", () => ({ teamPayment: async () => null, giveAttempt: async () => {}, teamSeriesOf: async () => null }));
vi.mock("@/lib/film/admin-access", () => ({ hasAdminAccess: async () => false }));
const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer();
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }), download: async () => ({ data: new Blob([new Uint8Array(png)]), error: null }), upload: async () => ({ error: null }) }) } }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_BUCKET: "jawad", JAWAD_PUBLIC_BUCKET: "pub", publicUrl: (p: string) => p }));
vi.mock("@/lib/jawad/server/uploads", () => ({ isUuid: () => true }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/editor/first-cut", () => ({ firstCut: () => [] }));
vi.mock("@/lib/access-perks", () => ({ requireSeedanceRoom: async () => {} }));
vi.mock("@/lib/film/sajjad", () => ({ tellSajjad: async () => {} }));
vi.mock("@/lib/film/seedance", () => ({ createVideoTask: async () => ({}), getVideoTask: async () => ({}) }));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async () => (h.asked++, { data: { prompt: "A quiet shot." }, usage: {} }), claudeCost: () => 0.05, totalTokens: () => 100 }));
vi.mock("@/lib/film/video-plan", () => {
  const asset = (id: string) => ({ id: `plan-${id}`, status: "approved", storage_path: "plan.mp4", meta: { seconds: h.plan, plan: { duration: h.plan } } });
  return { planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => (h.plan ? { path: "plan.mp4", seconds: h.plan, legend: "" } : null), scenePlansOf: async (_p: string, ids: string[]) => new Map(h.plan ? ids.map((id) => [id, asset(id)]) : []), planOf: async (_p: string, id: string) => (h.plan ? asset(id) : { status: "approved", meta: {} }), makePlan: async () => {} };
});
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));
// (the real director: «اعتمد بـ1080p» is its own; only the sending is a fake)
vi.mock("@/lib/film/director", async (real) => ({ ...(await real<object>()), submitVideo: async (_p: unknown, job: string, _a: string, o: Row) => void h.sent.push({ job, ...o }) }));

const studio = await import("@/lib/film/anime-studio");
const trial = await import("@/lib/film/course-trial");
const price = await import("@/lib/film/course-price");
const { finalizeKlingDraft } = await import("@/lib/film/director");
const { episodeGens, quoteFinal, quoteVideos } = await import("@/lib/film/course-quote");
const { failJob, succeedJob } = await import("@/lib/film/usage");
const { loadPricing } = await import("@/lib/coins");
const { default: CourseTrial } = await import("@/app/jawad-ai/anime/CourseTrial");
const { PriceLine, PriceOn } = await import("@/app/jawad-ai/anime/[id]/CoursePrice");
const { default: CoursePriceSwitch } = await import("@/app/admin/CoursePriceSwitch");
type Project = Parameters<typeof studio.animeAction>[0];

const COURSE = "11111111-2222-4333-8444-555555555555";
const WORD = "test-price-9";
const TRIAL_WORD = "test-word-7";
const person = (id: string) => ({ id, email: `${id}@x.com` });
const table = (t: string) => (h.tables[t] ??= []);
const videoJobs = () => table("film_jobs").filter((j) => j.operation === "director_video");
const enrol = (id: string) => table("learn_grants").push({ course_id: COURSE, email: `${id}@x.com`, granted_by: "شراء" });
const open = (on = true) => price.setPriceOffer({ on, word: WORD, course: COURSE }, "owner");
const openTrial = (on = true) => trial.setCourseOffer({ on, word: TRIAL_WORD, course: COURSE }, "owner");
const enter = (id = "u1", code: unknown = WORD) => price.enterCourseCode(person(id), code);
const said = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const stops = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number }) => e.status ?? 500);
/** The course open on his account, and its code written. */
const student = async (id = "u1") => {
  await open();
  enrol(id);
  await enter(id);
};

const element = (n: number, over: Partial<AnimeElement> = {}): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: `ش${n}`, look: "a boy", about: "", versions: [{ v: 1, note: "" }], ...over });
const scene = (id: string, seconds: number, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01"], refs: ["CHR-01"], model: "happy-wan", mode: "refs", seconds, prompt: "p", promptModel: over.model ?? "happy-wan", ...over }, emptyAnimeState().builder)!;
const load = (id: string) => structuredClone(table("film_projects").find((p) => p.id === id)) as unknown as Project;
/** A work with its character drawn. */
const work = async (scenes: AnimeScene[], user = "u1", change: Partial<AnimeState> = {}) => {
  const { id } = await studio.createAnimeProject(person(user), "", "فارس يحمي قريته", {});
  const row = table("film_projects").find((x) => x.id === id)!;
  row.intake = { anime: { ...readAnimeState(row.intake)!, extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], elements: [element(1)], scenes, ...change } };
  table("film_assets").push({ id: `pic-${id}`, project_id: id, kind: "image", ref_key: "CHR-01", status: "approved", storage_path: "chr.png", meta: { anime: true }, created_at: new Date().toISOString() });
  return load(id);
};
/** «🎥 فيديو الشخص» of the first character, this long. */
const clip = (p: Project, seconds: number) => table("film_assets").push({ id: `clip-${p.id}`, project_id: p.id, kind: "upload", ref_key: "CHR-01", status: "uploaded", storage_path: "clip.mp4", meta: { anime: true, use: "clip", seconds }, created_at: new Date().toISOString() });
const act = async (p: Project, input: Row, user = "u1") => {
  const r = await studio.animeAction(load(p.id), person(user), input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const view = (p: Project) => studio.animeView(load(p.id));
/** «ولّد» of the first scene as the page presses it: with the price on its button (null: it shows none). */
const press = async (p: Project, o: { resolution?: VideoResolution; takes?: number } = {}, user = "u1") => {
  const { resolution = "480p", takes = 1 } = o;
  const v = await view(p);
  const quote = quoteVideos(v, [v.state.scenes[0]], resolution, takes);
  await act(p, { action: "scene_generate", id: v.state.scenes[0].id, resolution, takes, ...(quote ? { shown: quote.total } : {}) }, user);
  return quote;
};
/** «ولّد الحلقة», the same way. */
const pressEpisode = async (p: Project, resolution: VideoResolution = "480p") => {
  const v = await view(p);
  const quote = quoteVideos(v, episodeGens(v, "EP1"), resolution);
  const r = await act(p, { action: "director_run", episode: "EP1", resolution, ...(quote ? { shown: quote.total } : {}) });
  return { quote, warning: (r as { warning?: string }).warning };
};
/** What the videos took from the wallet, in halalas (the director's replies are counted apart). */
const taken = (id = "u1") => {
  const mine = new Set(videoJobs().map((j) => j.id));
  return 0 - table("smart_coin_ledger").filter((r) => r.user_id === id && mine.has(r.ref)).reduce((n, r) => n + Number(r.delta), 0);
};
const usual = (model: VideoModel, resolution: VideoResolution, seconds: number, ref = 0) => coinsFor(videoCostUsd(model, resolution, seconds, ref), "video");
const course = (model: VideoModel, resolution: VideoResolution, seconds: number, ref = 0) => courseHalalas(videoCostUsd(model, resolution, seconds, ref));
const start = 100_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  Object.assign(h, { tables: {}, balance: { u1: start, u2: start }, sent: [], asked: 0, plan: 0, atCost: [], open: [], pass: null, background: [] });
});

describe("the prices filmed in the last lesson", () => {
  // the lesson's own table, in riyals: the video alone, and with the plan video (written here again: the lesson cannot change)
  const TABLE: [VideoModel, VideoResolution, number, number | null][] = [
    ["happy-wan", "480p", 4.5, 8.5],
    ["pixverse-v7", "480p", 3, 6],
    ["wan-3.0", "480p", 4.5, 8.5],
    ["seedance-2.0", "480p", 6, 11.5],
    ["seedance-2.5", "480p", 8.5, 17],
    ["kling-4.5", "480p", 4.5, null],
    ["kling-4", "720p", 13, null],
  ];

  // Kling 4.5 costs more at fal since 1 January 2027: the owner chose 5.5 instead of the filmed 4.5
  const NOW: Partial<Record<VideoModel, number>> = { "kling-4.5": 5.5 };

  it("the site's table is the lesson's, and today's prices are the same but the one the owner raised", () => {
    expect(FILMED_PRICES.map((x) => [x.model, x.resolution, x.alone / 100, x.plan === null ? null : x.plan / 100])).toEqual(TABLE);
    for (const x of filmedNow()) expect([x.model, x.aloneNow, x.planNow]).toEqual([x.model, NOW[x.model] ? NOW[x.model]! * 100 : x.alone, x.plan]);
  });

  it.each(TABLE)("%s at %s: the button says it, and the wallet gives exactly it", async (model, resolution, filmed, plan) => {
    const alone = NOW[model] ?? filmed;
    await student();
    const p = await work([scene("EP1-SC01", FILMED_SECONDS, { model })]);
    expect((await press(p, { resolution }))?.total).toBe(alone * 100);
    expect(taken()).toBe(alone * 100);
    // the generator's own count may differ a little: the price that was shown stands
    await succeedJob(String(videoJobs()[0].id), { costUsd: videoCostUsd(model, resolution, FILMED_SECONDS) * 1.05 });
    expect(taken()).toBe(alone * 100);
    if (plan === null) return;
    h.plan = FILMED_SECONDS;
    expect((await press(p, { resolution }))?.total).toBe(plan * 100);
    expect(taken()).toBe((alone + plan) * 100);
  });

  it("a price that moves away from the lesson is shown to the owner beside the filmed one", () => {
    const pricing: Pricing = { usdToSar: 5, stepHalalas: 50, marginPct: 80 };
    const card = (p: Pricing) => renderToStaticMarkup(createElement(CoursePriceSwitch, { initial: { offer: { on: true, word: WORD, course: COURSE }, courses: [], people: 3, pricing: p } }));
    // (only Kling 4.5 is away from the lesson at the usual pricing)
    expect(filmedNow({ usdToSar: 3.75, stepHalalas: 50, marginPct: 80 }).filter((x) => x.aloneNow !== x.alone || x.planNow !== x.plan).map((x) => [x.model, x.aloneNow])).toEqual([["kling-4.5", 550]]);
    expect(filmedNow(pricing)[0].aloneNow).toBeGreaterThan(450);
    expect(card(pricing)).toContain("تغيّرت عن جدول الدرس");
    expect(card(pricing)).toContain("بالدرس");
  });
});

describe("the price itself", () => {
  it("is never under the cost and never above the usual one, for every generator, quality and length", () => {
    for (const model of ANIME_MODELS)
      for (const resolution of ["480p", "720p", "1080p"] as const)
        for (let s = 3; s <= VIDEO_MODELS[model].maxSeconds; s++)
          for (const ref of [0, 4, s]) {
            const usd = videoCostUsd(model, resolution, s, ref);
            expect(courseHalalas(usd)).toBeGreaterThanOrEqual(costHalalas(usd));
            // (a very short video costs so little that both round to the same half riyal)
            expect(courseHalalas(usd)).toBeLessThanOrEqual(coinsFor(usd, "video"));
          }
  });

  it("when the owner's own profit is lower, the usual price stands", () => {
    const p: Pricing = { usdToSar: 3.75, stepHalalas: 50, marginPct: 20 };
    const usd = videoCostUsd("seedance-2.5", "480p", 15);
    expect(courseHalalas(usd, p)).toBe(sellHalalas(costHalalas(usd, p), p));
    expect(courseHalalas(usd, p)).toBeLessThan(courseHalalas(usd));
  });
});

describe("the owner's card", () => {
  it("opens only with a word and a course, never with the trial's own word, and counts who wrote it", async () => {
    expect(await stops(price.setPriceOffer({ on: true, word: "", course: COURSE }, "o"))).toBe(400);
    expect(await stops(price.setPriceOffer({ on: true, word: WORD, course: "" }, "o"))).toBe(400);
    expect(await stops(price.setPriceOffer({ on: true, word: "كلمة", course: COURSE }, "o"))).toBe(400);
    await openTrial();
    expect(await said(price.setPriceOffer({ on: true, word: ` ${TRIAL_WORD.toUpperCase()} `, course: COURSE }, "o"))).toBe(COURSE_PRICE_SAYS.same);
    expect((await price.priceOfferAdmin()).offer.on).toBe(false);
    await student();
    await enter();
    expect(await price.priceOfferAdmin()).toMatchObject({ offer: { on: true, word: WORD, course: COURSE }, people: 1 });
  });
});

describe("«فعّل الكود»", () => {
  it("the course open and the code written: on, once for the account, at the same moment too", async () => {
    await open();
    enrol("u1");
    expect(await Promise.all([enter("u1", ` ${WORD.toUpperCase()} `), enter(), enter()])).toEqual([{ price: true }, { price: true }, { price: true }]);
    expect(await enter()).toEqual({ price: true });
    expect(table("jawad_settings").filter((r) => String(r.key).startsWith("course-price:"))).toHaveLength(1);
    expect(await price.hasCoursePrice(person("u1"))).toBe(true);
  });

  it("no course: refused with a link to its page, whatever was written, and his prices do not move", async () => {
    await open();
    for (const code of [WORD, "wrong-word"]) {
      const e = await enter("u2", code).catch((x: unknown) => x);
      expect(e).toMatchObject({ message: COURSE_SAYS.course, status: 403, data: { link: expect.stringContaining(COURSE) } });
    }
    expect(await price.hasCoursePrice(person("u2"))).toBe(false);
    const p = await work([scene("EP1-SC01", 15)], "u2");
    expect(await press(p, {}, "u2")).toBeNull();
    expect(taken("u2")).toBe(usual("happy-wan", "480p", 15));
  });

  it("a wrong word, an empty one, and a code the owner stopped: said as it is", async () => {
    await open();
    enrol("u1");
    expect(await said(enter("u1", "wrong-word"))).toBe(COURSE_SAYS.word);
    expect(await said(enter("u1", ""))).toBe(COURSE_SAYS.off);
    await open(false);
    expect(await said(enter())).toBe(COURSE_SAYS.off);
    expect(await price.hasCoursePrice(person("u1"))).toBe(false);
  });

  it("the trial's code in the same box works as before, beside this one", async () => {
    await open();
    await openTrial();
    enrol("u1");
    expect(await enter("u1", TRIAL_WORD)).toMatchObject({ until: expect.any(String) });
    expect(await price.hasCoursePrice(person("u1"))).toBe(false);
    // used already: said for its own word; another word is simply wrong
    expect(await said(enter("u1", TRIAL_WORD))).toBe(COURSE_SAYS.again);
    expect(await said(enter("u1", "wrong-word"))).toBe(COURSE_SAYS.word);
    expect(await enter()).toEqual({ price: true });
  });

  it("without this code the box answers exactly as the trial does", async () => {
    await openTrial();
    enrol("u1");
    for (const [id, code] of [["u1", "wrong-word"], ["u1", ""], ["u2", TRIAL_WORD], ["u1", TRIAL_WORD], ["u1", TRIAL_WORD]] as const) {
      const before = structuredClone(h.tables);
      const own = await trial.redeemCourseCode(person(id), code).then((x) => x, (e: { message: string; status: number }) => [e.message, e.status]);
      h.tables = before;
      expect(await enter(id, code).then((x) => x, (e: { message: string; status: number }) => [e.message, e.status])).toEqual(own);
    }
  });

  it("an account that pays the bare cost is told that it pays less already", async () => {
    await open();
    enrol("u1");
    h.atCost = ["u1@x.com"];
    expect(await said(enter())).toBe(COURSE_PRICE_SAYS.atCost);
  });
});

describe("what the button says is what is taken", () => {
  it("has the course but did not write the code: nothing changes, and a price he sends changes nothing for him", async () => {
    await open();
    enrol("u1");
    const p = await work([scene("EP1-SC01", 15)]);
    expect((await view(p)).price).toMatchObject({ state: "enter" });
    expect(await press(p)).toBeNull();
    expect(taken()).toBe(usual("happy-wan", "480p", 15));
    // what was not used comes back, as always
    await succeedJob(String(videoJobs()[0].id), { costUsd: videoCostUsd("happy-wan", "480p", 10) });
    expect(taken()).toBe(usual("happy-wan", "480p", 10));
    expect(await said(act(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p", shown: 100 }))).toBe(COURSE_PRICE_SAYS.higher(usual("happy-wan", "480p", 15)));
  });

  it("several takes, another quality, a real person's video and an unsaved length: the same amount, to the halala", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 7)]);
    expect((await press(p, { resolution: "720p", takes: 3 }))?.total).toBe(3 * course("happy-wan", "720p", 7));
    expect(taken()).toBe(3 * course("happy-wan", "720p", 7));
    clip(p, 4);
    expect((await press(p))?.total).toBe(course("happy-wan", "480p", 7, 4));
    expect(taken()).toBe(3 * course("happy-wan", "720p", 7) + course("happy-wan", "480p", 7, 4));
    // (the page counts a scene as it will be saved)
    const v = await view(p);
    const edited = normalizeScene({ ...v.state.scenes[0], seconds: 99.6 }, v.state.builder)!;
    const shown = quoteVideos(v, [edited], "480p")!.total;
    const before = taken();
    await act(p, { action: "scene_save", scene: { ...v.state.scenes[0], seconds: 99.6 } });
    await act(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p", shown });
    expect(taken() - before).toBe(shown);
  });

  it("a video that failed gives all of it back", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    await press(p);
    await failJob(String(videoJobs()[0].id), new Error("no"));
    expect(taken()).toBe(0);
    expect(h.balance.u1).toBe(start);
  });

  it("the generator took more than was held: never under the cost", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    await press(p);
    const usd = videoCostUsd("happy-wan", "480p", 15) * 3;
    await succeedJob(String(videoJobs()[0].id), { costUsd: usd });
    expect(taken()).toBe(costHalalas(usd));
  });

  it("the owner changes the dollar's price: the button follows, and so does the wallet", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    table("film_limits").push({ scope: "all", target: "", key: "price_usd_sar_x100", value: 500 });
    try {
      await loadPricing(true);
      // the browser still has the site's default prices: the page counts with the ones it was given
      const v = await view(p);
      setPricing({});
      const shown = quoteVideos(v, [v.state.scenes[0]], "480p")!.total;
      expect(shown).toBeGreaterThan(450);
      await loadPricing(true);
      await act(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p", shown });
      expect(taken()).toBe(shown);
    } finally {
      h.tables.film_limits = [];
      await loadPricing(true);
    }
  });

  it.each(["happy-wan", "kling-4.5"] as const)("«ولّد الحلقة بتوليد واحد» on %s: every generation it makes is in the price", async (model) => {
    await student();
    const max = VIDEO_MODELS[model].maxSeconds;
    const p = await work([max, 10, 9, max].map((s, i) => scene(`EP1-SC0${i + 1}`, s, { model, prompt: undefined })), "u1", { episodes: [{ id: "EP1", title: "الحلقة ١", model }] });
    const { quote, warning } = await pressEpisode(p, model === "kling-4.5" ? "480p" : "720p");
    expect(warning).toBeUndefined();
    expect(h.sent.map((x) => (x.scenes as string[]).length)).toEqual([1, 2, 1]);
    expect(quote!.videos).toBe(3);
    expect(taken()).toBe(quote!.total);
  });

  it("scene by scene: the one that waits its turn takes what was shown when it was pressed, or nothing", async () => {
    await student();
    const scenes = [scene("EP1-SC01", 5), scene("EP1-SC02", 6), scene("EP1-SC03", 15, { after: ["EP1-SC01"] })];
    const split = { episodes: [{ id: "EP1", title: "الحلقة ١", by: "scenes" as const }] };
    const finish = () => { for (const a of table("film_assets")) if (a.kind === "video") Object.assign(a, { status: "generated", storage_path: "v.mp4" }); };
    const p = await work(scenes, "u1", split);
    const { quote } = await pressEpisode(p);
    expect(quote).toMatchObject({ videos: 3, total: [5, 6, 15].reduce((n, s) => n + course("happy-wan", "480p", s), 0) });
    expect(taken()).toBe(course("happy-wan", "480p", 5) + course("happy-wan", "480p", 6));
    finish();
    await studio.startQueued(load(p.id), person("u1"));
    expect(taken()).toBe(quote!.total);

    // the code is stopped while a scene waits: it does not start at a price nobody saw
    const q = await work(scenes, "u1", split);
    const before = taken();
    await pressEpisode(q);
    const two = taken();
    finish();
    await open(false);
    expect(await studio.startQueued(load(q.id), person("u1"))).toContain(COURSE_PRICE_SAYS.higher(usual("happy-wan", "480p", 15)));
    expect(taken()).toBe(two);
    expect(two - before).toBe(course("happy-wan", "480p", 5) + course("happy-wan", "480p", 6));
    expect((await view(q)).state.scenes.some((s) => s.queued || s.agreed !== undefined)).toBe(false);
  });

  it("«اعتمد بـ1080p» of a Kling 4.5 draft; the film maker's own stays at the usual price", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15, { model: "kling-4.5" })]);
    const draft = (id: string, project: string) => table("film_assets").push({ id, project_id: project, kind: "video", ref_key: "EP1-SC01", status: "generated", storage_path: "d.mp4", meta: { model: "kling-4.5", resolution: "480p", durationSec: 16, draftId: "d1", anime: true }, created_at: new Date().toISOString() });
    draft("draft-1", p.id);
    const v = await view(p);
    const quote = quoteFinal(v, v.videos["EP1-SC01"][0].seconds)!;
    expect(quote.total).toBe(course("kling-4.5", "1080p", 16));
    await studio.animeAction(load(p.id), person("u1"), { action: "video_final", assetId: "draft-1", shown: quote.total });
    expect(taken()).toBe(quote.total);
    await finalizeKlingDraft(load(p.id), person("u1"), "draft-1");
    expect(taken()).toBe(quote.total + usual("kling-4.5", "1080p", 16));
  });
});

describe("never above what was shown", () => {
  it("the owner stops the code: everybody is back to the usual price at once, told before anything is written or taken", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15, { prompt: undefined })]);
    const shown = quoteVideos(await view(p), (await view(p)).state.scenes, "480p")!.total;
    await open(false);
    expect(await said(act(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p", shown }))).toBe(COURSE_PRICE_SAYS.higher(usual("happy-wan", "480p", 15)));
    expect([h.asked, h.sent.length, h.balance.u1]).toEqual([0, 0, start]);
    const v = await view(p);
    expect(v.price).toMatchObject({ state: "stopped" });
    expect(quoteVideos(v, v.state.scenes, "480p")).toBeNull();
    await press(p);
    expect(taken()).toBe(usual("happy-wan", "480p", 15));
    // opened again: back with nothing to write
    await open();
    expect((await press(p))?.total).toBe(450);
  });

  it("the course closed on the account: the usual price, with a link to its page", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    h.tables.learn_grants = [];
    expect((await view(p)).price).toMatchObject({ state: "closed", link: expect.stringContaining(COURSE) });
    await press(p);
    expect(taken()).toBe(usual("happy-wan", "480p", 15));
  });

  it("a short wallet is refused as always, with nothing taken", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    h.balance.u1 = 449;
    await expect(press(p)).rejects.toMatchObject({ status: 402, data: { topup: { need: 450 } } });
    expect([h.balance.u1, h.sent.length]).toEqual([449, 0]);
  });
});

describe("it never stacks with anything else", () => {
  it("the free trial comes first; what is outside it is at the course's price, once he agrees", async () => {
    await openTrial();
    await student();
    await enter("u1", TRIAL_WORD);
    const p = await work([scene("EP1-SC01", 15)]);
    expect((await press(p))?.total).toBe(0);
    expect(h.balance.u1).toBe(start);
    await expect(press(p)).rejects.toMatchObject({ data: { gift: "one" } });
    await act(p, { action: "gift_pay", on: true });
    expect((await press(p))?.total).toBe(450);
    expect(taken()).toBe(450);
  });

  it("an episode with the trial's free video in it: the button says the whole price, and that less is taken", async () => {
    await openTrial();
    await student();
    await enter("u1", TRIAL_WORD);
    const p = await work([scene("EP1-SC01", 8), scene("EP1-SC02", 6)], "u1", { episodes: [{ id: "EP1", title: "الحلقة ١", by: "scenes" }] });
    // more than one video is outside the trial: nothing starts before he agrees to pay for the rest
    await expect(pressEpisode(p)).rejects.toMatchObject({ data: { gift: "scenes" } });
    await act(p, { action: "gift_pay", on: true });
    const { quote, warning } = await pressEpisode(p);
    expect(warning).toBeUndefined();
    expect(quote).toMatchObject({ less: true, videos: 2, total: course("happy-wan", "480p", 8) + course("happy-wan", "480p", 6) });
    expect(h.sent).toHaveLength(2);
    expect(taken()).toBe(course("happy-wan", "480p", 6));
  });

  it("«لامحدود» makes it free while its balance lasts; past it, the take he chose at the price he saw", async () => {
    await student();
    h.pass = { generator: "happy-wan", resolution: "480p", left: 20 };
    const p = await work([scene("EP1-SC01", 15)]);
    const first = await press(p, { resolution: "720p", takes: 2 });
    expect(first).toMatchObject({ pass: true, total: 2 * course("happy-wan", "720p", 15) });
    expect(h.sent.map((s) => s.resolution)).toEqual(["480p", "720p"]);
    expect(taken()).toBe(course("happy-wan", "720p", 15));
    // five seconds are left in it: a scene of fifteen is not free any more, and the button says so
    expect((await press(p))?.pass).toBe(false);
    expect(taken()).toBe(course("happy-wan", "720p", 15) + 450);
  });

  it("a pass works as it always did for whoever has no course price", async () => {
    h.pass = { generator: "happy-wan", resolution: "480p", left: 0 };
    const p = await work([scene("EP1-SC01", 15)]);
    await press(p, { resolution: "720p" });
    expect(h.sent.map((s) => s.resolution)).toEqual(["480p"]);
    expect(taken()).toBe(usual("happy-wan", "480p", 15));
  });

  it("an account at the bare cost keeps its own lower price, and an open account pays nothing", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    h.atCost = ["u1@x.com"];
    expect((await view(p)).price).toBeNull();
    await press(p);
    expect(taken()).toBe(costHalalas(videoCostUsd("happy-wan", "480p", 15)));
    Object.assign(h, { atCost: [], open: ["u1@x.com"] });
    const before = h.balance.u1;
    expect((await view(p)).price).toMatchObject({ state: "on", free: true });
    await press(p);
    expect(h.balance.u1).toBe(before);
  });

  it("a series' scene stays at the usual price: its own wallet pays", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    table("film_projects").find((x) => x.id === p.id)!.series_id = "s1";
    expect((await view(p)).price).toBeNull();
    await press(p);
    expect(taken()).toBe(usual("happy-wan", "480p", 15));
  });
});

describe("what the studio shows", () => {
  const box = (o: { trial?: Parameters<typeof CourseTrial>[0]["trial"]; price?: CoursePriceView | null; gift?: Parameters<typeof CourseTrial>[0]["gift"]; login?: string }) => renderToStaticMarkup(createElement(CourseTrial, { gift: null, trial: null, price: null, onDone: () => {}, ...o }));
  const link = `/jawad-ai/course/${COURSE}`;
  const running = { kind: "trial" as const, until: "الخميس ٩:٣٠ م", open: true, pay: false, videoUsed: false, picturesLeft: 4 };

  it("one box for the two codes, wherever one of them can still be written", () => {
    expect(box({})).toBe("");
    expect(box({ trial: { state: "enter", link } })).toBe(box({ trial: { state: "enter", link }, price: { state: "enter", link } }));
    expect(box({ trial: { state: "enter", link } })).toContain("🎁 عندك كود الدورة؟");
    expect(box({ price: { state: "enter", link } })).toContain("🏷️ عندك كود سعر الدورة؟");
    expect(box({ gift: running, price: { state: "enter", link } })).toMatch(/تجربتك المجانية شغالة[\s\S]*عندك كود سعر الدورة؟/);
    expect(box({ trial: { state: "over", link }, price: { state: "enter", link } })).toMatch(/انتهت تجربتك المجانية[\s\S]*عندك كود سعر الدورة؟/);
    expect(box({ price: { state: "enter", link }, login: "/login" })).toContain("سجّل دخولك أول");
    expect(box({ price: { state: "on", link } })).toContain("سعر الدورة شغال على حسابك");
    expect(box({ price: { state: "stopped", link } })).toContain("وقف");
    expect(box({ price: { state: "closed", link } })).toContain(link);
  });

  it("the price is on the button with the coin, and the line under it says what it is", () => {
    const on = (quote: Parameters<typeof PriceOn>[0]["quote"]) => renderToStaticMarkup(createElement(PriceOn, { quote }));
    const line = (quote: Parameters<typeof PriceLine>[0]["quote"], free = false) => renderToStaticMarkup(createElement(PriceLine, { quote, writes: true, free }));
    expect(on({ total: 450, videos: 1, pass: false })).toMatch(/<svg[\s\S]*4\.50/);
    expect(on(null) + on({ total: 0, videos: 1, pass: false }) + line(null)).toBe("");
    expect(line({ total: 450, videos: 1, pass: false })).toContain("وهو اللي ينخصم من رصيدك");
    expect(line({ total: 450, videos: 1, pass: true })).toContain("مجاني لين يخلص رصيدها");
    expect(line({ total: 900, videos: 2, pass: false }, true)).toContain("ما ينخصم منك شي");
    expect(line({ total: 900, videos: 2, pass: false, less: true })).toContain("أقل منه لأن فيديو تجربتك المجاني");
  });

  it("the codes never leave the server", async () => {
    await openTrial();
    await student();
    const p = await work([scene("EP1-SC01", 15)]);
    const all = JSON.stringify([await view(p), await price.coursePriceView(null), await price.coursePriceView("u1"), await price.coursePriceView("u2")]);
    expect(all).not.toContain(WORD);
    expect(all).not.toContain(TRIAL_WORD);
  });
});
