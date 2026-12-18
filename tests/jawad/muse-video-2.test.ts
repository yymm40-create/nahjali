import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { centiFor, generatorById } from "@config/jawad/generators";
import { MV2_EDIT_ID, MV2_ID, MV2_SECOND_USD, mv2InputSec } from "@config/jawad/muse-video-2";
import { museVideo2EditRequest, museVideo2Request } from "@/lib/jawad/server/muse-video-2";
import type { RefMeta } from "@config/jawad/types";

const ref = (kind: RefMeta["kind"], role: RefMeta["role"] = "reference", durationMs: number | null = null): RefMeta => ({ id: `${kind}-${Math.random()}`, kind, role, mime: "x", bytes: 1, width: 1280, height: 720, durationMs, fps: 30, status: "ready" });
const table = { "sec:720p": centiFor(MV2_SECOND_USD) };

describe("Muse Video 2 (Meta, on fal.ai)", () => {
  const def = generatorById(MV2_ID)!;
  const edit = generatorById(MV2_EDIT_ID)!;

  it("two fal video generators, 4–30 s, $0.08 a second", () => {
    for (const g of [def, edit]) {
      expect(g.output).toBe("video");
      expect(g.provider.id).toBe("fal");
      expect(g.options.find((o) => o.key === "duration")).toMatchObject({ min: 4, max: 30 });
    }
    expect(def.costUsd({ settings: { duration: 10 }, refs: [], prompt: "x" } as never, def.modes[0])).toBeCloseTo(0.8);
  });

  it("chooses the mode: text, a first frame, references", () => {
    const run = (refs: RefMeta[], style: "none" | "frames" | "references") => evaluate(def, { settings: { ratio: "16:9", duration: 5 } as never, prompt: "a cat", instructions: "", refStyle: style, refs, strict: false }, priceTable(def, undefined));
    expect(run([], "none").mode.id).toBe("text_to_video");
    expect(run([ref("image", "first_frame")], "frames").mode.id).toBe("first_frame");
    expect(run([ref("image")], "references").mode.id).toBe("omni_reference");
  });

  it("sends text, a first frame and references to the right endpoints", () => {
    const s = { duration: 90, ratio: "9:16" };
    expect(museVideo2Request({ modelId: "", settings: s, prompt: "a", refs: [], urls: [] })).toEqual({ model: "meta/muse-video-2/text-to-video", input: { resolution: "720p", duration: 30, prompt: "a", aspect_ratio: "9:16" } });
    expect(museVideo2Request({ modelId: "", settings: s, prompt: "a", refs: [{ kind: "image", role: "first_frame" }], urls: ["u"] })).toEqual({ model: "meta/muse-video-2/image-to-video", input: { resolution: "720p", duration: 30, prompt: "a", image_url: "u" } });
    const r = museVideo2Request({ modelId: "", settings: { duration: 5, ratio: "x" }, prompt: "@Image1 talks", refs: [{ kind: "image", role: "reference" }, { kind: "audio", role: "reference" }], urls: ["i1", "a1"] });
    expect(r).toEqual({ model: "meta/muse-video-2/reference-to-video", input: { resolution: "720p", duration: 5, prompt: "@Image1 talks", aspect_ratio: "16:9", reference_image_urls: ["i1"], reference_audio_urls: ["a1"] } });
    expect(() => museVideo2Request({ modelId: "", settings: {}, prompt: " ", refs: [], urls: [] })).toThrow();
  });

  it("edit sends every clip; continue sends one clip and bills only its last 30 s", () => {
    const e = museVideo2EditRequest({ modelId: "", settings: { task: "edit", duration: 6, ratio: "auto" }, prompt: "pixar", refs: [{ kind: "video", role: "reference" }, { kind: "video", role: "reference" }, { kind: "image", role: "reference" }], urls: ["v1", "v2", "i1"] });
    expect(e).toEqual({ model: "meta/muse-video-2/video-to-video", input: { resolution: "720p", duration: 6, prompt: "pixar", video_urls: ["v1", "v2"], reference_image_urls: ["i1"] } });
    const c = museVideo2EditRequest({ modelId: "", settings: { task: "extend", duration: 5, ratio: "9:16" }, prompt: "he opens the door", refs: [{ kind: "video", role: "reference" }], urls: ["v1"] });
    expect(c).toEqual({ model: "meta/muse-video-2/continue-video", input: { resolution: "720p", duration: 5, aspect_ratio: "9:16", prompt: "he opens the door", video_url: "v1" } });
    expect(mv2InputSec({ task: "extend" }, [ref("video", "reference", 45_000)])).toBe(30);
    expect(mv2InputSec({ task: "edit" }, [ref("video", "reference", 4_500), ref("video", "reference", 5_000)])).toBe(10);
    const d = { settings: { task: "edit", duration: 5, ratio: "auto" }, refs: [ref("video", "reference", 5_000)], prompt: "x" };
    expect(edit.costUsd(d as never, edit.modes[0])).toBeCloseTo(0.8);
    const p = edit.price(d as never, edit.modes[0], table);
    expect(p.ok && p.lines).toHaveLength(2);
  });
});
