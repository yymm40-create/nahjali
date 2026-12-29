import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyAnimeState, normalizeScene, onModel, type AnimeScene } from "@config/film-anime-studio";
import { applyAll, type Command } from "@/lib/editor/commands";
import { emptyTimeline, type AssetInfo, type Timeline } from "@/lib/editor/model";

// «🎞️ ركّب الحلقة»: the episode in Haidara Cut, scene by scene in the episode's order, each from the take that stands for
// it. The real studio and the editor's real commands run on tables in memory; nothing is generated.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, timeline: null as unknown, imported: [] as Row[] }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) } }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/editor/server", () => {
  const info = (v: Row) => ({ id: v.id, kind: "video", durationMs: v.durationMs, width: null, height: null, hasAudio: true }) as unknown as AssetInfo;
  return {
    createEditorProject: async () => "e1",
    requireEditorProject: async () => ({ id: "e1", timeline: h.timeline }),
    importAssets: async (_p: unknown, b: { items: Row[] }) => void h.imported.push(...b.items.map((x, i) => ({ id: `v${h.imported.length + i}`, sourceId: x.id, durationMs: x.durationMs, name: x.name }))),
    assetViews: async () => h.imported,
    assetInfo: info,
    runCommands: async (_p: unknown, cmds: Command[]) => void (h.timeline = applyAll(h.timeline as Timeline, cmds, new Map(h.imported.map((v) => [v.id as string, info(v)]))).timeline),
  };
});

const studio = await import("@/lib/film/anime-studio");
const user = { id: "u1", email: "u1@x.com" };
const scene = (n: number, seconds = 5) => normalizeScene({ id: `EP1-SC0${n}`, episode: "EP1", title: `مشهد ${n}`, model: "happy-wan", mode: "text", seconds }, emptyAnimeState().builder)!;
const id = (n: number) => `EP1-SC0${n}`;
/** a take of one scene, or one generation of several (`secs`: each scene's length as it was made); `at`: its minute */
const take = (name: string, at: number, of: number | number[], secs: number | number[], meta: Row = {}, status = "generated"): Row => ({
  id: name, project_id: "p1", kind: "video", status, storage_path: `${name}.mp4`, created_at: new Date(1e12 + at * 60_000).toISOString(),
  ref_key: Array.isArray(of) ? "EP1-G1" : id(of),
  meta: Array.isArray(of)
    ? { model: "happy-wan", durationSec: (secs as number[]).reduce((a, b) => a + b, 0) + (meta.sheetMs ? 1 : 0), scenes: of.map(id), sceneSec: secs, ...meta }
    : { model: "happy-wan", durationSec: (secs as number) + (meta.sheetMs ? 1 : 0), ...meta },
});
const assemble = async (scenes: AnimeScene[], takes: Row[]) => {
  h.tables.film_projects = [{ id: "p1", user_id: "u1", title: "العاصفة", intake: { anime: { ...emptyAnimeState(), extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], scenes } } }];
  h.tables.film_assets = takes;
  const project = structuredClone(h.tables.film_projects[0]) as unknown as Parameters<typeof studio.animeAction>[0];
  await studio.animeAction(project, user, { action: "assemble", episode: "EP1" });
  const name = new Map(h.imported.map((v) => [v.id, v.sourceId]));
  const clips = (h.timeline as Timeline).tracks.find((t) => t.kind === "video")!.clips;
  return clips.map((c) => `${name.get(c.assetId!)} ${c.in / 1000}-${c.out / 1000}`);
};

const again = () => Object.assign(h, { tables: {}, timeline: emptyTimeline("16:9"), imported: [] });
beforeEach(again);

describe("«🎞️ ركّب الحلقة»", () => {
  it("one generation of three scenes is cut into its scenes", async () => {
    expect(await assemble([scene(1), scene(2), scene(3)], [take("old", 1, [1, 2, 3], [5, 5, 5])])).toEqual(["old 0-5", "old 5-10", "old 10-15"]);
  });

  it("a scene made again takes its own place, and the rest of the old generation stays around it", async () => {
    const old = take("old", 1, [1, 2, 3], [5, 5, 5]);
    expect(await assemble([scene(1), scene(2), scene(3)], [old, take("new2", 2, 2, 5)])).toEqual(["old 0-5", "new2 0-5", "old 10-15"]);
    // the old take comes into the project once, though it plays in two places
    expect(h.imported.map((v) => v.name)).toEqual(["الحلقة ١ · EP1-SC01+EP1-SC02+EP1-SC03", "الحلقة ١ · EP1-SC02 مشهد 2"]);
  });

  it("the first or the last scene made again, or every one of them", async () => {
    const all = [scene(1), scene(2), scene(3)], old = take("old", 1, [1, 2, 3], [5, 5, 5]);
    expect(await assemble(all, [old, take("new1", 2, 1, 5)])).toEqual(["new1 0-5", "old 5-10", "old 10-15"]);
    again();
    expect(await assemble(all, [old, take("new3", 2, 3, 5)])).toEqual(["old 0-5", "old 5-10", "new3 0-5"]);
    again();
    expect(await assemble(all, [old, take("new1", 2, 1, 5), take("new2", 3, 2, 5), take("new3", 4, 3, 5)])).toEqual(["new1 0-5", "new2 0-5", "new3 0-5"]);
  });

  it("a scene made alone first, then the others in one generation: the episode's order stands", async () => {
    expect(await assemble([scene(1), scene(2), scene(3)], [take("own2", 1, 2, 5), take("rest", 2, [1, 3], [5, 5])])).toEqual(["rest 0-5", "own2 0-5", "rest 5-10"]);
  });

  it("a part keeps the length it was made with, whatever its scene says since", async () => {
    // the second scene was made longer when it was made again: the third still begins at 10 s of the old take
    expect(await assemble([scene(1), scene(2, 8), scene(3)], [take("old", 1, [1, 2, 3], [5, 5, 5]), take("new2", 2, 2, 8)])).toEqual(["old 0-5", "new2 0-8", "old 10-15"]);
  });

  it("Kling 4.5: the reference sheet's opening is left out of every part, and the 1080p of the old draft does not undo a scene made again since", async () => {
    const sheet = { model: "kling-4.5", sheetMs: 250 };
    const draft = take("draft", 1, [1, 2, 3], [5, 5, 5], sheet);
    const again2 = take("new2", 2, 2, 5, sheet);
    const final = take("final", 3, [1, 2, 3], [5, 5, 5], { ...sheet, finalOf: "draft" });
    expect(await assemble([scene(1), scene(2), scene(3)], [draft, again2])).toEqual(["draft 0.25-5.25", "new2 0.25-5.25", "draft 10.25-15.25"]);
    again();
    expect(await assemble([scene(1), scene(2), scene(3)], [draft, again2, final])).toEqual(["final 0.25-5.25", "new2 0.25-5.25", "final 10.25-15.25"]);
  });

  it("a scene taken out of the episode is not in it, and one still being made keeps its old part", async () => {
    const old = take("old", 1, [1, 2, 3], [5, 5, 5]);
    expect(await assemble([scene(1), scene(3)], [old])).toEqual(["old 0-5", "old 10-15"]);
    again();
    expect(await assemble([scene(1), scene(2), scene(3)], [old, { ...take("new2", 2, 2, 5, {}, "generating"), storage_path: null }])).toEqual(["old 0-5", "old 5-10", "old 10-15"]);
  });

  it("the chosen take of a scene is the one that plays", async () => {
    expect(await assemble([scene(1), scene(2)], [take("a", 1, 1, 5, {}, "approved"), take("b", 2, 1, 5), take("c", 3, 2, 5)])).toEqual(["a 0-5", "c 0-5"]);
  });

  it("says so when nothing is made yet", async () => {
    await expect(assemble([scene(1)], [])).rejects.toThrow("ما فيه مشاهد متولّدة");
  });
});

describe("«صوت مدمج» when the generator changes", () => {
  const at = (model: string, sound: boolean) => ({ model, mode: "refs", seconds: 10, sound }) as Parameters<typeof onModel>[0];
  it("a new scene is on Kling 4.5, which makes no sound: leaving it turns the sound on, and it is saved so", () => {
    const fresh = normalizeScene({ id: id(1), episode: "EP1" }, emptyAnimeState().builder)!;
    expect([fresh.model, fresh.sound]).toEqual(["kling-4.5", false]);
    for (const m of ["happy-wan", "pixverse-v7", "seedance-2.5", "wan-3.0"] as const) expect(normalizeScene({ ...fresh, ...onModel(fresh, m) }, fresh.builder)!.sound).toBe(true);
  });
  it("the person's choice stays between two that make sound, and Kling 4.5 has none", () => {
    expect(onModel(at("happy-wan", false), "pixverse-v7").sound).toBe(false);
    expect(onModel(at("happy-wan", true), "pixverse-v7").sound).toBe(true);
    expect(onModel(at("happy-wan", true), "kling-4.5").sound).toBe(false);
  });
  it("the way in and the length still fit the new generator", () => {
    expect(onModel({ model: "kling-4.5", mode: "frames", seconds: 45, sound: false }, "wan-3.0")).toEqual({ model: "wan-3.0", mode: "refs", seconds: 30, sound: true });
  });
});
