import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";

// «ستوديو الأنمي» from Claude or ChatGPT: the connector's tools press the real routes, studio, ledger and wallet on tables in
// memory; Claude, the painter and the generators are fakes, so nothing is paid.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  balance: {} as Record<string, number>,
  n: 0,
  sent: [] as Row[],
  drawn: [] as string[],
  asked: 0,
  says: {} as Row,
  wait: null as Promise<void> | null,
  broken: "",
  helper: false,
  /** what «هدية ستوديو الأنمي» covers: everything */
  free: false,
  plan: 0,
  atCost: [] as string[],
  open: [] as string[],
  pass: null as { generator: string; resolution: string; left: number } | null,
  background: [] as (() => unknown)[],
}));

vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), ...(({ giftCovers }) => ({ giftCovers: async (...a: unknown[]) => h.free || giftCovers(...a) }))(await real<{ giftCovers: (...a: unknown[]) => Promise<unknown> }>()) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, has: () => false }), headers: async () => new Headers() }));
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
      select: () => q, order: () => q, limit: () => q, range: () => q, not: () => q, lte: () => q, lt: () => q, gt: () => q, gte: () => q, or: () => q, is: () => q,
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
vi.mock("@/lib/access", async (real) => ({ ...(await real<object>()), can: async () => true, unlimitedFor: async (e: string) => h.open.includes(e), fullAccessOf: async (e: string) => ({ perks: { atCost: h.atCost.includes(e) } }) }));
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
vi.mock("@/lib/film/team", () => ({ teamPayment: async () => null, giveAttempt: async () => {}, teamSeriesOf: async () => null, assertTeamStage: async () => {} }));
vi.mock("@/lib/film/admin-access", () => ({ hasAdminAccess: async () => h.helper }));
const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer();
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }), download: async () => ({ data: new Blob([new Uint8Array(png)]), error: null }), upload: async () => ({ error: null }) }) } }));
vi.mock("@/lib/jawad/server/uploads", async (real) => ({ ...(await real<object>()), isUuid: () => true }));
vi.mock("@/lib/access-perks", async (real) => ({ ...(await real<object>()), claudeFor: async (_e: unknown, m: unknown) => m, requireSeedanceRoom: async () => {} }));
vi.mock("@/lib/film/sajjad", () => ({ tellSajjad: async () => {} }));
vi.mock("@/lib/film/seedance", () => ({ createVideoTask: async () => ({}), getVideoTask: async () => ({}) }));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async () => { h.asked++; if (h.wait) await h.wait; if (h.broken) throw new Error(h.broken); return { data: structuredClone(h.says), usage: {} }; }, claudeCost: () => 0.05, totalTokens: () => 100 }));
vi.mock("@/lib/film/video-plan", () => {
  const asset = (id: string) => ({ id: `plan-${id}`, status: "approved", storage_path: "plan.mp4", meta: { seconds: h.plan, plan: { duration: h.plan } } });
  return { NEW_PLAN_USD: 0.6, planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => (h.plan ? { path: "plan.mp4", seconds: h.plan, legend: "" } : null), scenePlansOf: async (_p: string, ids: string[]) => new Map(h.plan ? ids.map((id) => [id, asset(id)]) : []), planOf: async (_p: string, id: string) => (h.plan ? asset(id) : { status: "approved", meta: {} }), makePlan: async () => {} };
});
vi.mock("@/lib/film/sheets", () => ({ runningImageJobs: async () => [], startImage: async (_p: unknown, _u: unknown, o: Row) => void h.drawn.push(String(o.sheetId)) }));
// (the real director: «اعتمد بـ1080p» is its own; only the sending is a fake)
vi.mock("@/lib/film/director", async (real) => ({ ...(await real<object>()), submitVideo: async (_p: unknown, job: string, _a: string, o: Row) => void h.sent.push({ job, ...o }) }));

const { TOOLS } = await import("@/lib/mcp/tools");
const { actAs } = await import("@/lib/mcp/acting");
const { setPricing, DEFAULT_PRICING } = await import("@config/coins");

const ORIGIN = "https://site.test";
const person = (id: string) => ({ id, email: `${id}@x.com`, app_metadata: {} }) as never;
type Out = Row & { work_id: string; quote_id: string; price_halalas: number; price_parts: Row; state: string; started: boolean; error?: string; warning?: string; next: string };
/** A tool as the connector runs it; what goes on after the answer is left in h.background. */
const tool = (name: string, args: Row, user = "u1") => actAs(person(user), () => TOOLS.find((t) => t.name === name)!.run(args, { user: person(user), origin: ORIGIN })) as Promise<Out>;
const settle = async () => { while (h.background.length) await h.background.shift()!(); };
const said = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const table = (t: string) => (h.tables[t] ??= []);
const videoJobs = () => table("film_jobs").filter((j) => j.operation === "director_video");
const spent = (id = "u1") => START - h.balance[id];
const START = 100_000;
const NO_WORK = "ما لقينا هذا العمل في أعمالك. شوف anime_works.";

const element = (n: number): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: `ش${n}`, look: "a boy", about: "", versions: [{ v: 1, note: "" }] });
const scene = (id: string, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01"], refs: ["CHR-01"], model: "happy-wan", mode: "refs", seconds: 10, prompt: "p", promptModel: "happy-wan", ...over }, emptyAnimeState().builder)!;
const row = (id: string) => table("film_projects").find((p) => p.id === id)!;
const state = (id: string) => readAnimeState(row(id).intake)!;
/** A work already read into its scenes, its character drawn. */
const work = async (scenes = [scene("EP1-SC01"), scene("EP1-SC02")], user = "u1") => {
  const { work_id: id } = await tool("anime_new", { text: "فارس يحمي قريته", title: "الفارس" }, user);
  row(id).intake = { anime: { ...state(id), extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], elements: [element(1)], scenes } };
  table("film_assets").push({ id: `pic-${id}`, project_id: id, kind: "image", ref_key: "CHR-01", status: "approved", storage_path: "chr.png", meta: { anime: true }, created_at: new Date().toISOString() });
  return id;
};
const sceneStep = { step: "scene_video", scene_id: "EP1-SC01" };
const confirm = (id: string, q: Out, user = "u1", price = q.price_halalas) => tool("anime_confirm", { work_id: id, quote_id: q.quote_id, confirm_price_halalas: price }, user);

beforeEach(() => {
  setPricing(DEFAULT_PRICING);
  Object.assign(h, { tables: {}, balance: { u1: START, u2: START }, sent: [], drawn: [], asked: 0, says: { prompt: "A quiet shot." }, wait: null, broken: "", helper: false, free: false, plan: 0, atCost: [], open: [], pass: null, background: [] });
});

describe("the price before anything is taken", () => {
  it("a scene: priced with nothing started, then started once at exactly that price", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    expect(q).toMatchObject({ started: false, needs_confirmation: true, videos: [{ scenes: ["EP1-SC01"], generator: "HappyWan", resolution: "480p", seconds: 10 }], open_on_site: `${ORIGIN}/jawad-ai/anime/${id}` });
    expect(q.price_halalas).toBeGreaterThan(0);
    expect([spent(), table("film_jobs").length, h.sent.length, h.asked]).toEqual([0, 0, 0, 0]);
    expect(await confirm(id, q)).toMatchObject({ started: true, state: "done" });
    await settle();
    expect(videoJobs()).toHaveLength(1);
    expect(spent()).toBe(q.price_halalas);
  });

  it("the episode goes in one generation, at the price said for it", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, step: "episode_video", episode_id: "EP1" });
    expect(q.videos).toEqual([{ scenes: ["EP1-SC01", "EP1-SC02"], generator: "HappyWan", resolution: "480p", seconds: 20 }]);
    // (the director has a prompt to write for the two together: told beside the video's price, and nothing written yet)
    expect(q.price_parts).toHaveProperty("director_writing_estimate");
    expect([h.asked, spent()]).toEqual([0, 0]);
    await confirm(id, q);
    await settle();
    expect(videoJobs()).toHaveLength(1);
    expect(spent()).toBeGreaterThan(0);
    expect(spent()).toBeLessThanOrEqual(q.price_halalas);
  });

  it("no start without the price, with another price, or with a price that was never said", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    expect(await said(confirm(id, q, "u1", q.price_halalas - 1))).toContain("لازم يوافق عليه");
    expect(await said(tool("anime_confirm", { work_id: id, quote_id: q.quote_id }))).toContain("لازم يوافق عليه");
    expect(await said(tool("anime_confirm", { work_id: id, quote_id: "0123456789abcdef", confirm_price_halalas: q.price_halalas }))).toContain("هذا السعر ما انلقى");
    expect([spent(), h.sent.length]).toEqual([0, 0]);
  });

  it("a free video still waits for the yes", async () => {
    const id = await work();
    h.free = true;
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    expect(q).toMatchObject({ started: false, needs_confirmation: true, price_halalas: 0 });
    expect(h.sent).toHaveLength(0);
  });

  it("reading the script and drawing are priced, and take nothing until then", async () => {
    const { work_id: id } = await tool("anime_new", { text: "فارس يحمي قريته", style: "shinkai", seconds: 20 });
    const q = await tool("anime_price", { work_id: id, step: "read_script" });
    expect(q.price_parts).toHaveProperty("director_writing_estimate");
    expect([h.asked, spent()]).toEqual([0, 0]);
    const drawn = await work();
    const d = await tool("anime_price", { work_id: drawn, step: "draw_elements", element_ids: ["CHR-01"] });
    expect(d.price_parts).toHaveProperty("pictures_estimate");
    expect(h.drawn).toEqual([]);
    await confirm(drawn, d);
    expect(h.drawn).toEqual(["CHR-01"]);
  });
});

describe("a price that changed", () => {
  it("nothing starts: the new price comes back to ask about, and the old one is gone", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    await tool("anime_edit", { work_id: id, change: "scene", scene_id: "EP1-SC01", seconds: 30 });
    const r = await confirm(id, q);
    expect(r).toMatchObject({ started: false, needs_confirmation: true, price_changed: true });
    expect(r.price_halalas).toBeGreaterThan(q.price_halalas);
    expect([spent(), h.sent.length]).toEqual([0, 0]);
    expect(await confirm(id, q)).toMatchObject({ started: false, already: true, state: "stale" });
    expect(await confirm(id, r)).toMatchObject({ started: true });
  });
});

describe("the same request again", () => {
  it("after it, and at the same moment: one video, one charge", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    const both = await Promise.all([confirm(id, q), confirm(id, q)]);
    await settle();
    expect(both.filter((r) => r.started)).toHaveLength(1);
    expect(await confirm(id, q)).toMatchObject({ started: false, already: true, state: "done" });
    expect(videoJobs()).toHaveLength(1);
    expect(spent()).toBe(q.price_halalas);
  });

  it("another price asked for on purpose makes it again", async () => {
    const id = await work();
    for (let i = 0; i < 2; i++) await confirm(id, await tool("anime_price", { work_id: id, ...sceneStep }));
    expect(videoJobs()).toHaveLength(2);
  });
});

describe("another person's work", () => {
  it("is not listed, opened, changed, priced or started — even one the site lets him open", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    for (const helper of [false, true]) {
      h.helper = helper;
      expect((await tool("anime_works", {}, "u2")).works).toEqual([]);
      expect(await said(tool("anime_works", { work_id: id }, "u2"))).toBe(NO_WORK);
      expect(await said(tool("anime_edit", { work_id: id, change: "details", title: "x" }, "u2"))).toBe(NO_WORK);
      expect(await said(tool("anime_price", { work_id: id, ...sceneStep }, "u2"))).toBe(NO_WORK);
      expect(await said(confirm(id, q, "u2"))).toBe(NO_WORK);
    }
    expect([spent(), spent("u2"), h.sent.length]).toEqual([0, 0, 0]);
  });

  it("a price said for one work does not start another", async () => {
    const [one, two] = [await work(), await work()];
    const q = await tool("anime_price", { work_id: one, ...sceneStep });
    expect(await said(confirm(two, q))).toContain("هذا السعر ما انلقى");
  });
});

describe("following a work", () => {
  it("shows its scenes, characters and finished videos with links, and says when one is being made", async () => {
    const id = await work();
    await confirm(id, await tool("anime_price", { work_id: id, ...sceneStep }));
    type Work = Out & { episodes: { scenes: Row[] }[]; elements: Row[]; videos: Row[]; last_step: Row; still_making: boolean };
    let w = (await tool("anime_works", { work_id: id })) as Work;
    expect(w.episodes[0].scenes.map((s) => s.status)).toEqual(["generating", "not_made"]);
    expect(w).toMatchObject({ still_making: true, last_step: { state: "done" } });
    Object.assign(table("film_assets").find((a) => a.kind === "video")!, { status: "generated", storage_path: "v.mp4" });
    w = (await tool("anime_works", { work_id: id })) as Work;
    expect(w.videos).toMatchObject([{ status: "ready", url: "https://x/v.mp4", scenes: ["EP1-SC01"] }]);
    expect(w.elements).toMatchObject([{ element_id: "CHR-01", picture: "ready", picture_url: "https://x/chr.png" }]);
    expect((await tool("anime_works", {})).works).toMatchObject([{ work_id: id, title: "الفارس", scenes: 2 }]);
  });

  it("a step is followed by what it made alone, not by everything the work holds", async () => {
    const id = await work();
    await confirm(id, await tool("anime_price", { work_id: id, step: "scene_video", scene_id: "EP1-SC02" }));
    Object.assign(table("film_assets").find((a) => a.kind === "video")!, { status: "generated", storage_path: "old.mp4", created_at: "2026-01-01T00:00:00Z" });
    await confirm(id, await tool("anime_price", { work_id: id, ...sceneStep }));
    const all = (await tool("anime_works", { work_id: id })) as Out & { videos: Row[]; step_results: { videos: string[] } };
    expect(all.videos).toHaveLength(2);
    expect(all.step_results).toMatchObject({ elements: [], still_making: true });
    const step = (await tool("anime_works", { work_id: id, last_step_only: true })) as typeof all;
    expect(step.videos).toMatchObject([{ scenes: ["EP1-SC01"], status: "generating" }]);
    expect(step.videos.map((x) => x.video_id)).toEqual(all.step_results.videos);
    expect(step).toMatchObject({ still_making: true, elements: [], last_step: { state: "done" } });
    expect(step).not.toHaveProperty("episodes");
  });

  it("a long step answers «working», goes on by itself, and holds back changes until it ends", async () => {
    const { work_id: id } = await tool("anime_new", { text: "فارس يحمي قريته" });
    h.says = { script: "مشهد ١: الفارس يوصل القرية." };
    const q = await tool("anime_price", { work_id: id, step: "write_script" });
    let finish = () => {};
    h.wait = new Promise((ok) => (finish = ok));
    // (only the long wait for the robots is made short)
    const real = globalThis.setTimeout;
    const clock = vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms?: number) => real(f, ms && ms > 10_000 ? 60 : ms)) as never);
    expect(await confirm(id, q)).toMatchObject({ started: true, state: "working" });
    clock.mockRestore();
    expect(h.asked).toBe(1);
    expect(await said(tool("anime_edit", { work_id: id, change: "script", script: "x" }))).toContain("فيه خطوة شغالة");
    expect(await confirm(id, q)).toMatchObject({ started: false, already: true, state: "working" });
    finish();
    await settle();
    expect(await tool("anime_works", { work_id: id })).toMatchObject({ last_step: { state: "done" }, script: { text: "مشهد ١: الفارس يوصل القرية." } });
  });

  it("a wallet that is short: the site's own refusal, and nothing is made", async () => {
    const id = await work();
    const q = await tool("anime_price", { work_id: id, ...sceneStep });
    h.balance.u1 = 1;
    expect(await said(confirm(id, q))).not.toBe("ok");
    expect([h.sent.length, h.balance.u1]).toEqual([0, 1]);
    expect(await confirm(id, q)).toMatchObject({ started: false, already: true, state: "failed" });
  });
});

it("never names who runs the generators for us: in the tools' words, or in a failure", async () => {
  const PARTNERS = /higgs|wave\s*speed|fal\.(ai|run)/i;
  const tools = TOOLS.filter((t) => t.name.startsWith("anime_"));
  expect(tools.map((t) => t.name)).toEqual(["anime_new", "anime_works", "anime_edit", "anime_price", "anime_confirm"]);
  expect(JSON.stringify(tools)).not.toMatch(PARTNERS);
  const id = await work();
  table("film_assets").push({ id: "bad", project_id: id, kind: "video", ref_key: "EP1-SC01", status: "failed", error: "WaveSpeed: task failed at fal.ai", meta: { model: "happy-wan" }, created_at: new Date().toISOString() });
  const w = await tool("anime_works", { work_id: id });
  expect(JSON.stringify(w)).not.toMatch(PARTNERS);
  expect(w.videos).toMatchObject([{ status: "failed", error: "ما ضبط التوليد؛ جرّب مرة ثانية." }]);
});
