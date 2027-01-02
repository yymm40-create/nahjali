import { beforeEach, describe, expect, it, vi } from "vitest";
import { VIDEO_FILES, videoCostUsd, type VideoModel } from "@config/film";
import { elementKey, emptyAnimeState, normalizeScene, PLAN_MAX_SECONDS, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";
import type { VideoPlan } from "@config/film-plan";
import { pickStills, type StillFrame } from "@/lib/film/person-stills";
import { personVideoBlock, personVideosFor, personVideosUsd, takesPersonVideo, withPersonNote } from "@/lib/film/person-video";
import { pixverseFilmRequest, wanFilmRequest } from "@/lib/film/seedance";

// «🎥 فيديو الشخص» (the owner, 31 December 2026: «هذا الفيديو يناخذ كمرجع، تستوي منه صورة، لكن حتى الفيديو ينضاف مرجع»).
// The real studio runs on tables in memory; Claude, the ledger and the generators are fakes, so nothing is paid.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, sent: [] as Row[], jobs: [] as Row[], asked: [] as string[], asks: [] as Row[], background: [] as (() => unknown)[], held: false }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({
  createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }),
  download: async () => ({ data: new Blob([new Uint8Array([1, 2, 3])]), error: null }),
  upload: async () => ({ error: null }),
}) } }));
vi.mock("@/lib/jawad/server/uploads", () => ({ isUuid: (v: unknown) => typeof v === "string" && v.startsWith("up-") }));
vi.mock("@/lib/film/usage", () => ({ startJob: async (o: Row) => (h.jobs.push(o), { job: { id: `job-${++h.n}`, ...o }, created: true }), succeedJob: async () => {}, failJob: async () => {}, payerOf: async (_p: string, u: unknown) => u }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => ({ resolution: "720p" }) }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftView: async () => null, giftHeld: async () => h.held, giftCovers: async (_p: unknown, ask: Row) => (h.asks.push(ask), h.held), checkGiftRun: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({
  callClaudeJson: async (o: { turns: unknown }) => (h.asked.push(JSON.stringify(o.turns)), { data: { prompt: "<<<image_1>>> walks in." }, usage: {} }),
  claudeCost: () => 0, totalTokens: () => 0,
}));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, directorVersions: async () => [], submitVideo: async (_p: unknown, _j: string, _a: string, o: Row) => void h.sent.push(o) }));
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));

const studio = await import("@/lib/film/anime-studio");
type Project = Parameters<typeof studio.animeAction>[0];
const user = { id: "u1", email: "u1@x.com" };
const NAMES = ["سالم", "راشد"];
const element = (n: number, over: Partial<AnimeElement> = {}): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: NAMES[n - 1], look: "a man", about: "", versions: [{ v: 1, note: "" }], ...over });
const scene = (over: Partial<AnimeScene> = {}) => normalizeScene({ id: "EP1-SC01", episode: "EP1", title: "١", summary: "s", dialogue: "", elements: ["CHR-01", "CHR-02"], refs: ["CHR-01", "CHR-02"], model: "happy-wan", mode: "refs", seconds: 10, sound: true, prompt: "<<<image_1>>> walks in.", promptModel: "happy-wan", ...over }, emptyAnimeState().builder)!;
const asset = (o: Row) => ({ id: `a-${++h.n}`, project_id: "p1", created_at: new Date(1e12 + h.n * 1000).toISOString(), meta: {}, ref_key: "", file_name: "f", ...o });
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as Project;
const act = async (input: Row) => {
  const r = await studio.animeAction(project(), user, input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const put = (scenes: AnimeScene[], elements = [element(1), element(2)], episode: Row = {}) => {
  h.tables.film_projects = [{ id: "p1", user_id: "u1", intake: { anime: { ...emptyAnimeState(), extracted: true, episodes: [{ id: "EP1", title: "١", ...episode }], elements, scenes } } }];
};
const sheets = () => [1, 2].map((n) => asset({ kind: "image", status: "approved", ref_key: elementKey(`CHR-0${n}`, 1), storage_path: `sheet-${n}.png` }));
const clip = (n: number, seconds = 4, meta: Row = {}) => asset({ kind: "upload", status: "uploaded", ref_key: `CHR-0${n}`, storage_path: `person-${n}.mp4`, mime: "video/mp4", meta: { anime: true, use: "clip", seconds, ...meta } });
const plan = { summary: "", duration: 10, look: "general", place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [], props: [], actors: [], shots: [{ from: 0, to: 10, name: "١", action: "walks", keys: [{ t: 0, x: 0, y: 1.6, z: 6, lx: 0, ly: 1.2, lz: 0, lens: 35 }] }] } as unknown as VideoPlan;
const planned = (seconds = 10) => asset({ kind: "upload", status: "approved", ref_key: "EP1-SC01:P", storage_path: "plan.mp4", meta: { plan, seconds } });
const upload = (o: Row = {}) => ({ id: "up-1", user_id: "u1", kind: "video", status: "ready", mime: "video/mp4", storage_path: "u/1.mp4", duration_ms: 4000, ...o });
const clips = () => h.tables.film_assets.filter((a) => (a.meta as Row).use === "clip" && a.status === "uploaded");
type Sent = { prompt: string; refs: { storage_path: string }[]; refVideo?: string; refVideoSec?: number; refVideoKind?: string; castVideos?: string[]; resolution: string };

beforeEach(() => Object.assign(h, { tables: {}, sent: [], jobs: [], asked: [], asks: [], background: [], held: false }));

describe("the video a character is made from", () => {
  it("is kept in the project with the length the server read, in the place of the one before", async () => {
    put([scene()]);
    h.tables.film_assets = [clip(1, 5)];
    h.tables.jawad_uploads = [upload()];
    await act({ action: "element_clip", id: "CHR-01", fileId: "up-1" });
    expect(clips()).toHaveLength(1);
    expect(clips()[0]).toMatchObject({ ref_key: "CHR-01", mime: "video/mp4", meta: { anime: true, use: "clip", seconds: 4 } });
    expect(clips()[0].meta).not.toHaveProperty("sound");
    const view = await studio.animeView(project());
    expect(view.clips["CHR-01"]).toMatchObject({ seconds: 4 });
    // (it is not one of his pictures)
    expect(view.photos["CHR-01"]).toBeUndefined();
  });

  it("is refused when it is too long, too short, or not the small MP4 the page makes", async () => {
    put([scene()]);
    h.tables.film_assets = [];
    for (const bad of [{ duration_ms: 15000 }, { duration_ms: 1000 }, { duration_ms: null }, { mime: "video/quicktime" }, { kind: "image" }, { status: "pending" }, { user_id: "u2" }]) {
      h.tables.jawad_uploads = [upload(bad)];
      await expect(act({ action: "element_clip", id: "CHR-01", fileId: "up-1" })).rejects.toThrow();
    }
    expect(clips()).toHaveLength(0);
  });

  it("is one person's: not a group's, not a face of light's, not a place's", async () => {
    expect(takesPersonVideo(element(1))).toBe(true);
    for (const over of [{ people: 5 }, { faceLight: true as const }, { kind: "location" as const }]) expect(takesPersonVideo(element(1, over))).toBe(false);
    put([scene()], [element(1, { faceLight: true }), element(2)]);
    h.tables.film_assets = [];
    h.tables.jawad_uploads = [upload()];
    await expect(act({ action: "element_clip", id: "CHR-01", fileId: "up-1" })).rejects.toThrow(/للوجه النور/);
  });

  it("is turned off, takes his clothes, and is taken away", async () => {
    put([scene()]);
    h.tables.film_assets = [clip(1)];
    await act({ action: "element_clip_set", id: "CHR-01", on: false });
    await act({ action: "element_clip_set", id: "CHR-01", clothes: true });
    expect(clips()[0].meta).toMatchObject({ off: true, clothes: true, seconds: 4 });
    await act({ action: "element_clip_set", id: "CHR-01", on: true });
    expect(clips()[0].meta).not.toHaveProperty("off");
    await act({ action: "element_clip_remove", id: "CHR-01" });
    expect(clips()).toHaveLength(0);
  });
});

describe("a generation with it", () => {
  it("sends it beside his sheet, for who he is only, and its seconds are paid", async () => {
    put([scene()]);
    h.tables.film_assets = [...sheets(), clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01", resolution: "480p" });
    const v = h.sent[0] as unknown as Sent;
    expect([v.refVideo, v.castVideos, v.refVideoSec]).toEqual([undefined, ["person-1.mp4"], 4]);
    expect(v.prompt).toContain("<<<video_1>>> is a phone video of the real person @سالم is drawn from (the drawn sheet: <<<image_1>>>)");
    expect(v.prompt).toMatch(/Take NOTHING else of it: not its place or background, light or colours, camera, framing or cuts, what happens in it, their clothes or its sound\./);
    expect(v.prompt).toContain("It is not a plan of any shot.");
    expect(h.jobs.at(-1)).toMatchObject({ estimateUsd: videoCostUsd("happy-wan", "480p", 10, 4) });
    // outside «لامحدود», so the pass changes nothing of what was chosen
    expect(h.jobs.at(-1)).not.toHaveProperty("unlimited");
    expect(v.resolution).toBe("480p");
  });

  it("goes after the plan video, which stays number 1", async () => {
    put([scene()]);
    h.tables.film_assets = [...sheets(), planned(), clip(1), clip(2, 5)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    const v = h.sent[0] as unknown as Sent;
    expect([v.refVideo, v.refVideoKind, v.castVideos, v.refVideoSec]).toEqual(["plan.mp4", "plan", ["person-1.mp4", "person-2.mp4"], 19]);
    expect(v.prompt).toMatch(/<<<video_1>>> = A CAMERA, SPEED AND PLACE TRACK[\s\S]*<<<video_2>>> is a phone video of the real person @سالم[\s\S]*<<<video_3>>> is a phone video of the real person @راشد/);
  });

  it("in a real style («البلوكبستر») he is filmed, and the note never says he is drawn", async () => {
    put([scene({ builder: { ...emptyAnimeState().builder, style: "blockbuster" } })]);
    h.tables.film_assets = [...sheets(), clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    const v = h.sent[0] as unknown as Sent;
    expect(v.castVideos).toEqual(["person-1.mp4"]);
    const note = v.prompt.slice(v.prompt.indexOf("REAL PERSON:"));
    expect(note).toContain("the real person who is @سالم (the sheet: <<<image_1>>>)");
    expect(note).toContain("filmed in this film's own look");
    expect(note).not.toMatch(/drawn|never photographic/);
  });

  it("stays home where it does not fit, and the scene is made without it", async () => {
    put([scene({ model: "wan-3.0", promptModel: "wan-3.0", seconds: 13 })]);
    h.tables.film_assets = [...sheets(), planned(13), clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    const v = h.sent[0] as unknown as Sent;
    expect([v.refVideo, v.castVideos, v.refVideoSec]).toEqual(["plan.mp4", undefined, 13]);
    expect(v.prompt).not.toContain("video_2");
  });

  it("is sent as before with none, or with one that is turned off or whose sheet is not drawn", async () => {
    put([scene()]);
    for (const extra of [[], [clip(1, 4, { off: true })]]) {
      h.tables.film_assets = [...sheets(), ...extra];
      await act({ action: "scene_generate", id: "EP1-SC01" });
      const v = h.sent.at(-1) as unknown as Sent;
      expect(v.castVideos).toBeUndefined();
      expect(v.refVideoSec).toBeUndefined();
      expect(v.prompt).toBe("<<<image_1>>> walks in.");
      expect(h.jobs.at(-1)).toHaveProperty("unlimited");
    }
    h.tables.film_assets = [sheets()[1], clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    expect((h.sent.at(-1) as unknown as Sent).castVideos).toBeUndefined();
  });

  it("the free film goes without it", async () => {
    h.held = true;
    put([scene()]);
    h.tables.film_assets = [...sheets(), clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    expect((h.sent[0] as unknown as Sent).castVideos).toBeUndefined();
    expect(h.asks.at(-1)).toMatchObject({ plan: false });
  });

  it("goes with one generation of several scenes too", async () => {
    put([scene({ id: "EP1-SC01", prompt: undefined }), scene({ id: "EP1-SC02", prompt: undefined })]);
    h.tables.film_assets = [...sheets(), clip(2)];
    await act({ action: "director_run", episode: "EP1", by: "one" });
    const v = h.sent[0] as unknown as Sent;
    expect(v.castVideos).toEqual(["person-2.mp4"]);
    expect(v.prompt).toContain("<<<image_2>>>");
    expect(h.asked.join()).toContain("REAL PEOPLE'S VIDEOS");
  });

  it("on a tight prompt: the director writes his own again, and the person is told how much to shorten his", async () => {
    const long = "<<<image_1>>> walks. ".repeat(95).slice(0, 1990);
    const at = { model: "pixverse-v7" as const, promptModel: "pixverse-v7" as const, prompt: long };
    put([scene({ ...at, promptVoices: "none" })]);
    h.tables.film_assets = [...sheets(), clip(1)];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    const v = h.sent[0] as unknown as Sent;
    expect(v.prompt.startsWith("<<<image_1>>> walks in.")).toBe(true);
    expect(Buffer.byteLength(v.prompt)).toBeLessThanOrEqual(2048);

    put([scene(at)]);
    h.tables.film_assets = [...sheets(), clip(1)];
    await expect(act({ action: "scene_generate", id: "EP1-SC01" })).rejects.toThrow(/قصّره \d+ حرف/);
    expect(h.sent).toHaveLength(1);
  });
});

describe("which generators take it", () => {
  const go = (model: VideoModel, o: { plan?: number; seconds?: number; mode?: AnimeScene["mode"]; refs?: string[] } = {}) =>
    personVideosFor({ elements: [element(1), element(2)] }, { model, mode: o.mode ?? "refs", refs: o.refs ?? [], elements: ["CHR-01"] }, { "CHR-01": { id: "c", seconds: o.seconds ?? 4 } }, { plan: o.plan ?? 0, drawn: () => true });

  it("HappyWan, Wan 3.0 and PixVerse V7, beside a plan within their own reference seconds", () => {
    for (const m of ["happy-wan", "wan-3.0", "pixverse-v7"] as const) {
      const max = PLAN_MAX_SECONDS[m]!;
      expect(VIDEO_FILES[m]).toBeGreaterThan(1);
      expect(go(m, { plan: max - 4 }).go).toHaveLength(1);
      const full = go(m, { plan: max - 3 });
      expect(full.go).toHaveLength(0);
      expect(full.stay[0].text).toContain(`${max} ث`);
      expect(full.stay[0].text).toContain("التخطيط");
    }
  });

  it("not Kling (no reference video) and not Seedance (no real person): one line says where it goes", () => {
    for (const m of ["kling-4.5", "kling-4", "seedance-2.5", "seedance-2.0"] as const) {
      expect(personVideoBlock(m)).toBeTruthy();
      expect(go(m).stay[0]).toMatchObject({ why: "model", text: expect.stringContaining("HappyWan") });
    }
  });

  it("only with his picture among the references", () => {
    expect(go("happy-wan", { mode: "text" }).stay[0].why).toBe("mode");
    expect(go("happy-wan", { refs: ["CHR-02"] }).stay[0].why).toBe("picture");
  });

  it("the price is the seconds it adds", () => {
    expect(personVideosUsd("happy-wan", "480p", 4)).toBeCloseTo(videoCostUsd("happy-wan", "480p", 14) - videoCostUsd("happy-wan", "480p", 10), 6);
  });

  it("the requests carry both videos by their numbers, with no word about an advertisement", () => {
    const base = { prompt: "<<<video_1>>> plan <<<video_2>>> person", imageUrls: ["a"], videoUrls: ["p.mp4", "c.mp4"], durationSec: 8, resolution: "480p" as const, ratio: "9:16", generateAudio: true };
    for (const videoKind of ["plan", "person"] as const) {
      const w = wanFilmRequest({ ...base, model: "happy-wan", videoKind });
      expect(w.input).toMatchObject({ prompt: "Video 1 plan Video 2 person", reference_video_urls: ["p.mp4", "c.mp4"] });
      const x = pixverseFilmRequest({ ...base, model: "pixverse-v7", videoKind });
      expect(x.input).toMatchObject({ prompt: "@video1 plan @video2 person", video_references: [{ video_url: "p.mp4" }, { video_url: "c.mp4" }] });
    }
    expect(wanFilmRequest({ ...base, model: "wan-3.0", videoUrls: ["ad.mp4"] }).input.prompt).not.toBe("Video 1 plan Video 2 person");
  });

  it("his voice and his clothes are named only when they were asked for", () => {
    const note = (o: { clothes?: boolean; sound?: boolean }, voice: boolean) => withPersonNote("p", { go: [{ e: element(1), key: "CHR-01", ...o }], from: 1, picture: () => 1, voice }, { room: 9999, size: (t) => t.length }).prompt;
    expect(note({}, true)).not.toMatch(/their voice|what they wear/);
    expect(note({ sound: true, clothes: true }, true)).toMatch(/what they wear, and their voice/);
    // (a recorded voice goes, or the scene is silent)
    expect(note({ sound: true }, false)).not.toContain("their voice");
  });
});

describe("the pictures taken from it", () => {
  const f = (t: number, yaw: number, o: { sharp?: number; blink?: number; size?: number } = {}): StillFrame => ({ t, sharp: o.sharp ?? 100, face: { size: o.size ?? 0.4, yaw, blink: o.blink ?? 0.1 } });
  it("the front first with the eyes open, then the two sides and the whole build", () => {
    const frames = [f(0, 2, { blink: 0.9 }), f(1, 3), f(2, 1, { sharp: 20 }), f(3, 40), f(4, -45), f(5, 5, { size: 0.12 }), f(6, 30)];
    expect(pickStills(frames, 4)).toEqual([{ t: 1, view: "front" }, { t: 3, view: "side" }, { t: 4, view: "side" }, { t: 5, view: "body" }]);
    expect(pickStills(frames, 1)).toEqual([{ t: 1, view: "front" }]);
    expect(pickStills(frames, 0)).toEqual([]);
  });
  it("a full side view, where no face is found, fills what is left, however sharp the rest of the picture is", () => {
    const none = (t: number): StillFrame => ({ t, sharp: 900 });
    const frames = [f(0, 0, { sharp: 2 }), f(1, 2), f(1.4, 1), none(1.8), none(3), none(3.4), none(5), none(7)];
    const got = pickStills(frames, 4);
    expect(got[0].view).toBe("front");
    expect([1, 1.4]).toContain(got[0].t);
    expect(got.slice(1).map((x) => x.view)).toEqual(["other", "other", "other"]);
    expect(new Set(got.map((x) => x.t)).size).toBe(4);
  });
  it("with no face found: the sharpest of each part of the video", () => {
    const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((t): StillFrame => ({ t, sharp: t % 2 ? 90 : 50 }));
    const got = pickStills(frames, 4).map((x) => x.t);
    expect(got).toHaveLength(4);
    expect(got.every((t) => t % 2 === 1)).toBe(true);
  });
});
