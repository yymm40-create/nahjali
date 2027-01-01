// MAGI-2.5 (Sand AI): what is asked for, and how each of the two partners that serve it wants it written. Pure: nothing is sent
// here (providers/sand.ts sends it). Schemas checked 2027-01-01 on both partners' API pages. They differ in three places:
//  • an edit takes reference sounds at the first partner only, a continuation takes any reference there only: with them, the
//    request has no second way (`secondBody` → null);
//  • a continuation comes back as the new part alone from the first, and joined to the clip from the second;
//  • from a start frame, the first is asked for «adaptive» and the second for nothing (both follow the picture's shape).

import { MAGI_MAX_AUDIOS, MAGI_MAX_IMAGES, MAGI_MAX_VIDEOS, MAGI_PROMPT_MAX, MAGI_RATIOS, magiSec, magiTask } from "@config/jawad/magi-2-5";
import { ProviderError } from "./providers/common";

interface Refs {
  images: string[];
  videos: string[];
  audios: string[];
}
export type MagiAsk = { prompt: string; audio: boolean } & (
  | { kind: "text"; duration: number; ratio: string }
  | { kind: "image"; duration: number; first: string; last?: string }
  | ({ kind: "reference"; duration: number; ratio: string } & Refs)
  | { kind: "edit"; video: string; images: string[]; audios: string[] }
  | { kind: "extend"; video: string; images: string[]; audios: string[]; duration: number; direction: "forward" | "backward" }
);

type Input = { settings: Record<string, unknown>; prompt: string; refs: { kind: string; role: string }[]; urls: string[] };

function promptOf(text: string, empty: string) {
  const prompt = text.trim();
  if (!prompt) throw new ProviderError("rejected", empty, "magi: no prompt");
  if (prompt.length > MAGI_PROMPT_MAX) throw new ProviderError("rejected", `البرومبت طويل على MAGI-2.5 (${prompt.length} حرف، والحد ${MAGI_PROMPT_MAX}). قصّره وجرّب.`, "magi: prompt too long");
  return prompt;
}
const urlsOf = (o: Input, kind: string) => o.refs.flatMap((r, i) => (r.kind === kind ? [o.urls[i]] : []));

/** «MAGI-2.5»: from text, a first frame (and a last), or references. */
export function magiAsk(o: Input): MagiAsk {
  const common = { prompt: promptOf(o.prompt, "اكتب وصف الفيديو."), audio: o.settings.audio !== false, duration: magiSec(o.settings) };
  const at = (role: string) => o.refs.findIndex((r) => r.role === role);
  const first = at("first_frame");
  if (first >= 0) {
    const last = at("last_frame");
    return { ...common, kind: "image", first: o.urls[first], ...(last >= 0 ? { last: o.urls[last] } : {}) };
  }
  const ratio = MAGI_RATIOS.includes(String(o.settings.ratio)) ? String(o.settings.ratio) : "16:9";
  const refs = { images: urlsOf(o, "image").slice(0, MAGI_MAX_IMAGES), videos: urlsOf(o, "video").slice(0, MAGI_MAX_VIDEOS), audios: urlsOf(o, "audio").slice(0, MAGI_MAX_AUDIOS) };
  if (refs.images.length + refs.videos.length + refs.audios.length) return { ...common, kind: "reference", ratio, ...refs };
  return { ...common, kind: "text", ratio };
}

/** «MAGI-2.5 · تعديل وتكملة»: one clip, changed or continued. */
export function magiEditAsk(o: Input): MagiAsk {
  const prompt = promptOf(o.prompt, "اكتب وش يتغير أو وش يصير بعد المقطع.");
  const [video] = urlsOf(o, "video");
  if (!video) throw new ProviderError("rejected", "أضف المقطع.", "magi edit: no video");
  const common = { prompt, audio: o.settings.audio !== false, video, images: urlsOf(o, "image").slice(0, MAGI_MAX_IMAGES), audios: urlsOf(o, "audio").slice(0, MAGI_MAX_AUDIOS) };
  if (magiTask(o.settings) === "extend") return { ...common, kind: "extend", duration: magiSec(o.settings), direction: o.settings.direction === "backward" ? "backward" : "forward" };
  return { ...common, kind: "edit" };
}

type Body = { endpoint: string; input: Record<string, unknown> };
const some = (key: string, list: string[]) => (list.length ? { [key]: list } : {});

/** As the first partner takes it. */
export function firstBody(a: MagiAsk): Body {
  const common = { prompt: a.prompt, resolution: "1080p", generate_audio: a.audio };
  const at = (name: string, input: Record<string, unknown>) => ({ endpoint: `sand/magi-2.5/${name}`, input: { ...common, ...input } });
  switch (a.kind) {
    case "text":
      return at("text-to-video", { duration: a.duration, aspect_ratio: a.ratio });
    case "image":
      return at("image-to-video", { duration: a.duration, aspect_ratio: "adaptive", image_url: a.first, ...(a.last ? { end_image_url: a.last } : {}) });
    case "reference":
      return at("reference-to-video", { duration: a.duration, aspect_ratio: a.ratio, ...some("image_urls", a.images), ...some("video_urls", a.videos), ...some("audio_urls", a.audios) });
    case "edit":
      return at("video-edit", { video_urls: [a.video], ...some("image_urls", a.images), ...some("audio_urls", a.audios) });
    case "extend":
      return at("video-extension", { video_urls: [a.video], extension_mode: a.direction, duration: a.duration, ...some("image_urls", a.images), ...some("audio_urls", a.audios) });
  }
}

/** As the second partner takes it; null when it cannot take all of it (never sent with a part missing). */
export function secondBody(a: MagiAsk): Body | null {
  const common = { prompt: a.prompt, generate_audio: a.audio };
  const at = (name: string, input: Record<string, unknown>) => ({ endpoint: `sand-ai/magi-2.5/${name}`, input: { ...common, ...input } });
  switch (a.kind) {
    case "text":
      return at("text-to-video", { duration: a.duration, aspect_ratio: a.ratio });
    case "image":
      return at("image-to-video", { duration: a.duration, image: a.first, ...(a.last ? { last_image: a.last } : {}) });
    case "reference":
      return at("reference-to-video", { duration: a.duration, aspect_ratio: a.ratio, ...some("reference_images", a.images), ...some("reference_videos", a.videos), ...some("reference_audios", a.audios) });
    case "edit":
      return a.audios.length ? null : at("video-edit", { video: a.video, ...some("reference_images", a.images) });
    case "extend":
      return a.audios.length || a.images.length ? null : at("video-extend", { video: a.video, direction: a.direction, duration: a.duration });
  }
}
