import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANIME_GIFT, type GiftAsk, type GiftView } from "@config/anime-gift";
import { cleanWord, COURSE_SAYS, COURSE_TRIAL, COURSE_TRIAL_USD, readCourseOffer, TRIAL_WHY, trialVideoFree } from "@config/course-trial";
import { buildTemplate, PLAN_TEMPLATES, planCast, templateBlock } from "@config/film-plan-templates";
import { emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";

// «تجربة الدورة»: whoever has the anime course open on his account writes its code and tries «ستوديو الأنمي» free for 24
// hours: 4 pictures, the replies, and one HappyWan video of up to 15 seconds at 480p, once. The real studio, jobs ledger,
// wallet and trial run here on tables in memory; Claude, the painter and the generator are fakes, so nothing is paid.
// (The code here is made up: the real one is only in /admin.)

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  balance: {} as Record<string, number>,
  down: false,
  n: 0,
  sent: [] as Row[],
  asked: 0,
  plan: null as { seconds: number } | null,
  /** the plan kept for a scene or a group (a ready template's, not approved) */
  kept: {} as Record<string, Row>,
  reply: null as unknown,
  ready: null as unknown,
  drawn: 0,
  planned: 0,
  told: [] as string[],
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
vi.mock("@/lib/access", () => ({ unlimitedFor: async () => false, fullAccessOf: async () => null }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ takeUnlimited: async () => ({ free: false, holdMs: 0 }), giveBackUnlimitedFast: async () => {}, passFit: async () => null, unlimitedTicket: async () => null }));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ robotSub: async () => null, recordRobotUse: async () => {}, settleRobotUse: async () => {}, filmTrialRunning: async () => false }));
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
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async (q: { turns: unknown }) => (h.asked++, h.told.push(JSON.stringify(q.turns)), { data: h.reply ?? { prompt: "A quiet shot." }, usage: {} }), claudeCost: () => 0.05, totalTokens: () => 100 }));
vi.mock("@/lib/film/video-plan", () => ({ planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => (h.plan ? { path: "plan.mp4", seconds: h.plan.seconds, legend: "" } : null), scenePlansOf: async () => new Map(), planOf: async (_p: string, id: string) => h.kept[id] ?? { status: "approved", meta: {} }, makePlan: async () => void h.planned++, templatePlan: async (_p: string, v: { ref_key: string }, _c: unknown, _l: string, _o: string, choice: { template: string }) => ((h.kept[v.ref_key] = { id: `plan-${++h.n}`, status: "generated", meta: { template: choice.template, plan: h.ready } }), h.ready), planUploadUrl: async () => ({}), confirmPlanVideo: async () => {} }));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, finalizeKlingDraft: async () => ({}), submitVideo: async (_p: unknown, job: string, _a: string, o: Row) => void h.sent.push({ job, ...o }) }));
// the painter itself is a fake; its paid job is the real one
vi.mock("@/lib/film/sheets", async () => {
  const { startJob } = await import("@/lib/film/usage");
  return {
    startImage: async (p: { id: string }, user: { id: string }, o: Row & { gift?: GiftAsk }) => {
      await startJob({ projectId: p.id, user, service: "openai_image", operation: "sheet_image", idempotencyKey: `image:${++h.n}`, estimateUsd: 0.12, units: 1, unit: "images", gift: o.gift });
      h.drawn++;
    },
  };
});

const studio = await import("@/lib/film/anime-studio");
const offer = await import("@/lib/film/course-trial");
const gift = await import("@/lib/film/anime-gift");
const { failJob, succeedJob } = await import("@/lib/film/usage");
type Project = Parameters<typeof studio.animeAction>[0];

const HOUR = 3600_000;
const COURSE = "11111111-2222-4333-8444-555555555555";
const WORD = "test-word-7";
const person = (id: string) => ({ id, email: `${id}@x.com` });
const table = (t: string) => (h.tables[t] ??= []);
const jobs = (operation = "director_video") => table("film_jobs").filter((j) => j.operation === operation);
/** The course opens on this account (as a paid order, the second of two and the owner's own list all do). */
const enrol = (id: string, by = "شراء") => table("learn_grants").push({ course_id: COURSE, email: `${id}@x.com`, granted_by: by });
const open = () => offer.setCourseOffer({ on: true, word: WORD, course: COURSE }, "owner");
const redeem = (id = "u1", code: unknown = WORD) => offer.redeemCourseCode(person(id), code);
const said = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const why = (p: Promise<unknown>) => p.then(() => "ok", (e: { data?: { gift?: string }; message: string }) => e.data?.gift ?? e.message);
/** `ms` later (the timers stay real, so the tables still answer). */
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

const element = (n: number, over: Partial<AnimeElement> = {}): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: `ش${n}`, look: "a boy", about: "", versions: [{ v: 1, note: "" }], ...over });
const scene = (id: string, seconds: number, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01"], refs: ["CHR-01"], model: "happy-wan", mode: "refs", seconds, prompt: "p", promptModel: over.model ?? "happy-wan", ...over }, emptyAnimeState().builder)!;
const load = (id: string) => structuredClone(table("film_projects").find((p) => p.id === id)) as unknown as Project;
const put = (id: string, change: Partial<AnimeState>) => {
  const row = table("film_projects").find((x) => x.id === id)!;
  row.intake = { anime: { ...readAnimeState(row.intake)!, extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], elements: [element(1)], ...change } };
};
const work = async (scenes: AnimeScene[], user = "u1", change: Partial<AnimeState> = {}) => {
  const { id } = await studio.createAnimeProject(person(user), "", "فارس يحمي قريته", {});
  put(id, { scenes, ...change });
  return load(id);
};
const press = async (p: Project, input: Row, user = "u1") => {
  const r = await studio.animeAction(load(p.id), person(user), input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const generate = (p: Project, o: Row = {}, id = "EP1-SC01") => press(p, { action: "scene_generate", id, resolution: "480p", ...o });
const draw = (p: Project, key = "CHR-01", user = "u1") => press(p, { action: "element_draw", key }, user);
const start = 100_000;
const spent = (id = "u1") => start - h.balance[id];
const view = (p: Project) => studio.animeView(load(p.id));
/** The course open, the code written, and an empty wallet. */
const student = async () => {
  await open();
  enrol("u1");
  await redeem();
  h.balance.u1 = 0;
};
const free = () => expect(h.balance.u1).toBe(0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  Object.assign(h, { tables: {}, balance: { u1: start, u2: start }, down: false, sent: [], asked: 0, plan: null, kept: {}, reply: null, drawn: 0, planned: 0, told: [], background: [] });
});

describe("«فعّل الكود»", () => {
  it("does nothing until the owner sets the word and opens it", async () => {
    enrol("u1");
    expect(await said(redeem())).toBe(COURSE_SAYS.off);
    await expect(offer.setCourseOffer({ on: true, word: "", course: COURSE }, "o")).rejects.toThrow("اكتب الكود");
    await expect(offer.setCourseOffer({ on: true, word: WORD, course: "" }, "o")).rejects.toThrow("اختر الدورة");
    await offer.setCourseOffer({ on: false, word: WORD, course: COURSE }, "o");
    expect(await said(redeem())).toBe(COURSE_SAYS.off);
    expect((await view(await work([]))).trial).toBeNull();
    expect(await offer.courseTrialView(null)).toBeNull();
    await open();
    expect((await view(await work([]))).trial).toMatchObject({ state: "enter" });
  });

  it("no course on the account: refused, with a link to its page, whatever was written", async () => {
    await open();
    for (const code of [WORD, "wrong"]) {
      const e = await redeem("u1", code).catch((x) => x);
      expect(e.message).toBe(COURSE_SAYS.course);
      expect(e.data).toEqual({ link: `/jawad-ai/course/${COURSE}` });
    }
    expect((await view(await work([]))).gift).toBeNull();
  });

  it("the course open (a buyer, the second of two): 24 hours from his own press; a wrong word: nothing", async () => {
    await open();
    enrol("u1");
    enrol("u2", "الشخص الثاني");
    expect(await said(redeem("u1", "nope"))).toBe(COURSE_SAYS.word);
    await redeem("u1", ` ${WORD.toUpperCase()} `);
    later(5 * HOUR);
    await redeem("u2");
    expect(await offer.courseOfferAdmin()).toMatchObject({ people: 2, running: 2 });
    later(20 * HOUR);
    expect(await offer.courseOfferAdmin()).toMatchObject({ people: 2, running: 1 });
    expect(await gift.trialDoor("u1")).toBeNull();
    expect(await gift.trialDoor("u2")).toMatchObject({ kind: "trial", open: true, picturesLeft: 4, videoUsed: false, pay: false });
  });

  it("once for an account: again, at the same moment, after it ended, and after its e-mail moves to a new account", async () => {
    await open();
    enrol("u1");
    const all = await Promise.all(Array.from({ length: 6 }, () => said(redeem())));
    expect(all.filter((x) => x === "ok")).toHaveLength(1);
    expect(all.filter((x) => x === COURSE_SAYS.again)).toHaveLength(5);
    later(30 * HOUR);
    expect(await said(redeem())).toBe(COURSE_SAYS.again);
    expect(await said(offer.redeemCourseCode({ id: "new", email: "U1@x.com" }, WORD))).toBe(COURSE_SAYS.again);
    expect(JSON.stringify(table("jawad_settings").find((r) => r.key === offer.trialKey("u1")))).not.toContain("x.com");
  });
});

describe("the 24 hours in the studio, with an empty wallet", () => {
  it("from the story to one 15-second video: the replies, 4 pictures and the video take nothing", async () => {
    await student();
    const { id } = await studio.createAnimeProject(person("u1"), "", "فارس يحمي قريته", { quick: {} });
    const p = load(id);
    h.reply = { script: "المشهد ١" };
    await press(p, { action: "script_write", trial: true });
    // a story too long for it comes back as one short film
    h.reply = {
      episodes: [{ id: "EP1", title: "أ" }, { id: "EP2", title: "ب" }],
      elements: [1, 2, 3, 4].map((n) => ({ id: `CHR-0${n}`, kind: "character", name: `ش${n}`, about: "", look: "a boy" })),
      scenes: [10, 20, 9].map((seconds, i) => ({ id: `S${i}`, episode: i < 2 ? "EP1" : "EP2", title: "م", summary: `حدث ${i}`, dialogue: "", elements: ["CHR-01"], state_in: "", state_out: "", after: [], seconds })),
    };
    await press(p, { action: "extract", trial: true });
    expect(h.told.at(-1)).toContain("4 بالكثير");
    const s = readAnimeState(load(id).intake)!;
    expect(s.scenes.every((x) => x.model === "happy-wan")).toBe(true);
    expect(s.scenes.reduce((n, x) => n + x.seconds, 0)).toBe(15);
    for (const e of s.elements) await draw(p, e.id);
    h.reply = null;
    await press(p, { action: "director_run", episode: "EP1", trial: true });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ model: "happy-wan", resolution: "480p", durationSec: 15 });
    expect(h.planned).toBe(0);
    free();
    // the real cost of a free video is still on the owner's record
    await succeedJob(String(jobs()[0].id), { costUsd: 0.75 });
    expect(table("site_costs").length).toBeGreaterThan(0);
    free();
    expect((await view(p)).gift).toMatchObject({ kind: "trial", videoUsed: true, picturesLeft: 0 });
  });

  it("4 pictures and one video over all his works together", async () => {
    await student();
    const a = await work([scene("EP1-SC01", 10)]);
    const b = await work([scene("EP1-SC01", 5)]);
    for (const p of [a, b, a, b]) await draw(p);
    expect(await why(draw(a))).toBe("pictures");
    expect(await why(draw(b))).toBe("pictures");
    await generate(a);
    expect(await why(generate(b))).toBe("one");
    expect(h.drawn).toBe(4);
    expect(h.sent).toHaveLength(1);
    free();
  });

  it("more than 15 seconds, another generator, a higher quality, several takes, a plan, sound: refused in its own words, nothing made", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 16), scene("EP1-SC02", 5, { model: "wan-3.0" }), scene("EP1-SC03", 5)]);
    expect(await said(generate(p))).toBe(TRIAL_WHY.seconds);
    expect(await said(generate(p, {}, "EP1-SC02"))).toBe(TRIAL_WHY.model);
    expect(await said(generate(p, { resolution: "720p" }, "EP1-SC03"))).toBe(TRIAL_WHY.resolution);
    expect(await said(generate(p, { takes: 2 }, "EP1-SC03"))).toBe(TRIAL_WHY.takes);
    expect(await said(press(p, { action: "plan", genId: "EP1-SC03", on: true }))).toBe(TRIAL_WHY.plan);
    // (approving one sends it as a video)
    expect(await said(press(p, { action: "plan_video_url", genId: "EP1-SC03" }))).toBe(TRIAL_WHY.plan);
    expect(await said(press(p, { action: "plan_video_confirm", genId: "EP1-SC03", path: "x", seconds: 5 }))).toBe(TRIAL_WHY.plan);
    const { soundGift } = await import("@/lib/film/anime-sound");
    expect(await said(soundGift(load(p.id)))).toBe(TRIAL_WHY.sound);
    h.plan = { seconds: 5 };
    expect(await said(generate(p, {}, "EP1-SC03"))).toBe(TRIAL_WHY.plan);
    const each = await work([scene("EP1-SC01", 5), scene("EP1-SC02", 5)], "u1", { episodes: [{ id: "EP1", title: "", by: "scenes" }] });
    expect(await said(press(each, { action: "director_run", episode: "EP1" }))).toBe(TRIAL_WHY.scenes);
    expect(h.sent).toEqual([]);
    expect(h.asked).toBe(0);
    free();
  });

  it("a ready template is free: the director writes the prompt on it, again when it changes, and no plan goes as a video", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 10, { prompt: "written before" })]);
    const pick = async (template: string) => {
      const t = PLAN_TEMPLATES.find((x) => x.id === template)!;
      h.ready = buildTemplate(t, { cast: planCast([{ id: "CHR-01", name: "فارس" }]), duration: 10, ratio: "16:9" });
      await press(p, { action: "plan_template", genId: "EP1-SC01", template });
    };
    const [a, b] = PLAN_TEMPLATES.filter((t) => !templateBlock(t, [{ name: "فارس" }]));
    await pick(a.id);
    expect(h.asked).toBe(0);
    await generate(p);
    expect(h.asked).toBe(1);
    expect(h.told.at(-1)).toContain("CAMERA AND BLOCKING PLAN");
    expect(h.sent).toHaveLength(1);
    expect(JSON.stringify(h.sent[0])).not.toContain("plan.mp4");
    // the video failed: the same template keeps its prompt, another one is written on
    await failJob(String(jobs().at(-1)!.id), "provider");
    await generate(p);
    expect(h.asked).toBe(1);
    await failJob(String(jobs().at(-1)!.id), "provider");
    await pick(b.id);
    await generate(p);
    expect(h.asked).toBe(2);
    expect(h.planned).toBe(0);
    free();
  });

  it("a ready template for the episode in one generation, too", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 5), scene("EP1-SC02", 5)]);
    const g = (await view(p)).runs.EP1[0];
    expect(g.scenes).toHaveLength(2);
    const t = PLAN_TEMPLATES.find((x) => !templateBlock(x, [{ name: "فارس" }]))!;
    h.ready = buildTemplate(t, { cast: planCast([{ id: "CHR-01", name: "فارس" }]), duration: 10, ratio: "16:9" });
    await press(p, { action: "plan_template", genId: g.id, template: t.id });
    await press(p, { action: "director_run", episode: "EP1" });
    expect(h.told.at(-1)).toContain("CAMERA AND BLOCKING PLAN");
    expect(h.sent).toHaveLength(1);
    expect(h.planned).toBe(0);
    free();
  });

  it("one scene of several may be the free video, and more than four people may be in the story", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 5), scene("EP1-SC02", 5)], "u1", { elements: [1, 2, 3, 4, 5].map((n) => element(n)) });
    await press(p, { action: "element_add", kind: "character", name: "سادس" });
    await generate(p, {}, "EP1-SC02");
    expect(h.sent).toHaveLength(1);
    free();
  });

  it("a failed video or picture is given back, up to a few tries", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 10)]);
    for (let i = 0; i < COURSE_TRIAL.videoTries; i++) {
      await generate(p);
      await failJob(String(jobs().at(-1)!.id), "provider");
    }
    expect(await why(generate(p))).toBe("one");
    await draw(p);
    await failJob(String(jobs("sheet_image").at(-1)!.id), "provider");
    expect((await view(p)).gift).toMatchObject({ picturesLeft: 4 });
    free();
  });

  it("presses at the same moment, in two works, never pass a limit", async () => {
    await student();
    const works = [await work([scene("EP1-SC01", 10)]), await work([scene("EP1-SC01", 10)])];
    const go = (input: Row) => Promise.all([0, 1, 0, 1, 0, 1].map((i) => why(studio.animeAction(load(works[i].id), person("u1"), input as Parameters<typeof studio.animeAction>[2]))));
    await go({ action: "scene_generate", id: "EP1-SC01", resolution: "480p" });
    await go({ action: "element_draw", key: "CHR-01" });
    expect(jobs().filter((j) => j.status !== "failed").length).toBeLessThanOrEqual(1);
    expect(jobs("sheet_image").filter((j) => j.status !== "failed").length).toBeLessThanOrEqual(4);
    free();
  });

  it("the replies stop at their own ceiling", async () => {
    await student();
    const p = await work([]);
    h.reply = { script: "x" };
    let n = 0;
    while (n < 100 && (await why(press(p, { action: "script_write" }))) === "ok") n++;
    expect(n).toBeGreaterThan(15);
    expect(n * 0.05).toBeLessThanOrEqual(COURSE_TRIAL.claudeUsd);
    expect(await why(press(p, { action: "script_write" }))).toBe("writing");
    free();
  });

  it("a work he already had is never cut down when it is read again; a new story is", async () => {
    const old = await work([scene("EP1-SC01", 20)]);
    later(HOUR);
    await student();
    h.reply = { episodes: [{ id: "EP1", title: "أ" }, { id: "EP2", title: "ب" }], elements: [], scenes: [20, 20].map((seconds, i) => ({ id: `S${i}`, episode: `EP${i + 1}`, title: "م", summary: "", dialogue: "", elements: [], state_in: "", state_out: "", after: [], seconds })) };
    await press(old, { action: "script", text: "قصة" });
    await press(old, { action: "extract" });
    expect(readAnimeState(load(old.id).intake)!.episodes).toHaveLength(2);
    const fresh = await work([]);
    await press(fresh, { action: "extract" });
    expect(readAnimeState(load(fresh.id).intake)!.episodes).toHaveLength(1);
    free();
  });
});

describe("«كمّل من رصيدي»", () => {
  it("what is outside the trial is paid only after he agrees, and what is inside it stays free", async () => {
    await student();
    h.balance.u1 = start;
    const p = await work([scene("EP1-SC01", 10)]);
    expect(await why(generate(p, { resolution: "720p" }))).toBe("resolution");
    await press(p, { action: "gift_pay", on: true });
    await generate(p, { resolution: "720p" });
    const paid = spent();
    expect(paid).toBeGreaterThan(0);
    await generate(p);
    await draw(p);
    expect(spent()).toBe(paid);
    await press(p, { action: "gift_pay", on: false });
    expect(await why(generate(p, { resolution: "720p" }))).toBe("resolution");
  });
});

describe("when it does not run", () => {
  it("after the 24 hours all is priced as usual, and a page that still says «مجاني» is told before anything is paid", async () => {
    await student();
    h.balance.u1 = start;
    const p = await work([scene("EP1-SC01", 10)]);
    later(24 * HOUR + 1000);
    expect((await view(p)).gift).toBeNull();
    expect((await view(p)).trial).toMatchObject({ state: "over" });
    expect(await said(generate(p, { trial: true }))).toBe(TRIAL_WHY.over);
    expect(await said(draw(p, "CHR-01"))).toBe("ok");
    expect(spent()).toBeGreaterThan(0);
    const before = spent();
    await generate(p, { trial: false });
    expect(spent()).toBeGreaterThan(before);
    later(4 * 24 * HOUR);
    expect((await view(p)).trial).toBeNull();
  });

  it("the course taken off the account: checked again at every step", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 8)]);
    h.tables.learn_grants = [];
    expect(await view(p)).toMatchObject({ gift: null, trial: { state: "closed" } });
    expect(await said(generate(p, { trial: true }))).toBe(TRIAL_WHY.over);
    expect(await said(generate(p))).toContain("خلص رصيدك");
    expect(h.sent).toEqual([]);
  });

  it("the owner closes the code: nobody new gets in, and who started his 24 hours finishes them", async () => {
    await student();
    await offer.setCourseOffer({ on: false, word: WORD, course: COURSE }, "o");
    enrol("u2");
    expect(await said(redeem("u2"))).toBe(COURSE_SAYS.off);
    await generate(await work([scene("EP1-SC01", 10)]));
    expect(h.sent).toHaveLength(1);
    free();
  });

  it("another person's work, a series' scene and a film outside the studio are paid as usual", async () => {
    await student();
    const p = await work([scene("EP1-SC01", 5)], "u2");
    await press(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p" }, "u2");
    expect(spent("u2")).toBeGreaterThan(0);
    const mine = await work([]);
    expect(await gift.giftHeld(mine)).toBe("trial");
    expect(await gift.giftHeld({ ...mine, series_id: "s" })).toBeNull();
    expect(await gift.giftHeld({ ...mine, intake: {} })).toBeNull();
  });

  it("the owner's free film keeps its own limits beside a trial", async () => {
    await student();
    await gift.setGiftOffer(true, 10, "owner");
    const { id } = await studio.createAnimeProject(person("u1"), "", "فيلم الهدية", { gift: { device: "d", ip: "1.1.1.1" } });
    expect(await gift.giftView(load(id))).toMatchObject({ kind: "film", picturesLeft: ANIME_GIFT.pictures });
    expect(await gift.giftView(await work([]))).toMatchObject({ kind: "trial", picturesLeft: 4 });
  });

  it("a trial that cannot be read gives nothing free and charges nothing", async () => {
    await student();
    h.balance.u1 = start;
    const p = await work([scene("EP1-SC01", 5)]);
    const row = load(p.id);
    h.down = true;
    expect(await said(studio.animeAction(row, person("u1"), { action: "scene_generate", id: "EP1-SC01" }))).not.toBe("ok");
    expect(spent()).toBe(0);
  });
});

describe("the rules by themselves", () => {
  it("«الفيديو مجاني» is on the button only when it is", () => {
    const g: GiftView = { kind: "trial", until: "", open: true, pay: false, videoUsed: false, picturesLeft: 4 };
    const v = { model: "happy-wan" as const, seconds: 15, plan: 0 };
    expect(trialVideoFree(g, [v], "480p", 1)).toBe(true);
    for (const no of [trialVideoFree(g, [v], "720p", 1), trialVideoFree(g, [v], "480p", 2), trialVideoFree(g, [v, v], "480p", 1), trialVideoFree(g, [{ ...v, seconds: 16 }], "480p", 1), trialVideoFree(g, [{ ...v, plan: 5 }], "480p", 1), trialVideoFree({ ...g, videoUsed: true }, [v], "480p", 1), trialVideoFree({ ...g, kind: "film" }, [v], "480p", 1), trialVideoFree(null, [v], "480p", 1)]) expect(no).toBe(false);
  });
  it("one student can never cost more than about two and three quarter dollars", () => {
    expect(COURSE_TRIAL_USD).toBeGreaterThan(2.5);
    expect(COURSE_TRIAL_USD).toBeLessThan(2.8);
  });
  it("the word is compared without case, spaces or Arabic digits, and opens nothing by itself", () => {
    expect(cleanWord(" Ab ٧\t")).toBe("ab7");
    expect(readCourseOffer({ on: true, word: "abc", course: "x" }).on).toBe(false);
    expect(readCourseOffer(null)).toEqual({ on: false, word: "", course: "" });
    for (const line of Object.values(TRIAL_WHY)) expect(line).toMatch(/[؀-ۿ].*\.$/);
  });
});
