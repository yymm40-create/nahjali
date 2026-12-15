import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { centiFor, generatorById } from "@config/jawad/generators";
import { PV7_ID, PV7_SECOND_USD, pv7BilledSec, pv7PromptBytes } from "@config/jawad/pixverse-v7";
import { pixverseV7Request } from "@/lib/jawad/server/pixverse-v7";
import type { RefMeta } from "@config/jawad/types";

const ref = (kind: RefMeta["kind"], role: RefMeta["role"] = "reference", durationMs: number | null = null): RefMeta => ({ id: `${kind}-${Math.random()}`, kind, role, mime: "x", bytes: 1, width: 1280, height: 720, durationMs, fps: 30, status: "ready" });
const table = Object.fromEntries(Object.keys(PV7_SECOND_USD).map((r) => [`sec:${r}`, centiFor(PV7_SECOND_USD[r])]));

describe("PixVerse V7 (on fal.ai)", () => {
  const def = generatorById(PV7_ID)!;

  it("is a fal video generator, 3–60 s, with fal's published price per second", () => {
    expect(def.output).toBe("video");
    expect(def.provider.id).toBe("fal");
    expect(def.api.tracking).toBe("async");
    expect(def.options.find((o) => o.key === "duration")).toMatchObject({ min: 3, max: 60 });
    expect(PV7_SECOND_USD).toEqual({ "480p": 0.03552, "720p": 0.07104, "1080p": 0.14208, "2k": 0.2664 });
  });

  it("prices the output seconds, plus reference videos in «مراجع» (the sum rounded up)", () => {
    const d = { settings: { resolution: "720p", duration: 10, ratio: "16:9", audio: true }, refs: [], prompt: "x" };
    expect(def.costUsd(d as never, def.modes[0])).toBeCloseTo(10 * 0.07104);
    const withVideo = { ...d, refs: [ref("video", "reference", 4500), ref("image")] };
    expect(pv7BilledSec(d.settings, withVideo.refs, true)).toBe(15);
    expect(def.costUsd(withVideo as never, def.modes[2])).toBeCloseTo(15 * 0.07104);
    const p = def.price(withVideo as never, def.modes[2], table);
    expect(p.ok && p.lines.map((l) => l.label)).toHaveLength(2);
    // outside the references mode a video's seconds are not billed
    expect(pv7BilledSec(d.settings, withVideo.refs, false)).toBe(10);
  });

  it("chooses the mode: text, a first frame, references", () => {
    const run = (refs: RefMeta[], style: "none" | "frames" | "references") => evaluate(def, { settings: { ratio: "16:9", resolution: "720p", duration: 5, audio: true } as never, prompt: "a cat", instructions: "", refStyle: style, refs, strict: false }, priceTable(def, undefined));
    expect(run([], "none").mode.id).toBe("text_to_video");
    expect(run([ref("image", "first_frame")], "frames").mode.id).toBe("first_frame");
    expect(run([ref("image")], "references").mode.id).toBe("omni_reference");
  });

  it("the prompt is limited in UTF-8 bytes: an Arabic letter counts two", () => {
    expect(pv7PromptBytes("ab")).toBe(2);
    expect(pv7PromptBytes("قط")).toBe(4);
    const long = "ق".repeat(1100);
    const e = evaluate(def, { settings: { ratio: "16:9", resolution: "720p", duration: 5, audio: true } as never, prompt: long, instructions: "", refStyle: "none", refs: [], strict: false }, priceTable(def, undefined));
    expect(e.issues.some((i) => i.field === "prompt")).toBe(true);
    expect(() => pixverseV7Request({ modelId: def.model.id, settings: {}, prompt: long, refs: [], urls: [] })).toThrow();
  });

  it("sends text, a first frame and named references to the right endpoints", () => {
    const s = { resolution: "2k", duration: 90, ratio: "9:16", audio: false };
    expect(pixverseV7Request({ modelId: def.model.id, settings: s, prompt: "a", refs: [], urls: [] })).toEqual({
      model: "pixverse/v7/text-to-video",
      input: { prompt: "a", resolution: "2k", duration: 60, generate_audio_switch: false, aspect_ratio: "9:16" },
    });
    const frame = pixverseV7Request({ modelId: def.model.id, settings: s, prompt: "", refs: [{ kind: "image", role: "first_frame" }], urls: ["u1"] });
    expect(frame).toEqual({ model: "pixverse/v7/image-to-video", input: { resolution: "2k", duration: 60, generate_audio_switch: false, image_url: "u1" } });
    const refs = pixverseV7Request({ modelId: def.model.id, settings: { ...s, ratio: "weird" }, prompt: "use @image1 and @video1", refs: [{ kind: "image", role: "reference" }, { kind: "image", role: "reference" }, { kind: "video", role: "reference" }, { kind: "audio", role: "reference" }], urls: ["i1", "i2", "v1", "a1"] });
    expect(refs.model).toBe("pixverse/v7/reference-to-video");
    expect(refs.input).toMatchObject({
      aspect_ratio: "16:9",
      image_references: [{ ref_name: "image1", image_url: "i1" }, { ref_name: "image2", image_url: "i2" }],
      video_references: [{ ref_name: "video1", video_url: "v1" }],
      audio_references: [{ ref_name: "audio1", audio_url: "a1" }],
    });
    expect(() => pixverseV7Request({ modelId: def.model.id, settings: s, prompt: "", refs: [], urls: [] })).toThrow();
  });

  it("names the n-th reference the way the prompt writes it", () => {
    expect(def.refLabel!("image", 2)).toBe("@image2");
    expect(def.refLabel!("video", 1)).toBe("@video1");
  });
});

describe("fal's own queue links", () => {
  it("follows the links fal answers with, not ones built from the model id (pixverse/v7 is not owner/app/path)", async () => {
    const calls: string[] = [];
    const real = globalThis.fetch;
    process.env.FAL_KEY = "test";
    globalThis.fetch = (async (url: string) => {
      calls.push(String(url));
      if (String(url).endsWith("/status")) return new Response(JSON.stringify({ status: "COMPLETED" }));
      return new Response(JSON.stringify({ video: { url: "https://cdn/v.mp4" } }));
    }) as never;
    try {
      const { falTask } = await import("@/lib/jawad/server/providers/fal");
      const t = await falTask("pixverse/v7/text-to-video", "abc", { status: "https://queue.fal.run/pixverse/requests/abc/status", response: "https://queue.fal.run/pixverse/requests/abc" });
      expect(t).toMatchObject({ status: "succeeded", videoUrl: "https://cdn/v.mp4" });
      expect(calls).toEqual(["https://queue.fal.run/pixverse/requests/abc/status", "https://queue.fal.run/pixverse/requests/abc"]);
      // a link that is not fal's own queue is ignored (the key never goes elsewhere)
      calls.length = 0;
      await falTask("pixverse/v7/text-to-video", "abc", { status: "https://evil.example/status", response: "https://evil.example/r" });
      expect(calls.every((c) => c.startsWith("https://queue.fal.run/"))).toBe(true);
    } finally {
      globalThis.fetch = real;
    }
  });
});
