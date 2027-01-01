import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ submit: vi.fn(async () => "hw7"), task: vi.fn(async () => ({ status: "succeeded", videoUrl: "https://v/h.mp4", error: null })) }));
vi.mock("@/lib/jawad/server/providers/fal", () => ({ falSubmit: mocks.submit, falTask: mocks.task }));
import { createVideoTask, getVideoTask, wanFilmRequest } from "@/lib/film/seedance";
import { clampVideoSeconds, isFalWan, VIDEO_MODELS, videoEstimateUsd } from "@config/film";
import { findStyle, FILM_STYLES, NAHJ_ALI_MASTER_PATH, STORYBOOK_MASTER_PATH, styleImage } from "@config/film-styles";
import { generatorOfFilmModel, filmModelOfGenerator } from "@/lib/film/studio-models";
import { VOICE_TRACK_LIMIT } from "@/lib/film/voice-track";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("«هابي وان» HappyWan in the film maker", () => {
  it("is a video model: up to 45 s and 50 pictures, at Wan 3.0's price", () => {
    expect(VIDEO_MODELS["happy-wan"]).toMatchObject({ maxSeconds: 45, maxImages: 50 });
    expect(clampVideoSeconds(60, "happy-wan")).toBe(45);
    expect(clampVideoSeconds(60, "wan-3.0")).toBe(30);
    for (const q of ["480p", "720p", "1080p"] as const) expect(videoEstimateUsd("happy-wan", q, 10)).toBeCloseTo(videoEstimateUsd("wan-3.0", q, 10), 6);
    expect(videoEstimateUsd("happy-wan", "720p", 30)).toBeCloseTo(3, 1);
    expect(isFalWan("happy-wan") && isFalWan("wan-3.0") && !isFalWan("seedance-2.5")).toBe(true);
    expect(VOICE_TRACK_LIMIT["happy-wan"].maxSec).toBe(45);
    expect(generatorOfFilmModel("happy-wan")).toBe("happy-wan");
    expect(filmModelOfGenerator("happy-wan")).toBe("happy-wan");
  });
  it("goes to fal's alibaba/happy-wan with its references, and is followed there", async () => {
    const imgs = Array.from({ length: 55 }, (_, i) => `i${i}`);
    const id = await createVideoTask({ model: "happy-wan", prompt: "<<<image_1>>> talks, <<<audio_1>>>", imageUrls: imgs, audioUrls: ["a1"], durationSec: 45, resolution: "720p", ratio: "9:16", generateAudio: true });
    expect(id).toBe("hw:hw7");
    expect(mocks.submit).toHaveBeenCalledWith("alibaba/happy-wan/reference-to-video", expect.objectContaining({ prompt: "Image 1 talks, Audio 1", reference_image_urls: imgs.slice(0, 50), reference_audio_urls: ["a1"], duration: 45, resolution: "720p", aspect_ratio: "9:16", audio: true }));
    expect(await getVideoTask(id)).toMatchObject({ status: "succeeded", videoUrl: "https://v/h.mp4" });
    expect(mocks.task).toHaveBeenCalledWith("alibaba/happy-wan", "hw7");
    expect(wanFilmRequest({ model: "happy-wan", prompt: "a boy", imageUrls: [], durationSec: 8, resolution: "480p", ratio: "16:9", generateAudio: false }).model).toBe("alibaba/happy-wan/text-to-video");
  });
  it("is a choice on the videos page, and the director may pick it", () => {
    const page = read("src/app/film/[id]/videos/VideosWorkspace.tsx");
    expect(page).toContain('["happy-wan", `🆕 هابي وان');
    expect(read("config/film-prompts/director.ts")).toContain('"seedance-real-face", "wan-3.0", "happy-wan", "pixverse-v7", "kling-4", "kling-4.5", "magi-2.5"]');
    expect(read("src/lib/film/director.ts")).toContain("isFalWan(model) && projectKind(project) === \"ad\"");
  });
});

describe("«ستايل نهج علي» and styles with a ready master", () => {
  it("is in the library with its picture and its ready master", () => {
    const s = findStyle("nahj-ali")!;
    expect(s.name).toBe("ستايل نهج علي");
    expect(s.text).toBe(findStyle("stylistic-drift")!.text);
    expect(s.master).toBe(NAHJ_ALI_MASTER_PATH);
    expect(() => readFileSync(new URL(`../../public${NAHJ_ALI_MASTER_PATH}`, import.meta.url))).not.toThrow();
    expect(styleImage("nahj-ali")).toBe("/film/styles/nahj-ali.jpg");
    expect(FILM_STYLES.filter((x) => x.master).map((x) => x.id)).toEqual(["nahj-ali", "storybook-cinema"]);
  });
  it("«كتاب القصص السينمائي» is in the library with its picture and its ready master", () => {
    const s = findStyle("storybook-cinema")!;
    expect(s.name).toBe("كتاب القصص السينمائي");
    expect(s.master).toBe(STORYBOOK_MASTER_PATH);
    expect(() => readFileSync(new URL(`../../public${STORYBOOK_MASTER_PATH}`, import.meta.url))).not.toThrow();
    expect(styleImage("storybook-cinema")).toBe("/film/styles/storybook-cinema.jpg");
  });
  it("choosing it takes the master as it is (no drawing) and asks for every other sheet at once", () => {
    const src = read("src/lib/film/sheets.ts");
    const choose = src.slice(src.indexOf('case "choose_style"'), src.indexOf('case "set_test_ref"'));
    expect(choose).toContain("style.master ? await addReadyMaster(project, style, versions) : null");
    expect(choose).toContain("readyMasterMessage(style, ready, pendingSheets(versions))");
    const add = src.slice(src.indexOf("async function addReadyMaster"), src.indexOf("export function readyMasterMessage"));
    expect(add).toContain('ref_key: MASTER_ID');
    expect(add).toContain('status: "approved"');
    // a master already standing is reused, never doubled
    expect(add).toContain("if (had) return had.id;");
  });
});
