import { beforeEach, describe, expect, it, vi } from "vitest";
import { elementKey, emptyAnimeState, normalizeScene, readAnimeState, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";
import type { VideoPlan } from "@config/film-plan";

// The whole method on one press in the anime studio: the approved grey plan, the style pictures and the person's own shout
// go with the video together. The real studio, plans, style pictures and voices run on tables in memory; Claude, the
// ledger and the generator are fakes, so nothing is paid.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, sent: [] as Row[], asked: [] as string[], background: [] as (() => unknown)[] }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }) }) } }));
vi.mock("@/lib/film/usage", () => ({ startJob: async (o: Row) => ({ job: { id: `job-${++h.n}`, ...o }, created: true }), succeedJob: async () => {}, failJob: async () => {}, payerOf: async (_p: string, u: unknown) => u }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => null }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftView: async () => null, giftHeld: async () => false, giftCovers: async () => false, checkGiftRun: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({
  callClaudeJson: async (o: { turns: unknown }) => (h.asked.push(JSON.stringify(o.turns)), { data: { prompt: "<<<image_1>>> leaps at <<<image_2>>>." }, usage: {} }),
  claudeCost: () => 0, totalTokens: () => 0,
}));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, directorVersions: async () => [], submitVideo: async (_p: unknown, _j: string, _a: string, o: Row) => void h.sent.push(o) }));
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));
vi.mock("@/lib/film/voices", async (real) => ({ ...(await real<object>()) }));

const studio = await import("@/lib/film/anime-studio");
type Project = Parameters<typeof studio.animeAction>[0];
const user = { id: "u1", email: "u1@x.com" };

const cam = (t: number) => ({ t, x: 0, y: 1.6, z: 6, lx: 0, ly: 1.2, lz: 0, lens: 35 });
const plan = { summary: "", duration: 10, look: "general", tempo: "opening", place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [], props: [],
  actors: [1, 2].map((n) => ({ mark: "AB"[n - 1], id: `CHR-0${n}`, name: `بطل ${n}`, color: "#e5484d", height: 1.7, mounted: false, plain: true, hold: "none", carry: "", keys: [{ t: 0, x: n * 2 - 3, y: 0, z: 0, face: 0, pose: "stand" }] })),
  shots: [{ from: 0, to: 4, name: "١", action: "he shouts", keys: [cam(0)] }, { from: 4, to: 10, name: "٢", action: "the hit", keys: [cam(4)] }] } as unknown as VideoPlan;
const element = (n: number): AnimeElement => ({ id: `CHR-0${n}`, kind: "character", name: `بطل ${n}`, look: "a boy", about: "", versions: [{ v: 1, note: "" }] });
const scene = (id: string, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, summary: "s", dialogue: "", elements: ["CHR-01", "CHR-02"], refs: ["CHR-01", "CHR-02"], model: "happy-wan", mode: "refs", seconds: 10, sound: true, prompt: "<<<image_1>>> leaps at <<<image_2>>>.", promptModel: "happy-wan", ...over }, emptyAnimeState().builder)!;
const asset = (o: Row) => ({ id: `a-${++h.n}`, project_id: "p1", created_at: new Date(1e12 + h.n * 1000).toISOString(), meta: {}, ref_key: "", file_name: "f", ...o });
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as Project;
const act = async (input: Row) => {
  const r = await studio.animeAction(project(), user, input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return r;
};
const put = (scenes: AnimeScene[]) => {
  h.tables.film_projects = [{ id: "p1", user_id: "u1", intake: { anime: { ...emptyAnimeState(), extracted: true, episodes: [{ id: "EP1", title: "١" }], elements: [element(1), element(2)], scenes } } }];
};
const sheets = () => [1, 2].map((n) => asset({ kind: "image", status: "approved", ref_key: elementKey(`CHR-0${n}`, 1), storage_path: `sheet-${n}.png` }));
const style = (role: string) => asset({ kind: "upload", status: "uploaded", storage_path: `${role}.png`, meta: { style_role: role } });
const planned = (key: string) => asset({ kind: "upload", status: "approved", ref_key: `${key}:P`, storage_path: `${key}.mp4`, meta: { plan, seconds: 10 } });

beforeEach(() => Object.assign(h, { tables: {}, sent: [], asked: [], background: [] }));

describe("a scene's video in the anime studio", () => {
  it("goes with its plan, the style pictures first and the person's own voice", async () => {
    put([scene("EP1-SC01")]);
    h.tables.film_assets = [...sheets(), style("master"), style("frame"), planned("EP1-SC01"), asset({ kind: "audio", status: "approved", ref_key: "track:EP1-SC01", storage_path: "shout.mp3", meta: { seconds: 4 } })];
    await act({ action: "scene_generate", id: "EP1-SC01" });
    expect(h.sent).toHaveLength(1);
    const v = h.sent[0] as { prompt: string; refs: { storage_path: string }[]; refVideo: string; refVideoSec: number; voiceTrack: string };
    expect(v.refs.map((r) => r.storage_path)).toEqual(["frame.png", "master.png", "sheet-1.png", "sheet-2.png"]);
    expect([v.refVideo, v.refVideoSec, v.voiceTrack]).toEqual(["EP1-SC01.mp4", 10, "shout.mp3"]);
    expect(v.prompt).toContain("<<<image_3>>> leaps at <<<image_4>>>.");
    expect(v.prompt).toMatch(/<<<image_1>>> = real finished frames/);
    expect(v.prompt).toContain("CAMERA, SPEED AND PLACE TRACK");
    expect(v.prompt).toMatch(/left to right in the frame: 0-10 s <<<image_3>>>, <<<image_4>>>/);
    expect(v.prompt).toContain("CUT LIST");
    expect(v.prompt).toMatch(/reference audio is the complete, final spoken dialogue/);
  });

  it("a work with none of them is sent as before", async () => {
    put([scene("EP1-SC01")]);
    h.tables.film_assets = sheets();
    await act({ action: "scene_generate", id: "EP1-SC01", resolution: "480p" });
    const v = h.sent[0] as { prompt: string; refs: { storage_path: string }[]; refVideo?: string; voiceTrack?: string };
    expect(v.refs.map((r) => r.storage_path)).toEqual(["sheet-1.png", "sheet-2.png"]);
    expect([v.prompt.includes("STYLE comes ONLY"), v.voiceTrack]).toEqual([false, undefined]);
  });
});

describe("an episode made in one generation", () => {
  const two = () => put([scene("EP1-SC01", { seconds: 5 }), scene("EP1-SC02", { seconds: 5 })]);
  it("shows the coming generation, and its own approved plan goes with it", async () => {
    two();
    h.tables.film_assets = sheets();
    const before = await studio.animeView(project());
    expect(before.runs.EP1).toEqual([{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"] }]);
    // the person's own changed plan of the group: its id is kept on the episode from then on
    h.tables.film_assets.push(planned("EP1-G1"));
    await act({ action: "voice_remove", genId: "EP1-G1" });
    await act({ action: "plan_save", genId: "EP1-G1", plan });
    expect(readAnimeState(project().intake)!.episodes[0].groups?.map((g) => g.id)).toEqual(["EP1-G1"]);
    const row = h.tables.film_assets.find((a) => a.ref_key === "EP1-G1:P" && a.status !== "rejected")!;
    Object.assign(row, { status: "approved", storage_path: "EP1-G1.mp4" });
    row.meta = { ...(row.meta as Row), seconds: 10 };
    expect((await studio.animeView(project())).plans["EP1-G1"]?.status).toBe("approved");
    await act({ action: "director_run", episode: "EP1" });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ refVideo: "EP1-G1.mp4", scenes: ["EP1-SC01", "EP1-SC02"], sceneSec: [5, 5] });
    expect(String(h.sent[0].prompt)).toContain("CAMERA, SPEED AND PLACE TRACK");
  });

  it("is made in the quality the person chose, 480p when none", async () => {
    const made = async (resolution?: string, model: AnimeScene["model"] = "happy-wan") => {
      h.sent = [];
      put([scene("EP1-SC01", { seconds: 5, model }), scene("EP1-SC02", { seconds: 5, model })]);
      h.tables.film_assets = sheets();
      const r = (await act({ action: "director_run", episode: "EP1", ...(resolution ? { resolution } : {}) })) as { warning?: string };
      expect(r.warning).toBeUndefined();
      const v = h.tables.film_assets.filter((x) => x.kind === "video");
      expect(v).toHaveLength(1);
      return (v[0].meta as Row).resolution;
    };
    expect([await made("1080p"), await made("720p"), await made(), await made("9000p")]).toEqual(["1080p", "720p", "480p", "480p"]);
  });

  it("has its own generator: the scenes' differ and it is still one, and its approved plan stays when it changes", async () => {
    put([scene("EP1-SC01", { seconds: 5, model: "happy-wan" }), scene("EP1-SC02", { seconds: 5, model: "kling-4.5" })]);
    h.tables.film_assets = sheets();
    const one = [{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"] }];
    expect((await studio.animeView(project())).runs.EP1).toEqual(one);
    await act({ action: "episode_model", episode: "EP1", model: "wan-3.0" });
    await act({ action: "voices_send", genId: "EP1-G1", on: false });
    h.tables.film_assets = [...sheets(), planned("EP1-G1")];
    await act({ action: "episode_model", episode: "EP1", model: "happy-wan" });
    const view = await studio.animeView(project());
    expect(view.runs.EP1).toEqual([{ ...one[0], voices: false }]);
    expect(view.plans["EP1-G1"]?.status).toBe("approved");
    await act({ action: "director_run", episode: "EP1", resolution: "1080p" });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ refVideo: "EP1-G1.mp4", scenes: ["EP1-SC01", "EP1-SC02"] });
    expect(h.tables.film_assets.find((x) => x.kind === "video")!.meta).toMatchObject({ model: "happy-wan", resolution: "1080p" });
    // each scene keeps the generator it is set to alone
    expect(readAnimeState(project().intake)!.scenes.map((s) => s.model)).toEqual(["happy-wan", "kling-4.5"]);
    await expect(act({ action: "episode_model", episode: "EP1", model: "nope" })).rejects.toThrow();
  });

  it("a changed scene makes it another generation: the old plan does not follow", async () => {
    two();
    h.tables.film_assets = sheets();
    await act({ action: "plan_save", genId: "EP1-G1", plan }).catch(() => null);
    h.tables.film_assets.push(planned("EP1-G1"));
    const st = readAnimeState(project().intake)!;
    st.scenes[1].summary = "something else";
    (h.tables.film_projects[0].intake as { anime: unknown }).anime = st;
    expect((await studio.animeView(project())).plans["EP1-G1"]).toBeUndefined();
  });
});
