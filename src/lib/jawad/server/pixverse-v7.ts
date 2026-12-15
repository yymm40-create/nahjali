// PixVerse V7 on fal: what is sent for each mode (text, first frame, references). Pure: the job engine (jobs.ts) signs the
// links and sends the request. Schemas checked 2026-12-15 (fal.ai/models/pixverse/v7/*/api): 3–60 s, 480p · 720p · 1080p ·
// 2k, sound on or off (generate_audio_switch), references named «@image1» / «@video1» / «@audio1» in the prompt.

import { PV7_BASE, PV7_PROMPT_BYTES, PV7_RATIOS, pv7PromptBytes, pv7RefName, pv7Res, pv7Sec } from "@config/jawad/pixverse-v7";
import { ProviderError } from "./providers/common";

export interface Pv7Ref {
  kind: string;
  role: string;
}

type Pv7Input = { modelId: string; settings: Record<string, unknown>; prompt: string; refs: Pv7Ref[]; urls: string[] };

export function pixverseV7Request(o: Pv7Input): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (pv7PromptBytes(prompt) > PV7_PROMPT_BYTES) throw new ProviderError("rejected", "الوصف طويل على PixVerse V7 (الحد ٢٠٤٨ بايت، والحرف العربي بايتان)؛ اختصره.", `pixverse v7: prompt ${pv7PromptBytes(prompt)} bytes`);
  const common = { resolution: pv7Res(s.resolution), duration: pv7Sec(s), generate_audio_switch: s.audio !== false };
  const ratio = PV7_RATIOS.includes(String(s.ratio)) ? String(s.ratio) : "16:9";
  const at = (role: string) => o.refs.findIndex((r) => r.role === role);
  if (at("first_frame") >= 0) {
    return { model: `${PV7_BASE}/image-to-video`, input: { ...common, image_url: o.urls[at("first_frame")], ...(prompt ? { prompt } : {}) } };
  }
  if (!prompt) throw new ProviderError("rejected", "اكتب وصف الفيديو.", "pixverse v7: no prompt");
  if (o.refs.length) {
    const counter: Record<string, number> = {};
    const named = o.refs.map((r, i) => ({ kind: r.kind, url: o.urls[i], name: pv7RefName(r.kind, (counter[r.kind] = (counter[r.kind] ?? 0) + 1)) }));
    const of = (kind: string) => named.filter((r) => r.kind === kind);
    const images = of("image");
    const videos = of("video");
    const audios = of("audio");
    return {
      model: `${PV7_BASE}/reference-to-video`,
      input: {
        ...common,
        prompt,
        aspect_ratio: ratio,
        ...(images.length ? { image_references: images.map((r) => ({ ref_name: r.name, image_url: r.url })) } : {}),
        ...(videos.length ? { video_references: videos.map((r) => ({ ref_name: r.name, video_url: r.url })) } : {}),
        ...(audios.length ? { audio_references: audios.map((r) => ({ ref_name: r.name, audio_url: r.url })) } : {}),
      },
    };
  }
  return { model: `${PV7_BASE}/text-to-video`, input: { ...common, prompt, aspect_ratio: ratio } };
}
