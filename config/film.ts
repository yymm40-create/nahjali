// Film branch settings. Edit freely.
// Spending caps (USD) are edited from /admin/film and stored in the database (film_settings).

import { LESSON_BRIEF, LESSON_SECONDS } from "./film-lesson";
import { MAGI_SECOND_USD } from "./jawad/magi-2-5";
import { AD_BRIEF, AD_SECONDS } from "./film-ad";

/** The film branch's stages, in order. */
export const FILM_STAGES = [
  { key: "screenwriter", label: "السيناريست", icon: "✍️" },
  { key: "sheets", label: "صانع الشيت", icon: "🎨" },
  { key: "director", label: "المخرج", icon: "🎥" },
  { key: "voices", label: "الأصوات", icon: "🎙️" },
  { key: "done", label: "التنزيل", icon: "📦" },
] as const;

export type FilmStage = (typeof FILM_STAGES)[number]["key"];

/** Video models (both through BytePlus ModelArk). 2.5 is the default per the course's «المخرج الخارق» appendix B. */
export const VIDEO_MODELS = {
  "seedance-2.5": { label: "Seedance 2.5", maxSeconds: 30, maxImages: 30, modelId: "dreamina-seedance-2-5-260628" },
  "seedance-2.0": { label: "Seedance 2.0", maxSeconds: 15, maxImages: 9, modelId: "dreamina-seedance-2-0-260128" },
  // «Seedance وجه واقعي»: Seedance 2.5 through the partner that accepts real faces (src/lib/jawad/server/providers/realface.ts),
  // for realistic scenes with real people — much dearer than the others
  "seedance-real-face": { label: "Seedance وجه واقعي", maxSeconds: 30, maxImages: 30, modelId: "seedance-2.5-real-face" },
  // Wan 3.0 (Alibaba, on fal.ai, src/lib/jawad/server/wan.ts): much cheaper than Seedance 2.5, strong animation, up to 30 s in
  // one pass; references: up to 10 pictures and 15 s of sound in all
  "wan-3.0": { label: "Wan 3.0", maxSeconds: 30, maxImages: 10, modelId: "alibaba/wan-3.0/reference-to-video" },
  // «هابي وان» HappyWan (Alibaba, on fal.ai; Wan 3.0's successor, 7 December 2026): up to 45 s in one pass with its own
  // sound, references: up to 50 pictures, 10 sounds (45 s in all) and 10 videos (45 s in all); priced like Wan 3.0
  "happy-wan": { label: "HappyWan", maxSeconds: 45, maxImages: 50, modelId: "alibaba/happy-wan/reference-to-video" },
  // PixVerse V7 (on fal.ai, config/jawad/pixverse-v7.ts): a whole minute in one pass with its own sound, the cheapest per
  // second here; references: up to 30 pictures, 5 sounds (30 s in all) and 5 videos (30 s in all), named @image1…; the
  // prompt is held to 2,048 UTF-8 bytes (the owner, 15 December 2026: «مدة دقيقة ببيكس فيرس في ٧»)
  "pixverse-v7": { label: "PixVerse V7", maxSeconds: 60, maxImages: 30, modelId: "pixverse/v7/reference-to-video" },
  // Kling 4.0 (Kuaishou, on fal.ai, config/jawad/generators.ts): 3–30 s, 720p or 1080p (480p is sent as 720p), up to 10
  // reference pictures named @Image1…; no reference sound (the owner, 20 December 2026: «خل كل المولدات مب بس كلنق»)
  "kling-4": { label: "Kling 4.0", maxSeconds: 30, maxImages: 10, modelId: "kling/v4/reference-to-video" },
  // Kling 4.5 (fal «kling/v4.5-preview», config/jawad/kling45.ts): the engine of anime studios; 3–45 s, a cheap 480p draft
  // finished later at 1080p as the same shot, no sound, and NO reference pictures (the characters are written in words)
  "kling-4.5": { label: "Kling 4.5", maxSeconds: 45, maxImages: 0, modelId: "kling/v4.5-preview/text-to-video" },
  // MAGI-2.5 (Sand AI, config/jawad/magi-2-5.ts; 1 January 2027): 4–30 s, always 1080p, with its own sound; references: up to
  // 50 pictures, 10 sounds and 10 videos (30 s in all each), named @image_1…, none of them billed
  "magi-2.5": { label: "MAGI-2.5", maxSeconds: 30, maxImages: 50, modelId: "sand-ai/magi-2.5" },
} as const;
export type VideoModel = keyof typeof VIDEO_MODELS;

/** The reference sound each generator accepts, in all: seconds (config/jawad/generators.ts holds the full schemas). */
export const VOICE_TRACK_LIMIT: Record<VideoModel, { minSec: number; maxSec: number }> = {
  // ModelArk: 2–30 s on 2.5, 2–15 s on 2.0
  "seedance-2.5": { minSec: 2, maxSec: 30 },
  "seedance-2.0": { minSec: 2, maxSec: 15 },
  // the real-face partner's 2.5: audio references up to 30 s in all
  "seedance-real-face": { minSec: 2, maxSec: 30 },
  // Wan 3.0's reference sounds: 15 s in all (fal's schema)
  "wan-3.0": { minSec: 1, maxSec: 15 },
  // HappyWan's reference sounds: each 2–45 s, 45 s in all (fal's schema)
  "happy-wan": { minSec: 2, maxSec: 45 },
  // PixVerse V7's reference sounds: each 3–30 s, 30 s in all (fal's schema)
  "pixverse-v7": { minSec: 3, maxSec: 30 },
  // Kling takes no reference sound: the voices are laid on the video in the edit
  "kling-4": { minSec: 0, maxSec: 0 },
  "kling-4.5": { minSec: 0, maxSec: 0 },
  // MAGI-2.5's reference sounds: each 2–30 s, 30 s in all
  "magi-2.5": { minSec: 2, maxSec: 30 },
};
/** How many reference sounds each takes in one request (the same schemas). */
export const VOICE_FILES: Record<VideoModel, number> = { "seedance-2.5": 10, "seedance-2.0": 3, "seedance-real-face": 10, "wan-3.0": 5, "happy-wan": 10, "pixverse-v7": 5, "kling-4": 0, "kling-4.5": 0, "magi-2.5": 10 };
/** How many reference videos each takes in one request (the same schemas; HappyWan's own is 10, the site sends 5 at most). */
export const VIDEO_FILES: Record<VideoModel, number> = { "seedance-2.5": 10, "seedance-2.0": 3, "seedance-real-face": 10, "wan-3.0": 5, "happy-wan": 5, "pixverse-v7": 5, "kling-4": 0, "kling-4.5": 0, "magi-2.5": 10 };

/**
 * The film's assistants read the generators' limits from VIDEO_MODELS, never from a number written into their prompts (the
 * owner, 17 December 2026: «الاسئلة اللي تنسأل العميل تتحدث مع الادوات والمولدات الجديدة… مثل ان بيكس فيرس يوصل لدقيقة»).
 * Adding a model or raising its maxSeconds above updates the screenwriter's length question and the director's facts.
 */
const OFFERED_MODELS = (Object.keys(VIDEO_MODELS) as VideoModel[]).filter((m) => m !== "seedance-real-face");
const AR_DIGITS = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
/** The longest one-pass generation on offer, and the model that makes it. */
export const LONGEST_MODEL: VideoModel = OFFERED_MODELS.reduce((a, b) => (VIDEO_MODELS[b].maxSeconds > VIDEO_MODELS[a].maxSeconds ? b : a));
/** The length question's options, one per distinct longest length (longest first), then «قسّمها». */
export const LENGTH_OPTIONS_AR: string[] = [
  ...[...new Set(OFFERED_MODELS.map((m) => VIDEO_MODELS[m].maxSeconds))]
    .sort((a, b) => b - a)
    .map((sec) => `كل توليد ${AR_DIGITS(sec)} ثانية كاملة (${OFFERED_MODELS.filter((m) => VIDEO_MODELS[m].maxSeconds === sec).map((m) => VIDEO_MODELS[m].label).join(" أو ")})`),
  "قسّمها على خريطة توليدات أقصر حسب القصة",
];
/** Every generator on offer with its one-pass length and picture references, in English for the assistants. */
export const VIDEO_LIMITS_EN = OFFERED_MODELS.map((m) =>
  VIDEO_MODELS[m].maxImages
    ? `- ${VIDEO_MODELS[m].label} ("${m}"): up to ${VIDEO_MODELS[m].maxSeconds} s in one generation, up to ${VIDEO_MODELS[m].maxImages} reference images.`
    : `- ${VIDEO_MODELS[m].label} ("${m}"): up to ${VIDEO_MODELS[m].maxSeconds} s in one generation, NO reference images and no sound: every character, place and object is described fully in words in the prompt.`,
).join("\n");

/** Output qualities the client chooses from on the generation page (cost grows with the picture size). */
export const VIDEO_RESOLUTIONS = {
  "480p": { label: "480p", hint: "للتجربة والمسودات", width: 854, height: 480 },
  "720p": { label: "720p (HD)", hint: "متوازن للجوال", width: 1280, height: 720 },
  "1080p": { label: "1080p (Full HD)", hint: "أعلى جودة", width: 1920, height: 1080 },
} as const;
export type VideoResolution = keyof typeof VIDEO_RESOLUTIONS;
/** Qualities users can pick for both Seedance models. */
export const VIDEO_OPEN_RESOLUTIONS: readonly VideoResolution[] = ["480p", "720p", "1080p"];
export const DEFAULT_VIDEO_RESOLUTION: VideoResolution = "480p";
/** A generator that makes one quality only, whatever was picked (MAGI-2.5: 1080p). */
const ONE_RESOLUTION: Partial<Record<VideoModel, VideoResolution>> = { "magi-2.5": "1080p" };
export const onlyResolution = (m: VideoModel): VideoResolution | undefined => ONE_RESOLUTION[m];

/**
 * Video cost. BytePlus bills Seedance by output tokens ≈ width × height × 24 fps × seconds ÷ 1024, at a price
 * per 1M tokens that depends on the model and the quality (owner's ModelArk console, "without video input").
 */
const magiPerMillion = (w: number, h: number) => (MAGI_SECOND_USD * 1024 * 1_000_000) / (w * h * 24);
export const VIDEO_PRICE_PER_MILLION_TOKENS: Record<VideoModel, Record<VideoResolution, number>> = {
  "seedance-2.0": { "480p": 7, "720p": 7, "1080p": 7.7 },
  "seedance-2.5": { "480p": 10.7, "720p": 10.7, "1080p": 11.7 },
  // billed per second by the partner ($0.206 · $0.45 · $1.1 a second, config/jawad/generators.ts), written here per
  // million of the same token count so the film maker's estimate stays one formula
  "seedance-real-face": { "480p": 21.45, "720p": 20.84, "1080p": 22.64 },
  // fal bills Wan per second ($0.05 · $0.10 · $0.20, config/jawad/generators.ts), written the same way
  "wan-3.0": { "480p": 5.21, "720p": 4.63, "1080p": 4.12 },
  // fal bills HappyWan per second at Wan 3.0's prices ($0.05 · $0.10 · $0.20, config/jawad/generators.ts)
  "happy-wan": { "480p": 5.21, "720p": 4.63, "1080p": 4.12 },
  // fal bills PixVerse V7 per second ($0.03552 · $0.07104 · $0.14208, config/jawad/pixverse-v7.ts), written the same way
  "pixverse-v7": { "480p": 3.7, "720p": 3.29, "1080p": 2.93 },
  // fal bills Kling 4.0 per second ($0.157 at 720p, $0.235 at 1080p; 480p is made at 720p), written the same way
  "kling-4": { "480p": 16.34, "720p": 7.27, "1080p": 4.84 },
  // fal bills Kling 4.5 per second ($0.066 for the 480p draft, $0.246 at 1080p; 720p is made at 1080p), written the same way
  "kling-4.5": { "480p": 6.87, "720p": 11.39, "1080p": 5.07 },
  // MAGI-2.5 is billed per second ($0.08, config/jawad/magi-2-5.ts) and made at 1080p whatever is picked: the same dollar a
  // second in every row
  "magi-2.5": { "480p": magiPerMillion(854, 480), "720p": magiPerMillion(1280, 720), "1080p": magiPerMillion(1920, 1080) },
};

/** Kling 4.0 and 4.5 (fal.ai): their tasks are followed on fal; 4.5 takes no pictures and makes no sound. */
export const KLING_MODELS: readonly VideoModel[] = ["kling-4", "kling-4.5"];
export const isKling = (m: string | null | undefined): boolean => KLING_MODELS.includes(m as VideoModel);

/** The fal.ai Wan models (Wan 3.0 and HappyWan): they take an ad's reference video, and their tasks are followed on fal. */
export const FAL_WAN_MODELS: readonly VideoModel[] = ["wan-3.0", "happy-wan", "pixverse-v7"];
export const isFalWan = (m: string | null | undefined): boolean => FAL_WAN_MODELS.includes(m as VideoModel);

/** Approximate tokens of one video (the provider reports the real count once it is done). */
export const videoTokens = (resolution: VideoResolution, seconds: number) =>
  (VIDEO_RESOLUTIONS[resolution].width * VIDEO_RESOLUTIONS[resolution].height * 24 * seconds) / 1024;

/** USD for a token count. */
export const videoUsd = (model: VideoModel, resolution: VideoResolution, tokens: number) =>
  (tokens * VIDEO_PRICE_PER_MILLION_TOKENS[model][resolution]) / 1_000_000;

/** Estimated USD for one video (used for the reservation and shown before generating). */
export const videoEstimateUsd = (model: VideoModel, resolution: VideoResolution, seconds: number) =>
  videoUsd(model, resolution, videoTokens(resolution, seconds));
/** References that add nothing to the price. */
export const freeReferences = (m: VideoModel) => m === "magi-2.5";
/** USD for one video with a reference video sent along (an ad's reference ad on Wan 3.0): fal charges the reference
 * seconds like the video's own, so they are added at the same rate (MAGI-2.5 takes its references for nothing). */
export const videoCostUsd = (model: VideoModel, resolution: VideoResolution, seconds: number, referenceSeconds = 0) =>
  (seconds > 0 ? videoEstimateUsd(model, resolution, seconds) : 0) + (referenceSeconds > 0 && !freeReferences(model) ? videoEstimateUsd(model, resolution, referenceSeconds) : 0);

/**
 * Public trial: while `open`, the first `users` people (the owner excluded) to start a film project can use
 * the film maker for free, from the story to their first video; once that video is made their trial is over.
 * When all places are taken the film maker is closed to everyone but the owner. `open: false` goes back to
 * the invite list.
 */
// `since`: only projects started from this moment count (UTC), so older test projects take no place
// The number of users and each user's free videos are set from /admin/limits (src/lib/film/limits.ts)
export const FILM_PUBLIC_TRIAL = { open: true, since: "2026-10-03T13:38:00Z" } as const;

/** Video length the client can choose on the generation page (seconds). */
// The longest is PixVerse V7's 60 s; each model's own cap (VIDEO_MODELS[m].maxSeconds) applies on top
export const VIDEO_DURATION = { min: 4, max: 60 } as const;
export const clampVideoSeconds = (sec: number, model?: VideoModel) =>
  Math.min(Math.max(Math.round(sec || 10), VIDEO_DURATION.min), model ? VIDEO_MODELS[model].maxSeconds : VIDEO_DURATION.max);

/** Generated videos are kept on the site this many days; the client is asked to download them. */
export const VIDEO_KEEP_DAYS = 7;

/** Labels for every status a deliverable or file can have. */
export const STATUS_LABELS: Record<string, string> = {
  draft: "مسودة",
  awaiting_approval: "بانتظار الاعتماد",
  approved: "معتمد",
  superseded: "نسخة قديمة",
  uploaded: "مرفوع",
  queued: "بالانتظار",
  generating: "قيد التوليد",
  generated: "تم التوليد",
  rejected: "مرفوض",
  failed: "فشل",
};

/**
 * WHAT IS BEING MADE. The maker used to know one shape only — a single scene — so a person who wanted a whole film
 * got a scene, and a person who wanted one shot got a film's brief. The three shapes are now named at the start:
 * a SHORT SCENE that stands on its own, a CINEMATIC FILM (several scenes with a beginning, a turn and an end — and
 * every scene inside it is still made with the same tools), or a WHOLE SERIES, which has its own place («المسلسل
 * الذكي») with episodes and a cast that stays the same.
 */
export const FILM_KINDS = [
  {
    id: "scene",
    ar: "مشهد قصير",
    icon: "🎬",
    hint: "لقطة أو مشهد واحد يقف بنفسه (ريل، إعلان قصير، لحظة واحدة)",
    /** what the screenwriter is told to write */
    brief: "هذا مشهد قصير يقف بنفسه: مكان واحد ولحظة واحدة وهدف واحد. لا تكتب فصولًا ولا خطًا دراميًا طويلًا، ولا تفتح أحداثًا تحتاج مشاهد أخرى — المشهد يبدأ وينتهي هنا.",
    seconds: [8, 60] as [number, number],
  },
  {
    id: "film",
    ar: "فيلم سينمائي",
    icon: "🎥",
    hint: "عمل كامل من عدّة مشاهد: بداية وتحوّل ونهاية، وكل مشهد يُصنع بنفس الأدوات",
    brief: "هذا فيلم سينمائي كامل: اكتبه كعمل له بداية تُعرّف وتحوّل يقلب الحال ونهاية تُقنع، مقسّمًا إلى مشاهد مرقّمة، كل مشهد بمكانه ووقته وهدفه الدرامي وكيف يسلّم للذي بعده، مع خط الشخصية الرئيسية من أول مشهد لآخره. وضّح أي مشهد هو الذروة.",
    seconds: [60, 900] as [number, number],
  },
  {
    // «🎓 درس لطلابك» (config/film-lesson.ts): a lesson turned into something visual and easy — kept in the database as
    // a scene, its lesson plan in the project's intake («lesson»)
    id: "lesson",
    ar: "درس لطلابك",
    icon: "🎓",
    hint: "حوّل درسك لشي بصري سهل: قصة قصيرة، مجسم ثلاثي الأبعاد، أو هايبرموشن بتعليق صوتي",
    brief: LESSON_BRIEF,
    seconds: [LESSON_SECONDS.min, LESSON_SECONDS.max] as [number, number],
  },
  {
    // «📣 إعلان» (config/film-ad.ts): an ad for the person's brand, with its pictures from the start and a reference ad
    // to follow — kept in the database as a scene, its plan in the project's intake («ad»)
    id: "ad",
    ar: "إعلان",
    icon: "📣",
    hint: "إعلان لبراندك بصور شعارك ومنتجك، ولو تبي على أسلوب إعلان تحبه (رابط أو فيديو)",
    brief: AD_BRIEF,
    seconds: [AD_SECONDS.min, AD_SECONDS.max] as [number, number],
  },
  {
    id: "series",
    ar: "مسلسل كامل",
    icon: "📺",
    hint: "حلقات بشخصيات ثابتة — يفتح «المسلسل الذكي» بحلقاته وفريق التمثيل",
    brief: "",
    seconds: [0, 0] as [number, number],
  },
] as const;
export type FilmKind = (typeof FILM_KINDS)[number]["id"];
export const filmKind = (v: unknown) => FILM_KINDS.find((k) => k.id === v) ?? null;
/** The shape a project is made in (a scene when nothing was chosen, which is how every old project was made). A lesson
 * and an ad are kept as scenes: see projectKind for the shape the person chose. */
export const readFilmKind = (v: unknown): Exclude<FilmKind, "series" | "lesson" | "ad"> => (v === "film" ? "film" : "scene");
/** A project's shape as the person chose it: a lesson or an ad when its intake carries that plan, else its stored kind. */
export const projectKind = (p: { kind?: unknown; intake?: unknown }): Exclude<FilmKind, "series"> => {
  const intake = p.intake && typeof p.intake === "object" ? (p.intake as { lesson?: unknown; ad?: unknown }) : null;
  return intake?.lesson ? "lesson" : intake?.ad ? "ad" : readFilmKind(p.kind);
};

export const FILM_LIMITS = {
  titleMax: 80,
  storyMax: 20000,
  factsMax: 5000,
  maxUploadBytes: 20 * 1024 * 1024,
  uploadMimes: ["image/png", "image/jpeg", "image/webp"],
  maxUploadsPerProject: 20,
};
