import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { generatorById, GENERATORS } from "@config/jawad/generators";
import {
  cutoutObjects,
  layerList,
  NB3_CUTOUT_ID,
  NB3_DEPTH_ID,
  NB3_ID,
  NB3_LAYERS_ID,
  NB3_MODELS,
  NB3_SVG_ID,
  NB3_TOOL_IDS,
  NB3_UPSCALE_ID,
  NB3_VIDEO_ID,
  nb3PictureUsd,
  nb3ToolUsd,
} from "@config/jawad/nano-banana-3";
import { nb3Collect, nb3MainExtra, nb3Request } from "@/lib/jawad/server/nano-banana-3";
import type { GeneratorDef, RefMeta } from "@config/jawad/types";

const pic = (id: string, w = 2048, h = 2048): RefMeta => ({ id, kind: "image", role: "reference", mime: "image/png", bytes: 1000, width: w, height: h, durationMs: null, fps: null, status: "ready" });
const vid = (id: string): RefMeta => ({ id, kind: "video", role: "reference", mime: "video/mp4", bytes: 5_000_000, width: 1280, height: 720, durationMs: 8000, fps: 30, status: "ready" });
const run = (def: GeneratorDef, settings: Record<string, unknown>, refs: RefMeta[] = [], prompt = "a red apple", instructions = "") =>
  evaluate(def, { settings: settings as never, prompt, instructions, refStyle: refs.length ? "references" : "none", refs, strict: false }, priceTable(def, undefined));

describe("Nano Banana 3 (fal.ai): the main generator", () => {
  const nb3 = generatorById(NB3_ID)!;

  it("is registered on fal with the edit endpoint, every tier up to 8K and the extreme ratios", () => {
    expect(nb3.provider.id).toBe("fal");
    expect(nb3.model.id).toBe(NB3_MODELS.text);
    expect(nb3.api.endpoint).toContain(NB3_MODELS.edit);
    const res = nb3.options.find((o) => o.key === "resolution") as { values: { value: string }[] };
    expect(res.values.map((v) => v.value)).toEqual(["1K", "2K", "4K", "8K"]);
    const aspect = nb3.options.find((o) => o.key === "aspect") as { values: { value: string }[] };
    for (const a of ["4:1", "1:4", "8:1", "1:8", "21:9"]) expect(aspect.values.map((v) => v.value)).toContain(a);
    expect(nb3.options.some((o) => o.key === "background")).toBe(true);
  });

  it("prices by token: a picture's output tokens by tier, the references as input", () => {
    const one = run(nb3, { aspect: "1:1", resolution: "1K", count: 1 });
    expect(one.price.ok && one.price.usdCeiling).toBeCloseTo(nb3PictureUsd("1K"), 4);
    expect(nb3PictureUsd("1K")).toBeGreaterThan(0.0395); // never under fal's bill: 1,120 tokens × $35.294/M
    expect(nb3PictureUsd("8K")).toBeGreaterThan(0.4);
    const eight = run(nb3, { aspect: "16:9", resolution: "8K", count: 2 });
    expect(eight.price.ok && eight.price.usdCeiling).toBeCloseTo(2 * nb3PictureUsd("8K"), 3);
    const refs = run(nb3, { aspect: "1:1", resolution: "2K", count: 1 }, [pic("a"), pic("b")]);
    expect(refs.mode.id).toBe("image_reference");
    expect(refs.price.ok && refs.price.usdCeiling).toBeGreaterThan(nb3PictureUsd("2K"));
  });

  it("a transparent background is blocked at 8K, and 8K goes out as JPEG, the rest as PNG", () => {
    const blocked = run(nb3, { aspect: "1:1", resolution: "8K", count: 1, background: "transparent" });
    expect(blocked.issues.map((i) => i.field)).toContain("background");
    expect(run(nb3, { aspect: "1:1", resolution: "4K", count: 1, background: "transparent" }).issues).toEqual([]);
    expect(nb3MainExtra({ resolution: "8K", background: "auto" })).toMatchObject({ output_format: "jpeg" });
    expect(nb3MainExtra({ resolution: "4K", background: "transparent" })).toMatchObject({ output_format: "png", background: "transparent" });
    expect(nb3MainExtra({ resolution: "1K" })).toMatchObject({ output_format: "png", thinking_level: "medium" });
  });
});

describe("Nano Banana 3: the six tools", () => {
  it("each is a registered fal generator of the picture section, priced, with its Arabic page", async () => {
    const { MODEL_ABOUT } = await import("@config/jawad/model-pages");
    for (const id of NB3_TOOL_IDS) {
      const g = generatorById(id)!;
      expect(g, id).toBeTruthy();
      expect(g.provider.id).toBe("fal");
      expect(g.output).toBe("image");
      expect(g.api.endpoint).toContain("google/nano-banana-3/");
      expect(MODEL_ABOUT[id], id).toBeTruthy();
    }
    expect(new Set(GENERATORS.map((g) => g.id)).size).toBe(GENERATORS.length);
  });

  it("upscale: one price per picture in, 8K needs a big enough picture", () => {
    const g = generatorById(NB3_UPSCALE_ID)!;
    const three = run(g, { resolution: "4K" }, [pic("a"), pic("b"), pic("c")], "");
    expect(three.price.ok && three.price.usdCeiling).toBeCloseTo(nb3ToolUsd(NB3_UPSCALE_ID, { resolution: "4K" }, { images: 3 }), 4);
    expect(run(g, { resolution: "8K" }, [pic("a", 800, 800)], "").issues.map((i) => i.field)).toContain("refs");
    expect(run(g, { resolution: "8K" }, [pic("a", 2048, 2048)], "").issues).toEqual([]);
    const sent = nb3Request(NB3_UPSCALE_ID, { settings: { resolution: "8K" }, prompt: "", refs: [{ kind: "image", url: "u1" }, { kind: "image", url: "u2" }] });
    expect(sent).toEqual({ model: NB3_MODELS.upsample, input: { image_urls: ["u1", "u2"], resolution: "8K", output_format: "jpeg" } });
  });

  it("layers: the descriptions decide the count (3–6 lines), otherwise the number chosen", () => {
    const g = generatorById(NB3_LAYERS_ID)!;
    expect(layerList("خلفية\nشخص\nنص")).toHaveLength(3);
    expect(layerList("a\nb")).toEqual([]);
    const lines = run(g, { layers: 4, resolution: "2K" }, [pic("a")], "", "خلفية\nشخص\nسيارة\nنص\nشعار\nظل");
    expect(lines.price.ok && lines.price.usdCeiling).toBeCloseTo(nb3ToolUsd(NB3_LAYERS_ID, { resolution: "2K" }, { instructions: "1\n2\n3\n4\n5\n6" }), 4);
    expect(run(g, { layers: 4, resolution: "2K" }, [pic("a")], "", "خلفية\nشخص").issues.map((i) => i.field)).toContain("instructions");
    const named = nb3Request(NB3_LAYERS_ID, { settings: { layers: 4, resolution: "2K" }, prompt: "", instructions: "bg\nman\ntext", refs: [{ kind: "image", url: "u" }] });
    expect(named.input).toMatchObject({ image_url: "u", layers: ["bg", "man", "text"], thinking_level: "high" });
    expect(named.input).not.toHaveProperty("num_layers");
    expect(nb3Request(NB3_LAYERS_ID, { settings: { layers: 5 }, prompt: "", refs: [{ kind: "image", url: "u" }] }).input).toMatchObject({ num_layers: 5 });
  });

  it("SVG: the SVG file comes first, then its PNG preview", () => {
    const sent = nb3Request(NB3_SVG_ID, { settings: { aspect: "4:5", resolution: "1K" }, prompt: "بوستر", refs: [{ kind: "image", url: "r" }] });
    expect(sent).toEqual({ model: NB3_MODELS.svg, input: { prompt: "بوستر", image_urls: ["r"], aspect_ratio: "4:5", resolution: "1K", thinking_level: "medium" } });
    const files = nb3Collect(NB3_SVG_ID, { svg: { url: "s.svg" }, preview_image: { url: "p.png", content_type: "image/png" } });
    expect(files.map((f) => [f.ext, f.name])).toEqual([["svg", "design"], ["png", "preview"]]);
    expect(() => nb3Request(NB3_SVG_ID, { settings: {}, prompt: "  ", refs: [] })).toThrow();
  });

  it("cutouts: each named object is one cutout and one price line; no name = the main subject", () => {
    expect(cutoutObjects("الشخص، الكرسي\nالكلب")).toEqual(["الشخص", "الكرسي", "الكلب"]);
    const g = generatorById(NB3_CUTOUT_ID)!;
    const three = run(g, { placement: "original", resolution: "2K" }, [pic("a")], "person\nchair\ndog");
    expect(three.price.ok && three.price.usdCeiling).toBeCloseTo(nb3ToolUsd(NB3_CUTOUT_ID, { resolution: "2K" }, { prompt: "person\nchair\ndog" }), 4);
    expect(nb3Request(NB3_CUTOUT_ID, { settings: { placement: "centered", resolution: "2K" }, prompt: "person\nchair", refs: [{ kind: "image", url: "u" }] }).input).toMatchObject({ objects: ["person", "chair"], placement: "centered", thinking_level: "high" });
    expect(nb3Request(NB3_CUTOUT_ID, { settings: {}, prompt: "", refs: [{ kind: "image", url: "u" }] }).input).toMatchObject({ prompt: "the main subject of the image", placement: "original" });
  });

  it("depth maps: the task and the target are sent, one map comes back", () => {
    const sent = nb3Request(NB3_DEPTH_ID, { settings: { task: "instance_segmentation", resolution: "2K" }, prompt: "cars", refs: [{ kind: "image", url: "u" }] });
    expect(sent.input).toMatchObject({ task: "instance_segmentation", target: "cars", thinking_level: "high" });
    expect(nb3Request(NB3_DEPTH_ID, { settings: { task: "nonsense" }, prompt: "cars", refs: [{ kind: "image", url: "u" }] }).input).toMatchObject({ task: "metric_depth" });
    expect(nb3Collect(NB3_DEPTH_ID, { image: { url: "m.png" } })).toHaveLength(1);
  });

  it("picture from a video: needs the clip and a prompt; the pictures come back in order", () => {
    const g = generatorById(NB3_VIDEO_ID)!;
    const ok = run(g, { aspect: "auto", resolution: "1K", count: 2 }, [vid("v")], "لقطة غلاف");
    expect(ok.price.ok).toBe(true);
    expect(run(g, { aspect: "auto", resolution: "1K", count: 1 }, [], "لقطة").price.ok).toBe(false);
    const sent = nb3Request(NB3_VIDEO_ID, { settings: { count: 9 }, prompt: "x", refs: [{ kind: "video", url: "v" }, { kind: "image", url: "i" }] });
    expect(sent.input).toMatchObject({ video_url: "v", image_urls: ["i"], num_images: 4, aspect_ratio: "auto" });
    expect(() => nb3Request(NB3_VIDEO_ID, { settings: {}, prompt: "x", refs: [] })).toThrow();
    expect(nb3Collect(NB3_VIDEO_ID, { images: [{ url: "a.png" }, { url: "b.png" }] }).map((f) => f.name)).toEqual(["0", "1"]);
  });

  it("layers come back in z-order, the background first", () => {
    expect(nb3Collect(NB3_LAYERS_ID, { layers: [{ url: "0" }, { url: "1" }, { url: "2" }] }).map((f) => f.name)).toEqual(["background", "layer-1", "layer-2"]);
  });
});
