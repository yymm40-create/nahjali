// «الجواد الذكي!» | JAWAD AI — Nano Banana 3 on fal.ai, server side: what is sent to each of its eight endpoints and what
// comes back. The request and the answer are pure (checked by tests/jawad/nano-banana-3.test.ts); runNb3Tool signs the
// references, sends the request, waits for fal's queue and downloads the files. Schemas checked 2026-12-15
// (fal.ai/models/google/nano-banana-3/*/llms.txt). Server only; needs FAL_KEY.

import sharp from "sharp";
import { storage } from "@/lib/storage";
import {
  cutoutObjects,
  layerList,
  NB3_CUTOUT_ID,
  NB3_DEPTH_ID,
  NB3_DEPTH_TASKS,
  NB3_LAYER_MAX,
  NB3_LAYER_MIN,
  NB3_LAYERS_ID,
  NB3_MODELS,
  NB3_SVG_ID,
  NB3_UPSCALE_ID,
  NB3_VIDEO_ID,
  nb3ToolUsd,
  type Nb3ToolId,
} from "@config/jawad/nano-banana-3";
import type { Settings } from "@config/jawad/types";
import { falFile, falRun } from "./providers/fal";
import { ProviderError } from "./providers/common";
import { JAWAD_BUCKET } from "./runtime";
import type { UploadRow } from "./uploads";

const TIERS = ["1K", "2K", "4K", "8K"];
const ASPECTS = ["auto", "21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16", "4:1", "1:4", "8:1", "1:8"];
const tier = (v: unknown, dflt: string) => (TIERS.includes(String(v)) ? String(v) : dflt);
const aspect = (v: unknown, dflt = "auto") => (ASPECTS.includes(String(v)) ? String(v) : dflt);

/** The extra inputs of the main generator (text/edit): the background, and a file format that fits the size. */
export function nb3MainExtra(s: Settings): Record<string, unknown> {
  const transparent = s.background === "transparent" && s.resolution !== "8K";
  // an 8K picture as PNG is about 100 MB: JPEG is half of that (a transparent one needs PNG, so it stops at 4K)
  return { output_format: s.resolution === "8K" && !transparent ? "jpeg" : "png", ...(transparent ? { background: "transparent" } : {}), thinking_level: "medium" };
}

export interface Nb3Ref {
  kind: string;
  url: string;
}

/** What one tool sends: the endpoint and its input. */
export function nb3Request(id: Nb3ToolId, o: { settings: Settings; prompt: string; instructions?: string; refs: Nb3Ref[] }): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  const images = o.refs.filter((r) => r.kind === "image").map((r) => r.url);
  const video = o.refs.find((r) => r.kind === "video")?.url;
  switch (id) {
    case NB3_UPSCALE_ID: {
      if (!images.length) throw new ProviderError("rejected", "أضف الصور أولًا.", "nb3 upscale: no pictures");
      const resolution = tier(s.resolution, "2K");
      return { model: NB3_MODELS.upsample, input: { image_urls: images.slice(0, 14), resolution, output_format: resolution === "8K" ? "jpeg" : "png" } };
    }
    case NB3_LAYERS_ID: {
      if (!images[0]) throw new ProviderError("rejected", "أضف الصورة أولًا.", "nb3 layers: no picture");
      const named = layerList(o.instructions ?? "");
      const n = Math.max(NB3_LAYER_MIN, Math.min(NB3_LAYER_MAX, Math.round(Number(s.layers) || 4)));
      return {
        model: NB3_MODELS.layers,
        input: { image_url: images[0], ...(named.length ? { layers: named } : { num_layers: n }), ...(prompt ? { prompt } : {}), resolution: tier(s.resolution, "2K"), thinking_level: "high" },
      };
    }
    case NB3_SVG_ID: {
      if (!prompt) throw new ProviderError("rejected", "اكتب وصف التصميم.", "nb3 svg: no prompt");
      return { model: NB3_MODELS.svg, input: { prompt, ...(images.length ? { image_urls: images.slice(0, 14) } : {}), aspect_ratio: aspect(s.aspect, "1:1"), resolution: tier(s.resolution, "1K"), thinking_level: "medium" } };
    }
    case NB3_CUTOUT_ID: {
      if (!images[0]) throw new ProviderError("rejected", "أضف الصورة أولًا.", "nb3 cutout: no picture");
      const objects = cutoutObjects(prompt);
      return {
        model: NB3_MODELS.segment,
        input: {
          image_url: images[0],
          ...(objects.length ? { objects } : { prompt: "the main subject of the image" }),
          placement: s.placement === "centered" ? "centered" : "original",
          resolution: tier(s.resolution, "2K"),
          thinking_level: objects.length > 1 ? "high" : "medium",
        },
      };
    }
    case NB3_DEPTH_ID: {
      if (!images[0]) throw new ProviderError("rejected", "أضف الصورة أولًا.", "nb3 depth: no picture");
      const task = (NB3_DEPTH_TASKS as readonly string[]).includes(String(s.task)) ? String(s.task) : "metric_depth";
      return { model: NB3_MODELS.perception, input: { image_url: images[0], task, ...(task === "instance_segmentation" && prompt ? { target: prompt } : {}), resolution: tier(s.resolution, "2K"), thinking_level: "high" } };
    }
    case NB3_VIDEO_ID: {
      if (!video) throw new ProviderError("rejected", "أضف الفيديو أولًا.", "nb3 video: no clip");
      if (!prompt) throw new ProviderError("rejected", "اكتب وش تبي من الفيديو.", "nb3 video: no prompt");
      return {
        model: NB3_MODELS.video,
        input: {
          prompt,
          video_url: video,
          ...(images.length ? { image_urls: images.slice(0, 14) } : {}),
          aspect_ratio: aspect(s.aspect),
          resolution: tier(s.resolution, "1K"),
          num_images: Math.max(1, Math.min(4, Math.round(Number(s.count) || 1))),
          output_format: "png",
          thinking_level: "medium",
        },
      };
    }
  }
}

export interface Nb3File {
  url: string;
  mime: string;
  ext: string;
  /** what it is, when a tool makes several kinds (the layers' order, the SVG beside its preview) */
  name: string;
}

type FalFile = { url?: string; content_type?: string };
const pngOrSame = (f: FalFile): { mime: string; ext: string } => {
  const mime = f.content_type ?? "image/png";
  return { mime, ext: mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : mime === "image/svg+xml" ? "svg" : "png" };
};

/** The files of fal's answer, in the order they are kept (the first is the one shown as the result). */
export function nb3Collect(id: Nb3ToolId, out: Record<string, unknown>): Nb3File[] {
  const list = (key: string, name: (i: number) => string): Nb3File[] =>
    (Array.isArray(out[key]) ? (out[key] as FalFile[]) : []).flatMap((f, i) => (f?.url ? [{ url: f.url, ...pngOrSame(f), name: name(i) }] : []));
  switch (id) {
    case NB3_LAYERS_ID:
      return list("layers", (i) => (i === 0 ? "background" : `layer-${i}`));
    case NB3_SVG_ID: {
      const svg = out.svg as FalFile | undefined;
      const preview = out.preview_image as FalFile | undefined;
      return [
        ...(svg?.url ? [{ url: svg.url, mime: "image/svg+xml", ext: "svg", name: "design" }] : []),
        ...(preview?.url ? [{ url: preview.url, ...pngOrSame(preview), name: "preview" }] : []),
      ];
    }
    case NB3_DEPTH_ID: {
      const image = out.image as FalFile | undefined;
      return image?.url ? [{ url: image.url, ...pngOrSame(image), name: "map" }] : [];
    }
    default:
      return list("images", (i) => `${i}`);
  }
}

export interface Nb3Result {
  files: { bytes: Buffer; mime: string; ext: string; width: number | null; height: number | null; name: string }[];
  costUsd: number;
  units: Record<string, unknown>;
}

export interface Nb3Job {
  id: string;
  userId: string;
  generatorId: string;
  settings: Settings;
  prompt: string;
  instructions?: string;
}

/** Sends one tool's request and returns what came back (downloaded), with the cost ceiling of what was really asked. */
export async function runNb3Tool(job: Nb3Job, refs: UploadRow[]): Promise<Nb3Result> {
  const id = job.generatorId as Nb3ToolId;
  const signed: Nb3Ref[] = await Promise.all(
    refs.map(async (r) => {
      const { data, error } = await storage.from(JAWAD_BUCKET).createSignedUrl(r.storage_path, 3600);
      if (error || !data) throw new ProviderError("rejected", "تعذّر تجهيز الملفات للإرسال.", `nb3 sign ref: ${error?.message ?? "no url"}`);
      return { kind: r.kind, url: data.signedUrl };
    }),
  );
  const { model, input } = nb3Request(id, { settings: job.settings, prompt: job.prompt, instructions: job.instructions, refs: signed });
  const out = await falRun<Record<string, unknown>>(model, input, 270_000).catch((e) => {
    if (e instanceof ProviderError && /الفصل/.test(e.userMessage)) throw new ProviderError(e.outcome, e.outcome === "unknown" ? "الطلب أخذ وقت أطول من المتوقع؛ جرّب مرة ثانية أو بدقة أقل." : "تعذّر التنفيذ عند المزوّد؛ جرّب مرة ثانية.", e.detail);
    throw e;
  });
  const found = nb3Collect(id, out);
  if (!found.length) throw new ProviderError("rejected", "ما رجع المزوّد بنتيجة؛ جرّب مرة ثانية.", `fal ${model}: no files`);
  const files = await Promise.all(
    found.map(async (f) => {
      const bytes = await falFile(f.url);
      const meta = f.ext === "svg" ? null : await sharp(bytes).metadata().catch(() => null);
      return { bytes, mime: f.mime, ext: f.ext, width: meta?.width ?? null, height: meta?.height ?? null, name: f.name };
    }),
  );
  const pics = refs.filter((r) => r.kind === "image").length;
  const costUsd = nb3ToolUsd(id, job.settings, { images: pics, prompt: job.prompt, refs: pics, instructions: job.instructions });
  return { files, costUsd, units: { images: files.filter((f) => f.ext !== "svg").length, ...(files.some((f) => f.ext === "svg") ? { svg: 1 } : {}) } };
}
