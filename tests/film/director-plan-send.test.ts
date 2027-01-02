import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoPlan } from "@config/film-plan";
import type { VideoModel } from "@config/film";

// The whole method on one press in the film maker («صانع الأفلام»): the approved grey plan, the project's style pictures
// and the person's own shout go with the video together. The real director, plans, style pictures and voices run on tables
// in memory; the ledger and the generator are fakes, so nothing is paid.

type Row = Record<string, unknown>;
type Sent = { model: string; prompt: string; imageUrls: string[]; audioUrls: string[]; videoUrls: string[]; videoKind: string };
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, sent: [] as Sent[], background: [] as (() => unknown)[] }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({
  createSignedUrls: async (p: string[]) => ({ data: p.filter((x) => x !== "gone.mp3").map((path) => ({ path, signedUrl: path })) }),
  createSignedUrl: async (path: string) => ({ data: { signedUrl: path } }),
}) } }));
vi.mock("@/lib/film/usage", () => ({ startJob: async () => ({ job: { id: `job-${++h.n}` }, created: true }), succeedJob: async () => {}, failJob: async () => {}, logReplyTokens: async () => {}, replyTokens: async () => ({}), payerOf: async (_p: string, u: unknown) => u }));
// the generator refuses at once, so nothing waits for a video: what was sent is kept
vi.mock("@/lib/film/seedance", () => ({ createVideoTask: async (o: Sent) => { h.sent.push(o); throw new Error("stop here"); }, getVideoTask: async () => ({}) }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => null }));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ filmTrialRunning: async () => false, trialOnWan: async () => false }));
vi.mock("@/lib/access-perks", () => ({ requireSeedanceRoom: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/film/sajjad", () => ({ tellSajjad: async () => {} }));
vi.mock("@/lib/editor/server", () => ({ filmPathsInUse: async () => new Set() }));

const { directorAction, submitVideo } = await import("@/lib/film/director");
type Project = Parameters<typeof directorAction>[0];
const user = { id: "u1", email: "u1@x.com" } as Parameters<typeof directorAction>[1];
const project = { id: "p1", user_id: "u1", title: "t", stage: "director", video_model: "happy-wan", intake: null } as unknown as Project;

const cam = (t: number) => ({ t, x: 0, y: 1.6, z: 6, lx: 0, ly: 1.2, lz: 0, lens: 35 });
const plan = (duration = 10) => ({ summary: "", duration, look: "general", tempo: "opening", place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [], props: [],
  actors: [1, 2].map((n) => ({ mark: "AB"[n - 1], id: `CHR-0${n}`, name: `بطل ${n}`, color: "#e5484d", height: 1.7, mounted: false, plain: true, hold: "none", carry: "", keys: [{ t: 0, x: n * 2 - 3, y: 0, z: 0, face: 0, pose: "stand" }] })),
  shots: [{ from: 0, to: 4, name: "١", action: "he shouts", keys: [cam(0)] }, { from: 4, to: duration, name: "٢", action: "the hit", keys: [cam(4)] }] }) as unknown as VideoPlan;
const asset = (o: Row) => ({ id: `a-${++h.n}`, project_id: "p1", created_at: new Date(1e12 + h.n * 1000).toISOString(), meta: {}, ref_key: "", file_name: "f", ...o });
const sheets = () => [1, 2].map((n) => asset({ kind: "image", status: "approved", ref_key: `CHR-0${n}`, storage_path: `sheet-${n}.png`, meta: { at_name: `@hero_${n}` } }));
const style = (role: string) => asset({ kind: "upload", status: "uploaded", storage_path: `${role}.png`, meta: { style_role: role } });
const planned = (seconds = 10) => asset({ kind: "upload", status: "approved", ref_key: "GEN-01:P", storage_path: "plan.mp4", meta: { plan: plan(seconds), seconds } });
const generate = async (model: VideoModel, over: Row = {}) => {
  const r = await directorAction(project, user, { action: "generate_video", genId: "GEN-01", resolution: "480p", ratio: "16:9", durationSec: 10, videoModel: model, ...over } as Parameters<typeof directorAction>[2]);
  for (const f of h.background.splice(0)) await f();
  return { ...r, sent: h.sent.at(-1)! };
};

beforeEach(() => {
  Object.assign(h, { tables: {}, sent: [], background: [] });
  h.tables.film_versions = [{ id: "v1", project_id: "p1", stage: "director", kind: "dir_generation", ref_key: "GEN-01", version: 1, status: "approved", body: "", created_at: "2026", data: { prompt: "<<<image_1>>> leaps at <<<image_2>>>.", references: [{ name: "@hero_1", role: "hero" }, { name: "@hero_2", role: "rival" }], video_model: "happy-wan", duration_sec: 10, ratio: "16:9", generate_audio: true, dialogue_ar: [] } }];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a generation's video in the film maker", () => {
  it("goes with its plan, the style pictures first and the person's own voice", async () => {
    h.tables.film_assets = [...sheets(), style("emotion"), style("frame"), planned(), asset({ kind: "audio", status: "approved", ref_key: "track:GEN-01", storage_path: "shout.mp3", meta: { seconds: 4 } })];
    const { sent, warning } = await generate("happy-wan", { useVoices: true, voiceSource: "upload" });
    expect(sent.imageUrls).toEqual(["frame.png", "emotion.png", "sheet-1.png", "sheet-2.png"]);
    expect([sent.videoUrls, sent.audioUrls, sent.videoKind]).toEqual([["plan.mp4"], ["shout.mp3"], "plan"]);
    expect(sent.prompt).toContain("<<<image_3>>> leaps at <<<image_4>>>.");
    expect(sent.prompt).toMatch(/<<<image_2>>> = the emotion master/);
    expect(sent.prompt).toContain("CAMERA, SPEED AND PLACE TRACK");
    expect(sent.prompt).toMatch(/left to right in the frame: 0-10 s <<<image_3>>>, <<<image_4>>>/);
    expect(sent.prompt).toContain("CUT LIST");
    expect(warning).toBeUndefined();
  });

  it("PixVerse goes without the emotion master, says so, and stays inside its 2,048 bytes", async () => {
    h.tables.film_assets = [...sheets(), style("emotion"), style("frame"), planned()];
    const { sent, warning } = await generate("pixverse-v7");
    expect(sent.imageUrls).toEqual(["frame.png", "sheet-1.png", "sheet-2.png"]);
    expect(Buffer.byteLength(sent.prompt, "utf8")).toBeLessThanOrEqual(2048);
    expect(sent.prompt).toMatch(/CAMERA, SPEED,? (AND )?PLACE TRACK/);
    expect(warning).toContain("1 من 2");
  });

  it("a plan longer than the generator takes stops before anything is made", async () => {
    h.tables.film_assets = [...sheets(), planned(30)];
    await expect(generate("wan-3.0")).rejects.toThrow(/شيل التخطيط/);
    expect(h.sent).toHaveLength(0);
    expect(h.tables.film_assets.some((a) => a.kind === "video")).toBe(false);
  });

  it("a project with none of them is sent as before", async () => {
    h.tables.film_assets = sheets();
    const { sent } = await generate("happy-wan");
    expect(sent.imageUrls).toEqual(["sheet-1.png", "sheet-2.png"]);
    expect(sent.prompt.startsWith("<<<image_1>>> leaps at <<<image_2>>>.")).toBe(true);
    expect(sent.videoUrls).toEqual([]);
  });
});

describe("an anime scene's finished voices («الأصوات قبل التوليد»)", () => {
  const send = (voiceTracks: string[]) => submitVideo(project, "job-1", "a-1", { prompt: "with the voice of <<<audio_1>>>", refs: [], model: "happy-wan", durationSec: 10, resolution: "480p", ratio: "16:9", generateAudio: true, voiceTracks });
  it("go in the order the prompt numbers them", async () => {
    await send(["b.mp3", "a.wav"]);
    expect(h.sent.at(-1)!.audioUrls).toEqual(["b.mp3", "a.wav"]);
  });
  it("one that cannot be read stops the generation: nothing is sent or paid", async () => {
    h.tables.film_assets = [{ id: "a-1", status: "generating" }];
    await send(["b.mp3", "gone.mp3"]);
    expect(h.sent).toHaveLength(0);
    expect(h.tables.film_assets[0]).toMatchObject({ status: "failed" });
  });
});
