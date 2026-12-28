import { describe, expect, it } from "vitest";
import {
  afterLoop,
  ANIME_EXTRACT_RULES,
  ANIME_MODELS,
  ANIME_PROMPT_RULES,
  elementKey,
  elementPrompt,
  emptyAnimeState,
  fitPrompt,
  FPS_OPTIONS,
  GENRES,
  modesFor,
  nextElementId,
  PACES,
  PALETTES,
  parseKey,
  PLAN_MAX_SECONDS,
  planBlock,
  PROMPT_LIMIT,
  promptTarget,
  readAnimeState,
  readyScenes,
  refsFor,
  type AnimeScene,
  episodeTitle,
  episodeGroups,
  DEFAULT_BUILDER,
  normalizeScene,
  groupScene,
  groupKey,
} from "@config/film-anime-studio";
import { firstCut } from "@/lib/editor/first-cut";
import { emptyTimeline } from "@/lib/editor/model";

const scene = (id: string, after: string[] = []): AnimeScene => ({
  id, episode: "EP1", title: id, summary: "", dialogue: "", elements: [], state_in: "", state_out: "", after, seconds: 10, model: "kling-4.5", mode: "text", refs: [], builder: { style: "ghibli", palette: "auto", genre: "auto", pace: "auto", fps: 0 }, sound: false,
});

describe("«ستوديو الأنمي» on Higgsfield's path", () => {
  it("keeps its state in the intake, and an older anime project is not on it", () => {
    const st = readAnimeState({ anime: emptyAnimeState("فكرة") });
    expect(st?.v).toBe(2);
    expect(st?.brief.idea).toBe("فكرة");
    expect(readAnimeState({ anime: { on: true } })).toBeNull();
    expect(readAnimeState(null)).toBeNull();
  });

  it("has Higgsfield's builder lists with «تلقائي»", () => {
    expect(PALETTES.length).toBe(21);
    expect(GENRES.map((g) => g.id)).toEqual(["auto", "fight", "romance", "family", "thriller"]);
    expect(PACES.map((g) => g.id)).toEqual(["auto", "one-take", "slow", "steady", "fast", "rapid", "opening"]);
    expect([...FPS_OPTIONS]).toEqual([0, 8, 12, 16, 24]);
  });

  it("sends a scene's code plan only where the generator takes a reference video of its length", () => {
    expect(planBlock({ model: "pixverse-v7", mode: "refs" }, 30)).toBeNull();
    expect(planBlock({ model: "pixverse-v7", mode: "refs" }, 45)).toContain("30");
    expect(planBlock({ model: "happy-wan", mode: "refs" }, 45)).toBeNull();
    expect(planBlock({ model: "kling-4.5", mode: "refs" }, 10)).toContain("ما يقبل فيديو مرجعي");
    expect(planBlock({ model: "seedance-2.5", mode: "frames" }, 10)).toContain("صور مرجعية");
    expect(Object.keys(PLAN_MAX_SECONDS).every((m) => (ANIME_MODELS as string[]).includes(m))).toBe(true);
  });

  it("offers every generator, each with its own prompt limit", () => {
    expect(ANIME_MODELS).toEqual(expect.arrayContaining(["kling-4.5", "kling-4", "seedance-2.5", "seedance-2.0", "wan-3.0", "happy-wan", "pixverse-v7"]));
    expect(ANIME_MODELS).not.toContain("seedance-real-face");
    expect(PROMPT_LIMIT["kling-4.5"]).toBe(52000);
    expect(PROMPT_LIMIT["kling-4"]).toBe(26000);
    expect(PROMPT_LIMIT["happy-wan"]).toBe(25000);
    expect(PROMPT_LIMIT["wan-3.0"]).toBe(20000);
    expect(PROMPT_LIMIT["pixverse-v7"]).toBe(2048);
    for (const m of ANIME_MODELS) expect(promptTarget(m, 45)).toBeLessThanOrEqual(PROMPT_LIMIT[m]);
    expect(promptTarget("pixverse-v7", 30)).toBeLessThan(2048);
  });

  it("holds a long prompt under the limit at a full sentence", () => {
    const long = Array.from({ length: 400 }, (_, i) => `Shot ${i} is a long sentence about the hero.`).join(" ");
    const cut = fitPrompt(long, "pixverse-v7");
    expect(Buffer.byteLength(cut, "utf8")).toBeLessThanOrEqual(2048);
    expect(cut.endsWith(".")).toBe(true);
    expect(fitPrompt("short.", "kling-4.5")).toBe("short.");
  });

  it("gives Kling 4.5 references as a panel sheet, and the others their own ways in", () => {
    expect(modesFor("kling-4.5")).toEqual(["refs", "frames", "text"]);
    expect(refsFor("kling-4.5")).toBe(10);
    expect(modesFor("wan-3.0")).toEqual(["refs", "text"]);
    expect(refsFor("kling-4")).toBe(10);
  });

  it("names element versions and the next id", () => {
    expect(elementKey("CHR-01", 1)).toBe("CHR-01");
    expect(elementKey("CHR-01", 3)).toBe("CHR-01-V3");
    expect(parseKey("LOC-02-V2")).toEqual({ id: "LOC-02", v: 2 });
    expect(parseKey("EP1-SC01")).toBeNull();
    expect(nextElementId([{ id: "CHR-01", kind: "character", name: "", look: "", about: "", versions: [] }], "character")).toBe("CHR-02");
  });

  it("draws each kind in its layout, a version from the one before", () => {
    const c = elementPrompt({ kind: "character", look: "a boy", controls: { hair: "spiky black" }, styleText: "2D anime" });
    expect(c).toContain("EYE STRIP");
    expect(c).toContain("back view");
    expect(c).toContain("Hair: spiky black.");
    expect(elementPrompt({ kind: "location", look: "a pitch", styleText: "x" })).toContain("EMPTY of people");
    expect(elementPrompt({ kind: "prop", look: "a ball", styleText: "x" })).toContain("plain light grey background");
    expect(elementPrompt({ kind: "location", look: "a pitch", styleText: "x", change: "destroyed" })).toContain("changed only like this: destroyed");
  });

  it("starts the free scenes and holds a scene until the one it follows is done", () => {
    const scenes = [scene("A"), scene("B", ["A"]), scene("C")];
    expect(readyScenes(scenes, new Set()).map((s) => s.id)).toEqual(["A", "C"]);
    expect(readyScenes(scenes, new Set(["A"])).map((s) => s.id)).toEqual(["B", "C"]);
    expect(afterLoop([scene("A", ["B"]), scene("B", ["A"])])).not.toBeNull();
    expect(afterLoop(scenes)).toBeNull();
  });

  it("tells the director: English only, Higgsfield's blocks, the generator's limit", () => {
    expect(ANIME_PROMPT_RULES).toContain("ENGLISH ONLY (never Chinese");
    expect(ANIME_PROMPT_RULES).toContain("START FRAME = REFERENCE SHEET");
    expect(ANIME_PROMPT_RULES).toContain("NEVER over the generator's LIMIT");
    expect(ANIME_PROMPT_RULES).toContain("Modern Standard Arabic");
    expect(ANIME_EXTRACT_RULES).toContain("PRP-01");
  });

  it("trims the panel sheet's opening when an episode is assembled", () => {
    const tl = emptyTimeline("16:9");
    const infos = new Map([["a1", { id: "a1", kind: "video" as const, durationMs: 11000, width: 1920, height: 1080, hasAudio: false }]]);
    const cmds = firstCut(tl, [{ assetId: "a1", plannedMs: 10000, skipMs: 250 }], infos as never);
    expect(cmds.some((c) => c.type === "trim_clip" && c.edge === "start")).toBe(true);
    expect(cmds.some((c) => c.type === "close_gaps")).toBe(true);
  });
});

describe("the assembled episode's title", () => {
  it("names the episode once", () => {
    expect(episodeTitle("تجربة الأنمي — الضربة الأخيرة", "الضربة الأخيرة")).toBe("تجربة الأنمي — الضربة الأخيرة");
    expect(episodeTitle("الضربة", "الضربة الأخيرة")).toBe("الضربة الأخيرة");
    expect(episodeTitle("نهج علي", "الحلقة ١")).toBe("نهج علي · الحلقة ١");
    expect(episodeTitle("نهج علي", "")).toBe("نهج علي");
  });
});

describe("one generation for the episode", () => {
  const sc = (id: string, seconds: number, over: Partial<AnimeScene> = {}) => normalizeScene({ id, episode: "EP1", title: id, model: "kling-4.5", mode: "refs", elements: ["CHR-01"], seconds, ...over }, DEFAULT_BUILDER)!;
  it("puts the scenes that fit in one generation", () => {
    const g = episodeGroups([sc("EP1-SC01", 5), sc("EP1-SC02", 15)]);
    expect(g.map((r) => r.map((x) => x.id))).toEqual([["EP1-SC01", "EP1-SC02"]]);
    const one = groupScene(groupKey("EP1", 1), g[0]);
    expect(one.id).toBe("EP1-G1");
    expect(one.seconds).toBe(20);
    expect(one.mode).toBe("refs");
  });
  it("splits when the length passes the generator's longest take, and at a frames scene or another generator", () => {
    const g = episodeGroups([sc("A", 20), sc("B", 20), sc("C", 10), sc("D", 5, { mode: "frames" }), sc("E", 5, { model: "wan-3.0" })]);
    expect(g.map((r) => r.map((x) => x.id))).toEqual([["A", "B"], ["C"], ["D"], ["E"]]);
  });
  it("a group's references are its scenes' elements together", () => {
    const g = groupScene("EP1-G1", [sc("A", 5, { elements: ["CHR-01", "LOC-01"] }), sc("B", 5, { elements: ["CHR-02", "LOC-01"] })]);
    expect(g.refs).toEqual(["CHR-01", "LOC-01", "CHR-02"]);
  });
});
