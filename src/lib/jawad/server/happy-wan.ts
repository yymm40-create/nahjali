// Happy Wan on fal: what is sent for each mode (text, first frame, first and last, references) and for the «تعديل فيديو»
// card (edit or extend a clip). Pure: the job engine (jobs.ts) signs the links and sends the request. Schemas checked
// 2026-12-08 (fal.ai/models/alibaba/happy-wan/*/api): 2–45 s, 480p · 720p · 1080p, audio on or off, references named
// «Image 1», «Video 1», «Audio 1» in the prompt.

import { ProviderError } from "./providers/common";

export interface HappyWanRef {
  kind: string;
  role: string;
}

type HappyWanInput = { modelId: string; settings: Record<string, unknown>; prompt: string; refs: HappyWanRef[]; urls: string[] };

const BASE = "alibaba/happy-wan";
const RESOLUTIONS = ["480p", "720p", "1080p"];
const resolution = (s: Record<string, unknown>) => (RESOLUTIONS.includes(String(s.resolution)) ? String(s.resolution) : "720p");
const seconds = (s: Record<string, unknown>) => Math.max(2, Math.min(45, Math.round(Number(s.duration) || 5)));

export function happyWanRequest(o: HappyWanInput): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (!prompt) throw new ProviderError("rejected", "اكتب وصف الفيديو.", "happy wan: no prompt");
  const common = { prompt, resolution: resolution(s), duration: seconds(s), audio: s.audio !== false };
  const at = (role: string) => o.refs.findIndex((r) => r.role === role);
  const of = (kind: string) => o.refs.flatMap((r, i) => (r.kind === kind ? [o.urls[i]] : []));
  if (at("first_frame") >= 0 || at("last_frame") >= 0) {
    const first = o.urls[at("first_frame")] ?? o.urls[0];
    const last = at("last_frame") >= 0 ? o.urls[at("last_frame")] : null;
    return { model: `${BASE}/image-to-video`, input: { ...common, start_image_url: first, ...(last ? { end_image_url: last } : {}) } };
  }
  if (o.refs.length) {
    const [images, videos, audios] = [of("image"), of("video"), of("audio")];
    return {
      model: `${BASE}/reference-to-video`,
      input: {
        ...common,
        aspect_ratio: String(s.ratio || "16:9"),
        ...(images.length ? { reference_image_urls: images } : {}),
        ...(videos.length ? { reference_video_urls: videos } : {}),
        ...(audios.length ? { reference_audio_urls: audios } : {}),
      },
    };
  }
  return { model: `${BASE}/text-to-video`, input: { ...common, aspect_ratio: String(s.ratio || "16:9") } };
}

/** «تعديل فيديو»: the first video is the clip (Video 1); the other videos follow as Video 2…; edit also takes pictures and sounds. */
export function happyWanEditRequest(o: HappyWanInput): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  if (!prompt) throw new ProviderError("rejected", "اكتب التعديل.", "happy wan edit: no prompt");
  const videos = o.refs.flatMap((r, i) => (r.kind === "video" ? [o.urls[i]] : []));
  if (!videos.length) throw new ProviderError("rejected", "أضف الفيديو اللي تبي تعدّله.", "happy wan edit: no video reference");
  const [clip, ...more] = videos;
  const common = { prompt, video_url: clip, resolution: resolution(s), audio: s.audio !== false, ...(more.length ? { reference_video_urls: more } : {}) };
  if (s.task === "extend") return { model: `${BASE}/extend-video`, input: { ...common, duration: seconds(s) } };
  const images = o.refs.flatMap((r, i) => (r.kind === "image" ? [o.urls[i]] : []));
  const audios = o.refs.flatMap((r, i) => (r.kind === "audio" ? [o.urls[i]] : []));
  return {
    model: `${BASE}/edit-video`,
    input: { ...common, ...(images.length ? { reference_image_urls: images } : {}), ...(audios.length ? { reference_audio_urls: audios } : {}) },
  };
}
