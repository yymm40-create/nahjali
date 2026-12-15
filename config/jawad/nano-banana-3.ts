// «الجواد الذكي!» | JAWAD AI — Nano Banana 3 (Google's image model, on fal.ai since 2026-12-08): the pure part — ids, the
// eight fal endpoints, the sizes and what each one costs. Shared by the registry (config/jawad/generators.ts), the
// server (src/lib/jawad/server/nano-banana-3.ts) and the tests (tests/jawad/nano-banana-3.test.ts).
//
// Checked on 2026-12-15 against fal's own pages (https://fal.ai/models/google/nano-banana-3/llms.txt and the sibling
// endpoints, and https://fal.ai/learn/tools/how-to-use-nano-banana-3). fal bills every endpoint BY TOKEN, not per picture:
//   input (text and pictures)        $1.764 per million tokens
//   output text and reasoning        $8.823 per million tokens
//   output picture                   $35.294 per million tokens
// Google's count of a picture's output tokens by tier (the same page): 1K 1,120 · 2K 1,680 · 4K 3,780 · 8K 11,340.
// What the page cannot tell in advance (reasoning, an SVG's code, a video's input) is charged as a stated allowance on top,
// so what the person pays is a ceiling, never less than what fal bills; each allowance is listed in `verification` as such.

export const NB3_CHECKED = "2026-12-15";

export const NB3_ID = "google-nano-banana-3";
export const NB3_UPSCALE_ID = "nb3-upscale";
export const NB3_LAYERS_ID = "nb3-layers";
export const NB3_SVG_ID = "nb3-svg";
export const NB3_CUTOUT_ID = "nb3-cutout";
export const NB3_DEPTH_ID = "nb3-depth";
export const NB3_VIDEO_ID = "nb3-video-image";
/** The tools beside the main generator: each its own fal endpoint, its own job. */
export const NB3_TOOL_IDS = [NB3_UPSCALE_ID, NB3_LAYERS_ID, NB3_SVG_ID, NB3_CUTOUT_ID, NB3_DEPTH_ID, NB3_VIDEO_ID] as const;
export type Nb3ToolId = (typeof NB3_TOOL_IDS)[number];
export const isNb3Tool = (id: string): id is Nb3ToolId => (NB3_TOOL_IDS as readonly string[]).includes(id);

/** The fal endpoints (model ids). */
export const NB3_MODELS = {
  text: "google/nano-banana-3",
  edit: "google/nano-banana-3/edit",
  upsample: "google/nano-banana-3/upsample",
  layers: "google/nano-banana-3/layer-decomposition",
  svg: "google/nano-banana-3/svg-layering",
  segment: "google/nano-banana-3/segment",
  perception: "google/nano-banana-3/dense-perception",
  video: "google/nano-banana-3/video-to-image",
} as const;

export const NB3_ASPECTS = ["1:1", "16:9", "9:16", "3:2", "2:3", "4:3", "3:4", "4:5", "5:4", "21:9", "4:1", "1:4", "8:1", "1:8"];
export const NB3_TIERS = ["1K", "2K", "4K", "8K"] as const;
export type Nb3Tier = (typeof NB3_TIERS)[number];

/** Output picture tokens by tier (Google's count, as fal's page quotes it). */
export const NB3_IMAGE_TOKENS: Record<Nb3Tier, number> = { "1K": 1120, "2K": 1680, "4K": 3780, "8K": 11340 };
const IN_PER_TOKEN = 1.764e-6;
const OUT_TEXT_PER_TOKEN = 8.823e-6;
const OUT_IMAGE_PER_TOKEN = 35.294e-6;
const r4 = (n: number) => Math.ceil(n * 10_000 - 1e-6) / 10_000;

/** Reasoning/text tokens a picture request may add (allowance: 400 text tokens; fal's own example shows 200). */
export const NB3_TEXT_ALLOWANCE_USD = r4(400 * OUT_TEXT_PER_TOKEN);
/** What one reference picture adds as input (allowance: 1,200 tokens a picture). */
export const NB3_REF_USD = r4(1200 * IN_PER_TOKEN);
/** The «high» thinking the layer, cutout-by-name and perception endpoints default to (allowance: 2,500 reasoning tokens). */
export const NB3_THINKING_ALLOWANCE_USD = r4(2500 * OUT_TEXT_PER_TOKEN);
/** The code of a layered SVG (allowance: 20,000 text tokens; a poster-sized SVG with live text). */
export const NB3_SVG_CODE_USD = r4(20_000 * OUT_TEXT_PER_TOKEN);
/** A video read as input (allowance: 15 MB, about a minute at 300 tokens a second). */
export const NB3_VIDEO_IN_USD = r4(18_000 * IN_PER_TOKEN);

const tierOf = (t: unknown): Nb3Tier => (NB3_TIERS as readonly string[]).includes(String(t)) ? (String(t) as Nb3Tier) : "1K";
/** One output picture at a tier, with the text allowance. */
export const nb3PictureUsd = (tier: unknown) => r4(NB3_IMAGE_TOKENS[tierOf(tier)] * OUT_IMAGE_PER_TOKEN + NB3_TEXT_ALLOWANCE_USD);

export const NB3_LAYER_MIN = 3;
export const NB3_LAYER_MAX = 6;
export const NB3_UPSCALE_MAX_IMAGES = 14;
export const NB3_SVG_MAX_REFS = 14;
export const NB3_VIDEO_MAX_BYTES = 15 * 1024 * 1024;
export const NB3_VIDEO_MAX_REFS = 14;

/** The dense-perception tasks. */
export const NB3_DEPTH_TASKS = ["metric_depth", "surface_normals", "instance_segmentation"] as const;
export type Nb3DepthTask = (typeof NB3_DEPTH_TASKS)[number];
export const NB3_DEPTH_LABEL: Record<Nb3DepthTask, string> = { metric_depth: "خريطة العمق", surface_normals: "خريطة الاتجاهات (Normals)", instance_segmentation: "فصل كل عنصر بلون" };

/** The names of what to cut out, one per line or comma (the cutout tool's `objects`). */
export function cutoutObjects(text: string): string[] {
  return text
    .split(/[\n,،;؛]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** The layer descriptions, one per line (line 1 = the clean background); only 3–6 lines count, otherwise the layer count decides. */
export function layerList(text: string): string[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return lines.length >= NB3_LAYER_MIN && lines.length <= NB3_LAYER_MAX ? lines : [];
}

/** How many layers a request makes: the descriptions when given (3–6 lines), else the number chosen. */
export const layerCount = (s: Record<string, unknown>, instructions = "") => layerList(instructions).length || Math.max(NB3_LAYER_MIN, Math.min(NB3_LAYER_MAX, Math.round(Number(s.layers) || 4)));

/** The ceiling of one request of a tool (USD), from the settings, the prompt and how many pictures came in. */
export function nb3ToolUsd(id: Nb3ToolId, s: Record<string, unknown>, o: { images?: number; prompt?: string; refs?: number; instructions?: string } = {}): number {
  const refs = Math.max(0, o.refs ?? 0);
  switch (id) {
    case NB3_UPSCALE_ID: {
      const n = Math.max(1, Math.min(NB3_UPSCALE_MAX_IMAGES, o.images ?? 1));
      return r4(n * (nb3PictureUsd(s.resolution ?? "2K") + NB3_REF_USD));
    }
    case NB3_LAYERS_ID: {
      const layers = layerCount(s, o.instructions);
      return r4(layers * nb3PictureUsd(s.resolution ?? "2K") + NB3_REF_USD + NB3_THINKING_ALLOWANCE_USD);
    }
    case NB3_SVG_ID:
      return r4(nb3PictureUsd(s.resolution ?? "1K") + NB3_SVG_CODE_USD + refs * NB3_REF_USD);
    case NB3_CUTOUT_ID: {
      const named = cutoutObjects(String(o.prompt ?? "")).length;
      const n = Math.max(1, named);
      return r4(n * nb3PictureUsd(s.resolution ?? "2K") + NB3_REF_USD + (n > 1 ? NB3_THINKING_ALLOWANCE_USD : 0));
    }
    case NB3_DEPTH_ID:
      return r4(nb3PictureUsd(s.resolution ?? "2K") + NB3_REF_USD + NB3_THINKING_ALLOWANCE_USD);
    case NB3_VIDEO_ID: {
      const n = Math.max(1, Math.min(4, Math.round(Number(s.count) || 1)));
      return r4(n * nb3PictureUsd(s.resolution ?? "1K") + NB3_VIDEO_IN_USD + refs * NB3_REF_USD);
    }
  }
}
