import { describe, expect, it } from "vitest";
import { generatorById, HAPPY_WAN_EDIT_ID, HAPPY_WAN_ID, HAPPY_WAN_SECOND_USD, centiFor } from "@config/jawad/generators";
import { happyWanEditRequest, happyWanRequest } from "@/lib/jawad/server/happy-wan";
import type { RefMeta } from "@config/jawad/types";

const ref = (kind: RefMeta["kind"], role: RefMeta["role"] = "reference", durationMs: number | null = null): RefMeta => ({ id: `${kind}-${Math.random()}`, kind, role, mime: "x", bytes: 1, durationMs, status: "ready" });
const table = Object.fromEntries(["480p", "720p", "1080p"].map((r) => [`sec:${r}`, centiFor(HAPPY_WAN_SECOND_USD[r])]));

describe("Happy Wan (Alibaba, on fal.ai)", () => {
  const def = generatorById(HAPPY_WAN_ID)!;
  it("is a video generator, 2–45 s, with fal's published price per second", () => {
    expect(def.output).toBe("video");
    expect(def.options.find((o) => o.key === "duration")).toMatchObject({ min: 2, max: 45 });
    expect(HAPPY_WAN_SECOND_USD).toEqual({ "480p": 0.05, "720p": 0.1, "1080p": 0.2 });
  });

  it("prices the output seconds, plus reference videos in «مراجع»", () => {
    const d = { settings: { resolution: "720p", duration: 10, ratio: "16:9", audio: true }, refs: [], prompt: "x" };
    expect(def.costUsd(d as never, def.modes[0])).toBeCloseTo(1.0);
    const withVideo = { ...d, refs: [ref("video", "reference", 5000)] };
    expect(def.costUsd(withVideo as never, def.modes[3])).toBeCloseTo(1.5);
    const p = def.price(withVideo as never, def.modes[3], table);
    expect(p.ok).toBe(true);
  });

  it("sends text, frames and references to the right endpoints", () => {
    const s = { resolution: "1080p", duration: 60, ratio: "9:16", audio: false };
    expect(happyWanRequest({ modelId: def.model.id, settings: s, prompt: "a", refs: [], urls: [] })).toEqual({
      model: "alibaba/happy-wan/text-to-video",
      input: { prompt: "a", resolution: "1080p", duration: 45, audio: false, aspect_ratio: "9:16" },
    });
    const frames = happyWanRequest({ modelId: def.model.id, settings: s, prompt: "a", refs: [{ kind: "image", role: "first_frame" }, { kind: "image", role: "last_frame" }], urls: ["u1", "u2"] });
    expect(frames.model).toBe("alibaba/happy-wan/image-to-video");
    expect(frames.input).toMatchObject({ start_image_url: "u1", end_image_url: "u2" });
    const refs = happyWanRequest({ modelId: def.model.id, settings: s, prompt: "a", refs: [{ kind: "image", role: "reference" }, { kind: "video", role: "reference" }, { kind: "audio", role: "reference" }], urls: ["i", "v", "a"] });
    expect(refs.model).toBe("alibaba/happy-wan/reference-to-video");
    expect(refs.input).toMatchObject({ reference_image_urls: ["i"], reference_video_urls: ["v"], reference_audio_urls: ["a"], aspect_ratio: "9:16" });
  });
});

describe("Happy Wan · تعديل فيديو", () => {
  const def = generatorById(HAPPY_WAN_EDIT_ID)!;
  const clip = ref("video", "reference", 8000);
  it("edit: the clip's seconds twice; extend: the new seconds plus the clip's", () => {
    const edit = { settings: { task: "edit", resolution: "1080p", duration: 5, audio: true }, refs: [clip], prompt: "x" };
    expect(def.costUsd(edit as never, def.modes[0])).toBeCloseTo(16 * 0.2);
    const extend = { ...edit, settings: { ...edit.settings, task: "extend" } };
    expect(def.costUsd(extend as never, def.modes[0])).toBeCloseTo(13 * 0.2);
    expect(def.price({ ...edit, refs: [] } as never, def.modes[0], table).ok).toBe(false);
  });

  it("extend refuses pictures and sounds; edit hides the length", () => {
    const extend = { settings: { task: "extend", resolution: "720p", duration: 5, audio: true }, refs: [clip, ref("image")], prompt: "x" };
    expect(def.rules(extend as never, def.modes[0]).issues.length).toBe(1);
    const edit = { ...extend, settings: { ...extend.settings, task: "edit" } };
    expect(def.rules(edit as never, def.modes[0]).options.find((o) => o.key === "duration")?.hidden).toBe(true);
  });

  it("sends the first video as video_url and the rest as references", () => {
    const refs = [{ kind: "video", role: "reference" }, { kind: "image", role: "reference" }, { kind: "video", role: "reference" }];
    const edit = happyWanEditRequest({ modelId: def.model.id, settings: { task: "edit", resolution: "720p", audio: true }, prompt: "claymation", refs, urls: ["v1", "i1", "v2"] });
    expect(edit).toEqual({ model: "alibaba/happy-wan/edit-video", input: { prompt: "claymation", video_url: "v1", resolution: "720p", audio: true, reference_video_urls: ["v2"], reference_image_urls: ["i1"] } });
    const extend = happyWanEditRequest({ modelId: def.model.id, settings: { task: "extend", resolution: "480p", duration: 7, audio: true }, prompt: "go on", refs: [refs[0]], urls: ["v1"] });
    expect(extend).toEqual({ model: "alibaba/happy-wan/extend-video", input: { prompt: "go on", video_url: "v1", resolution: "480p", audio: true, duration: 7 } });
  });
});
