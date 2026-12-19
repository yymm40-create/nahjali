import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { generatorById } from "@config/jawad/generators";
import { K45_FINAL_ID, K45_ID, k45DraftOpen, k45FinalUsd, k45Usd } from "@config/jawad/kling45";
import { kling45FinalRequest, kling45Request } from "@/lib/jawad/server/kling45";
import { klingFilmRequest } from "@/lib/film/seedance";
import { VIDEO_LIMITS_EN, VIDEO_MODELS, videoEstimateUsd } from "@config/film";
import type { RefMeta } from "@config/jawad/types";

const ref = (role: RefMeta["role"]): RefMeta => ({ id: `i-${Math.random()}`, kind: "image", role, mime: "image/png", bytes: 1, width: 1280, height: 720, durationMs: null, fps: null, status: "ready" });

describe("Kling 4.5 (fal kling/v4.5-preview)", () => {
  const def = generatorById(K45_ID)!;
  const fin = generatorById(K45_FINAL_ID)!;

  it("3–45 s; 480p draft at $0.049/s, 1080p and finishing at $0.197/s", () => {
    expect(def.options.find((o) => o.key === "duration")).toMatchObject({ min: 3, max: 45 });
    expect(k45Usd({ duration: 10, resolution: "480p" })).toBeCloseTo(0.49);
    expect(k45Usd({ duration: 10, resolution: "1080p" })).toBeCloseTo(1.97);
    expect(k45FinalUsd({ duration: 10 })).toBeCloseTo(1.97);
    expect(fin.costUsd({ settings: { duration: 60 }, refs: [], prompt: "" } as never, fin.modes[0])).toBeCloseTo(45 * 0.197);
  });

  it("chooses text, a first frame, or first and last frame", () => {
    const run = (refs: RefMeta[], style: "none" | "frames") => evaluate(def, { settings: { ratio: "16:9", duration: 5, resolution: "480p" } as never, prompt: "a fox", instructions: "", refStyle: style, refs, strict: false }, priceTable(def, undefined));
    expect(run([], "none").mode.id).toBe("text_to_video");
    expect(run([ref("first_frame")], "frames").mode.id).toBe("first_frame");
    expect(run([ref("first_frame"), ref("last_frame")], "frames").mode.id).toBe("first_last_frame");
  });

  it("sends the right endpoints and fields", () => {
    expect(kling45Request({ modelId: "", settings: { duration: 99, resolution: "480p", ratio: "9:16" }, prompt: "a", refs: [], urls: [] })).toEqual({ model: "kling/v4.5-preview/text-to-video", input: { duration: 45, resolution: "480p", prompt: "a", aspect_ratio: "9:16" } });
    expect(kling45Request({ modelId: "", settings: { duration: 5 }, prompt: "", refs: [{ kind: "image", role: "first_frame" }, { kind: "image", role: "last_frame" }], urls: ["f", "l"] })).toEqual({ model: "kling/v4.5-preview/image-to-video", input: { duration: 5, resolution: "1080p", start_image_url: "f", end_image_url: "l" } });
    expect(() => kling45Request({ modelId: "", settings: {}, prompt: " ", refs: [], urls: [] })).toThrow();
    expect(kling45FinalRequest({ modelId: "", settings: { draftId: "d1" }, prompt: "", refs: [], urls: [] })).toEqual({ model: "kling/v4.5-preview/draft-to-video", input: { draft_id: "d1" } });
    expect(() => kling45FinalRequest({ modelId: "", settings: {}, prompt: "", refs: [], urls: [] })).toThrow();
  });

  it("a draft is open for 14 days, only a finished 480p Kling 4.5 job with its id", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    const job = { generator_id: K45_ID, status: "succeeded", finished_at: "2026-12-10T12:00:00Z", provider_units: { draftId: "d" } };
    expect(k45DraftOpen(job, now)).toBe(true);
    expect(k45DraftOpen({ ...job, finished_at: "2026-12-06T11:00:00Z" }, now)).toBe(false);
    expect(k45DraftOpen({ ...job, provider_units: {} }, now)).toBe(false);
    expect(k45DraftOpen({ ...job, generator_id: "kling-4" }, now)).toBe(false);
  });
});

describe("Kling in the film maker", () => {
  it("Kling 4.0 takes 10 pictures, Kling 4.5 none and is priced like fal", () => {
    expect(VIDEO_MODELS["kling-4"].maxImages).toBe(10);
    expect(VIDEO_MODELS["kling-4.5"]).toMatchObject({ maxSeconds: 45, maxImages: 0 });
    expect(videoEstimateUsd("kling-4.5", "1080p", 10)).toBeCloseTo(1.97, 1);
    expect(videoEstimateUsd("kling-4.5", "480p", 10)).toBeCloseTo(0.49, 1);
    expect(videoEstimateUsd("kling-4", "720p", 10)).toBeCloseTo(1.57, 1);
    expect(VIDEO_LIMITS_EN).toContain('Kling 4.5 ("kling-4.5"): up to 45 s in one generation, NO reference images');
  });

  it("4.0 names the pictures @Image1…; 4.5 drops the marks and finishes drafts", () => {
    const base = { prompt: "<<<image_1>>> runs to <<<image_2>>>", imageUrls: ["a", "b"], durationSec: 8, ratio: "9:16", generateAudio: true };
    expect(klingFilmRequest({ ...base, model: "kling-4", resolution: "480p" })).toEqual({ model: "kling/v4/reference-to-video", input: { prompt: "@Image1 runs to @Image2", duration: 8, resolution: "720p", aspect_ratio: "9:16", image_urls: ["a", "b"] } });
    expect(klingFilmRequest({ ...base, model: "kling-4.5", resolution: "480p" })).toEqual({ model: "kling/v4.5-preview/text-to-video", input: { duration: 8, resolution: "480p", prompt: "runs to", aspect_ratio: "9:16" } });
    expect(klingFilmRequest({ ...base, model: "kling-4.5", resolution: "1080p", draftId: "d" })).toEqual({ model: "kling/v4.5-preview/draft-to-video", input: { draft_id: "d" } });
  });
});
