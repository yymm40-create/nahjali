import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANIME_GIFT, fitGiftScenes, GIFT_FILM_MAX_USD, GIFT_WHY, giftRefusal, NOTHING_USED, offerOpen, readOffer, type GiftAsk } from "@config/anime-gift";
import { emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";

// «هدية ستوديو الأنمي»: one free film a person, up to 4 characters and 15 seconds, HappyWan at 480p, while the owner's 24
// hours run. The real studio, jobs ledger and gift run here on tables in memory; Claude, the painter, the generator and the
// wallet are fakes, so nothing is paid.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  down: false,
  n: 0,
  wallet: [] as { job: string; usd: number }[],
  sent: [] as Row[],
  plan: { status: "approved", meta: {} } as Row | null,
  drawn: [] as Row[],
  asked: [] as string[],
  reply: null as unknown,
  poor: false,
  background: [] as (() => unknown)[],
  planned: [] as string[],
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
      eq: (k: string, v: unknown) => (tests.push((r) => at(r, k) === v), q),
      neq: (k: string, v: unknown) => (tests.push((r) => at(r, k) !== v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(at(r, k))), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.replace("%", ""))), q),
      single: async () => one(),
      maybeSingle: async () => one(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(ok(run())),
    };
    return q;
  };
  return { createAdminClient: () => ({ from }) };
});
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/coins", () => ({
  reserveCoins: async (_u: unknown, job: string, usd: number) => {
    const { shortBalance } = await import("@/lib/api");
    if (h.poor) throw shortBalance(100, 0);
    h.wallet.push({ job, usd });
  },
  refundCoins: async (job: string) => void (h.wallet = h.wallet.filter((w) => w.job !== job)),
  settleCoins: async () => 0, reserveTeamCoins: async () => {}, logFree: async (_u: string, ref: string) => void (h.tables.site_free_usage ??= []).push({ ref }),
}));
vi.mock("@/lib/jawad/server/unlimited", () => ({ takeUnlimited: async () => ({ free: false, holdMs: 0 }), giveBackUnlimitedFast: async () => {}, passFit: async () => null }));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ robotSub: async () => null, recordRobotUse: async () => {}, settleRobotUse: async () => {}, filmTrialRunning: async () => false }));
vi.mock("@/lib/prompt-refund", () => ({ refundPromptOfFilmJob: async () => {}, failureText: String }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/film/team", () => ({ teamPayment: async () => null, giveAttempt: async () => {}, teamSeriesOf: async () => null }));
vi.mock("@/lib/film/admin-access", () => ({ hasAdminAccess: async () => false }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }) }) } }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_BUCKET: "jawad" }));
vi.mock("@/lib/jawad/server/uploads", () => ({ isUuid: () => true }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/editor/first-cut", () => ({ firstCut: () => [] }));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({
  callClaudeJson: async (o: { turns: unknown }) => (h.asked.push(JSON.stringify(o.turns)), { data: h.reply ?? { prompt: "A quiet shot." }, usage: {} }),
  claudeCost: () => 0.05,
  totalTokens: () => 100,
}));
// a paid film's scene has a plan the person put up and approved (h.plan; null = none yet)
vi.mock("@/lib/film/video-plan", () => ({ planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => null, scenePlansOf: async () => new Map(), planOf: async () => h.plan, makePlan: async (_p: unknown, _u: unknown, v: { ref_key: string }) => void h.planned.push(v.ref_key) }));
vi.mock("@/lib/film/director", () => ({
  VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false,
  finalizeKlingDraft: async () => ({}),
  submitVideo: async (_p: unknown, job: string, _a: string, o: Row) => void h.sent.push({ job, ...o }),
}));
// the painter itself is a fake; its paid job is the real one
vi.mock("@/lib/film/sheets", async () => {
  const { startJob } = await import("@/lib/film/usage");
  return {
    startImage: async (p: { id: string }, user: { id: string }, o: Row & { gift?: GiftAsk }) => {
      await startJob({ projectId: p.id, user, service: "openai_image", operation: "sheet_image", idempotencyKey: `image:${++h.n}`, estimateUsd: 0.12, units: 1, unit: "images", gift: o.gift });
      h.drawn.push(o);
    },
  };
});

const studio = await import("@/lib/film/anime-studio");
const gift = await import("@/lib/film/anime-gift");
const { failJob } = await import("@/lib/film/usage");
type Project = Parameters<typeof studio.animeAction>[0];

const HOUR = 3600_000;
const settings = () => (h.tables.jawad_settings ??= []);
const jobs = () => (h.tables.film_jobs ??= []);
const openOffer = (films = 100, now = Date.now()) => gift.setGiftOffer(true, films, "owner", now);
const person = (id: string) => ({ id, email: `${id}@x.com` });
const load = (id: string) => structuredClone(h.tables.film_projects.find((p) => p.id === id)) as unknown as Project;
const make = async (user = "u1", o: { device?: string; ip?: string; seconds?: number; free?: boolean } = {}) => {
  const { id } = await studio.createAnimeProject(person(user), "", "فارس يحمي قريته", { quick: { seconds: o.seconds ?? 0 }, ...(o.free === false ? {} : { gift: { device: o.device ?? `d-${user}`, ip: o.ip ?? "1.1.1.1" } }) });
  return load(id);
};
const act = async (p: Project, input: Row, user = "u1") => {
  const r = await studio.animeAction(load(p.id), person(user), input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const why = (p: Promise<unknown>) => p.then(() => "allowed", (e: { data?: { gift?: string }; message: string }) => e.data?.gift ?? e.message);

const element = (n: number): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: `شخصية ${n}`, look: "a boy", about: "", versions: [{ v: 1, note: "" }] });
const scene = (id: string, seconds: number, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01"], refs: ["CHR-01"], model: "happy-wan", mode: "refs", seconds, prompt: "p", promptModel: "happy-wan", ...over }, emptyAnimeState().builder)!;
/** Puts the work in a state, as if the person got there. */
const put = (p: Project, change: Partial<AnimeState>) => {
  const row = h.tables.film_projects.find((x) => x.id === p.id)!;
  const s = readAnimeState(row.intake)!;
  row.intake = { anime: { ...s, extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], elements: [element(1)], scenes: [scene("EP1-SC01", 8), scene("EP1-SC02", 7)], ...change } };
};
const run = (p: Project, user = "u1") => act(p, { action: "director_run", episode: "EP1" }, user);

beforeEach(() => {
  vi.useRealTimers();
  Object.assign(h, { plan: { status: "approved", meta: {} }, tables: {}, down: false, wallet: [], sent: [], drawn: [], asked: [], reply: null, poor: false, background: [], planned: [] });
});

describe("the free path", () => {
  it("goes from the story to one HappyWan 480p video of 15 s, and nothing leaves the wallet", async () => {
    await openOffer();
    h.poor = true; // an empty wallet
    const p = await make();
    expect(readAnimeState(p.intake)!.brief.seconds).toBe(15);
    h.reply = { script: "المشهد ١" };
    await act(p, { action: "script_write" });
    // a story too big for the gift comes back held to it
    h.reply = {
      episodes: [{ id: "EP1", title: "أ" }, { id: "EP2", title: "ب" }],
      elements: [1, 2, 3, 4, 5].map((n) => ({ id: `CHR-0${n}`, kind: "character", name: `ش${n}`, about: "", look: "a boy" })),
      scenes: [10, 20, 9].map((seconds, i) => ({ id: `S${i}`, episode: i < 2 ? "EP1" : "EP2", title: "م", summary: `حدث ${i}`, dialogue: "", elements: ["CHR-01", "CHR-05"], state_in: "", state_out: "", after: [], seconds })),
    };
    await act(p, { action: "extract" });
    const s = readAnimeState(load(p.id).intake)!;
    expect(s.elements.filter((e) => e.kind === "character")).toHaveLength(4);
    expect(s.episodes).toHaveLength(1);
    expect(s.scenes.every((x) => x.model === "happy-wan" && x.episode === "EP1")).toBe(true);
    expect(s.scenes.reduce((n, x) => n + x.seconds, 0)).toBe(15);
    for (const e of s.elements) await act(p, { action: "element_draw", key: e.id });
    h.reply = null;
    await run(p);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ model: "happy-wan", resolution: "480p", durationSec: 15 });
    expect(h.drawn).toHaveLength(4);
    expect(h.wallet).toEqual([]);
    // every free step is on the record of free work, for the owner's costs
    expect(h.tables.site_free_usage).toHaveLength(jobs().length);
    expect(await gift.giftView(load(p.id))).toMatchObject({ open: true, videoUsed: true, picturesLeft: 6, pay: false });
  });

  it("a video that failed gives the generation back, up to a few tries", async () => {
    await openOffer();
    const p = await make();
    put(p, {});
    for (let i = 0; i < ANIME_GIFT.videoTries; i++) {
      await run(p);
      await failJob(String(jobs().at(-1)!.id), "provider");
      for (const a of h.tables.film_assets) a.status = "failed";
    }
    expect(await why(run(p))).toBe("one");
    expect(h.sent).toHaveLength(ANIME_GIFT.videoTries);
  });
});

describe("each limit is refused on the server, with nothing made and nothing taken", () => {
  const refused = async (change: Partial<AnimeState>, input?: Row) => {
    await openOffer();
    const p = await make();
    put(p, change);
    const r = await why(input ? act(p, input) : run(p));
    expect(h.sent).toEqual([]);
    expect(h.asked).toEqual([]);
    expect(h.wallet).toEqual([]);
    return r;
  };
  const single = (over: Partial<AnimeScene> = {}, seconds = 10) => ({ scenes: [scene("EP1-SC01", seconds, over)] });

  it("another generator", async () => expect(await refused(single({ model: "kling-4.5" }))).toBe("model"));
  it("a higher quality", async () => expect(await refused(single(), { action: "scene_generate", id: "EP1-SC01", resolution: "720p" })).toBe("resolution"));
  it("16 seconds in one scene", async () => expect(await refused(single({}, 16))).toBe("seconds"));
  it("16 seconds over several scenes", async () => expect(await refused({ scenes: [scene("EP1-SC01", 8), scene("EP1-SC02", 8)] })).toBe("seconds"));
  it("a fifth character in the video", async () => expect(await refused({ elements: [1, 2, 3, 4, 5].map(element) })).toBe("characters"));
  it("adding a fifth character", async () => expect(await refused({ elements: [1, 2, 3, 4].map(element) }, { action: "element_add", kind: "character", name: "خامس" })).toBe("characters"));
  it("drawing with a fifth character", async () => expect(await refused({ elements: [1, 2, 3, 4, 5].map(element) }, { action: "element_draw", key: "CHR-05" })).toBe("characters"));
  it("several takes", async () => expect(await refused(single(), { action: "scene_generate", id: "EP1-SC01", resolution: "480p", takes: 2 })).toBe("takes"));
  it("a generation for each scene", async () => expect(await refused({ episodes: [{ id: "EP1", title: "", by: "scenes" }] })).toBe("scenes"));
  it("one scene of several on its own", async () => expect(await refused({}, { action: "scene_generate", id: "EP1-SC01", resolution: "480p" })).toBe("scenes"));
  it("a code plan", async () => expect(await refused({}, { action: "plan", genId: "EP1-SC01", on: true })).toBe("plan"));
  it("a plan from a ready template too (its video would not fit the free generation)", async () => expect(await refused({}, { action: "plan_template", genId: "EP1-SC01", template: "orbit" })).toBe("plan"));
  it("a length over 15 s at the door, before the film is taken", async () => {
    await openOffer();
    expect(await why(make("u1", { seconds: 20 }))).toBe("seconds");
    expect(await why(make("u1", { seconds: 15 }))).toBe("allowed");
  });

  it("the eleventh picture, and writing without end", async () => {
    await openOffer();
    const p = await make();
    put(p, {});
    for (let i = 0; i < ANIME_GIFT.pictures; i++) await act(p, { action: "element_draw", key: "CHR-01" });
    expect(await why(act(p, { action: "element_draw", key: "CHR-01" }))).toBe("pictures");
    h.reply = { script: "x" };
    let n = 0;
    while (n < 100 && (await why(act(p, { action: "script_write" }))) === "allowed") n++;
    expect(n).toBeGreaterThan(3);
    expect(n * 0.05).toBeLessThanOrEqual(ANIME_GIFT.claudeUsd);
    expect(h.wallet).toEqual([]);
  });

  it("a second generation, even pressed twice at the same moment", async () => {
    await openOffer();
    const p = await make();
    put(p, single());
    const press = () => why(studio.animeAction(load(p.id), person("u1"), { action: "scene_generate", id: "EP1-SC01", resolution: "480p" }));
    await Promise.all([press(), press(), press()]);
    expect(jobs().filter((j) => String(j.idempotency_key).startsWith("gift:video:") && j.status !== "failed").length).toBeLessThanOrEqual(1);
    await press();
    expect(await press()).toBe("one");
    expect(h.wallet).toEqual([]);
  });
});

describe("one film a person", () => {
  it("a second film is refused, and stays refused after the first is deleted or a new offer opens", async () => {
    await openOffer();
    const p = await make();
    expect(await why(make())).toBe("used");
    h.tables.film_projects = h.tables.film_projects.filter((x) => x.id !== p.id);
    expect(await why(make())).toBe("used");
    await gift.setGiftOffer(false, 0, "owner");
    await openOffer(100, Date.now() + 1000);
    vi.useFakeTimers({ now: Date.now() + 2000 });
    expect(await why(make())).toBe("used");
    expect((await gift.giftDoor("u1", null)).why).toBe("used");
    expect((await gift.giftDoor("u2", null)).why).toBeNull();
  });
  it("a second account on the same device, an address over its share, and the offer's total", async () => {
    await openOffer(ANIME_GIFT.perAddress + 1);
    await make("u1", { device: "phone" });
    expect(await why(make("u2", { device: "phone" }))).toBe("device");
    for (let i = 2; i <= ANIME_GIFT.perAddress; i++) await make(`a${i}`);
    expect(await why(make("late"))).toBe("device");
    await make("other", { ip: "2.2.2.2" });
    expect(await why(make("last", { ip: "3.3.3.3" }))).toBe("full");
    expect((await gift.giftDoor(null, null)).why).toBe("full");
    // a refused person's one film is not spent
    expect(settings().some((r) => r.key === "anime-gift:last")).toBe(false);
  });
  it("the address is never stored as it is", async () => {
    await openOffer();
    await make("u1", { ip: "9.8.7.6" });
    expect(JSON.stringify(settings())).not.toContain("9.8.7.6");
  });
  it("a film made without the gift is paid as usual", async () => {
    await openOffer();
    const p = await make("u1", { free: false });
    put(p, {});
    await run(p);
    expect(h.wallet).toHaveLength(2); // the prompt and the video
    expect(await gift.giftView(p)).toBeNull();
  });
});

describe("«📐 تخطيط الفيديو» before every generation", () => {
  it("a paid scene with no plan is planned by the director himself, then generated; the free film goes without one", async () => {
    await openOffer();
    h.plan = null;
    const paid = await make("u1", { free: false });
    put(paid, { scenes: [scene("EP1-SC01", 8, { prompt: undefined })] });
    await act(paid, { action: "scene_generate", id: "EP1-SC01" });
    expect(h.planned).toEqual(["EP1-SC01"]);
    expect(h.sent).toHaveLength(1);
    const free = await make("u2");
    put(free, {});
    await run(free, "u2");
    expect(h.sent).toHaveLength(2);
    expect(h.planned).toHaveLength(1);
  });

  it("a prompt the person wrote is kept, and a plan made since a prompt was written asks for a new one", async () => {
    await openOffer();
    h.plan = null;
    const paid = await make("u1", { free: false });
    put(paid, { scenes: [scene("EP1-SC01", 8, { prompt: "my own words" })] });
    await act(paid, { action: "scene_generate", id: "EP1-SC01" });
    expect(h.sent.at(-1)!.prompt).toContain("my own words");
    expect(h.planned).toEqual([]);
    h.plan = { id: "plan-1", status: "generated", meta: { plan: { duration: 8, shots: [], actors: [], props: [], features: [] } } };
    await act(paid, { action: "scene_generate", id: "EP1-SC01" });
    expect(h.sent.at(-1)!.prompt).toContain("A quiet shot.");
    // written on this plan: the next press keeps it
    const asked = h.asked.length;
    await act(paid, { action: "scene_generate", id: "EP1-SC01" });
    expect(h.asked).toHaveLength(asked);
  });
});

describe("the 24 hours", () => {
  it("nothing is free before the owner opens it, or after the 24 hours", async () => {
    expect(await why(make())).toBe("over");
    const t = Date.now();
    await openOffer();
    const p = await make();
    put(p, {});
    vi.useFakeTimers({ now: t + 24 * HOUR + 1000 });
    expect(await why(run(p))).toBe("over");
    expect(await why(act(p, { action: "element_draw", key: "CHR-01" }))).toBe("over");
    expect(await why(make("u2"))).toBe("over");
    expect((await gift.giftDoor(null, null)).until).toBeNull();
    expect(h.sent).toEqual([]);
    expect(h.wallet).toEqual([]);
  });
  it("runs exactly 24 hours, once at a time, and the owner can end it", async () => {
    const o = (await openOffer())!;
    expect(Date.parse(o.end) - Date.parse(o.start)).toBe(24 * HOUR);
    expect(offerOpen(o, Date.parse(o.end))).toBe(false);
    await expect(openOffer()).rejects.toThrow("مفتوح");
    expect(offerOpen(await gift.setGiftOffer(false, 0, "owner"))).toBe(false);
    await expect(openOffer(0)).rejects.toThrow("عدد");
  });
  it("a count that cannot be read gives nothing free", async () => {
    await openOffer();
    h.down = true;
    expect(await why(make())).toBe("busy");
  });
});

describe("«كمّل من رصيدي»", () => {
  it("only after the person agrees is a step outside the gift paid; what is inside it stays free", async () => {
    await openOffer();
    const p = await make();
    put(p, { scenes: [scene("EP1-SC01", 10)] });
    const hd = { action: "scene_generate", id: "EP1-SC01", resolution: "720p" };
    expect(await why(act(p, hd))).toBe("resolution");
    await act(p, { action: "gift_pay", on: true });
    await act(p, hd);
    expect(h.wallet).toHaveLength(1);
    await act(p, { action: "scene_generate", id: "EP1-SC01", resolution: "480p" });
    expect(h.wallet).toHaveLength(1);
    expect(h.sent.map((s) => s.resolution)).toEqual(["720p", "480p"]);
    await act(p, { action: "gift_pay", on: false });
    expect(await why(act(p, hd))).toBe("resolution");
  });
});

describe("the rules by themselves", () => {
  const now = Date.now();
  const offer = { start: new Date(now - 1000).toISOString(), end: new Date(now + HOUR).toISOString(), films: 5 };
  const video = { kind: "video" as const, model: "happy-wan" as const, resolution: "480p", seconds: 15, characters: 4, takes: 1, plan: false };
  it("takes exactly what the owner said, and has a clear line for each refusal", () => {
    expect(giftRefusal(offer, video, NOTHING_USED, now)).toBeNull();
    expect(giftRefusal(offer, { ...video, seconds: NaN }, NOTHING_USED, now)).toBe("seconds");
    expect(giftRefusal(null, video, NOTHING_USED, now)).toBe("over");
    for (const line of Object.values(GIFT_WHY)) expect(line).toMatch(/[؀-ۿ].*\.$/);
    expect(readOffer({ start: "x", end: offer.end, films: 5 })).toBeNull();
  });
  it("shortens the scenes to fit and drops nothing of the story", () => {
    const fit = fitGiftScenes([1, 2, 3, 4, 5, 6, 7].map((n) => scene(`EP1-SC0${n}`, 9, { summary: `حدث ${n}` })));
    expect(fit.reduce((n, s) => n + s.seconds, 0)).toBe(15);
    expect(fit.map((s) => s.summary).join(" ")).toContain("حدث 7");
  });
  it("one film can never cost more than about three and a half dollars", () => {
    expect(GIFT_FILM_MAX_USD).toBeGreaterThan(3);
    expect(GIFT_FILM_MAX_USD).toBeLessThan(3.6);
  });
});
