import { beforeEach, describe, expect, it, vi } from "vitest";
import { elementKey, MAX_PAST_PROMPTS, onModel, PROMPT_LIMIT, promptFate, emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";

// A scene's prompt and its generator (the owner, 1 January 2027: «مب شرط لو غيرت المولد ينحذف البرومبت، أو يصير البرومبت السابق
// محفوظ فالجنب للنسخ واللصق»). The real studio runs on tables in memory; Claude and the generator are fakes.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, sent: [] as Row[], asked: [] as string[], background: [] as (() => unknown)[], files: new Map<string, Uint8Array>(), written: "" }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({
  createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }),
  download: async (p: string) => (h.files.has(p) ? { data: new Blob([new Uint8Array(h.files.get(p)!)]), error: null } : { data: null, error: { message: "gone" } }),
  upload: async (p: string, b: Uint8Array) => (h.files.set(p, new Uint8Array(b)), { error: null }),
}) } }));
vi.mock("@/lib/film/usage", () => ({ startJob: async (o: Row) => ({ job: { id: `job-${++h.n}`, ...o }, created: true }), succeedJob: async () => {}, failJob: async () => {}, payerOf: async (_p: string, u: unknown) => u }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => null }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftView: async () => null, giftHeld: async () => false, giftCovers: async () => false, checkGiftRun: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async (o: { turns: unknown }) => (h.asked.push(JSON.stringify(o.turns)), { data: { prompt: h.written }, usage: {} }), claudeCost: () => 0, totalTokens: () => 0 }));
vi.mock("@/lib/film/video-plan", async (real) => ({ ...(await real<object>()), makePlan: async (_p: unknown, _u: unknown, g: { body: string }) => { h.asked.push(`PLAN ${g.body}`); throw new Error("no plan here"); } }));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, directorVersions: async () => [], submitVideo: async (_p: unknown, _j: string, _a: string, o: Row) => void h.sent.push(o) }));
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));

const studio = await import("@/lib/film/anime-studio");
type Project = Parameters<typeof studio.animeAction>[0];
const user = { id: "u1", email: "u1@x.com" };
const FIRST = "يا محمد المصطفى";
const SECOND = "يا حسن المجتبى";
const PROMPT = `<<<image_1>>> leaps at <<<image_2>>>.\n0.0-3.0 | @محمود shouts: «${FIRST}»\n3.0-6.0 | @حسون shouts: «${SECOND}»`;

const element = (n: number, name: string): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name, look: "a boy", about: "", versions: [{ v: 1, note: "" }] });
const scene = (id = "EP1-SC01", over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: `محمود: ${FIRST}\nحسون: ${SECOND}`, elements: ["CHR-01", "CHR-02"], refs: ["CHR-01", "CHR-02"], model: "happy-wan", mode: "refs", seconds: 10, sound: true, prompt: PROMPT, promptModel: over.model ?? "happy-wan", promptVoices: "none", ...over }, emptyAnimeState().builder)!;
const asset = (o: Row) => ({ id: `a-${++h.n}`, project_id: "p1", created_at: new Date(1e12 + h.n * 1000).toISOString(), meta: {}, ref_key: "", file_name: "f", ...o });
const put = (scenes: AnimeScene[]) => {
  h.tables.film_projects = [{ id: "p1", user_id: "u1", intake: { anime: { ...emptyAnimeState(), extracted: true, episodes: [{ id: "EP1", title: "١" }], elements: [element(1, "محمود"), element(2, "حسون")], scenes } } }];
  h.tables.film_assets = [1, 2].map((n) => asset({ kind: "image", status: "approved", ref_key: elementKey(`CHR-0${n}`, 1), storage_path: `sheet-${n}.png` }));
};
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as Project;
const act = async (input: Row) => {
  const r = await studio.animeAction(project(), user, input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const generate = (id = "EP1-SC01") => act({ action: "scene_generate", id, resolution: "480p" });
const sent = () => h.sent.at(-1) as { prompt: string };
const state = () => readAnimeState(project().intake)!;

beforeEach(() => Object.assign(h, { tables: {}, sent: [], asked: [], background: [], files: new Map(), written: PROMPT }));

const box = () => state().scenes[0];
const save = (over: Partial<AnimeScene>) => act({ action: "scene_save", scene: { ...box(), ...over } });
const written = { promptModel: "happy-wan", promptVoices: "none" } as const;

describe("the prompt when the generator changes", () => {
  it("stays in the box and goes to the new generator as it is", async () => {
    put([scene("EP1-SC01", written)]);
    await save(onModel(box(), "seedance-2.5"));
    expect([box().model, box().prompt, box().pastPrompts]).toEqual(["seedance-2.5", PROMPT, undefined]);
    await generate();
    expect(sent().prompt).toContain("leaps at <<<image_2>>>");
    expect(h.asked.filter((x) => !x.startsWith("PLAN"))).toEqual([]);
  });

  it("is written again for one that cannot take it, and kept beside the box", async () => {
    const long = "x".repeat(PROMPT_LIMIT["pixverse-v7"] + 5);
    put([scene("EP1-SC01", { ...written, prompt: long })]);
    h.written = "a new one";
    await save(onModel(box(), "pixverse-v7"));
    expect(box().prompt).toBe(long);
    await generate();
    expect(box()).toMatchObject({ prompt: "a new one", promptModel: "pixverse-v7", pastPrompts: [{ text: long, model: "happy-wan" }] });
    // (Kling 4.5's is written on its reference sheet)
    expect(promptFate({ ...box(), model: "kling-4.5", prompt: PROMPT, promptModel: "happy-wan" })).toBe("write");
  });

  it("the person's own words are never written over: too long is said before anything is sent", async () => {
    const long = "x".repeat(PROMPT_LIMIT["pixverse-v7"] + 5);
    put([scene("EP1-SC01", { prompt: long, promptModel: "happy-wan", promptVoices: undefined })]);
    await save(onModel(box(), "pixverse-v7"));
    await expect(generate()).rejects.toThrow("أطول من حد");
    expect([box().prompt, h.sent.length]).toEqual([long, 0]);
  });

  it("the director's is written again when it is timed for more seconds or names more pictures", () => {
    const s = scene("EP1-SC01", { ...written, model: "seedance-2.5" });
    expect(promptFate(s, s)).toBe("send");
    expect(promptFate(s, { ...s, seconds: s.seconds + 5 })).toBe("write");
    expect(promptFate({ ...s, prompt: "<<<image_99>>>" })).toBe("write");
    expect(promptFate({ ...s, promptVoices: undefined }, { ...s, seconds: s.seconds + 5 })).toBe("send");
  });
});

describe("«البرومبتات السابقة»", () => {
  it("another change of the scene, and the director's new one, keep the old", async () => {
    put([scene("EP1-SC01", written)]);
    await save({ summary: "another" });
    expect([box().prompt, box().pastPrompts?.[0].text]).toEqual([undefined, PROMPT]);
    h.written = "second";
    await act({ action: "scene_write", id: "EP1-SC01" });
    h.written = "third";
    await act({ action: "scene_write", id: "EP1-SC01" });
    expect([box().prompt, box().pastPrompts?.map((p) => p.text)]).toEqual(["third", ["second", PROMPT]]);
  });

  it("one put back is sent as it is, and the one it replaced is kept; the page cannot rewrite the list", async () => {
    put([scene("EP1-SC01", { ...written, pastPrompts: [{ text: "older", model: "happy-wan" }] })]);
    await save({ prompt: "older", promptModel: "happy-wan", pastPrompts: [] });
    expect([box().prompt, box().promptVoices, box().pastPrompts?.map((p) => p.text)]).toEqual(["older", undefined, [PROMPT, "older"]]);
    await generate();
    expect(sent().prompt).toContain("older");
  });

  it("holds the newest few", async () => {
    put([scene("EP1-SC01", written)]);
    for (let i = 0; i < MAX_PAST_PROMPTS + 3; i++) await save({ prompt: `p${i}` });
    expect(box().pastPrompts).toHaveLength(MAX_PAST_PROMPTS);
    expect(box().pastPrompts![0].text).toBe(`p${MAX_PAST_PROMPTS + 1}`);
  });
});
