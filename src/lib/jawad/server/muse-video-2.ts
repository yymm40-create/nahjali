// Meta Muse Video 2 on fal: what is sent for each mode. Pure: the job engine (jobs.ts) signs the links and sends the request.
// Schemas checked 2026-12-18 (fal.ai/models/meta/muse-video-2/*/llms.txt): text-to-video, image-to-video (image_url = first
// frame), reference-to-video (≤ 20 images, ≤ 5 audios), video-to-video (≤ 5 videos, each ≥ 4 s, ≤ 30 s together) and
// continue-video (video_url; only the new clip comes back). 720p, 4–30 s, sound always on.

import { MV2_BASE, MV2_RATIOS, mv2Sec, mv2Task } from "@config/jawad/muse-video-2";
import { ProviderError } from "./providers/common";

type Mv2Input = { modelId: string; settings: Record<string, unknown>; prompt: string; refs: { kind: string; role: string }[]; urls: string[] };

const common = (s: Record<string, unknown>) => ({ resolution: "720p", duration: mv2Sec(s) });
const ratio = (s: Record<string, unknown>) => (MV2_RATIOS.includes(String(s.ratio)) ? { aspect_ratio: String(s.ratio) } : {});
const urlsOf = (o: Mv2Input, kind: string) => o.refs.flatMap((r, i) => (r.kind === kind ? [o.urls[i]] : []));

export function museVideo2Request(o: Mv2Input): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (!prompt) throw new ProviderError("rejected", "اكتب وصف الفيديو.", "muse video 2: no prompt");
  const first = o.refs.findIndex((r) => r.role === "first_frame");
  if (first >= 0) return { model: `${MV2_BASE}/image-to-video`, input: { ...common(s), prompt, image_url: o.urls[first] } };
  const images = urlsOf(o, "image");
  const audios = urlsOf(o, "audio");
  if (images.length || audios.length) {
    return {
      model: `${MV2_BASE}/reference-to-video`,
      input: { ...common(s), prompt, aspect_ratio: ratio(s).aspect_ratio ?? "16:9", ...(images.length ? { reference_image_urls: images } : {}), ...(audios.length ? { reference_audio_urls: audios } : {}) },
    };
  }
  return { model: `${MV2_BASE}/text-to-video`, input: { ...common(s), prompt, aspect_ratio: ratio(s).aspect_ratio ?? "16:9" } };
}

export function museVideo2EditRequest(o: Mv2Input): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (!prompt) throw new ProviderError("rejected", "اكتب وش يتغير أو وش يصير بعد المقطع.", "muse video 2 edit: no prompt");
  const videos = urlsOf(o, "video");
  if (!videos.length) throw new ProviderError("rejected", "أضف المقطع.", "muse video 2 edit: no video");
  const images = urlsOf(o, "image");
  const audios = urlsOf(o, "audio");
  const refs = { ...(images.length ? { reference_image_urls: images } : {}), ...(audios.length ? { reference_audio_urls: audios } : {}) };
  if (mv2Task(s) === "extend") return { model: `${MV2_BASE}/continue-video`, input: { ...common(s), ...ratio(s), prompt, video_url: videos[0], ...refs } };
  return { model: `${MV2_BASE}/video-to-video`, input: { ...common(s), ...ratio(s), prompt, video_urls: videos, ...refs } };
}
