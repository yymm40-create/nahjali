import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ submit: vi.fn(async () => "pv9"), task: vi.fn(async () => ({ status: "succeeded", videoUrl: "https://v/p.mp4", error: null })) }));
vi.mock("@/lib/jawad/server/providers/fal", () => ({ falSubmit: mocks.submit, falTask: mocks.task }));
import { createVideoTask, getVideoTask, pixverseFilmRequest } from "@/lib/film/seedance";
import { clampVideoSeconds, isFalWan, VIDEO_MODELS, videoEstimateUsd } from "@config/film";
import { generatorOfFilmModel } from "@/lib/film/studio-models";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("«بيكس فيرس ٧» PixVerse V7 in the film maker", () => {
  it("makes a whole minute, at fal's price per second", () => {
    expect(VIDEO_MODELS["pixverse-v7"].maxSeconds).toBe(60);
    expect(clampVideoSeconds(90, "pixverse-v7")).toBe(60);
    expect(videoEstimateUsd("pixverse-v7", "720p", 60)).toBeCloseTo(0.07104 * 60, 1);
    expect(videoEstimateUsd("pixverse-v7", "480p", 60)).toBeCloseTo(0.03552 * 60, 1);
    expect(isFalWan("pixverse-v7")).toBe(true);
    expect(generatorOfFilmModel("pixverse-v7")).toBe("pixverse-v7");
  });
  it("names the references @image1… and goes to pixverse/v7 on fal, followed there", async () => {
    const r = pixverseFilmRequest({ model: "pixverse-v7", prompt: "<<<image_1>>> walks to <<<image_2>>>", imageUrls: ["a", "b"], durationSec: 60, resolution: "720p", ratio: "9:16", generateAudio: true });
    expect(r.model).toBe("pixverse/v7/reference-to-video");
    expect(r.input).toMatchObject({ prompt: "@image1 walks to @image2", duration: 60, aspect_ratio: "9:16", resolution: "720p" });
    expect(r.input.image_references).toEqual([{ ref_name: "image1", image_url: "a" }, { ref_name: "image2", image_url: "b" }]);
    expect(pixverseFilmRequest({ model: "pixverse-v7", prompt: "a man", imageUrls: [], durationSec: 8, resolution: "480p", ratio: "9:16", generateAudio: false }).model).toBe("pixverse/v7/text-to-video");
    const id = await createVideoTask({ model: "pixverse-v7", prompt: "a man", imageUrls: [], durationSec: 8, resolution: "480p", ratio: "9:16", generateAudio: false });
    expect(id).toBe("pv7:pv9");
    expect(await getVideoTask(id)).toMatchObject({ status: "succeeded", videoUrl: "https://v/p.mp4" });
    expect(mocks.task).toHaveBeenCalledWith("pixverse/v7", "pv9");
  });
  it("is a choice on the videos page, and the director knows its prompt limit", () => {
    expect(read("src/app/film/[id]/videos/VideosWorkspace.tsx")).toContain('["pixverse-v7", `🆕 بيكس فيرس ٧');
    const d = read("config/film-prompts/director.ts");
    expect(d).toContain('"happy-wan", "pixverse-v7", "kling-4", "kling-4.5", "magi-2.5"]');
    expect(d).toContain("2,048 UTF-8 bytes");
  });
});
