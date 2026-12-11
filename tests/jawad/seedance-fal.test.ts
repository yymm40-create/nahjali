import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { directorOffered, generatorById, GENERATORS, SEEDANCE_FAL_ID, SEEDANCE_FAL_SECOND_USD } from "@config/jawad/generators";
import { seedanceFalRequest } from "@/lib/jawad/server/seedance-fal";
import type { RefMeta } from "@config/jawad/types";

const media = (id: string, kind: "image" | "video" | "audio", role: RefMeta["role"] = "reference", durationMs: number | null = null): RefMeta => ({
  id,
  kind,
  role,
  mime: kind === "image" ? "image/png" : kind === "video" ? "video/mp4" : "audio/mpeg",
  bytes: 1000,
  width: kind === "audio" ? null : 1024,
  height: kind === "audio" ? null : 1024,
  durationMs,
  fps: kind === "video" ? 24 : null,
  status: "ready",
});

describe("«Seedance 2.0 وجه واقعي» (Seedance 2.0 on fal.ai)", () => {
  const def = generatorById(SEEDANCE_FAL_ID)!;
  const run = (settings: Record<string, unknown>, refs: RefMeta[] = [], refStyle: "none" | "references" | "frames" = refs.length ? "references" : "none") =>
    evaluate(def, { settings: settings as never, prompt: "a man walks", instructions: "", refStyle, refs, strict: false }, priceTable(def, undefined));

  it("is a video generator on fal's queue, in the list once, with the Super Director", () => {
    expect(GENERATORS.filter((g) => g.id === SEEDANCE_FAL_ID)).toHaveLength(1);
    expect(def.provider.id).toBe("fal");
    expect(def.output).toBe("video");
    expect(def.api.tracking).toBe("async");
    expect(directorOffered(def)).toBe(true);
  });

  it("is priced per second by resolution, 4–15 s, reference videos' seconds on top", () => {
    const r = run({ resolution: "1080p", duration: 10 });
    expect(r.price.ok && r.price.usdCeiling).toBeCloseTo(10 * SEEDANCE_FAL_SECOND_USD["1080p"]);
    expect(run({ duration: 99 }).settings.duration).toBe(15);
    expect(run({ duration: 1 }).settings.duration).toBe(4);
    const withVideo = run({ resolution: "720p", duration: 5 }, [media("a", "image"), media("v", "video", "reference", 6000)]);
    expect(withVideo.mode.id).toBe("omni_reference");
    expect(withVideo.price.ok && withVideo.price.usdCeiling).toBeCloseTo(11 * SEEDANCE_FAL_SECOND_USD["720p"]);
  });

  it("frames pick the mode", () => {
    expect(run({}, [media("a", "image", "first_frame")], "frames").mode.id).toBe("first_frame");
    expect(run({}, [media("a", "image", "first_frame"), media("b", "image", "last_frame")], "frames").mode.id).toBe("first_last_frame");
  });

  it("sends each mode to its fal endpoint with fal's field names", () => {
    const base = { modelId: def.model.id, settings: { resolution: "720p", duration: 8, ratio: "9:16", audio: true }, prompt: "a man walks" };
    const t = seedanceFalRequest({ ...base, refs: [], urls: [] });
    expect(t).toEqual({ model: "bytedance/seedance-2.0/text-to-video", input: { prompt: "a man walks", resolution: "720p", duration: "8", generate_audio: true, aspect_ratio: "9:16" } });

    const f = seedanceFalRequest({ ...base, refs: [{ kind: "image", role: "first_frame" }, { kind: "image", role: "last_frame" }], urls: ["u1", "u2"] });
    expect(f.model).toBe("bytedance/seedance-2.0/image-to-video");
    expect(f.input).toMatchObject({ image_url: "u1", end_image_url: "u2", duration: "8" });

    const r = seedanceFalRequest({ ...base, settings: { ...base.settings, audio: false }, refs: [{ kind: "image", role: "reference" }, { kind: "video", role: "reference" }, { kind: "audio", role: "reference" }], urls: ["i", "v", "a"] });
    expect(r.model).toBe("bytedance/seedance-2.0/reference-to-video");
    expect(r.input).toMatchObject({ image_urls: ["i"], video_urls: ["v"], audio_urls: ["a"], generate_audio: false, aspect_ratio: "9:16" });
  });

  it("refuses a request without words or with only a sound", () => {
    const base = { modelId: def.model.id, settings: {}, urls: ["a"] };
    expect(() => seedanceFalRequest({ ...base, prompt: "  ", refs: [] })).toThrow();
    expect(() => seedanceFalRequest({ ...base, prompt: "x", refs: [{ kind: "audio", role: "reference" }] })).toThrow();
  });
});
