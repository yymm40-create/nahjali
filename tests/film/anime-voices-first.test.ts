import { beforeEach, describe, expect, it, vi } from "vitest";
import { elementKey, emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";
import { toWav } from "@/lib/editor/wav";
import { mp3Kind } from "@/lib/jawad/student/audio";

// «الأصوات قبل التوليد» on the server: a scene's (or a group's) finished voices go with its video, each as its generator
// takes it. The real studio, plans and voices run on tables and files in memory; Claude, the ledger and the generator are
// fakes, so nothing is paid.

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
const wav = (seconds: number) => toWav(8000, [new Float32Array(Math.round(8000 * seconds)).fill(0.2)]);
/** Real MPEG-1 Layer III frames (128 kbps, 44.1 kHz, mono) that hold no sound. */
const mp3 = (seconds: number) => Buffer.concat(Array.from({ length: Math.ceil((seconds * 44100) / 1152) }, () => ((f) => (f.set([0xff, 0xfb, 0x90, 0xc0]), f))(Buffer.alloc(417))));
const secondsOf = (p: string) => (h.files.get(p)!.length - 44) / 16000;
/** a line's finished voice, kept as the studio keeps it */
const voice = (key: string, speaker: string, text: string, seconds: number, file = wav(seconds), ext = "wav") => {
  const path = `u1/p1/voices/${key.replace(":", "-")}-${++h.n}.${ext}`;
  h.files.set(path, new Uint8Array(file));
  h.tables.film_assets.push(asset({ kind: "audio", status: "generated", ref_key: `line:${key}`, storage_path: path, meta: { speaker, text, durationMs: seconds * 1000 } }));
  return path;
};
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
const sent = () => h.sent.at(-1) as { prompt: string; voiceTracks?: string[]; voiceTrack?: string; voiced?: string[] };
const state = () => readAnimeState(project().intake)!;

beforeEach(() => Object.assign(h, { tables: {}, sent: [], asked: [], background: [], files: new Map(), written: PROMPT }));

describe("a scene's finished voices go with its video", () => {
  it("HappyWan: a file for each line, named where the line is said; a short one with silence after it", async () => {
    put([scene()]);
    const a = voice("EP1-SC01:0", "محمود", FIRST, 2.6);
    voice("EP1-SC01:1", "حسون", SECOND, 1.2);
    await generate();
    const v = sent();
    expect(v.voiceTracks).toHaveLength(2);
    expect(v.voiceTracks![0]).toBe(a);
    expect(secondsOf(v.voiceTracks![1])).toBeCloseTo(2.15, 2);
    expect(v.prompt).toContain(`@محمود shouts with the voice of <<<audio_1>>>: «${FIRST}»`);
    expect(v.prompt).toContain(`@حسون shouts with the voice of <<<audio_2>>>: «${SECOND}»`);
    expect([v.voiced, v.voiceTrack, h.asked]).toEqual([["EP1-SC01:0", "EP1-SC01:1"], undefined, []]);
    // the prompt that is kept has no sounds in it: the next generation may go with others
    expect(state().scenes[0].prompt).toBe(PROMPT);
    const row = h.tables.film_assets.find((r) => r.kind === "video")!;
    expect(row.meta).toMatchObject({ voiceTracks: v.voiceTracks, voiced: v.voiced });
    Object.assign(row, { status: "generated", storage_path: "take.mp4" });
    expect((await studio.animeView(project())).videos["EP1-SC01"][0].voiced).toBe(true);
  });

  it("another generator: the dialogue as one sound, in order", async () => {
    put([scene("EP1-SC01", { model: "seedance-2.5" })]);
    voice("EP1-SC01:0", "محمود", FIRST, 2.6);
    voice("EP1-SC01:1", "حسون", SECOND, 1.2);
    await generate();
    expect(sent().voiceTracks).toHaveLength(1);
    expect(secondsOf(sent().voiceTracks![0])).toBeCloseTo(3.8, 2);
    expect(sent().prompt).toContain("goes with this video as <<<audio_1>>>");
  });

  it("MP3s are joined with MP3s of their kind; mixed files that must be one are refused before anything is sent", async () => {
    put([scene("EP1-SC01", { model: "wan-3.0" })]);
    voice("EP1-SC01:0", "محمود", FIRST, 2, mp3(2), "mp3");
    voice("EP1-SC01:1", "حسون", SECOND, 1.5, mp3(1.5), "mp3");
    await generate();
    expect(sent().voiceTracks).toHaveLength(1);
    expect(sent().voiceTracks![0]).toMatch(/\.mp3$/);
    expect(mp3Kind(h.files.get(sent().voiceTracks![0])!)).toBe("mp3 44100 mono");
    // a WAV among them: each goes by itself while there is room for that
    voice("EP1-SC01:1", "حسون", SECOND, 1.5);
    await generate();
    expect(sent().voiceTracks!.map((p) => p.split(".").pop())).toEqual(["mp3", "wav"]);
    const many = "محمود: واحد هنا\nحسون: اثنان هناك\nمحمود: ثلاثة معا\nحسون: أربعة الآن";
    put([scene("EP1-SC01", { model: "seedance-2.0", dialogue: many })]);
    many.split("\n").forEach((l, i) => voice(`EP1-SC01:${i}`, l.split(": ")[0], l.split(": ")[1], 2, i ? wav(2) : mp3(2), i ? "wav" : "mp3"));
    const before = h.sent.length;
    await expect(generate()).rejects.toThrow("بصيغ مختلفة");
    expect(h.sent).toHaveLength(before);
  });

  it("is never a gate: with no voices, with the switch off, on Kling, all as before", async () => {
    put([scene()]);
    await generate();
    expect([sent().voiceTracks, sent().prompt]).toEqual([undefined, PROMPT]);
    voice("EP1-SC01:0", "محمود", FIRST, 2.6);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    await act({ action: "voices_send", genId: "EP1-SC01", on: false });
    expect(state().scenes[0].voices).toBe(false);
    await generate();
    expect([sent().voiceTracks, sent().prompt]).toEqual([undefined, PROMPT]);
    await act({ action: "voices_send", genId: "EP1-SC01", on: true });
    expect(state().scenes[0].voices).toBeUndefined();
    await generate();
    expect(sent().voiceTracks).toHaveLength(2);
    put([scene("EP1-SC01", { model: "kling-4", promptModel: "kling-4" })]);
    voice("EP1-SC01:0", "محمود", FIRST, 2.6);
    await generate();
    expect(sent().voiceTracks).toBeUndefined();
  });

  it("the person's one recording of the dialogue goes in their place", async () => {
    put([scene()]);
    voice("EP1-SC01:0", "محمود", FIRST, 12);
    h.tables.film_assets.push(asset({ kind: "audio", status: "approved", ref_key: "track:EP1-SC01", storage_path: "whole.mp3", meta: { seconds: 6 } }));
    await generate();
    expect([sent().voiceTrack, sent().voiceTracks]).toEqual(["whole.mp3", undefined]);
  });

  it("some of the lines: HappyWan says the rest, another generator goes without", async () => {
    put([scene()]);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    await generate();
    expect(sent().voiceTracks).toHaveLength(1);
    expect(sent().prompt).toContain(`shouts with the voice of <<<audio_1>>>: «${SECOND}»`);
    expect(sent().prompt).toContain("A quoted line with no recording is spoken normally");
    put([scene("EP1-SC01", { model: "seedance-2.5" })]);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    await generate();
    expect(sent().voiceTracks).toBeUndefined();
  });

  it("a voice made before its words changed does not go", async () => {
    put([scene()]);
    voice("EP1-SC01:0", "محمود", "كلام قديم غير هذا تماما", 2.6);
    await generate();
    expect(sent().voiceTracks).toBeUndefined();
    expect((await studio.animeView(project())).voices["EP1-SC01:0"]).toMatchObject({ changed: true });
  });
});

describe("voices that do not fit", () => {
  it("a scene shorter than its words stops before the director writes, with the way out", async () => {
    put([scene("EP1-SC01", { seconds: 4, prompt: undefined })]);
    voice("EP1-SC01:0", "محمود", FIRST, 3);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    await expect(generate()).rejects.toThrow("كلام SC01 طوله 5.2 ث والمشهد 4 ث: خله 6 ث");
    await expect(act({ action: "director_run", episode: "EP1" })).rejects.toThrow("خله 6 ث");
    await act({ action: "episode_by", episode: "EP1", by: "scenes" });
    await expect(act({ action: "director_run", episode: "EP1" })).rejects.toThrow("خله 6 ث");
    expect([h.asked, h.sent]).toEqual([[], []]);
    await act({ action: "scene_save", scene: { id: "EP1-SC01", seconds: 6 } });
    await generate();
    expect(sent().voiceTracks).toHaveLength(2);
  });

  it("a voice longer than its shot: the director writes his own prompt again on its length, once", async () => {
    put([scene()]);
    voice("EP1-SC01:0", "محمود", FIRST, 4.4);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    h.written = PROMPT.replace("0.0-3.0", "0.0-5.0").replace("3.0-6.0", "5.0-8.0");
    await generate();
    expect(h.asked.find((x) => x.startsWith("PLAN "))).toContain(`محمود: «${FIRST}» — 4.4 s`);
    expect(h.asked.find((x) => !x.startsWith("PLAN "))).toContain("RECORDED VOICES");
    expect(sent().prompt).toContain("0.0-5.0 | @محمود shouts with the voice of <<<audio_1>>>");
    expect(state().scenes[0].promptVoices).toMatch(/^[0-9a-z]+$/);
    const n = h.asked.length;
    await generate();
    expect(h.asked).toHaveLength(n);
  });

  it("never the person's own words", async () => {
    put([scene()]);
    await act({ action: "scene_save", scene: { id: "EP1-SC01", prompt: `${PROMPT}\nmy own line` } });
    expect(state().scenes[0].promptVoices).toBeUndefined();
    voice("EP1-SC01:0", "محمود", FIRST, 4.4);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    await generate();
    expect(h.asked).toEqual([]);
    expect(sent().prompt).toContain("my own line");
    expect(sent().voiceTracks).toHaveLength(2);
  });
});

describe("the episode in one generation", () => {
  const both = () => {
    put([scene("EP1-SC01", { seconds: 6 }), scene("EP1-SC02", { seconds: 6, dialogue: "محمود: هيا بنا الآن" })]);
    voice("EP1-SC01:0", "محمود", FIRST, 2.6);
    voice("EP1-SC01:1", "حسون", SECOND, 2.2);
    voice("EP1-SC02:0", "محمود", "هيا بنا الآن", 2.4);
    h.written = `${PROMPT}\n6.0-9.0 | @محمود: «هيا بنا الآن»`;
  };
  it("goes with the voices of all its scenes", async () => {
    both();
    await act({ action: "director_run", episode: "EP1" });
    expect(h.sent).toHaveLength(1);
    expect(sent().voiced).toEqual(["EP1-SC01:0", "EP1-SC01:1", "EP1-SC02:0"]);
    expect(sent().prompt).toContain("@محمود with the voice of <<<audio_3>>>: «هيا بنا الآن»");
    expect(state().episodes[0].groups?.[0].voiced).toMatch(/^[0-9a-z]+$/);
  });
  it("its own switch is kept on the group and shown on the page", async () => {
    both();
    expect((await studio.animeView(project())).runs.EP1).toEqual([{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"] }]);
    await act({ action: "voices_send", genId: "EP1-G1", on: false });
    expect((await studio.animeView(project())).runs.EP1).toEqual([{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"], voices: false }]);
    await act({ action: "director_run", episode: "EP1" });
    expect(sent().voiceTracks).toBeUndefined();
  });
  // the owner, 1 January 2027: «لو ابي اول توليد واحد مرة ثانية مايقول لي الفيديوهات تولدت، ماله دخل كم مرة اعيد»
  it("is made again as many times as he likes, the same generation with its prompt and plan", async () => {
    both();
    for (let n = 1; n <= 3; n++) {
      await act({ action: "director_run", episode: "EP1" });
      expect(h.sent).toHaveLength(n);
      // (one is still being made the second time, and done the third)
      if (n === 2) h.tables.film_assets.filter((a) => a.kind === "video").forEach((a) => Object.assign(a, { status: "generated", storage_path: `${a.id}.mp4` }));
    }
    const videos = h.tables.film_assets.filter((a) => a.kind === "video");
    expect(videos.map((a) => a.ref_key)).toEqual(["EP1-G1", "EP1-G1", "EP1-G1"]);
    expect(h.sent[2].prompt).toBe(h.sent[0].prompt);
    expect(h.asked.filter((x) => !x.startsWith("PLAN"))).toHaveLength(1);
  });
  it("one of its generations alone, though another scene waits: the waiting one is not made, nor loses its place", async () => {
    both();
    await act({ action: "director_run", episode: "EP1" });
    await act({ action: "scene_add", episode: "EP1", title: "جديد" });
    const view = await studio.animeView(project());
    expect(view.runs.EP1.map((r) => r.scenes)).toEqual([["EP1-SC03"]]);
    expect(view.again).toEqual({ "EP1-G1": [{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"] }] });
    await act({ action: "director_run", episode: "EP1", scenes: ["EP1-SC01", "EP1-SC02"] });
    expect(h.tables.film_assets.filter((a) => a.kind === "video").map((a) => a.ref_key)).toEqual(["EP1-G1", "EP1-G1"]);
    // without them, only what is left
    await act({ action: "director_run", episode: "EP1" });
    expect((h.tables.film_assets.filter((a) => a.kind === "video").at(-1)!.meta as Row).scenes ?? ["EP1-SC03"]).toEqual(["EP1-SC03"]);
    await expect(act({ action: "director_run", episode: "EP1", scenes: ["EP1-SC77"] })).rejects.toThrow("انحذفت");
  });
  it("scene by scene: all again when each has its take, and one that is done never starts by itself", async () => {
    both();
    await act({ action: "director_run", episode: "EP1", by: "scenes" });
    expect(h.sent).toHaveLength(2);
    h.tables.film_assets.filter((a) => a.kind === "video").forEach((a) => Object.assign(a, { status: "generated", storage_path: `${a.id}.mp4` }));
    await act({ action: "director_run", episode: "EP1" });
    expect(h.sent).toHaveLength(4);
    expect(state().scenes.some((s) => s.queued || s.again)).toBe(false);
    const p = project();
    (p.intake as { anime: { scenes: AnimeScene[] } }).anime.scenes[0].queued = true;
    h.tables.film_assets.forEach((a) => a.kind === "video" && Object.assign(a, { status: "generated", storage_path: "x.mp4" }));
    await studio.startQueued(p, user);
    expect(h.sent).toHaveLength(4);
  });
  it("a scene whose own voices are off is spoken by the generator", async () => {
    both();
    await act({ action: "voices_send", genId: "EP1-SC02", on: false });
    await act({ action: "director_run", episode: "EP1" });
    expect(sent().voiced).toEqual(["EP1-SC01:0", "EP1-SC01:1"]);
  });
});
