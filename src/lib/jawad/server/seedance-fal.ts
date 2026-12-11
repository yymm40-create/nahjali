// Seedance 2.0 on fal.ai («Seedance 2.0 وجه واقعي»): what is sent for each mode (text, a first frame or a first and a
// last, references). Pure: the job engine (jobs.ts) signs the links and sends the request. Schemas checked 2026-12-11
// (fal.ai/models/bytedance/seedance-2.0/{text,image,reference}-to-video and their OpenAPI): prompt required, duration
// "4"–"15" as text, 480p · 720p · 1080p, generate_audio, references image_urls ≤ 9 · video_urls ≤ 3 · audio_urls ≤ 3
// named «@Image1», «@Video1», «@Audio1» in the prompt.

import { ProviderError } from "./providers/common";

export interface SeedanceFalRef {
  kind: string;
  role: string;
}

type SeedanceFalInput = { modelId: string; settings: Record<string, unknown>; prompt: string; refs: SeedanceFalRef[]; urls: string[] };

const BASE = "bytedance/seedance-2.0";
const RESOLUTIONS = ["480p", "720p", "1080p"];
const RATIOS = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
const resolution = (s: Record<string, unknown>) => (RESOLUTIONS.includes(String(s.resolution)) ? String(s.resolution) : "720p");
/** fal takes the length as text, "4" to "15". */
const seconds = (s: Record<string, unknown>) => String(Math.max(4, Math.min(15, Math.round(Number(s.duration) || 5))));
const ratio = (s: Record<string, unknown>) => (RATIOS.includes(String(s.ratio)) ? String(s.ratio) : "auto");

export function seedanceFalRequest(o: SeedanceFalInput): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (!prompt) throw new ProviderError("rejected", "اكتب وصف الفيديو.", "seedance fal: no prompt");
  const common = { prompt, resolution: resolution(s), duration: seconds(s), generate_audio: s.audio !== false };
  const at = (role: string) => o.refs.findIndex((r) => r.role === role);
  const of = (kind: string) => o.refs.flatMap((r, i) => (r.kind === kind ? [o.urls[i]] : []));
  if (at("first_frame") >= 0 || at("last_frame") >= 0) {
    const first = o.urls[at("first_frame")] ?? o.urls[0];
    const last = at("last_frame") >= 0 ? o.urls[at("last_frame")] : null;
    // (the shape follows the first frame)
    return { model: `${BASE}/image-to-video`, input: { ...common, image_url: first, ...(last ? { end_image_url: last } : {}) } };
  }
  if (o.refs.length) {
    const [images, videos, audios] = [of("image"), of("video"), of("audio")];
    if (!images.length && !videos.length) throw new ProviderError("rejected", "Seedance 2.0 يحتاج صورة أو فيديو مع الصوت.", "seedance fal: audio only");
    return {
      model: `${BASE}/reference-to-video`,
      input: {
        ...common,
        aspect_ratio: ratio(s),
        ...(images.length ? { image_urls: images } : {}),
        ...(videos.length ? { video_urls: videos } : {}),
        ...(audios.length ? { audio_urls: audios } : {}),
      },
    };
  }
  return { model: `${BASE}/text-to-video`, input: { ...common, aspect_ratio: ratio(s) } };
}
