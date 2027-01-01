// Seedance video generation through BytePlus ModelArk (create a task, then poll it). Server only: the key
// never reaches the browser. API: POST/GET {base}/contents/generations/tasks (docs.byteplus.com, ModelArk
// "Create / Retrieve a video generation task", checked 2026-10).

import { AD_REF_VIDEO_PROMPT } from "@config/film-ad";
import { randomUUID } from "crypto";
import { VIDEO_FILES, VIDEO_MODELS, type VideoModel, type VideoResolution } from "@config/film";
import { realFaceSubmit, realFaceTask } from "@/lib/jawad/server/providers/realface";
import { falSubmit, falTask } from "@/lib/jawad/server/providers/fal";
import { pixverseV7Request } from "@/lib/jawad/server/pixverse-v7";
import { PV7_BASE } from "@config/jawad/pixverse-v7";
import { kling4Request } from "@/lib/jawad/server/kling4";
import { kling45FinalRequest, kling45Request } from "@/lib/jawad/server/kling45";
import { K45_BASE } from "@config/jawad/kling45";
import { magiAsk, type MagiAsk } from "@/lib/jawad/server/magi";
import { sandPartner, sandSubmit, sandTask } from "@/lib/jawad/server/providers/sand";
import { MAGI_PARTNER_USD, magiRefName } from "@config/jawad/magi-2-5";

export const ARK_BASE_URL = (process.env.ARK_BASE_URL || "https://ark.ap-southeast.bytepluses.com/api/v3").replace(/\/+$/, "");

export function arkHeaders() {
  // ARK_API_KEY is the documented name; the owner's Vercel project stores it as seedance_api
  const key = process.env.ARK_API_KEY || process.env.seedance_api || process.env.SEEDANCE_API;
  if (!key) throw new Error("مفتاح BytePlus (ARK_API_KEY) مو موجود في إعدادات Vercel لهذا المشروع، أو انضاف بعد آخر نشر. أضفه لبيئة Production وانشر من جديد.");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/** The model ID can be overridden per environment when BytePlus rolls out a newer dated ID. */
const modelId = (m: VideoModel) =>
  (m === "seedance-2.5" ? process.env.ARK_MODEL_SEEDANCE_25 : m === "seedance-2.0" ? process.env.ARK_MODEL_SEEDANCE_20 : undefined) || VIDEO_MODELS[m].modelId;

/** One ModelArk request (also used by JAWAD AI's video studio, src/lib/jawad/server/providers/modelark.ts). */
export async function arkCall(path: string, init?: RequestInit) {
  const res = await fetch(`${ARK_BASE_URL}${path}`, { ...init, headers: arkHeaders(), cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = body?.error;
    throw new Error(`Seedance ${res.status}: ${e?.message ?? e?.code ?? body?.message ?? "request failed"}`);
  }
  return body as Record<string, unknown>;
}

export interface VideoRequest {
  model: VideoModel;
  prompt: string;
  /** Short-lived URLs of the reference images, in <<<image_n>>> order. */
  imageUrls: string[];
  /** Short-lived URLs of reference audio (the shot's spoken dialogue): the model lip-syncs to it and keeps it. */
  audioUrls?: string[];
  /** Short-lived URLs of reference videos, in <<<video_n>>> order: an ad's reference ad (recreated shot for shot), or a
   * generation's recorded «📐 تخطيط الفيديو» (its camera, cuts and blocking only — the prompt already says so), then the
   * videos of the real people its characters are drawn from («🎥 فيديو الشخص», who they are only — the prompt says so too). */
  videoUrls?: string[];
  /** what the reference video is: «ad» (the default) adds the recreate-the-ad instruction, «plan» and «person» add nothing more */
  videoKind?: "ad" | "plan" | "person";
  durationSec: number;
  ratio: string;
  generateAudio: boolean;
  resolution: VideoResolution;
  /** «ستوديو الأنمي»: imageUrls are the start frame and (if two) the end frame of the shot, not references */
  frames?: boolean;
}

/** A task of «Seedance وجه واقعي» carries this prefix, so it is followed at its own provider. */
const REAL_FACE = "rf:";

/** A task of Wan 3.0 carries this prefix (followed on fal's queue). */
const WAN = "wan:";
const WAN_APP = "alibaba/wan-3.0";
/** A task of HappyWan («هابي وان», Wan 3.0's successor) carries this prefix (followed on fal's queue too). */
const HAPPY_WAN = "hw:";
const HAPPY_WAN_APP = "alibaba/happy-wan";

/**
 * Wan 3.0's (or HappyWan's) request for a film shot: references (pictures and the shot's voice) when there are any, else
 * from the text. Both take the same input on fal; HappyWan goes longer (45 s) and takes more pictures.
 */
export function wanFilmRequest(r: VideoRequest): { model: string; input: Record<string, unknown> } {
  const happy = r.model === "happy-wan";
  const app = happy ? HAPPY_WAN_APP : WAN_APP;
  const cap = VIDEO_MODELS[happy ? "happy-wan" : "wan-3.0"];
  // the references are named «Image 1», «Audio 1» … at Wan (the director writes <<<image_n>>>)
  const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, (_m, kind: string, n: string) => `${kind[0].toUpperCase()}${kind.slice(1).toLowerCase()} ${n}`);
  const images = r.imageUrls.slice(0, cap.maxImages);
  const audios = r.audioUrls ?? [];
  // «📣 إعلان»: the reference ad's own video, recreated shot for shot (config/film-ad.ts)
  const videos = (r.videoUrls ?? []).slice(0, VIDEO_FILES[happy ? "happy-wan" : "wan-3.0"]);
  const common = { prompt: videos.length && (r.videoKind ?? "ad") === "ad" ? `${prompt}\n\n${AD_REF_VIDEO_PROMPT}` : prompt, duration: Math.max(2, Math.min(cap.maxSeconds, Math.round(r.durationSec))), resolution: r.resolution, aspect_ratio: r.ratio || "16:9", audio: r.generateAudio };
  if (!images.length && !audios.length && !videos.length) return { model: `${app}/text-to-video`, input: common };
  return { model: `${app}/reference-to-video`, input: { ...common, ...(images.length ? { reference_image_urls: images } : {}), ...(videos.length ? { reference_video_urls: videos } : {}), ...(audios.length ? { reference_audio_urls: audios } : {}) } };
}

/** A task of PixVerse V7 carries this prefix (followed on fal's queue). */
const PV7 = "pv7:";

/**
 * PixVerse V7's request for a film shot: the director's <<<image_n>>> become «@image1»… (the provider's names), the
 * pictures, the shot's voice and an ad's reference video go as references, else it is text to video.
 */
export function pixverseFilmRequest(r: VideoRequest): { model: string; input: Record<string, unknown> } {
  const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, (_m, kind: string, n: string) => `@${kind.toLowerCase()}${n}`);
  const images = r.imageUrls.slice(0, VIDEO_MODELS["pixverse-v7"].maxImages);
  const audios = (r.audioUrls ?? []).slice(0, 5);
  const videos = (r.videoUrls ?? []).slice(0, VIDEO_FILES["pixverse-v7"]);
  const refs = [...images.map(() => ({ kind: "image", role: "reference" })), ...videos.map(() => ({ kind: "video", role: "reference" })), ...audios.map(() => ({ kind: "audio", role: "reference" }))];
  return pixverseV7Request({
    modelId: "pixverse-v7",
    settings: { resolution: r.resolution, duration: Math.round(r.durationSec), ratio: r.ratio || "16:9", audio: r.generateAudio },
    prompt: videos.length && (r.videoKind ?? "ad") === "ad" ? `${prompt}\n\n${AD_REF_VIDEO_PROMPT}` : prompt,
    refs,
    urls: [...images, ...videos, ...audios],
  });
}

/** Tasks of Kling 4.0 and Kling 4.5 carry these prefixes (followed on fal's queue). */
const KLING4 = "k4:";
const KLING45 = "k45:";

/**
 * Kling's request for a film shot. 4.0: the director's <<<image_n>>> become «@Image1»… and the pictures go as references
 * (no reference sound). 4.5: no pictures at all, so the <<<…>>> marks leave the prompt (the director wrote each one out in
 * words), 480p is the draft and anything higher is 1080p; `draftId` finishes a 480p draft as the same shot at 1080p.
 */
export function klingFilmRequest(r: VideoRequest & { draftId?: string }): { model: string; input: Record<string, unknown> } {
  const sec = Math.round(r.durationSec);
  if (r.model === "kling-4.5") {
    if (r.draftId) return kling45FinalRequest({ modelId: K45_BASE, settings: { draftId: r.draftId }, prompt: "", refs: [], urls: [] });
    const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, "").replace(/[ \t]{2,}/g, " ").trim();
    // «ستوديو الأنمي»: a start frame (and an end frame) → image-to-video, the shape following the pictures
    const frames = r.frames ? r.imageUrls.slice(0, 2) : [];
    return kling45Request({ modelId: K45_BASE, settings: { duration: sec, resolution: r.resolution === "480p" ? "480p" : "1080p", ratio: r.ratio || "16:9" }, prompt, refs: frames.map((_, i) => ({ kind: "image", role: i ? "last_frame" : "first_frame" })), urls: frames });
  }
  const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, (_m, kind: string, n: string) => `@${kind[0].toUpperCase()}${kind.slice(1).toLowerCase()}${n}`);
  const images = r.imageUrls.slice(0, VIDEO_MODELS["kling-4"].maxImages);
  return kling4Request({
    modelId: "kling/v4/text-to-video",
    settings: { duration: Math.max(3, Math.min(30, sec)), resolution: r.resolution === "1080p" ? "1080p" : "720p", ratio: ["16:9", "9:16", "1:1", "21:9"].includes(r.ratio) ? r.ratio : "16:9" },
    prompt,
    refs: images.map(() => ({ kind: "image", role: "reference" })),
    urls: images,
  });
}

/** A task of MAGI-2.5 carries this prefix (then which of its two partners took it: providers/sand.ts). */
const MAGI = "magi:";

/**
 * MAGI-2.5's request for a film shot: the director's <<<image_n>>> become «@image_1»…; a start frame (and an end frame), or
 * the pictures, the shot's voices and its reference videos, else the text alone. Always 1080p.
 */
export function magiFilmAsk(r: VideoRequest): MagiAsk {
  const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, (_m, kind: string, n: string) => `@${magiRefName(kind.toLowerCase(), Number(n))}`);
  const videos = r.frames ? [] : (r.videoUrls ?? []).slice(0, VIDEO_FILES["magi-2.5"]);
  const audios = r.frames ? [] : (r.audioUrls ?? []);
  const images = r.imageUrls.slice(0, r.frames ? 2 : VIDEO_MODELS["magi-2.5"].maxImages);
  return magiAsk({
    settings: { duration: r.durationSec, ratio: r.ratio || "16:9", audio: r.generateAudio },
    prompt: videos.length && (r.videoKind ?? "ad") === "ad" ? `${prompt}\n\n${AD_REF_VIDEO_PROMPT}` : prompt,
    refs: [...images.map((_, i) => ({ kind: "image", role: r.frames ? (i ? "last_frame" : "first_frame") : "reference" })), ...videos.map(() => ({ kind: "video", role: "reference" })), ...audios.map(() => ({ kind: "audio", role: "reference" }))],
    urls: [...images, ...videos, ...audios],
  });
}

/** Starts a generation and returns the provider's task ID. */
export async function createVideoTask(r: VideoRequest & { draftId?: string }): Promise<string> {
  if (r.model === "magi-2.5") return MAGI + (await sandSubmit(magiFilmAsk(r), randomUUID())).id;
  if (r.model === "kling-4" || r.model === "kling-4.5") {
    const { model, input } = klingFilmRequest(r);
    return (r.model === "kling-4" ? KLING4 : KLING45) + (await falSubmit(model, input));
  }
  if (r.model === "pixverse-v7") {
    const { model, input } = pixverseFilmRequest(r);
    return PV7 + (await falSubmit(model, input));
  }
  if (r.model === "wan-3.0" || r.model === "happy-wan") {
    const { model, input } = wanFilmRequest(r);
    return (r.model === "happy-wan" ? HAPPY_WAN : WAN) + (await falSubmit(model, input));
  }
  if (r.model === "seedance-real-face") {
    // the references are named @image1, @audio1 … at this provider (the director writes <<<image_n>>>)
    const prompt = r.prompt.replace(/<<<\s*(image|audio|video)_(\d+)\s*>>>/gi, (_m, kind: string, n: string) => `@${kind.toLowerCase()}${n}`);
    const id = await realFaceSubmit("bytedance/seedance-2.5/reference-to-video", {
      prompt,
      duration: Math.max(4, Math.min(30, Math.round(r.durationSec))),
      resolution: r.resolution,
      aspect_ratio: r.ratio || "16:9",
      generate_audio: r.generateAudio,
      ...(r.imageUrls.length ? { image_urls: r.imageUrls } : {}),
      ...(r.audioUrls?.length ? { audio_urls: r.audioUrls } : {}),
    }, randomUUID());
    return REAL_FACE + id;
  }
  const content: Record<string, unknown>[] = [{ type: "text", text: r.prompt }];
  // «ستوديو الأنمي»: a start frame (and an end frame) instead of references
  r.imageUrls.forEach((url, i) => content.push({ type: "image_url", image_url: { url }, role: r.frames ? (i ? "last_frame" : "first_frame") : "reference_image" }));
  for (const url of r.audioUrls ?? []) content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
  // «📐 تخطيط الفيديو»: the recorded plan as <<<video_1>>> (ModelArk's reference video)
  for (const url of (r.videoUrls ?? []).slice(0, VIDEO_FILES[r.model])) content.push({ type: "video_url", video_url: { url }, role: "reference_video" });
  const body = await arkCall("/contents/generations/tasks", {
    method: "POST",
    body: JSON.stringify({
      model: modelId(r.model),
      content,
      duration: r.durationSec,
      ratio: r.ratio || "16:9",
      resolution: r.resolution,
      generate_audio: r.generateAudio,
      watermark: false,
    }),
  });
  if (typeof body.id !== "string" || !body.id) throw new Error("Seedance: no task id in the reply");
  return body.id;
}

export interface VideoTask {
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "expired" | "unknown";
  /** Valid for 24 hours only: the file must be copied to our storage right away. */
  videoUrl: string | null;
  error: string | null;
  tokens: number | null;
  /** Kling 4.5: a 480p result's id, finished at 1080p later as the same shot («اعتمد بـ1080p») */
  draftId?: string | null;
  /** MAGI-2.5: what the partner that made it takes for a second, in dollars */
  paidPerSecond?: number;
}

export async function getVideoTask(taskId: string): Promise<VideoTask> {
  if (taskId.startsWith(KLING4) || taskId.startsWith(KLING45)) {
    const k45 = taskId.startsWith(KLING45);
    const t = await falTask(k45 ? K45_BASE : "kling/v4", taskId.slice((k45 ? KLING45 : KLING4).length));
    return { status: t.status, videoUrl: t.videoUrl, error: t.error, tokens: null, draftId: t.draftId ?? null };
  }
  if (taskId.startsWith(MAGI)) {
    const id = taskId.slice(MAGI.length);
    const t = await sandTask(id);
    return { status: t.status, videoUrl: t.videoUrl, error: t.moderated ? "رفض فحص المحتوى هذا الفيديو. عدّل البرومبت أو المراجع وجرّب." : t.error && `magi ${sandPartner(id)} ${t.error}`, tokens: null, paidPerSecond: MAGI_PARTNER_USD[sandPartner(id)] };
  }
  if (taskId.startsWith(PV7)) {
    const t = await falTask(PV7_BASE, taskId.slice(PV7.length));
    return { status: t.status, videoUrl: t.videoUrl, error: t.error, tokens: null };
  }
  if (taskId.startsWith(WAN) || taskId.startsWith(HAPPY_WAN)) {
    const happy = taskId.startsWith(HAPPY_WAN);
    const t = await falTask(happy ? HAPPY_WAN_APP : WAN_APP, taskId.slice((happy ? HAPPY_WAN : WAN).length));
    return { status: t.status, videoUrl: t.videoUrl, error: t.error, tokens: null };
  }
  if (taskId.startsWith(REAL_FACE)) {
    const t = await realFaceTask(taskId.slice(REAL_FACE.length));
    return { status: t.status, videoUrl: t.videoUrl, error: t.moderated ? "رفض الفحص هذا الفيديو (وجه أو محتوى غير مسموح)." : t.error, tokens: null };
  }
  const body = await arkCall(`/contents/generations/tasks/${encodeURIComponent(taskId)}`);
  const s = String(body.status ?? "").toLowerCase();
  const status = (["queued", "running", "succeeded", "failed", "cancelled", "expired"].includes(s) ? s : s === "canceled" ? "cancelled" : "unknown") as VideoTask["status"];
  const content = (body.content ?? {}) as Record<string, unknown>;
  const err = (body.error ?? null) as Record<string, unknown> | null;
  const usage = (body.usage ?? {}) as Record<string, unknown>;
  const tokens = Number(usage.completion_tokens ?? usage.total_tokens ?? NaN);
  return {
    status,
    videoUrl: typeof content.video_url === "string" ? content.video_url : null,
    error: err ? String(err.message ?? err.code ?? "failed") : null,
    tokens: Number.isFinite(tokens) ? tokens : null,
  };
}
