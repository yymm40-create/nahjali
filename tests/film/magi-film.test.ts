import { afterEach, describe, expect, it, vi } from "vitest";
import { onlyResolution, VIDEO_MODELS, videoCostUsd, VIDEO_OPEN_RESOLUTIONS } from "@config/film";
import { ANIME_MODELS, modesFor, planBlock, PROMPT_LIMIT, sentAs, sentUsd } from "@config/film-anime-studio";
import { filmModelOfGenerator, generatorOfFilmModel } from "@/lib/film/studio-models";
import { createVideoTask, getVideoTask, magiFilmAsk } from "@/lib/film/seedance";

const shot = { model: "magi-2.5" as const, prompt: "<<<image_1>>> says <<<audio_1>>>", imageUrls: ["i1", "i2"], durationSec: 12, ratio: "9:16", generateAudio: true, resolution: "480p" as const };
const scene = { model: "magi-2.5" as const, mode: "refs" as const, refs: [], elements: ["CHR-01"], start: "", end: "", seconds: 3 } as unknown as Parameters<typeof sentAs>[0];

describe("MAGI-2.5 in the film maker and «ستوديو الأنمي»", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("$0.08 a second at any pick, references free", () => {
    for (const r of VIDEO_OPEN_RESOLUTIONS) expect(videoCostUsd("magi-2.5", r, 10, 20)).toBeCloseTo(0.8, 6);
    expect(videoCostUsd("wan-3.0", "720p", 10, 10)).toBeCloseTo(2 * videoCostUsd("wan-3.0", "720p", 10), 6);
  });
  it("is one of the anime generators: 1080p only, 4–30 s, references, frames or text, with a plan", () => {
    expect(ANIME_MODELS).toContain("magi-2.5");
    expect(modesFor("magi-2.5")).toEqual(["refs", "frames", "text"]);
    expect(onlyResolution("magi-2.5")).toBe("1080p");
    expect(onlyResolution("happy-wan")).toBeUndefined();
    expect(sentAs(scene, "480p", () => true)).toEqual({ sheet: false, resolution: "1080p", durationSec: 4 });
    expect(sentUsd({ ...scene, seconds: 99 }, "480p", () => true)).toBeCloseTo(VIDEO_MODELS["magi-2.5"].maxSeconds * 0.08, 6);
    expect(planBlock({ model: "magi-2.5", mode: "refs" }, 30)).toBeNull();
    expect(planBlock({ model: "magi-2.5", mode: "refs" }, 31)).not.toBeNull();
    expect(PROMPT_LIMIT["magi-2.5"]).toBe(15_000);
  });
  it("is the studio's generator both ways", () => {
    expect(generatorOfFilmModel("magi-2.5")).toBe("magi-2-5");
    expect(filmModelOfGenerator("magi-2-5")).toBe("magi-2.5");
  });
  it("a shot's references, frames and text", () => {
    expect(magiFilmAsk({ ...shot, audioUrls: ["a1"], videoUrls: ["v1"], videoKind: "plan" })).toEqual({ kind: "reference", prompt: "@image_1 says @audio_1", audio: true, duration: 12, ratio: "9:16", images: ["i1", "i2"], videos: ["v1"], audios: ["a1"] });
    expect(magiFilmAsk({ ...shot, frames: true })).toMatchObject({ kind: "image", first: "i1", last: "i2" });
    expect(magiFilmAsk({ ...shot, imageUrls: [], durationSec: 2 })).toMatchObject({ kind: "text", duration: 4 });
  });
  it("its task is followed at the partner that took it, with that one's price", async () => {
    vi.stubEnv("HIGGSFIELD_API_KEY", "");
    vi.stubEnv("WAVESPEED_API_KEY", "t");
    const replies = [{ data: { id: "w1" } }, { data: { status: "completed", outputs: ["https://x/v.mp4"] } }];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("higgsfield") ? { detail: "Insufficient balance" } : replies.shift()), { status: String(url).includes("higgsfield") ? 403 : 200 })));
    const id = await createVideoTask(shot);
    expect(id).toBe("magi:p2:w1");
    expect(await getVideoTask(id)).toMatchObject({ status: "succeeded", videoUrl: "https://x/v.mp4", paidPerSecond: 0.1 });
  });
});
