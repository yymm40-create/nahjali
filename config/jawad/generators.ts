// «الجواد الذكي!» | JAWAD AI — the central registry of generators. One definition per integration (provider + model
// version + API), used by the studio in the browser AND re-checked on the server before any charge.
//
// Everything below was checked against the providers' official API documents on 2026-10-04 (links in `sources`).
// What could not be confirmed is marked `unverified` and the option it affects stays off (see `verification`).
// The owner can rename, hide, reorder or re-price a generator from /jawad-ai/admin, but can never add a capability:
// options, limits and modes only come from this file.

import { COIN_COST_USD, sellKind, type PriceKind } from "../coins";
import type { GeneratorDef, Issue, ModeDef, OptionState, PriceResult, RefKind, RefMeta, RefRole, Settings } from "./types";
import { DICTION_KEY, DICTION_VALUES, hasMarks, mostlyArabic, type Diction } from "./diction";
import { needsFrames, SMART_SPLIT_ID, SMART_SPLIT_MODE, STEM_LABEL, stemsOf, VIDEO_SFX, videoSfxSeconds } from "./smart-split";
import { REALFACE_LOW_RES, REALFACE_WARNING } from "./realface";
import {
  fillMegapixels,
  IMAGE_TOOL_MODELS,
  IMAGE_TOOL_USD,
  IMAGE_TOOLS_CHECKED,
  IMG_INPAINT_ID,
  IMG_OUTPAINT_ID,
  IMG_UPSCALE_ID,
  maskProblem,
  needsEnglish,
  OUTPAINT_SHAPE_HINT,
  OUTPAINT_SHAPE_LABEL,
  OUTPAINT_SHAPES,
  outpaintPlan,
  topazTier,
  UPSCALE_MAX_MP,
  upscaledMp,
  upscaleUsd,
  type OutpaintShape,
  type UpscaleEngine,
} from "./image-tools";
import {
  cutoutObjects,
  layerCount,
  NB3_ASPECTS,
  NB3_CHECKED,
  NB3_CUTOUT_ID,
  NB3_DEPTH_ID,
  NB3_DEPTH_LABEL,
  NB3_DEPTH_TASKS,
  NB3_ID,
  NB3_LAYER_MAX,
  NB3_LAYER_MIN,
  NB3_LAYERS_ID,
  NB3_MODELS,
  NB3_REF_USD,
  NB3_SVG_CODE_USD,
  NB3_SVG_ID,
  NB3_SVG_MAX_REFS,
  NB3_TEXT_ALLOWANCE_USD,
  NB3_THINKING_ALLOWANCE_USD,
  NB3_TIERS,
  NB3_UPSCALE_ID,
  NB3_UPSCALE_MAX_IMAGES,
  NB3_VIDEO_ID,
  NB3_VIDEO_IN_USD,
  NB3_VIDEO_MAX_BYTES,
  NB3_VIDEO_MAX_REFS,
  nb3PictureUsd,
  nb3ToolUsd,
  type Nb3DepthTask,
} from "./nano-banana-3";
import { K45_BASE, K45_CHECKED, K45_DRAFT_DAYS, K45_FINAL_ID, K45_ID, K45_MAX_S, K45_MIN_S, K45_RATIOS, K45_USD, k45FinalUsd, k45Res, k45Sec, k45Usd } from "./kling45";
import { MAGI_CHECKED, MAGI_EDIT_ID, MAGI_ID, MAGI_MAX_AUDIOS, MAGI_MAX_IMAGES, MAGI_MAX_S, MAGI_MAX_VIDEOS, MAGI_MIN_S, MAGI_PARTNER_USD, MAGI_PROMPT_MAX, MAGI_RATIOS, MAGI_SECOND_USD, magiEditSec, magiEditUsd, magiRefName, magiSec, magiTask, magiUsd } from "./magi-2-5";
import { MV2_BASE, MV2_CHECKED, MV2_EDIT_ID, MV2_ID, MV2_MAX_S, MV2_MIN_S, MV2_RATIOS, MV2_SECOND_USD, mv2EditUsd, mv2InputSec, mv2RefName, mv2Sec, mv2Task, mv2Usd } from "./muse-video-2";
import { PV7_BASE, PV7_CHECKED, PV7_ID, PV7_MAX_S, PV7_MIN_S, PV7_PROMPT_BYTES, PV7_RATIOS, PV7_RES_LABEL, PV7_RESOLUTIONS, PV7_SECOND_USD, pv7BilledSec, pv7RefName, pv7Res, pv7Sec, pv7Usd } from "./pixverse-v7";
import {
  billedSeconds,
  CONSENT_FACE,
  CONSENT_KEY,
  CONSENT_MISSING,
  CONSENT_VOICE,
  DUB_ID,
  DUB_LANGS,
  DUB_SPEAKERS,
  LIPSYNC_ID,
  LIPSYNC_MODELS,
  lipsyncEngine,
  lipsyncSeconds,
  lipsyncUsd,
  talkingEngine,
  VOICE_CHANGE_ID,
  VOICE_CHANGE_MODEL,
  VOICE_TOOL_MAX_MS,
  VOICE_TOOL_MIN_MS,
  VOICE_TOOL_USD,
  VOICE_TOOLS_CHECKED,
} from "./voice-tools";

const CHECKED = "2026-10-04";

/** Price key of «المخرج الخارق» (the prompt rewrite offered in video making), per use. */
export const DIRECTOR_PRICE_KEY = "director:prompt";
/** The price line of «المخرج الخارق» (the same fixed 0.30 riyal on every video generator that offers it). */
const DIRECTOR_PRICE_LINE = {
  key: DIRECTOR_PRICE_KEY,
  label: "تطوير البرومبت بالمخرج الخارق (للمرة)",
  defaultCenti: 3000,
  basis: "تكلفة ثابتة حدّدها المالك (0.30 ريال): Claude Opus 5.5 يعيد كتابة البرومبت بمهارة «المخرج الخارق»",
};
/** «المخرج الخارق» works on every video generator but Kling (the owner's order, 25 October 2026). */
export const directorOffered = (g: { output: string; id: string; priceKeys: { key: string }[] }) => g.output === "video" && g.id !== "kling-3-pro" && g.priceKeys.some((k) => k.key === DIRECTOR_PRICE_KEY);
/** «التعديل الذكي» of a finished result: the fixed fee, and (videos) Claude writing the corrected prompt. Per edit. */
export const EDIT_FEE_KEY = "edit:fee";
export const EDIT_CLAUDE_KEY = "edit:claude";
/**
 * Claude Opus 5.5 writing a corrected video prompt, one answer at its ceiling: the Super Director skill (~10,000 tokens
 * at the cache-write rate $5/M) + up to 16 frames and the texts (~8,000 tokens × $4/M) + up to 6,000 output tokens × $20/M;
 * and before it, the original's locks (the previous prompt, سجاد's brief of a film and 3 frames: ~8,000 tokens × $5/M
 * + ~1,500 output tokens × $20/M).
 */
export const EDIT_CLAUDE_USD = (10_000 * 5 + 8_000 * 4 + 6_000 * 20 + 8_000 * 5 + 1_500 * 20) / 1e6;
const MB = 1024 * 1024;

/** Hundredths of a halala of COST for a provider cost (rounded up), at the default dollar rate (config/coins.ts). */
export const centiFor = (usd: number) => Math.max(1, Math.ceil((usd / COIN_COST_USD) * 100 - 1e-9));
/** The halalas of cost in a sum of hundredths (rounded up, never 0 for a paid line). */
export const costOf = (centi: number) => Math.ceil(centi / 100 - 1e-9);
/** GPT Image 2 (its pictures are priced as «image»; every kind but Claude's takes the one margin now: config/coins.ts). */
export const GPT_IMAGE_2_ID = "openai-gpt-image-2";
/** What a generator's output is priced as (its kind; all of them take the one margin, config/coins.ts). */
export const priceKindOf = (g: { id: string; output: GeneratorDef["output"] | string } | null | undefined): PriceKind =>
  g?.output === "image" ? (g.id === GPT_IMAGE_2_ID ? "image" : "other") : g?.output === "video" ? "video" : "other";
/** What the customer pays (halalas) for a sum of cost hundredths: rounded up to the step, plus the kind's margin (config/coins.ts). */
export const coinsOf = (centi: number, kind: PriceKind = "other") => sellKind(costOf(centi), kind);

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
export const hasArabic = (s: string) => ARABIC.test(s);
/** UTF-8 bytes: an upper bound of any BPE token count (a token is at least one byte). */
export const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

const opt = (options: GeneratorDef["options"], states: Partial<Record<string, Partial<OptionState>>> = {}): OptionState[] =>
  options.map((o) => ({ ...o, ...(states[o.key] ?? {}) }) as OptionState);

// ───────────────────────────── OpenAI · GPT Image 2 ─────────────────────────────

/**
 * Output tokens of one gpt-image-2 image: the formula of OpenAI's official calculator (image generation guide,
 * "GPT Image 2.5 and GPT Image 2 output tokens"). It reproduces the published prices exactly
 * (1024×1024: low $0.006 · medium $0.053 · high $0.211; 1536×1024: $0.005 · $0.041 · $0.165).
 */
export function gptImage2OutputTokens(w: number, h: number, quality: "low" | "medium" | "high") {
  const base = { low: 16, medium: 48, high: 96 }[quality];
  const s = base / (Math.max(w, h) / Math.min(w, h));
  const l = Math.floor(s);
  const u = s - l === 0.5 ? l + (l % 2) : Math.round(s);
  const d = (w >= h ? base : u) * (w >= h ? u : base);
  return Math.ceil((d * (2e6 + w * h)) / 4e6);
}
/** USD per 1M tokens for gpt-image-2 (pricing page, standard): text in 5 · image in 8 · image out 30. */
const GPT_IMAGE_2_PRICE = { textIn: 5, imageIn: 8, imageOut: 30 };
/**
 * Tokens of one reference image — a cap: OpenAI documents input image tokens only for gpt-image-1, whose worst case
 * (portrait/landscape, high fidelity) is 65 + 6 tiles × 129 + 6,240 = 7,079 tokens. The real count comes back in
 * the response's usage and is stored as the job's actual cost.
 */
const GPT_IMAGE_2_REF_TOKENS_CAP = 7100;

/**
 * gpt-image-2 sizes we offer. Every size meets the documented rules (edges multiples of 16, long/short ≤ 3,
 * 655,360–8,294,400 pixels) and stays at or below 2560×1440, above which sizes are documented as experimental.
 */
export const GPT_IMAGE_2_SIZES: Record<"std" | "hi", Record<string, [number, number]>> = {
  std: { "1:1": [1024, 1024], "16:9": [1536, 864], "9:16": [864, 1536], "3:2": [1536, 1024], "2:3": [1024, 1536] },
  hi: { "1:1": [1536, 1536], "16:9": [2048, 1152], "9:16": [1152, 2048], "3:2": [1920, 1280], "2:3": [1280, 1920] },
};
const QUALITIES = ["low", "medium", "high"] as const;
const outUsd = (w: number, h: number, q: (typeof QUALITIES)[number]) => (gptImage2OutputTokens(w, h, q) * GPT_IMAGE_2_PRICE.imageOut) / 1e6;
/** The dearest size of a tier (the price of a tier is its ceiling). */
const tierOutUsd = (tier: "std" | "hi", q: (typeof QUALITIES)[number]) => Math.max(...Object.values(GPT_IMAGE_2_SIZES[tier]).map(([w, h]) => outUsd(w, h, q)));

const IMAGE_FILE = { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 20 * MB, minSide: 64, maxSide: 8192 };

const gptImage2Modes: ModeDef[] = [
  { id: "text_to_image", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "image_reference", label: "بصور مرجعية", refStyle: "references", refs: { image: { min: 1, max: 16 } }, promptRequired: true },
];

const gptImage2: GeneratorDef = {
  id: "openai-gpt-image-2",
  name: "GPT Image 2",
  output: "image",
  defaultSection: "images",
  provider: { id: "openai", label: "OpenAI" },
  model: { id: "gpt-image-2-2026-04-21", family: "gpt-image-2", version: "2026-04-21" },
  api: { name: "OpenAI Images API", endpoint: "POST /v1/images/generations · POST /v1/images/edits", tracking: "sync", progress: "none", cancel: "none" },
  modes: gptImage2Modes,
  options: [
    {
      key: "aspect", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "1:1",
      values: [
        { value: "1:1", label: "1:1", hint: "مربع" },
        { value: "16:9", label: "16:9", hint: "أفقي" },
        { value: "9:16", label: "9:16", hint: "عمودي" },
        { value: "3:2", label: "3:2", hint: "أفقي" },
        { value: "2:3", label: "2:3", hint: "عمودي" },
      ],
    },
    {
      key: "resolution", label: "الدقة", kind: "choice", default: "std",
      values: [
        { value: "std", label: "قياسية", hint: "1024–1536 بكسل" },
        { value: "hi", label: "عالية", hint: "1536–2048 بكسل" },
      ],
    },
    {
      key: "quality", label: "مستوى الجودة", kind: "choice", default: "medium",
      values: [
        { value: "low", label: "سريعة" },
        { value: "medium", label: "متوازنة" },
        { value: "high", label: "عالية" },
      ],
    },
    { key: "count", label: "عدد الصور", kind: "int", min: 1, max: 4, default: 1, unit: "صورة" },
  ],
  files: { image: IMAGE_FILE },
  // OpenAI API reference: the prompt can be up to 32,000 characters for GPT Image models
  prompt: { label: "البرومبت", placeholder: "صف الصورة التي تريدها…", max: 32000, arabic: true },
  // OpenAI's prompting guide: refer to input images by index ("Image 1", "Image 2")
  refLabel: (_kind, n) => `Image ${n}`,
  priceKeys: [
    ...(["std", "hi"] as const).flatMap((tier) =>
      QUALITIES.map((q) => ({
        key: `out:${q}:${tier}`,
        label: `صورة · ${q === "low" ? "سريعة" : q === "medium" ? "متوازنة" : "عالية"} · ${tier === "std" ? "قياسية" : "عالية الدقة"}`,
        defaultCenti: centiFor(tierOutUsd(tier, q)),
        basis: `أغلى مقاس في الفئة بمعادلة OpenAI الرسمية × $${GPT_IMAGE_2_PRICE.imageOut}/مليون توكن`,
      })),
    ),
    { key: "prompt:1kb", label: "كل ١٠٠٠ بايت من البرومبت", defaultCenti: centiFor((1000 * GPT_IMAGE_2_PRICE.textIn) / 1e6), basis: "سقف: كل بايت ≤ توكن واحد × $5/مليون" },
    { key: EDIT_FEE_KEY, label: "التعديل الذكي · رسوم إضافية (للمرة)", defaultCenti: 1000, basis: "سعر ثابت حدّده المالك (10 نقدات) فوق سعر الصورة؛ يشمل كتابة Claude للبرومبت المعدّل" },
    { key: "ref:image", label: "كل صورة مرجعية", defaultCenti: centiFor((GPT_IMAGE_2_REF_TOKENS_CAP * GPT_IMAGE_2_PRICE.imageIn) / 1e6), basis: `سقف (غير متحقق لـ gpt-image-2): ${GPT_IMAGE_2_REF_TOKENS_CAP.toLocaleString("en")} توكن، أقصى ما وثّقته OpenAI لصورة مدخلة في gpt-image-1، × $${GPT_IMAGE_2_PRICE.imageIn}/مليون. التكلفة الفعلية تُسجَّل مع كل مهمة` },
  ],
  modeFor: (_style, refs) => (refs.length ? gptImage2Modes[1] : gptImage2Modes[0]),
  rules: () => ({ options: opt(gptImage2.options), issues: [], notes: [] }),
  price(d, mode, table) {
    const s = d.settings;
    const tier = s.resolution === "hi" ? "hi" : "std";
    const q = (QUALITIES as readonly string[]).includes(String(s.quality)) ? (s.quality as (typeof QUALITIES)[number]) : "medium";
    const n = Number(s.count) || 1;
    const per = table[`out:${q}:${tier}`];
    const perKb = table["prompt:1kb"];
    if (per == null || perKb == null) return { ok: false, reason: "سعر هذا الإعداد غير محدد بعد." };
    const kb = Math.max(1, Math.ceil(utf8Bytes(d.prompt) / 1000));
    const lines = [
      { label: `${n} × صورة`, centi: n * per },
      { label: "البرومبت", centi: kb * perKb },
    ];
    if (mode.id === "image_reference") {
      const ref = table["ref:image"];
      if (ref == null) return { ok: false, reason: "سعر الصور المرجعية لهذا المولد لم يُحدد بعد (تكلفتها غير موثّقة من OpenAI)." };
      lines.push({ label: `${d.refs.length} × مرجع`, centi: d.refs.length * ref });
    }
    return total(lines, gptImage2.costUsd(d, mode));
  },
  costUsd(d) {
    const s = d.settings;
    const tier = s.resolution === "hi" ? "hi" : "std";
    const size = GPT_IMAGE_2_SIZES[tier][String(s.aspect)] ?? GPT_IMAGE_2_SIZES.std["1:1"];
    const q = (s.quality as (typeof QUALITIES)[number]) ?? "medium";
    // Reference images at their cap (their real token count is not documented for gpt-image-2)
    const refs = (d.refs.filter((r) => r.kind === "image").length * GPT_IMAGE_2_REF_TOKENS_CAP * GPT_IMAGE_2_PRICE.imageIn) / 1e6;
    return (Number(s.count) || 1) * outUsd(size[0], size[1], q) + (utf8Bytes(d.prompt) * GPT_IMAGE_2_PRICE.textIn) / 1e6 + refs;
  },
  sources: [
    { label: "OpenAI — Image generation guide (sizes, quality, calculator)", url: "https://developers.openai.com/api/docs/guides/image-generation", checked: CHECKED },
    { label: "OpenAI — Images API reference (edits: up to 16 images, sizes)", url: "https://developers.openai.com/api/reference/resources/images", checked: CHECKED },
    { label: "OpenAI — Pricing (gpt-image-2)", url: "https://developers.openai.com/api/docs/pricing", checked: CHECKED },
    { label: "OpenAI — GPT Image prompting guide (refer to inputs as Image 1, Image 2)", url: "https://developers.openai.com/cookbook/examples/multimodal/image-gen-models-prompting-guide", checked: CHECKED },
  ],
  verification: [
    { item: "المقاسات والنِّسب", status: "verified", note: "أي مقاس بأضلاع من مضاعفات 16، نسبة ≤ 3:1، و655,360–8,294,400 بكسل؛ ما فوق 2560×1440 تجريبي فلم نعرضه." },
    { item: "الجودة", status: "verified", note: "low · medium · high (auto مستبعد لأنه يجعل السعر غير معروف)." },
    { item: "عدد الصور", status: "verified", note: "n من 1 إلى 10؛ نعرض حتى 4." },
    { item: "الصور المرجعية", status: "verified", note: "نقطة edits تقبل حتى 16 صورة؛ نقبل PNG وJPEG وWEBP حتى 20MB." },
    { item: "سعر المخرجات", status: "verified", note: "$30 لكل مليون توكن، وعدد التوكنات بمعادلة الحاسبة الرسمية (يطابق الأسعار المنشورة)." },
    { item: "سعر الصور المرجعية", status: "unverified", note: "OpenAI يوثّق توكنات الصورة المدخلة لـ gpt-image-1 فقط؛ نسعّرها افتراضيًا بسقف أقصى حالة موثّقة (7,100 توكن × $8/مليون)، والتكلفة الفعلية تُسجَّل من usage." },
    { item: "الخلفية الشفافة", status: "unverified", note: "موثّقة كمعاينة (preview) لـ gpt-image-2؛ غير معروضة." },
    { item: "التقدم والإلغاء", status: "verified", note: "طلب متزامن بلا نسبة تقدم ولا إلغاء." },
    { item: "طول البرومبت", status: "verified", note: "حتى 32,000 حرف (مرجع Images API)." },
    { item: "أسماء المراجع في البرومبت", status: "verified", note: "دليل OpenAI: الإشارة للصور المدخلة بترتيبها «Image 1» و«Image 2»؛ كل «‎@اسم» يُرسل بهذا الشكل." },
  ],
  notes: ["كل طلب متزامن: يرجع بالصور مباشرة (base64) ونحفظها في تخزيننا."],
};

// ───────────────────────────── OpenAI · GPT Image 2.6 (Flare · Sunburst) ─────────────────────────────
// Checked on 2026-11-06: OpenAI's model pages (gpt-image-2.6-flare, gpt-image-2.6-sunburst: Images API generations and
// edits), the pricing page (the same token rates as gpt-image-2: text in $5 · image in $8 · image out $30 per million),
// the Images API reference (model ids, `complexity` low/medium/high, up to 16 input images, prompt ≤ 32,000) and the
// image generation guide (quality low…max, the same size rules, complexity defaults to high and has no fee). One
// generator with the two models as a choice: same API, same options, same price. Checked again on 2026-11-07 (the
// same guide, «Animated GIF output» and «SVG output»): `output_format: "gif"` on generations and edits, with
// `frame_count` 2–16 (default 9) and `frame_duration_ms` 20–2000 in steps of 10 (default 200), `size` = each frame
// (multiples of 16), all frames within the model's pixel budget; `output_format: "svg"` on generations only, n = 1, no
// raster reference. Their price is not published: GIF is quoted as its frames priced like pictures of the frame's
// size, SVG as one standard picture plus a ceiling for the vector drawing; the real cost of each job is recorded from
// `usage`. Hidden until the owner enables it.

export const GPT_IMAGE_26_ID = "openai-gpt-image-2-6";
const GPT_IMAGE_26_CHECKED = "2026-11-06";
export const GPT_IMAGE_26_MODELS: Record<string, string> = { flare: "gpt-image-2.6-flare", sunburst: "gpt-image-2.6-sunburst" };
/** The OpenAI model of a GPT Image 2.6 request (Sunburst when the choice is missing). */
export const gptImage26Model = (variant: unknown) => GPT_IMAGE_26_MODELS[String(variant)] ?? GPT_IMAGE_26_MODELS.sunburst;
export const GPT_IMAGE_26_QUALITIES = ["low", "medium", "high", "xhigh", "max"] as const;
export type GptImage26Quality = (typeof GPT_IMAGE_26_QUALITIES)[number];
const Q26_LABEL: Record<GptImage26Quality, string> = { low: "سريعة", medium: "متوازنة", high: "عالية", xhigh: "عالية جدًا", max: "القصوى" };

/**
 * Output tokens of one GPT Image 2.6 image (Flare and Sunburst alike): the formula of OpenAI's official calculator
 * (image generation guide, «Calculating costs», model «GPT Image 2.6 (Sunburst and Flare)»): the 2.5 bases
 * (low 16 · medium 24 · high 48 · xhigh 64 · max 96), then × 4.2 (low) and × 3.3 (medium), rounded.
 * 1024×1024: low 823 · medium 1,449 · high 1,756 · xhigh 3,122 · max 7,024 tokens.
 */
export function gptImage26OutputTokens(w: number, h: number, quality: GptImage26Quality) {
  const base = { low: 16, medium: 24, high: 48, xhigh: 64, max: 96 }[quality];
  const s = base / (Math.max(w, h) / Math.min(w, h));
  const l = Math.floor(s);
  const u = s - l === 0.5 ? l + (l % 2) : Math.round(s);
  const d = (w >= h ? base : u) * (w >= h ? u : base);
  const p = Math.ceil((d * (2e6 + w * h)) / 4e6);
  return Math.round(p * { low: 4.2, medium: 3.3, high: 1, xhigh: 1, max: 1 }[quality]);
}
const out26Usd = (w: number, h: number, q: GptImage26Quality) => (gptImage26OutputTokens(w, h, q) * GPT_IMAGE_2_PRICE.imageOut) / 1e6;
const tierOut26Usd = (tier: "std" | "hi", q: GptImage26Quality) => Math.max(...Object.values(GPT_IMAGE_2_SIZES[tier]).map(([w, h]) => out26Usd(w, h, q)));
const q26 = (v: unknown): GptImage26Quality => ((GPT_IMAGE_26_QUALITIES as readonly string[]).includes(String(v)) ? (v as GptImage26Quality) : "medium");

/** What GPT Image 2.6 returns: a picture (PNG), an animated GIF or an SVG drawing. */
export type GptImage26Format = "png" | "gif" | "svg";
export const gptImage26Format = (v: unknown): GptImage26Format => (v === "gif" || v === "svg" ? v : "png");
/**
 * The size of each GIF frame by shape (multiples of 16): small enough that 16 frames stay inside the model's pixel
 * budget (8,294,400 pixels for the whole request; 16 × 768 × 512 = 6.3 million).
 */
export const GPT_IMAGE_26_GIF_SIZES: Record<string, [number, number]> = { "1:1": [512, 512], "16:9": [768, 432], "9:16": [432, 768], "3:2": [768, 512], "2:3": [512, 768] };
export const GIF_FRAMES = { min: 2, max: 16, default: 9 } as const;
export const GIF_FRAME_MS = { min: 20, max: 2000, step: 10, default: 200 } as const;
export const gifFrames = (v: unknown) => Math.max(GIF_FRAMES.min, Math.min(GIF_FRAMES.max, Math.round(Number(v) || GIF_FRAMES.default)));
export const gifFrameMs = (v: unknown) => Math.max(GIF_FRAME_MS.min, Math.min(GIF_FRAME_MS.max, Math.round((Number(v) || GIF_FRAME_MS.default) / 10) * 10));
/** One GIF frame at its dearest shape, priced like a picture of that size. */
const gifFrameUsd = (q: GptImage26Quality) => Math.max(...Object.values(GPT_IMAGE_26_GIF_SIZES).map(([w, h]) => out26Usd(w, h, q)));
/** SVG: the reference picture it is drawn from (a standard picture) plus this ceiling for the drawing's own tokens. */
export const SVG_AUTHORING_USD = 0.1;
/**
 * The model that writes the SVG from the reference picture (`svg.model`, required on accounts with SVG model selection:
 * Images API reference, «svg»). OpenAI lists no choices; gpt-6.1-sol reads pictures, $2 in / $10 out per million
 * tokens (its model page), and is the one OpenAI's own forum answer shows. Its reasoning stays at its default (medium).
 */
export const SVG_AUTHOR_MODEL = "gpt-6.1-sol";
export const SVG_AUTHOR_PRICE = { input: 2, output: 10 };

const gptImage26: GeneratorDef = {
  id: GPT_IMAGE_26_ID,
  name: "GPT Image 2.6",
  output: "image",
  defaultSection: "images",
  provider: { id: "openai", label: "OpenAI" },
  model: { id: GPT_IMAGE_26_MODELS.sunburst, family: "gpt-image-2.6", version: "flare · sunburst" },
  api: { name: "OpenAI Images API", endpoint: "POST /v1/images/generations · POST /v1/images/edits (gpt-image-2.6-flare · gpt-image-2.6-sunburst)", tracking: "sync", progress: "none", cancel: "none" },
  modes: gptImage2Modes,
  options: [
    {
      key: "variant", label: "النسخة", kind: "choice", ltr: true, default: "sunburst",
      values: [
        { value: "flare", label: "Flare", hint: "الأسرع" },
        { value: "sunburst", label: "Sunburst", hint: "أدق وأثبت في التعديل" },
      ],
    },
    {
      key: "format", label: "نوع الناتج", kind: "choice", default: "png",
      values: [
        { value: "png", label: "صورة" },
        { value: "gif", label: "GIF متحركة", hint: "حتى ١٦ إطار" },
        { value: "svg", label: "SVG", hint: "رسم متجه ينكبر بلا تشويش" },
      ],
    },
    { key: "frames", label: "عدد الإطارات", kind: "int", min: GIF_FRAMES.min, max: GIF_FRAMES.max, default: GIF_FRAMES.default, unit: "إطار" },
    { key: "frameMs", label: "مدة كل إطار", kind: "int", min: GIF_FRAME_MS.min, max: GIF_FRAME_MS.max, step: GIF_FRAME_MS.step, default: GIF_FRAME_MS.default, unit: "ملي ثانية" },
    gptImage2.options[0],
    gptImage2.options[1],
    {
      key: "quality", label: "مستوى الجودة", kind: "choice", default: "medium",
      values: GPT_IMAGE_26_QUALITIES.map((q) => ({ value: q, label: Q26_LABEL[q] })),
    },
    {
      key: "complexity", label: "عمق التخطيط", kind: "choice", default: "high",
      values: [
        { value: "low", label: "خفيف", hint: "تعديل بسيط" },
        { value: "medium", label: "متوسط" },
        { value: "high", label: "عميق", hint: "نصوص كثيرة وتصميم معقد" },
      ],
    },
    { key: "count", label: "عدد الصور", kind: "int", min: 1, max: 4, default: 1, unit: "صورة" },
  ],
  files: { image: IMAGE_FILE },
  prompt: { label: "البرومبت", placeholder: "صف الصورة التي تريدها…", max: 32000, arabic: true },
  refLabel: (_kind, n) => `Image ${n}`,
  priceKeys: [
    ...(["std", "hi"] as const).flatMap((tier) =>
      GPT_IMAGE_26_QUALITIES.map((q) => ({
        key: `out:${q}:${tier}`,
        label: `صورة · ${Q26_LABEL[q]} · ${tier === "std" ? "قياسية" : "عالية الدقة"}`,
        defaultCenti: centiFor(tierOut26Usd(tier, q)),
        basis: `أغلى مقاس في الفئة بمعادلة حاسبة OpenAI الرسمية لـ GPT Image 2.6 × $${GPT_IMAGE_2_PRICE.imageOut}/مليون توكن (Flare وSunburst بنفس السعر)`,
      })),
    ),
    { key: "prompt:1kb", label: "كل ١٠٠٠ بايت من البرومبت", defaultCenti: centiFor((1000 * GPT_IMAGE_2_PRICE.textIn) / 1e6), basis: "سقف: كل بايت ≤ توكن واحد × $5/مليون" },
    { key: "ref:image", label: "كل صورة مرجعية", defaultCenti: centiFor((GPT_IMAGE_2_REF_TOKENS_CAP * GPT_IMAGE_2_PRICE.imageIn) / 1e6), basis: `سقف (غير متحقق لـ GPT Image 2.6): ${GPT_IMAGE_2_REF_TOKENS_CAP.toLocaleString("en")} توكن، أقصى ما وثّقته OpenAI لصورة مدخلة في gpt-image-1، × $${GPT_IMAGE_2_PRICE.imageIn}/مليون. التكلفة الفعلية تُسجَّل مع كل مهمة` },
    ...GPT_IMAGE_26_QUALITIES.map((q) => ({
      key: `gif:frame:${q}`,
      label: `GIF · كل إطار · ${Q26_LABEL[q]}`,
      defaultCenti: centiFor(gifFrameUsd(q)),
      basis: `تقدير (سعر GIF غير منشور): كل إطار بسعر صورة بمقاس الإطار (${Object.values(GPT_IMAGE_26_GIF_SIZES).map(([w, h]) => `${w}×${h}`).join(" · ")}) بمعادلة حاسبة OpenAI × $${GPT_IMAGE_2_PRICE.imageOut}/مليون. التكلفة الفعلية تُسجَّل مع كل مهمة`,
    })),
    ...GPT_IMAGE_26_QUALITIES.map((q) => ({
      key: `svg:${q}`,
      label: `SVG · ${Q26_LABEL[q]}`,
      defaultCenti: centiFor(tierOut26Usd("std", q) + SVG_AUTHORING_USD),
      basis: `تقدير (سعر SVG غير منشور): صورة مرجعية قياسية بنفس الجودة + سقف $${SVG_AUTHORING_USD} لتوكنات النموذج اللي يكتب الرسم. التكلفة الفعلية تُسجَّل مع كل مهمة`,
    })),
  ],
  modeFor: (_style, refs) => (refs.length ? gptImage2Modes[1] : gptImage2Modes[0]),
  rules(d, mode) {
    const f = gptImage26Format(d.settings.format);
    const notes = [d.settings.variant === "flare" ? "Flare: الأسرع، للتجربة والتكرار." : "Sunburst: أدق في التفاصيل وأثبت في تعديل الصور."];
    if (d.settings.complexity !== "high") notes.push("عمق التخطيط الأخف أسرع، لكن النصوص الكثيرة والتصاميم المعقدة تحتاج «عميق».");
    const issues: Issue[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (f !== "gif") {
      states.frames = { hidden: true };
      states.frameMs = { hidden: true };
    }
    if (f === "gif") {
      const [w, h] = GPT_IMAGE_26_GIF_SIZES[String(d.settings.aspect)] ?? GPT_IMAGE_26_GIF_SIZES["1:1"];
      states.resolution = { hidden: true };
      states.count = { fixed: { value: 1, reason: "GIF واحدة في كل طلب." } };
      const sec = (gifFrames(d.settings.frames) * gifFrameMs(d.settings.frameMs)) / 1000;
      notes.push(`GIF متحركة: ${gifFrames(d.settings.frames)} إطار بمقاس ${w}×${h}، وتلف كل ${Math.round(sec * 100) / 100} ثانية. اكتب في البرومبت الحركة اللي تبيها من أول إطار لآخر إطار.`);
    }
    if (f === "svg") {
      states.resolution = { hidden: true };
      states.count = { fixed: { value: 1, reason: "SVG واحد في كل طلب." } };
      notes.push("SVG: رسم متجه (أشكال وخطوط) ينكبر لأي مقاس بلا تشويش، يناسب الشعارات والأيقونات والرسوم البسيطة. من النص فقط.");
      if (mode.id === "image_reference") issues.push({ field: "refs", message: "SVG يُصنع من النص فقط: احذف الصور المرجعية أو اختر «صورة» أو «GIF»." });
    }
    return { options: opt(gptImage26.options, states), issues, notes };
  },
  price(d, mode, table) {
    const s = d.settings;
    const f = gptImage26Format(s.format);
    const tier = s.resolution === "hi" ? "hi" : "std";
    const q = q26(s.quality);
    const n = f === "png" ? Number(s.count) || 1 : 1;
    const frames = gifFrames(s.frames);
    const per = table[f === "gif" ? `gif:frame:${q}` : f === "svg" ? `svg:${q}` : `out:${q}:${tier}`];
    const perKb = table["prompt:1kb"];
    if (per == null || perKb == null) return { ok: false, reason: "سعر هذا الإعداد غير محدد بعد." };
    const kb = Math.max(1, Math.ceil(utf8Bytes(d.prompt) / 1000));
    const lines = [
      f === "gif" ? { label: `GIF · ${frames} إطار`, centi: frames * per } : f === "svg" ? { label: "SVG", centi: per } : { label: `${n} × صورة`, centi: n * per },
      { label: "البرومبت", centi: kb * perKb },
    ];
    if (mode.id === "image_reference") {
      const ref = table["ref:image"];
      if (ref == null) return { ok: false, reason: "سعر الصور المرجعية لهذا المولد لم يُحدد بعد (تكلفتها غير موثّقة من OpenAI)." };
      lines.push({ label: `${d.refs.length} × مرجع`, centi: d.refs.length * ref });
    }
    return total(lines, gptImage26.costUsd(d, mode));
  },
  costUsd(d) {
    const s = d.settings;
    const tier = s.resolution === "hi" ? "hi" : "std";
    const size = GPT_IMAGE_2_SIZES[tier][String(s.aspect)] ?? GPT_IMAGE_2_SIZES.std["1:1"];
    const refs = (d.refs.filter((r) => r.kind === "image").length * GPT_IMAGE_2_REF_TOKENS_CAP * GPT_IMAGE_2_PRICE.imageIn) / 1e6;
    const text = (utf8Bytes(d.prompt) * GPT_IMAGE_2_PRICE.textIn) / 1e6;
    const f = gptImage26Format(s.format);
    if (f === "gif") return gifFrames(s.frames) * gifFrameUsd(q26(s.quality)) + text + refs;
    if (f === "svg") return tierOut26Usd("std", q26(s.quality)) + SVG_AUTHORING_USD + text;
    return (Number(s.count) || 1) * out26Usd(size[0], size[1], q26(s.quality)) + text + refs;
  },
  sources: [
    { label: "OpenAI — GPT-Image-2.6 Flare (model page: Images API generations + edits, token prices)", url: "https://developers.openai.com/api/docs/models/gpt-image-2.6-flare", checked: GPT_IMAGE_26_CHECKED },
    { label: "OpenAI — GPT-Image-2.6 Sunburst (model page: Images API generations + edits, token prices)", url: "https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst", checked: GPT_IMAGE_26_CHECKED },
    { label: "OpenAI — Image generation guide (GPT Image 2.6, complexity, sizes, quality, calculator)", url: "https://developers.openai.com/api/docs/guides/image-generation", checked: GPT_IMAGE_26_CHECKED },
    { label: "OpenAI — Images API reference (model ids, complexity, up to 16 input images)", url: "https://developers.openai.com/api/reference/resources/images/methods/edit", checked: GPT_IMAGE_26_CHECKED },
    { label: "OpenAI — Pricing (gpt-image-2.6-flare · gpt-image-2.6-sunburst)", url: "https://developers.openai.com/api/docs/pricing", checked: GPT_IMAGE_26_CHECKED },
  ],
  verification: [
    { item: "النموذجان", status: "verified", note: "gpt-image-2.6-flare وgpt-image-2.6-sunburst في Images API (generations وedits)؛ لا يعملان في Responses API." },
    { item: "المقاسات والنِّسب", status: "verified", note: "نفس قواعد GPT Image 2.5: أضلاع من مضاعفات 16، نسبة بين 1:3 و3:1، أطول ضلع ≤ 3840، و655,360–8,294,400 بكسل؛ ما فوق 2560×1440 تجريبي فلم نعرضه." },
    { item: "الجودة", status: "verified", note: "low · medium · high · xhigh · max (دليل الصور وحاسبته الرسمية لـ 2.6؛ مرجع API يذكر xhigh وmax لنسخ 2.5 بالاسم فقط). auto مستبعد لأنه يجعل السعر غير معروف." },
    { item: "عمق التخطيط (complexity)", status: "verified", note: "low · medium · high، والافتراضي high، وبلا رسوم إضافية." },
    { item: "عدد الصور", status: "verified", note: "n من 1 إلى 10؛ نعرض حتى 4." },
    { item: "الصور المرجعية", status: "verified", note: "نقطة edits تقبل حتى 16 صورة؛ نقبل PNG وJPEG وWEBP حتى 20MB." },
    { item: "سعر المخرجات", status: "verified", note: "$30 لكل مليون توكن، وعدد التوكنات بمعادلة الحاسبة الرسمية لـ GPT Image 2.6 (1024×1024: low ‏$0.025 · medium ‏$0.043 · high ‏$0.053 · xhigh ‏$0.094 · max ‏$0.211)." },
    { item: "سعر الصور المرجعية", status: "unverified", note: "توكنات الصورة المدخلة غير موثّقة لـ 2.6؛ نسعّرها بسقف 7,100 توكن × $8/مليون، والتكلفة الفعلية تُسجَّل من usage." },
    { item: "GIF متحركة", status: "verified", note: "output_format gif على generations وedits؛ frame_count من 2 إلى 16 (الافتراضي 9)، frame_duration_ms من 20 إلى 2000 بخطوات 10 (الافتراضي 200)؛ size مقاس كل إطار (مضاعفات 16) والإطارات كلها داخل ميزانية البكسل؛ بلا بث ولا output_compression." },
    { item: "سعر GIF", status: "unverified", note: "غير منشور: نسعّر كل إطار بسعر صورة بمقاس الإطار، والتكلفة الفعلية تُسجَّل من usage." },
    { item: "SVG", status: "verified", note: "output_format svg على generations فقط، n = 1، بلا صور مرجعية؛ رسم متجه بلا سكربتات ولا صور مدمجة. svg.model مطلوب على حسابنا (رد OpenAI: «SVG generation requires 'svg.model'»): نرسل gpt-6.1-sol ($2 / $10 لكل مليون توكن)." },
    { item: "سعر SVG", status: "unverified", note: "OpenAI: سعر الصورة المرجعية + توكنات النموذج اللي يكتب الرسم (غير محدد)؛ نضيف سقف $0.10 والتكلفة الفعلية تُسجَّل من usage." },
    { item: "الخلفية الشفافة", status: "unverified", note: "المرجع يذكرها لنسخ 2.5 بالاسم وليس 2.6؛ غير معروضة." },
    { item: "التعديل بالتأشير (markup)", status: "unverified", note: "موثّق لـ 2.6 لكن يحتاج طبقة PNG شفافة بنفس المقاس؛ غير معروض بعد." },
    { item: "التقدم والإلغاء", status: "verified", note: "طلب متزامن بلا نسبة تقدم ولا إلغاء." },
    { item: "طول البرومبت", status: "verified", note: "حتى 32,000 حرف (مرجع Images API)." },
  ],
  notes: ["كل طلب متزامن: يرجع بالصور مباشرة (base64) ونحفظها في تخزيننا."],
};

// ───────────────────────────── Nano Banana (fal.ai) · Seedream 5.0 Lite (ModelArk) ─────────────────────────────
// Checked on 2026-10-10: fal's model pages and OpenAPI schemas (fal-ai/nano-banana, nano-banana-2, nano-banana-pro and
// their /edit endpoints; prices from fal's model pages), and BytePlus's image generation API (POST /images/generations,
// Seedream 5.0 lite = seedream-5-0-260128). Each is priced per image; prompts and references are not charged by them.

export interface SimpleImageSpec {
  id: string;
  name: string;
  provider: { id: "fal" | "byteplus-modelark" | "realface"; label: string };
  model: { id: string; family: string; version: string };
  /** fal: the edit endpoint used when there are reference pictures */
  editModel?: string;
  aspects: string[];
  /** the resolutions offered and what one image costs at each (USD); one entry = no choice */
  tiers: { value: string; label: string; usd: number }[];
  maxRefs: number;
  maxCount: number;
  promptMax: number;
  /** what each reference picture adds (USD), when the provider charges for inputs (FLUX 2: per megapixel) */
  refUsd?: number;
  /** what the reference pictures do (default «بصور مرجعية») */
  refsLabel?: string;
  /** the name of the tier choice (default «الدقة») */
  tierLabel?: string;
  /** the prompt's language: Arabic is understood (default true) */
  arabic?: boolean;
  /** options of this model alone (e.g. Nano Banana 3's transparent background), before «عدد الصور» */
  extraOptions?: GeneratorDef["options"];
  sources: GeneratorDef["sources"];
  verification: GeneratorDef["verification"];
}

const ASPECT_HINT: Record<string, string> = { "1:1": "مربع", "16:9": "أفقي", "9:16": "عمودي", "3:2": "أفقي", "2:3": "عمودي", "4:3": "أفقي", "3:4": "عمودي", "21:9": "سينمائي عريض", "4:5": "عمودي", "5:4": "أفقي", "4:1": "شريط أفقي عريض", "1:4": "شريط عمودي طويل", "8:1": "لافتة طويلة جدًا", "1:8": "لافتة عمودية طويلة جدًا" };

/** A picture generator sold per image (fal's Nano Banana family, ModelArk's Seedream). */
export function simpleImage(spec: SimpleImageSpec): GeneratorDef {
  const modes: ModeDef[] = [
    { id: "text_to_image", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
    { id: "image_reference", label: spec.refsLabel ?? "بصور مرجعية", refStyle: "references", refs: { image: { min: 1, max: spec.maxRefs } }, promptRequired: true },
  ];
  const refsOf = (d: { refs: unknown[] }) => Math.min(spec.maxRefs, d.refs.length);
  const tierOf = (v: unknown) => spec.tiers.find((t) => t.value === v) ?? spec.tiers[0];
  const def: GeneratorDef = {
    id: spec.id,
    name: spec.name,
    output: "image",
    defaultSection: "images",
    provider: spec.provider,
    model: spec.model,
    api:
      spec.provider.id === "fal"
        ? { name: "fal.ai queue", endpoint: `POST ${spec.model.id}${spec.editModel ? ` · POST ${spec.editModel}` : ""}`, tracking: "sync", progress: "none", cancel: "none" }
        : { name: "ModelArk Image generation API", endpoint: "POST /api/v3/images/generations", tracking: "sync", progress: "none", cancel: "none" },
    modes,
    options: [
      { key: "aspect", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "1:1", values: spec.aspects.map((a) => ({ value: a, label: a, ...(ASPECT_HINT[a] ? { hint: ASPECT_HINT[a] } : {}) })) },
      ...(spec.tiers.length > 1 ? [{ key: "resolution", label: spec.tierLabel ?? "الدقة", kind: "choice" as const, ltr: !spec.tierLabel, default: spec.tiers[0].value, values: spec.tiers.map((t) => ({ value: t.value, label: t.label })) }] : []),
      ...(spec.extraOptions ?? []),
      { key: "count", label: "عدد الصور", kind: "int", min: 1, max: spec.maxCount, default: 1, unit: "صورة" },
    ],
    files: { image: IMAGE_FILE },
    prompt: {
      label: "البرومبت",
      placeholder: "صف الصورة التي تريدها…",
      max: spec.promptMax,
      arabic: spec.arabic ?? true,
      ...(spec.arabic === false ? { arabicNote: `${spec.name} يفهم الإنجليزية أفضل؛ اكتب البرومبت بالإنجليزية (الكلام المكتوب داخل الصورة يُكتب بين علامتي تنصيص).` } : {}),
    },
    refLabel: (_kind, n) => `Image ${n}`,
    priceKeys: [
      ...spec.tiers.map((t) => ({ key: `img:${t.value}`, label: `صورة${spec.tiers.length > 1 ? ` · ${t.label}` : ""}`, defaultCenti: centiFor(t.usd), basis: `سعر المزوّد المنشور: $${t.usd} للصورة` })),
      ...(spec.refUsd ? [{ key: "ref", label: "كل صورة مرجعية", defaultCenti: centiFor(spec.refUsd), basis: `سعر المزوّد للمدخلات: $${spec.refUsd} للصورة المرجعية (سقف)` }] : []),
    ],
    modeFor: (_style, refs) => (refs.length ? modes[1] : modes[0]),
    // a prompt in Arabic is still sent (a note, not a block): these models just follow English better
    rules: (d) => ({ options: opt(def.options), issues: [], notes: spec.arabic === false && hasArabic(d.prompt) ? [def.prompt.arabicNote!] : [] }),
    price(d, _mode, table) {
      const t = tierOf(d.settings.resolution);
      const per = table[`img:${t.value}`];
      if (per == null) return { ok: false, reason: "سعر هذا الإعداد غير محدد بعد." };
      const n = Math.max(1, Math.min(spec.maxCount, Number(d.settings.count) || 1));
      const lines = [{ label: `${n} × صورة`, centi: n * per }];
      const refs = refsOf(d);
      if (spec.refUsd && refs) {
        const rk = table.ref;
        if (rk == null) return { ok: false, reason: "سعر الصور المرجعية غير محدد بعد." };
        lines.push({ label: `${refs} × صورة مرجعية`, centi: n * refs * rk });
      }
      return total(lines, def.costUsd(d, modes[0]));
    },
    costUsd(d) {
      const n = Math.max(1, Math.min(spec.maxCount, Number(d.settings.count) || 1));
      return n * (tierOf(d.settings.resolution).usd + (spec.refUsd ?? 0) * refsOf(d));
    },
    sources: spec.sources,
    verification: spec.verification,
    notes: ["كل طلب متزامن: يرجع بالصور مباشرة ونحفظها في تخزيننا."],
  };
  return def;
}

const NB_ASPECTS = ["1:1", "16:9", "9:16", "3:2", "2:3", "4:3", "3:4", "4:5", "5:4", "21:9"];
const FAL_CHECKED = "2026-10-10";
const WAN_CHECKED = "2026-10-23";
const OMNI_CHECKED = "2026-10-25";
const falSources = (slug: string) => [
  { label: `fal.ai — ${slug} (schema, endpoints)`, url: `https://fal.ai/models/${slug}/api`, checked: FAL_CHECKED },
  { label: `fal.ai — ${slug} (price)`, url: `https://fal.ai/models/${slug}`, checked: FAL_CHECKED },
];
const falRefsNote = { item: "عدد الصور المرجعية", status: "unverified" as const, note: "نقطة التعديل تقبل قائمة image_urls بلا حد منشور؛ نسمح بعدد محافظ." };

const nanoBanana = simpleImage({
  id: "google-nano-banana",
  name: "Nano Banana",
  provider: { id: "fal", label: "Google (fal.ai)" },
  model: { id: "fal-ai/nano-banana", family: "Nano Banana (Gemini 2.5 Flash Image)", version: "fal" },
  editModel: "fal-ai/nano-banana/edit",
  aspects: NB_ASPECTS,
  tiers: [{ value: "1K", label: "1K", usd: 0.039 }],
  maxRefs: 6,
  maxCount: 4,
  promptMax: 5000,
  sources: falSources("fal-ai/nano-banana"),
  verification: [
    { item: "النسب", status: "verified", note: "aspect_ratio: 21:9 · 16:9 · 3:2 · 4:3 · 5:4 · 1:1 · 4:5 · 3:4 · 2:3 · 9:16." },
    { item: "السعر", status: "verified", note: "$0.039 للصورة (صفحة النموذج في fal)." },
    falRefsNote,
  ],
});

const nanoBanana2 = simpleImage({
  id: "google-nano-banana-2",
  name: "Nano Banana 2",
  provider: { id: "fal", label: "Google (fal.ai)" },
  model: { id: "fal-ai/nano-banana-2", family: "Nano Banana 2", version: "fal" },
  editModel: "fal-ai/nano-banana-2/edit",
  aspects: NB_ASPECTS,
  tiers: [
    { value: "1K", label: "1K", usd: 0.08 },
    { value: "2K", label: "2K", usd: 0.12 },
    { value: "4K", label: "4K", usd: 0.16 },
  ],
  maxRefs: 8,
  maxCount: 4,
  promptMax: 5000,
  sources: falSources("fal-ai/nano-banana-2"),
  verification: [
    { item: "النسب والدقة", status: "verified", note: "aspect_ratio بالنسب المعروضة؛ resolution: 0.5K · 1K · 2K · 4K (نعرض 1K و2K و4K)." },
    { item: "السعر", status: "verified", note: "$0.08 للصورة عند 1K؛ 2K ×1.5 و4K ×2 (صفحة النموذج في fal)." },
    falRefsNote,
  ],
});

const nanoBananaPro = simpleImage({
  id: "google-nano-banana-pro",
  name: "Nano Banana Pro",
  provider: { id: "fal", label: "Google (fal.ai)" },
  model: { id: "fal-ai/nano-banana-pro", family: "Nano Banana Pro (Gemini 3 Pro Image)", version: "fal" },
  editModel: "fal-ai/nano-banana-pro/edit",
  aspects: NB_ASPECTS,
  tiers: [
    { value: "1K", label: "1K", usd: 0.15 },
    { value: "2K", label: "2K", usd: 0.15 },
    { value: "4K", label: "4K", usd: 0.3 },
  ],
  maxRefs: 8,
  maxCount: 4,
  promptMax: 5000,
  sources: falSources("fal-ai/nano-banana-pro"),
  verification: [
    { item: "النسب والدقة", status: "verified", note: "aspect_ratio بالنسب المعروضة؛ resolution: 1K · 2K · 4K." },
    { item: "السعر", status: "verified", note: "$0.15 للصورة عند 1K و2K، و$0.30 عند 4K (صفحة النموذج في fal)." },
    falRefsNote,
  ],
});

// ───────────────────────────── Nano Banana 3 (fal.ai, 2026-12-08) ─────────────────────────────
// The main generator: text → picture, and the same model's edit endpoint when pictures are attached. Up to 8K, a
// transparent background, 14 aspect ratios (4:1 · 1:4 · 8:1 · 1:8 included). Its tools (upscale, layers, SVG, cutouts,
// depth maps, picture from a video) are separate generators below. Billed by token: see config/jawad/nano-banana-3.ts.

const nb3Sources = (slug: string) => [
  { label: `fal.ai — ${slug} (schema)`, url: `https://fal.ai/models/${slug}/api`, checked: NB3_CHECKED },
  { label: `fal.ai — ${slug} (price: by token)`, url: `https://fal.ai/models/${slug}`, checked: NB3_CHECKED },
];
const nb3PriceNote = { item: "السعر", status: "verified" as const, note: "fal يحاسب بالتوكن: دخل $1.764 للمليون، وخرج الصورة $35.294 للمليون؛ عدد توكنات الصورة (عدّ Google): 1K = 1,120 · 2K = 1,680 · 4K = 3,780 · 8K = 11,340 (صفحة fal «How to use Nano Banana 3»)." };
const nb3AllowanceNote = { item: "بدل التفكير والنص", status: "unverified" as const, note: `تفكير النموذج ونصوصه يزيدون على الصورة؛ نضيف بدلًا ثابتًا $${NB3_TEXT_ALLOWANCE_USD} للصورة (٤٠٠ توكن نص؛ مثال fal يعرض ٢٠٠) فيكون سعرنا سقفًا لا ينقص عن فاتورة fal.` };

const nanoBanana3 = simpleImage({
  id: NB3_ID,
  name: "Nano Banana 3",
  provider: { id: "fal", label: "Google (fal.ai)" },
  model: { id: NB3_MODELS.text, family: "Nano Banana 3", version: "fal" },
  editModel: NB3_MODELS.edit,
  aspects: NB3_ASPECTS,
  tiers: NB3_TIERS.map((t) => ({ value: t, label: t, usd: nb3PictureUsd(t) })),
  maxRefs: 14,
  maxCount: 4,
  promptMax: 5000,
  refUsd: NB3_REF_USD,
  extraOptions: [
    {
      key: "background",
      label: "الخلفية",
      kind: "choice",
      default: "auto",
      values: [
        { value: "auto", label: "تلقائي" },
        { value: "transparent", label: "شفافة", hint: "PNG حقيقي بدون خلفية (حتى 4K)" },
      ],
    },
  ],
  sources: nb3Sources(NB3_MODELS.text),
  verification: [
    { item: "النسب", status: "verified", note: "aspect_ratio: auto · 21:9 · 16:9 · 3:2 · 4:3 · 5:4 · 1:1 · 4:5 · 3:4 · 2:3 · 9:16 · 4:1 · 1:4 · 8:1 · 1:8." },
    { item: "الدقة", status: "verified", note: "resolution: 1K · 2K · 4K · 8K بمساحة البكسلات (8K بنسبة 16:9 = 10880×6120)؛ ملف 8K بصيغة png حوالي 100 ميجابايت." },
    { item: "الخلفية الشفافة", status: "verified", note: "background = transparent يتطلب output_format = png ويرجّع RGBA حقيقيًا؛ نمنعها مع 8K لأن الملف ضخم." },
    nb3PriceNote,
    nb3AllowanceNote,
    { item: "عدد الصور المرجعية", status: "unverified", note: "نقطة التعديل تقبل image_urls بلا حد منشور؛ نسمح بـ١٤ (حد نقطة SVG)." },
    { item: "الصورة الثابتة بالتفكير العالي", status: "unverified", note: "نرسل thinking_level = medium دائمًا؛ Google تقول إن 4K و8K مع high قد تأخذ دقائق." },
    { item: "الدقة 8K والمهلة", status: "unverified", note: "ننتظر الطلب حتى ٢٧٠ ثانية؛ إن أخذ 8K أطول يرجع «أخذ وقت أطول» وما يُخصم." },
  ],
});
{
  const base = nanoBanana3.rules;
  nanoBanana3.rules = (d, mode) => {
    const r = base(d, mode);
    const at8k = d.settings.resolution === "8K";
    const issues = [...r.issues];
    if (at8k && d.settings.background === "transparent") issues.push({ field: "background", message: "الخلفية الشفافة حتى 4K (ملف 8K بصيغة PNG ضخم)؛ اختر 4K أو خلفية تلقائية." });
    return {
      ...r,
      options: r.options.map((o) => (o.key === "background" && at8k ? { ...o, disabledValues: { transparent: "حتى 4K" } } : o)),
      issues,
      notes: [...r.notes, "8K ملفه كبير ويأخذ وقتًا أطول؛ جرّب 1K أو 2K أولًا ثم كبّر ما يعجبك."],
    };
  };
}

// ───────────────────────────── FLUX 2 Pro · Ideogram 3 (fal.ai) ─────────────────────────────
// Checked on 2026-10-10: fal's model pages (prices) and OpenAPI schemas. Neither takes an aspect ratio: their image_size
// presets are sent instead (FAL_IMAGE_SIZES); FLUX 2 Pro makes one picture per request.

const FLUX_ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4"];
/** fal's image_size presets for a ratio (FLUX 2 and Ideogram). */
export const FAL_IMAGE_SIZES: Record<string, string> = { "1:1": "square_hd", "16:9": "landscape_16_9", "9:16": "portrait_16_9", "4:3": "landscape_4_3", "3:4": "portrait_4_3" };

const flux2Pro = simpleImage({
  id: "bfl-flux-2-pro",
  name: "FLUX.2 Pro",
  provider: { id: "fal", label: "Black Forest Labs (fal.ai)" },
  model: { id: "fal-ai/flux-2-pro", family: "FLUX.2 [pro]", version: "fal" },
  editModel: "fal-ai/flux-2-pro/edit",
  aspects: FLUX_ASPECTS,
  // the presets are about one megapixel: the first megapixel is $0.03
  tiers: [{ value: "1MP", label: "1MP", usd: 0.03 }],
  refUsd: 0.03,
  refsLabel: "تعديل صورك أو دمجها",
  maxRefs: 4,
  maxCount: 1,
  promptMax: 5000,
  arabic: false,
  sources: falSources("fal-ai/flux-2-pro"),
  verification: [
    { item: "المقاسات", status: "verified", note: "image_size: square_hd · landscape_16_9 · portrait_16_9 · landscape_4_3 · portrait_4_3 (نحوّل النسبة لها)." },
    { item: "السعر", status: "verified", note: "$0.03 لأول ميجابكسل، و$0.015 لكل ميجابكسل إضافي من المدخلات والمخرجات (صفحة النموذج في fal)." },
    { item: "الصور المرجعية", status: "unverified", note: "نقطة /edit تأخذ image_urls بلا حد منشور؛ نسمح بـ4، ونسعّر كل صورة مرجعية بسقف $0.03 (حتى ميجابكسلين)." },
    { item: "عدد الصور", status: "verified", note: "لا يوجد num_images: صورة واحدة لكل طلب." },
  ],
});

const ideogram3 = simpleImage({
  id: "ideogram-v3",
  name: "Ideogram 3",
  provider: { id: "fal", label: "Ideogram (fal.ai)" },
  model: { id: "fal-ai/ideogram/v3", family: "Ideogram 3.0", version: "fal" },
  aspects: FLUX_ASPECTS,
  tiers: [
    { value: "BALANCED", label: "متوازن", usd: 0.06 },
    { value: "TURBO", label: "سريع", usd: 0.03 },
    { value: "QUALITY", label: "أعلى جودة", usd: 0.09 },
  ],
  tierLabel: "السرعة والجودة",
  refsLabel: "ستايل من صورك",
  maxRefs: 3,
  maxCount: 4,
  promptMax: 5000,
  arabic: false,
  sources: falSources("fal-ai/ideogram/v3"),
  verification: [
    { item: "المقاسات", status: "verified", note: "image_size: square_hd · landscape_16_9 · portrait_16_9 · landscape_4_3 · portrait_4_3." },
    { item: "السرعة والسعر", status: "verified", note: "rendering_speed: TURBO $0.03 · BALANCED $0.06 · QUALITY $0.09 للصورة (صفحة النموذج في fal)." },
    { item: "الصور المرجعية", status: "verified", note: "image_urls صور ستايل فقط (JPEG/PNG/WebP، مجموعها ≤ 10MB)، لا تعديل للصورة نفسها." },
  ],
});

/** Seedream 5.0 Lite at 2K: the pixel size of each ratio (the size parameter takes width×height). */
export const SEEDREAM_SIZES: Record<string, [number, number]> = {
  "1:1": [2048, 2048], "16:9": [2560, 1440], "9:16": [1440, 2560], "3:2": [2496, 1664], "2:3": [1664, 2496], "4:3": [2304, 1728], "3:4": [1728, 2304], "21:9": [3024, 1296],
};

const seedreamLite = simpleImage({
  id: "byteplus-seedream-5-lite",
  name: "Seedream 5.0 Lite",
  provider: { id: "byteplus-modelark", label: "BytePlus ModelArk" },
  model: { id: "seedream-5-0-260128", family: "Seedream 5.0 Lite", version: "260128" },
  aspects: Object.keys(SEEDREAM_SIZES),
  tiers: [{ value: "2K", label: "2K", usd: 0.035 }],
  maxRefs: 10,
  maxCount: 4,
  promptMax: 3000,
  sources: [{ label: "BytePlus — ModelArk Image generation API", url: "https://docs.byteplus.com/en/docs/ModelArk/1541523", checked: FAL_CHECKED }],
  verification: [
    { item: "اسم النموذج", status: "verified", note: "seedream-5-0-260128 (Seedream 5.0 lite) على نقطة images/generations." },
    { item: "السعر", status: "unverified", note: "$0.035 للصورة كما تنشره مواقع الوسطاء؛ صفحة أسعار BytePlus لم تُقرأ مباشرة — راجعه في /jawad-ai/admin/prices." },
    { item: "المقاسات", status: "unverified", note: "مقاسات 2K بالبكسل كما في وثائق Seedream 4.x؛ 5.0 lite يوثّق 2K و3K." },
    { item: "عدد الصور المرجعية", status: "unverified", note: "Seedream 4.x يقبل حتى 14؛ نسمح بـ10." },
  ],
});

// ───────────────────────────── BytePlus ModelArk · Seedance ─────────────────────────────

/** Output pixel sizes per resolution and ratio (ModelArk "Create a video generation task", width/height table). */
const SEEDANCE_PIXELS: Record<"2.5" | "2.0", Record<string, Record<string, [number, number]>>> = {
  "2.5": {
    "480p": { "16:9": [854, 480], "4:3": [752, 560], "1:1": [640, 640], "3:4": [560, 752], "9:16": [480, 854], "21:9": [992, 432] },
    "720p": { "16:9": [1280, 720], "4:3": [1112, 834], "1:1": [960, 960], "3:4": [834, 1112], "9:16": [720, 1280], "21:9": [1470, 630] },
    "1080p": { "16:9": [1920, 1080], "4:3": [1664, 1248], "1:1": [1440, 1440], "3:4": [1248, 1664], "9:16": [1080, 1920], "21:9": [2206, 946] },
  },
  "2.0": {
    "480p": { "16:9": [864, 496], "4:3": [752, 560], "1:1": [640, 640], "3:4": [560, 752], "9:16": [496, 864], "21:9": [992, 432] },
    "720p": { "16:9": [1280, 720], "4:3": [1112, 834], "1:1": [960, 960], "3:4": [834, 1112], "9:16": [720, 1280], "21:9": [1470, 630] },
    "1080p": { "16:9": [1920, 1080], "4:3": [1664, 1248], "1:1": [1440, 1440], "3:4": [1248, 1664], "9:16": [1080, 1920], "21:9": [2206, 946] },
    "4k": { "16:9": [3840, 2160], "4:3": [3326, 2494], "1:1": [2880, 2880], "3:4": [2494, 3326], "9:16": [2160, 3840], "21:9": [4398, 1886] },
  },
};
/** USD per 1M tokens, online inference, input without video (ModelArk model pricing page). */
const SEEDANCE_RATE: Record<"2.5" | "2.0", Record<string, number>> = {
  "2.5": { "480p": 10.7, "720p": 10.7, "1080p": 11.7 },
  "2.0": { "480p": 7.0, "720p": 7.0, "1080p": 7.7, "4k": 4.0 },
};
/** USD per 1M tokens when the input contains a video (same pricing page). The whole task is billed at this rate. */
const SEEDANCE_RATE_WITH_VIDEO: Record<"2.5" | "2.0", Record<string, number>> = {
  "2.5": { "480p": 6.4, "720p": 6.4, "1080p": 7.0 },
  "2.0": { "480p": 4.3, "720p": 4.3, "1080p": 4.7, "4k": 2.4 },
};
/** tokens = (input video seconds + output seconds) × width × height × 24 / 1024 (ModelArk pricing). Ceiling: the largest size of the resolution. */
const seedanceSecondUsd = (v: "2.5" | "2.0", res: string, ratio?: string) => {
  const sizes = SEEDANCE_PIXELS[v][res];
  const px = ratio && sizes[ratio] ? sizes[ratio][0] * sizes[ratio][1] : Math.max(...Object.values(sizes).map(([w, h]) => w * h));
  return ((px * 24) / 1024) * (SEEDANCE_RATE[v][res] / 1e6);
};

const RATIO_VALUES = [
  { value: "16:9", label: "16:9", hint: "أفقي" },
  { value: "9:16", label: "9:16", hint: "عمودي" },
  { value: "1:1", label: "1:1", hint: "مربع" },
  { value: "4:3", label: "4:3" },
  { value: "3:4", label: "3:4" },
  { value: "21:9", label: "21:9", hint: "سينمائي عريض" },
];
const RES_LABEL: Record<string, string> = { "480p": "480p", "720p": "720p", "1080p": "1080p", "4k": "4K" };

function seedance(v: "2.5" | "2.0"): GeneratorDef {
  const is25 = v === "2.5";
  const maxSec = is25 ? 30 : 15;
  const lim = is25 ? { images: 30, videos: 10, audios: 10, totalMs: 30_000, clipMax: 30_000 } : { images: 9, videos: 3, audios: 3, totalMs: 15_000, clipMax: 15_000 };
  const modes: ModeDef[] = [
    { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
    { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
    { id: "last_frame", label: "إطار أخير", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["last_frame"], promptRequired: false },
    { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: false },
    {
      id: "omni_reference",
      label: "مراجع متعددة",
      refStyle: "references",
      refs: {
        image: { min: 0, max: lim.images },
        video: { min: 0, max: lim.videos, totalMaxMs: lim.totalMs },
        audio: { min: 0, max: lim.audios, totalMaxMs: lim.totalMs },
      },
      // 2.5 accepts audio-only; the 2.0 series needs at least one image or video
      needsOneOf: is25 ? ["image", "video", "audio"] : ["image", "video"],
      promptRequired: false,
    },
  ];
  const resolutions = is25 ? ["480p", "720p", "1080p"] : ["480p", "720p", "1080p", "4k"];
  const def: GeneratorDef = {
    id: is25 ? "byteplus-seedance-2-5" : "byteplus-seedance-2-0",
    name: is25 ? "Seedance 2.5" : "Seedance 2.0",
    output: "video",
    defaultSection: "video",
    provider: { id: "byteplus-modelark", label: "BytePlus ModelArk" },
    model: is25
      ? { id: "dreamina-seedance-2-5-260628", family: "Dreamina Seedance 2.5", version: "260628" }
      : { id: "dreamina-seedance-2-0-260128", family: "Dreamina Seedance 2.0", version: "260128" },
    api: { name: "ModelArk Video generation API", endpoint: "POST/GET /api/v3/contents/generations/tasks", tracking: "async", progress: "none", cancel: "queued-only" },
    modes,
    options: [
      { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: RATIO_VALUES },
      { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: resolutions.map((r) => ({ value: r, label: RES_LABEL[r] })) },
      { key: "duration", label: "المدة", kind: "int", min: 4, max: maxSec, default: 5, unit: "ثانية" },
      { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "حوار ومؤثرات وموسيقى يولّدها النموذج" },
    ],
    files: {
      image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB - 1, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5 },
      video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minPixels: 407_696, maxPixels: 8_295_044, minMs: 2000, maxMs: lim.clipMax, minFps: 24, maxFps: 60 },
      audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 2000, maxMs: lim.clipMax },
    },
    // No hard limit documented (we accept up to 32,000 characters); BytePlus advises ≤ 500 Chinese characters or 1,000 English words
    prompt: {
      label: "البرومبت",
      placeholder: "صف المشهد والحركة والكاميرا… (اختياري مع المراجع)",
      max: 32000,
      // the owner (17 Dec 2026): Seedance 2.0 takes an Arabic prompt too — no block, no warning
      arabic: true,
      advise: { maxWords: 1000, maxCjk: 500, note: "البرومبت أطول مما تنصح به BytePlus (1000 كلمة إنجليزية أو 500 حرف صيني)؛ قد يتجاهل المولد بعض التفاصيل ويركّز على الأهم. يمكنك الإرسال مع ذلك." },
    },
    priceKeys: [
      ...resolutions.map((r) => ({
        key: `sec:${r}`,
        label: `كل ثانية · ${RES_LABEL[r]}`,
        // 4K waits for the owner: a long 4K file can pass the 50MB per-file storage limit (provider paid, file not saved)
        defaultCenti: r === "4k" ? null : centiFor(seedanceSecondUsd(v, r)),
        basis:
          r === "4k"
            ? `موقوف حتى تحدد سعره: ملف 4K الطويل قد يتجاوز حد 50MB لكل ملف في التخزين. ارفع الحد في Supabase أولًا. السعر المحسوب: ${(centiFor(seedanceSecondUsd(v, r)) / 100).toFixed(2)} للثانية ($${SEEDANCE_RATE[v][r]}/مليون توكن)`
            : `$${SEEDANCE_RATE[v][r]}/مليون توكن × أكبر مقاس للدقة × 24 إطار ÷ 1024`,
      })),
      ...resolutions.map((r) => ({
        key: `vref:sec:${r}`,
        label: `كل ثانية من فيديو مرجعي · ${RES_LABEL[r]}`,
        // Priced like an output second (the higher "without video" rate): the real "with video" rate is lower,
        // which leaves room for the minimum token consumption ModelArk only estimates. 4K follows sec:4k (held).
        defaultCenti: r === "4k" ? null : centiFor(seedanceSecondUsd(v, r)),
        basis:
          r === "4k"
            ? "يتبع 4K: موقوف حتى تحدد سعره"
            : `سقف: بسعر ثانية المخرج ($${SEEDANCE_RATE[v][r]}/مليون)، والفعلي مع فيديو $${SEEDANCE_RATE_WITH_VIDEO[v][r]}/مليون + حد أدنى تقديري للتوكنات`,
      })),
      DIRECTOR_PRICE_LINE,
      {
        key: EDIT_CLAUDE_KEY,
        label: "التعديل الذكي · جواد يكتب البرومبت المعدّل (للمرة)",
        defaultCenti: centiFor(EDIT_CLAUDE_USD),
        basis: `سقف إجابة واحدة من جواد (Claude Opus 5.5 تحت الغطاء): مهارة المخرج الخارق (~10,000 توكن × $5/مليون) + حتى 16 لقطة والنصوص (~8,000 × $4) + حتى 6,000 توكن ناتج × $20 = $${EDIT_CLAUDE_USD.toFixed(3)}`,
      },
      { key: EDIT_FEE_KEY, label: "التعديل الذكي · رسوم إضافية (للمرة)", defaultCenti: 3000, basis: "تكلفة ثابتة حدّدها المالك (0.30 ريال) فوق Claude وسعر الفيديو" },
    ],
    modeFor(style, refs) {
      if (!refs.length) return modes[0];
      if (style === "frames") {
        if (refs.length >= 2) return modes.find((mode) => mode.id === "first_last_frame")!;
        return modes.find((mode) => mode.id === (refs[0]?.role === "last_frame" ? "last_frame" : "first_frame"))!;
      }
      return modes.find((mode) => mode.id === "omni_reference")!;
    },
    rules(d, mode) {
      const issues: Issue[] = [];
      const notes: string[] = [];
      const states: Partial<Record<string, Partial<OptionState>>> = {};
      if (mode.refStyle === "frames") {
        // ModelArk keeps the first frame's aspect ratio in image-to-video (2.5: only "adaptive"); we never crop silently
        states.ratio = { fixed: { value: "adaptive", reason: `النسبة تتبع صورة الإطار ${mode.id === "last_frame" ? "الأخير" : "الأول"} تلقائيًا` } };
        notes.push(`في وضع الإطارات تُحفظ نسبة صورة الإطار ${mode.id === "last_frame" ? "الأخير" : "الأول"} كما هي (adaptive)، ولا نقص الصورة.`);
        if (mode.id === "first_last_frame") notes.push("إذا اختلفت نسبة الإطار الأخير عن الأول، يقصّه المزوّد ليطابق الأول.");
      }
      if (!def.prompt.arabic && hasArabic(d.prompt)) issues.push({ field: "prompt", message: def.prompt.arabicNote! });
      return { options: opt(def.options, states), issues, notes };
    },
    price(d, mode, table) {
      const res = String(d.settings.resolution);
      const sec = Number(d.settings.duration);
      const per = table[`sec:${res}`];
      if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
      const lines = [{ label: `${sec} ث · ${RES_LABEL[res] ?? res}`, centi: per * sec }];
      const vids = d.refs.filter((r) => r.kind === "video");
      if (vids.length) {
        const vk = table[`vref:sec:${res}`];
        if (vk == null) return { ok: false, reason: "مراجع الفيديو بهذه الدقة غير مسعّرة." };
        const inSec = Math.ceil(vids.reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000);
        lines.push({ label: `${inSec} ث فيديو مرجعي`, centi: inSec * vk });
      }
      void mode;
      return total(lines, def.costUsd(d, mode));
    },
    costUsd(d, mode) {
      const res = String(d.settings.resolution);
      if (!SEEDANCE_PIXELS[v][res]) return null;
      const ratio = mode.refStyle === "frames" ? undefined : String(d.settings.ratio);
      const inMs = d.refs.filter((r) => r.kind === "video").reduce((s, r) => s + (r.durationMs ?? 0), 0);
      if (!inMs) return seedanceSecondUsd(v, res, ratio) * Number(d.settings.duration);
      // With a video in the input: (input + output seconds) at the "with video" rate
      const perSec = seedanceSecondUsd(v, res, ratio) * (SEEDANCE_RATE_WITH_VIDEO[v][res] / SEEDANCE_RATE[v][res]);
      return perSec * (inMs / 1000 + Number(d.settings.duration));
    },
    // Seedance 2.0 references in a prompt: @image1 · @video1 · @audio1, by type in the order they are sent
    refLabel: (kind, n) => `@${kind}${n}`,
    sources: [
      { label: "BytePlus ModelArk — Create a video generation task", url: "https://docs.byteplus.com/en/docs/ModelArk/1520757", checked: CHECKED },
      { label: "BytePlus ModelArk — Retrieve / List / Cancel a video generation task", url: "https://docs.byteplus.com/en/docs/ModelArk/1521309", checked: CHECKED },
      { label: "BytePlus ModelArk — Model pricing (video generation)", url: "https://docs.byteplus.com/en/docs/ModelArk/1544106", checked: CHECKED },
      { label: "Seedance 2.0 multimodal guide (@image1 · @video1 · @audio1 by upload order) — public guide", url: "https://wavespeed.ai/blog/posts/seedance-2-0-complete-guide-multimodal-video-creation/", checked: CHECKED },
    ],
    verification: [
      { item: "الأوضاع", status: "verified", note: "نص · إطار أول · إطار أول وأخير · مراجع متعددة، ولا يُجمع بينها في طلب واحد." },
      { item: "النِّسب", status: "verified", note: "16:9 · 9:16 · 1:1 · 4:3 · 3:4 · 21:9؛ في أوضاع الإطارات نرسل adaptive (تتبع الإطار الأول)." },
      { item: "الدقة", status: "verified", note: is25 ? "480p · 720p · 1080p" : "480p · 720p · 1080p · 4K" },
      { item: "المدة", status: "verified", note: `من 4 إلى ${maxSec} ثانية (نرسل مدة محددة، لا -1).` },
      { item: "المراجع", status: "verified", note: `صور 1–${lim.images}، صوت حتى ${lim.audios} (مجموع ≤ ${lim.totalMs / 1000} ث، كل مقطع 2–${lim.clipMax / 1000} ث، MP3/WAV ≤ 15MB)؛ صورة ≤ 30MB، أضلاع 300–6000، نسبة 0.4–2.5.${is25 ? "" : " الصوت وحده غير مقبول في 2.0."}` },
      { item: "اللغة", status: "verified", note: is25 ? "يدعم البرومبت العربي." : "رسميًا للإنجليزية وبعض اللغات، لكننا نقبل البرومبت العربي بلا منع (أمر المالك)." },
      { item: "طول البرومبت", status: "verified", note: "لا حد ثابت موثّق؛ يُنصح بـ ≤ 1000 كلمة إنجليزية أو 500 حرف صيني. نقبل حتى 32,000 حرف وننبّه بعد التوصية دون منع." },
      { item: "السعر", status: "verified", note: `توكنات = (مدة الفيديو المرجعي + المخرج) × العرض × الارتفاع × 24 ÷ 1024؛ بلا فيديو مرجعي: ${resolutions.map((r) => `${RES_LABEL[r]} $${SEEDANCE_RATE[v][r]}`).join(" · ")} لكل مليون. لا يُحسب الفشل.` },
      { item: "مراجع الفيديو", status: "unverified", note: `مع فيديو مرجعي تُحسب المهمة كلها بسعر «مع فيديو» (${resolutions.map((r) => `${RES_LABEL[r]} $${SEEDANCE_RATE_WITH_VIDEO[v][r]}`).join(" · ")} لكل مليون)، مع حد أدنى للتوكنات تقديري فقط؛ نسعّر ثانية المرجع افتراضيًا كثانية مخرج (سقف).` },
      { item: "التقدم", status: "verified", note: "الحالات queued/running/succeeded/failed/expired بلا نسبة مئوية؛ نعرض مؤشرًا غير محدد." },
      { item: "الإلغاء", status: "verified", note: "ممكن فقط والمهمة في الطابور (queued)." },
      { item: "الإشعارات", status: "verified", note: "callback_url يرسل POST عند تغيّر الحالة؛ نتحقق منه بالاستعلام عن المهمة ولا نثق بمحتواه." },
      { item: "الحفظ", status: "verified", note: "رابط الفيديو صالح 24 ساعة؛ ننسخه فورًا إلى تخزيننا." },
      { item: "أسماء المراجع في البرومبت", status: "unverified", note: "‎@image1 · ‎@video1 · ‎@audio1 حسب النوع وترتيب الإرسال، من أدلة Seedance 2.0 المنشورة؛ صفحة ModelArk الرسمية لا تُقرأ آليًا هنا. كل «‎@اسم» يُرسل بهذا الشكل." },
      ...(is25 ? [] : [{ item: "4K", status: "verified" as const, note: "مدعوم من المزوّد، لكنه موقوف عندنا حتى تحدد سعره: الملف الطويل قد يتجاوز حد 50MB لكل ملف في التخزين." }]),
    ],
    notes: [],
  };
  return def;
}

// ───────────────────────────── Kling 3.0 Pro (fal.ai) ─────────────────────────────
// Checked on 2026-10-10: fal's model pages and OpenAPI schemas (fal-ai/kling-video/v3/pro/text-to-video and
// /image-to-video). Priced per second of video: $0.112 without sound, $0.168 with it. A task on fal's queue, followed
// like ModelArk's (submit, then the status until the video is ready).

export const KLING_SECOND_USD = { audio: 0.168, silent: 0.112 } as const;

const klingModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: true },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: true },
];

const kling3: GeneratorDef = {
  id: "kling-3-pro",
  name: "Kling 3.0",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Kuaishou Kling (fal.ai)" },
  model: { id: "fal-ai/kling-video/v3/pro/text-to-video", family: "Kling 3.0 Pro", version: "v3" },
  api: { name: "fal.ai queue", endpoint: "POST fal-ai/kling-video/v3/pro/text-to-video · POST fal-ai/kling-video/v3/pro/image-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: klingModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: RATIO_VALUES.filter((r) => ["16:9", "9:16", "1:1"].includes(r.value)) },
    { key: "duration", label: "المدة", kind: "int", min: 3, max: 15, default: 5, unit: "ثانية" },
    { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "مؤثرات وموسيقى وكلام (الكلام بالإنجليزية أو الصينية)" },
  ],
  files: { image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 } },
  prompt: {
    label: "البرومبت",
    placeholder: "Describe the scene, the motion and the camera…",
    max: 2500,
    arabic: false,
    arabicNote: "Kling يفهم الإنجليزية أفضل، وكلامه المنطوق بالإنجليزية أو الصينية فقط؛ اكتب البرومبت بالإنجليزية.",
  },
  priceKeys: [
    { key: "sec:audio", label: "كل ثانية · مع الصوت", defaultCenti: centiFor(KLING_SECOND_USD.audio), basis: `سعر المزوّد المنشور: $${KLING_SECOND_USD.audio} للثانية مع الصوت` },
    { key: "sec:silent", label: "كل ثانية · بدون صوت", defaultCenti: centiFor(KLING_SECOND_USD.silent), basis: `سعر المزوّد المنشور: $${KLING_SECOND_USD.silent} للثانية بدون صوت` },
  ],
  modeFor(style, refs) {
    if (!refs.length) return klingModes[0];
    return refs.length >= 2 ? klingModes[2] : klingModes[1];
  },
  rules(d, mode) {
    const notes: string[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
      notes.push("في وضع الإطارات يتبع الفيديو نسبة صورة الإطار الأول.");
    }
    if (hasArabic(d.prompt)) notes.push(kling3.prompt.arabicNote!);
    return { options: opt(kling3.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const audio = d.settings.audio !== false;
    const per = table[audio ? "sec:audio" : "sec:silent"];
    if (per == null) return { ok: false, reason: "سعر هذا الإعداد غير محدد بعد." };
    const sec = Math.max(3, Math.min(15, Math.round(Number(d.settings.duration) || 5)));
    return total([{ label: `${sec} ث${audio ? " · مع الصوت" : ""}`, centi: per * sec }], kling3.costUsd(d, mode));
  },
  costUsd(d) {
    const sec = Math.max(3, Math.min(15, Math.round(Number(d.settings.duration) || 5)));
    return sec * (d.settings.audio !== false ? KLING_SECOND_USD.audio : KLING_SECOND_USD.silent);
  },
  sources: [
    ...falSources("fal-ai/kling-video/v3/pro/text-to-video"),
    { label: "fal.ai — fal-ai/kling-video/v3/pro/image-to-video (schema)", url: "https://fal.ai/models/fal-ai/kling-video/v3/pro/image-to-video/api", checked: FAL_CHECKED },
  ],
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص (text-to-video) · إطار أول (start_image_url) · إطار أول وأخير (+ end_image_url) عبر image-to-video." },
    { item: "النسب", status: "verified", note: "aspect_ratio: 16:9 · 9:16 · 1:1 في وضع النص؛ وضع الإطارات بلا نسبة (تتبع الصورة)." },
    { item: "المدة", status: "verified", note: "من 3 إلى 15 ثانية." },
    { item: "الصوت", status: "verified", note: "generate_audio؛ الكلام المنطوق بالإنجليزية أو الصينية، وغيرهما يُترجم للإنجليزية." },
    { item: "السعر", status: "verified", note: "$0.112 للثانية بدون صوت، $0.168 مع الصوت (صفحة النموذج في fal)." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Kling 4.0 and Kling 4.0 Flash (fal.ai) ─────────────────────────────
// Checked on 2026-11-07: fal's schemas of kling/v4/{text-to-video,image-to-video,reference-to-video,video-to-video/edit}
// and kling/v4/flash/{text-to-video,image-to-video,reference-to-video,video-to-video}, and their model pages.
// Kling 4.0: 3–30 s, 720p or 1080p, a first frame and a last frame (fal also takes up to 8 middle keyframes: not offered
// here, the studio has no slot for them), references: up to 10 pictures and 5 videos (30 s in all).
// Flash: 3–20 s, 720p only, a first frame only, references: up to 10 pictures and 5 videos (20 s in all).
// Both: 16:9 · 9:16 · 1:1 · 21:9; references named @Image1…, @Video1… in the prompt. Price per second of output by
// resolution; with any input video (references, or the edit card) a cheaper rate per second billed on the input plus
// the output, at least twice the output. fal announced Flash «with native audio»; neither schema has a sound switch.
// Each has two cards like Omni 1.2: making a video, and «تعديل فيديو». Hidden until the owner enables them.

type Kling4Variant = "full" | "flash";
export const KLING4_ID = "kling-4";
export const KLING4_EDIT_ID = "kling-4-edit";
export const KLING4_FLASH_ID = "kling-4-flash";
export const KLING4_FLASH_EDIT_ID = "kling-4-flash-edit";
/** fal's published prices a second, by resolution: plain, and with an input video. */
export const KLING4_USD: Record<Kling4Variant, Record<string, { second: number; withVideo: number }>> = {
  full: { "720p": { second: 0.157, withVideo: 0.094 }, "1080p": { second: 0.235, withVideo: 0.141 } },
  flash: { "720p": { second: 0.094, withVideo: 0.063 } },
};
export const KLING4_FLASH_USD = KLING4_USD.flash["720p"];
const KLING4_CHECKED = "2026-11-07";
const KLING4_SPEC: Record<Kling4Variant, { name: string; path: string; maxSec: number; res: string[]; lastFrame: boolean; editPath: string }> = {
  full: { name: "Kling 4.0", path: "kling/v4", maxSec: 30, res: ["720p", "1080p"], lastFrame: true, editPath: "video-to-video/edit" },
  flash: { name: "Kling 4.0 Flash", path: "kling/v4/flash", maxSec: 20, res: ["720p"], lastFrame: false, editPath: "video-to-video" },
};
/** The output length sent: 3 to the variant's maximum. */
export const kling4Sec = (d: { settings: Settings }, max = 20) => Math.max(3, Math.min(max, Math.round(Number(d.settings.duration) || 5)));
/** Seconds of the input videos together (rounded up). */
export const kling4VideoSec = (refs: { kind: string; durationMs?: number | null }[]) =>
  Math.max(0, Math.ceil(refs.filter((r) => r.kind === "video").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000 - 0.05));
/** Billed seconds: the output alone, or with input videos the input plus the output, at least twice the output. */
export const kling4Billed = (outSec: number, videoSec: number, rate: { second: number; withVideo: number } = KLING4_FLASH_USD) =>
  videoSec > 0 ? { per: rate.withVideo, sec: Math.max(videoSec + outSec, 2 * outSec) } : { per: rate.second, sec: outSec };
const kling4Label = (kind: RefKind, n: number) => `@${kind[0].toUpperCase()}${kind.slice(1)}${n}`;
const kling4Res = (v: Kling4Variant, d: { settings: Settings }) => (KLING4_SPEC[v].res.includes(String(d.settings.resolution)) ? String(d.settings.resolution) : KLING4_SPEC[v].res.at(-1)!);
const kling4PriceKeys = (v: Kling4Variant): GeneratorDef["priceKeys"] =>
  KLING4_SPEC[v].res.flatMap((r) => [
    { key: `sec:${r}`, label: `كل ثانية · ${r}`, defaultCenti: centiFor(KLING4_USD[v][r].second), basis: `سعر fal المنشور: $${KLING4_USD[v][r].second} للثانية (${r})` },
    {
      key: `sec:video:${r}`,
      label: `كل ثانية محسوبة · مع فيديو داخل · ${r}`,
      defaultCenti: centiFor(KLING4_USD[v][r].withVideo),
      basis: `سعر fal المنشور مع فيديو داخل: $${KLING4_USD[v][r].withVideo} × (ثواني الفيديو الداخل + الناتج، وأقلها ضعف الناتج) (${r})`,
    },
  ]);
const kling4Sources = (v: Kling4Variant, paths: string[]) =>
  paths.flatMap((p) => [
    { label: `fal.ai — ${KLING4_SPEC[v].path}/${p} (schema)`, url: `https://fal.ai/models/${KLING4_SPEC[v].path}/${p}/api`, checked: KLING4_CHECKED },
    { label: `fal.ai — ${KLING4_SPEC[v].path}/${p} (price)`, url: `https://fal.ai/models/${KLING4_SPEC[v].path}/${p}`, checked: KLING4_CHECKED },
  ]);
const kling4Price = (v: Kling4Variant, def: () => GeneratorDef, d: { settings: Settings; refs: RefMeta[] }, mode: ModeDef, table: Record<string, number | null | undefined>, outSec: number, videoSec: number) => {
  const res = kling4Res(v, d);
  const { sec } = kling4Billed(outSec, videoSec, KLING4_USD[v][res]);
  const per = table[videoSec > 0 ? `sec:video:${res}` : `sec:${res}`];
  if (per == null) return { ok: false as const, reason: "سعر هذا الإعداد غير محدد بعد." };
  const label = videoSec > 0 ? `${outSec} ث ناتج + ${sec - outSec} ث (الفيديو الداخل) · ${res}` : `${outSec} ث · ${res}`;
  return total([{ label, centi: per * sec }], def().costUsd(d as never, mode));
};
const kling4ResOption = (v: Kling4Variant): GeneratorDef["options"] =>
  KLING4_SPEC[v].res.length > 1 ? [{ key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "1080p", values: KLING4_SPEC[v].res.map((r) => ({ value: r, label: r })) }] : [];

function kling4Generator(v: Kling4Variant): GeneratorDef {
  const spec = KLING4_SPEC[v];
  const maxMs = spec.maxSec * 1000;
  const modes: ModeDef[] = [
    { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
    { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
    ...(spec.lastFrame ? [{ id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames" as const, refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"] as RefRole[], promptRequired: false }] : []),
    {
      id: "omni_reference",
      label: "مراجع (صور وفيديو)",
      refStyle: "references",
      refs: { image: { min: 0, max: 10 }, video: { min: 0, max: 5, totalMaxMs: maxMs } },
      needsOneOf: ["image", "video"],
      promptRequired: true,
    },
  ];
  const refMode = modes.at(-1)!;
  const def: GeneratorDef = {
    id: v === "full" ? KLING4_ID : KLING4_FLASH_ID,
    name: spec.name,
    output: "video",
    defaultSection: "video",
    provider: { id: "fal", label: "Kuaishou Kling (fal.ai)" },
    model: { id: `${spec.path}/text-to-video`, family: spec.name, version: v === "full" ? "4.0" : "4.0 flash" },
    api: { name: "fal.ai queue", endpoint: `POST ${spec.path}/text-to-video · image-to-video · reference-to-video`, tracking: "async", progress: "none", cancel: "none" },
    modes,
    options: [
      { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "9:16", values: RATIO_VALUES.filter((r) => ["16:9", "9:16", "1:1", "21:9"].includes(r.value)) },
      ...kling4ResOption(v),
      { key: "duration", label: "المدة", kind: "int", min: 3, max: spec.maxSec, default: 5, unit: "ثانية" },
    ],
    files: {
      image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
      video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 4553, minAspect: 0.4, maxAspect: 2.5, minMs: 3000, maxMs },
    },
    prompt: {
      label: "البرومبت",
      placeholder: "Describe the scene, the motion and the camera… (with references: «@Image1 runs through @Video1»)",
      max: 4000,
      arabic: false,
      arabicNote: "Kling يفهم الإنجليزية أفضل؛ اكتب البرومبت بالإنجليزية.",
    },
    priceKeys: kling4PriceKeys(v),
    modeFor(style, refs) {
      if (!refs.length) return modes[0];
      if (style === "references") return refMode;
      return spec.lastFrame && refs.length >= 2 ? modes[2] : modes[1];
    },
    rules(d, mode) {
      const notes: string[] =
        v === "full"
          ? ["من ٣ إلى ٣٠ ثانية في مرة وحدة، بدقة 720p أو 1080p."]
          : ["نسخة أخف وأرخص من Kling 4.0: من ٣ إلى ٢٠ ثانية، بدقة 720p. للنسخة النهائية بـ1080p أو بإطار أخير، خذ Kling 4.0."];
      notes.push("الصوت ما فيه زر له: اكتب «no music» أو «no dialogue» لو ما تبيه.");
      const states: Partial<Record<string, Partial<OptionState>>> = {};
      if (mode.refStyle === "frames") {
        states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
        notes.push(spec.lastFrame ? "الفيديو يتبع نسبة صورة الإطار الأول." : "إطار أول بس (ما فيه إطار أخير): الفيديو يتبع نسبة الصورة.");
      }
      if (mode.id === "omni_reference") {
        notes.push(`اكتب في البرومبت ‎@Image1 و‎@Video1 بترتيب رفعها لتحدد دور كل مرجع. حتى ١٠ صور و٥ فيديوهات (كل فيديو من ٣ ثواني، و${spec.maxSec} ثانية بالمجموع).`);
        if (d.refs.some((r) => r.kind === "video")) notes.push("⚠️ مع فيديو مرجعي يتغير الحساب: سعر أرخص للثانية، لكن تنحسب ثواني الفيديو المرجعي + الناتج (وأقلها ضعف الناتج).");
      }
      if (hasArabic(d.prompt)) notes.push(def.prompt.arabicNote!);
      return { options: opt(def.options, states), issues: [], notes };
    },
    price(d, mode, table) {
      return kling4Price(v, () => def, d, mode, table, kling4Sec(d, spec.maxSec), mode.id === "omni_reference" ? kling4VideoSec(d.refs) : 0);
    },
    costUsd(d, mode) {
      const { per, sec } = kling4Billed(kling4Sec(d, spec.maxSec), mode.id === "omni_reference" ? kling4VideoSec(d.refs) : 0, KLING4_USD[v][kling4Res(v, d)]);
      return per * sec;
    },
    refLabel: kling4Label,
    sources: kling4Sources(v, ["text-to-video", "image-to-video", "reference-to-video"]),
    verification: [
      {
        item: "الأوضاع",
        status: "verified",
        note: spec.lastFrame
          ? "نص (text-to-video) · إطار أول وأخير (image-to-video: start_image_url + end_image_url) · مراجع (reference-to-video: image_urls ≤ 10، video_urls ≤ 5، 30 ث بالمجموع)."
          : "نص (text-to-video) · إطار أول (image-to-video: start_image_url، بلا إطار أخير) · مراجع (reference-to-video: image_urls ≤ 10، video_urls ≤ 5، كل فيديو 3–20 ث و20 ث بالمجموع).",
      },
      { item: "الدقة والمدة", status: "verified", note: `${spec.res.join(" · ")}، من 3 إلى ${spec.maxSec} ثانية.` },
      { item: "النسب", status: "verified", note: "16:9 · 9:16 · 1:1 · 21:9 (والمراجع تقبل auto)؛ الإطارات بلا نسبة (تتبع الصورة)." },
      {
        item: "السعر",
        status: "verified",
        note: `${spec.res.map((r) => `${r}: $${KLING4_USD[v][r].second} للثانية، ومع فيديو مرجعي $${KLING4_USD[v][r].withVideo}`).join(" · ")}؛ مع فيديو تنحسب ثواني الفيديو + الناتج وأقلها ضعف الناتج (صفحات fal).`,
      },
      { item: "الصوت", status: "unverified", note: "المخطط ما فيه خيار للصوت؛ إعلان fal لـFlash يقول «with native audio». يُجرَّب أولًا." },
      ...(v === "full" ? [{ item: "إطارات بالنص", status: "verified" as const, note: "fal يقبل حتى 8 إطارات بين الأول والأخير (middle_image_urls)، والاستوديو ما فيه مكان لها؛ غير معروضة." }] : []),
      { item: "العناصر والقطع المتعددة", status: "verified", note: "fal يقبل حتى 7 عناصر (‎@Element1) وبرومبت لكل لقطة (multi_prompt)؛ غير معروضة هنا." },
      { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
    ],
    notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
  };
  return def;
}

/** The edited video keeps the length of the one sent. */
export const kling4EditSec = (refs: { kind: string; durationMs?: number | null }[], max = 20) => Math.max(3, Math.min(max, kling4VideoSec(refs.filter((r) => r.kind === "video").slice(0, 1))));

function kling4EditGenerator(v: Kling4Variant): GeneratorDef {
  const spec = KLING4_SPEC[v];
  const maxMs = spec.maxSec * 1000;
  const mode: ModeDef = {
    id: "video_edit",
    label: "تعديل فيديو",
    refStyle: "references",
    refs: { video: { min: 1, max: 1 }, image: { min: 0, max: 10 } },
    promptRequired: true,
    prompt: { label: "التعديل", placeholder: "مثال: غيّر لبس الشخص في ‎@Video1 للي في ‎@Image1 · خلّ الجو مطر" },
  };
  const def: GeneratorDef = {
    id: v === "full" ? KLING4_EDIT_ID : KLING4_FLASH_EDIT_ID,
    name: `${spec.name} · تعديل فيديو`,
    output: "video",
    defaultSection: "video",
    provider: { id: "fal", label: "Kuaishou Kling (fal.ai)" },
    model: { id: `${spec.path}/${spec.editPath}`, family: spec.name, version: v === "full" ? "4.0 edit" : "4.0 flash edit" },
    api: { name: "fal.ai queue", endpoint: `POST ${spec.path}/${spec.editPath}`, tracking: "async", progress: "none", cancel: "none" },
    modes: [mode],
    options: kling4ResOption(v),
    files: {
      image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
      video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 700, maxSide: 4553, minAspect: 0.4, maxAspect: 2.5, minMs: 3000, maxMs },
    },
    prompt: { label: "التعديل", placeholder: "مثال: خلّ المشهد بالليل · غيّر الخلفية لمدينة", max: 4000, arabic: false, arabicNote: "Kling يفهم الإنجليزية أفضل؛ اكتب التعديل بالإنجليزية." },
    priceKeys: kling4PriceKeys(v),
    modeFor: () => mode,
    rules(d) {
      const notes = [
        `ارفع فيديو (من ٣ إلى ${spec.maxSec} ثانية، وأصغر ضلع فيه ٧٠٠ بكسل على الأقل) واكتب التعديل: يرجع لك نفس المقطع بنفس طوله بعد التعديل، بدقة ${spec.res.join(" أو ")}.`,
        "الفيديو اسمه ‎@Video1 في البرومبت، والصور ‎@Image1 و‎@Image2… (حتى ١٠ صور).",
        `أطول من ${spec.maxSec} ثانية؟ افتح المرجع واضغط «قص» وخذ الجزء اللي تبيه.`,
        "السعر: ثواني المقطع × ٢ (الفيديو الداخل + الناتج) بسعر الثانية مع فيديو.",
      ];
      if (hasArabic(d.prompt)) notes.push(def.prompt.arabicNote!);
      return { options: opt(def.options), issues: [], notes };
    },
    price(d, m, table) {
      if (!d.refs.some((r) => r.kind === "video" && r.durationMs)) return { ok: false, reason: "أضف الفيديو اللي تبي تعدّله أولًا." };
      const sec = kling4EditSec(d.refs, spec.maxSec);
      return kling4Price(v, () => def, d, m, table, sec, sec);
    },
    costUsd(d) {
      const sec = kling4EditSec(d.refs, spec.maxSec);
      const b = kling4Billed(sec, sec, KLING4_USD[v][kling4Res(v, d)]);
      return b.per * b.sec;
    },
    refLabel: kling4Label,
    sources: kling4Sources(v, [spec.editPath]),
    verification: [
      { item: "المدخلات", status: "verified", note: `prompt + video_url (3–${spec.maxSec} ث، أصغر ضلع 700 بكسل) + image_urls ≤ 10 اختيارية؛ resolution ${spec.res.join(" · ")}؛ المدة تتبع الفيديو الأصلي.` },
      { item: "السعر", status: "verified", note: `$${spec.res.map((r) => `${KLING4_USD[v][r].withVideo} (${r})`).join(" · $")} × (ثواني الفيديو الداخل + الناتج، وأقلها ضعف الناتج) = ثواني المقطع × 2 (صفحة fal).` },
      { item: "فيديوهات مرجعية إضافية", status: "verified", note: "fal يقبل حتى 4 فيديوهات مرجعية (‎@Video2…) والعناصر؛ غير معروضة هنا." },
      { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
    ],
    notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
  };
  return def;
}

const kling4 = kling4Generator("full");
const kling4Edit = kling4EditGenerator("full");
const kling4Flash = kling4Generator("flash");
const kling4FlashEdit = kling4EditGenerator("flash");

// ───────────────────────────── Alibaba · Wan 3.0 (on fal.ai) ─────────────────────────────
// Checked on 2026-10-23: fal's schemas of alibaba/wan-3.0/{text,image,reference}-to-video. Priced per second of output by
// resolution ($0.05 · $0.10 · $0.20); in reference mode the reference VIDEOS' seconds are billed on top. Up to 30 s in one
// pass. A task on fal's queue, followed like Kling's. Hidden from users until the owner enables it after trying it.

export const WAN_SECOND_USD: Record<string, number> = { "480p": 0.05, "720p": 0.1, "1080p": 0.2 };
const wanSec = (d: { settings: Settings }) => Math.max(2, Math.min(30, Math.round(Number(d.settings.duration) || 5)));
/** Seconds of the reference videos (billed in addition to the output). */
const wanRefVideoSec = (d: { refs: RefMeta[] }) => Math.ceil(d.refs.filter((r) => r.kind === "video").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000);

const wanModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: false },
  {
    id: "omni_reference",
    label: "مراجع (صور، فيديو، صوت)",
    refStyle: "references",
    refs: { image: { min: 0, max: 10 }, video: { min: 0, max: 5, totalMaxMs: 15_000 }, audio: { min: 0, max: 5, totalMaxMs: 15_000 } },
    needsOneOf: ["image", "video", "audio"],
    promptRequired: true,
  },
];

const wan3: GeneratorDef = {
  id: "wan-3-0",
  name: "Wan 3.0",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Alibaba Wan (fal.ai)" },
  model: { id: "alibaba/wan-3.0/text-to-video", family: "Wan 3.0", version: "3.0" },
  api: { name: "fal.ai queue", endpoint: "POST alibaba/wan-3.0/text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: wanModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: RATIO_VALUES.filter((r) => ["16:9", "9:16", "1:1", "4:3", "3:4"].includes(r.value)) },
    { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: ["480p", "720p", "1080p"].map((r) => ({ value: r, label: RES_LABEL[r] })) },
    { key: "duration", label: "المدة", kind: "int", min: 2, max: 30, default: 5, unit: "ثانية" },
    { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "مؤثرات وموسيقى وكلام يولّدها النموذج" },
  ],
  files: {
    image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 1000, maxMs: 15_000 },
    audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 1000, maxMs: 15_000 },
  },
  prompt: {
    label: "البرومبت",
    placeholder: "Describe the scene, the motion and the camera… (with references: «the person in Image 1 walks past Video 1»)",
    max: 4000,
    arabic: true,
  },
  priceKeys: [
    ...["480p", "720p", "1080p"].map((r) => ({
      key: `sec:${r}`,
      label: `كل ثانية · ${RES_LABEL[r]}`,
      defaultCenti: centiFor(WAN_SECOND_USD[r]),
      basis: `سعر fal المنشور: ${WAN_SECOND_USD[r]} للثانية (${r})`,
    })),
    DIRECTOR_PRICE_LINE,
  ],
  modeFor(style, refs) {
    if (!refs.length) return wanModes[0];
    if (style === "references") return wanModes[3];
    return refs.length >= 2 ? wanModes[2] : wanModes[1];
  },
  rules(d, mode) {
    const notes: string[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
      notes.push("في وضع الإطارات يتبع الفيديو نسبة صورة الإطار الأول.");
    }
    if (mode.id === "omni_reference") {
      notes.push("في المراجع، اكتب في البرومبت «Image 1» و«Video 1» و«Audio 1» بترتيب رفعها لتحدد دور كل مرجع.");
      if (d.refs.some((r) => r.kind === "video")) notes.push("⚠️ ثواني الفيديوهات المرجعية تُحسب على السعر زيادة عن ثواني الناتج.");
      if (d.refs.some((r) => r.kind === "audio")) notes.push("الصوت المرجعي: لم نتأكد بعد هل يطابق الشفاه على الكلام أو يستخدمه إيقاعًا فقط؛ جرّبه على مقطع قصير أول.");
    }
    return { options: opt(wan3.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const res = String(d.settings.resolution);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const sec = wanSec(d);
    const lines = [{ label: `${sec} ث · ${RES_LABEL[res] ?? res}`, centi: per * sec }];
    const refSec = mode.id === "omni_reference" ? wanRefVideoSec(d) : 0;
    if (refSec) lines.push({ label: `فيديو مرجعي ${refSec} ث`, centi: per * refSec });
    return total(lines, wan3.costUsd(d, mode));
  },
  costUsd(d, mode) {
    const per = WAN_SECOND_USD[String(d.settings.resolution)] ?? WAN_SECOND_USD["720p"];
    return (wanSec(d) + (mode.id === "omni_reference" ? wanRefVideoSec(d) : 0)) * per;
  },
  refLabel: (kind, n) => `${kind[0].toUpperCase()}${kind.slice(1)} ${n}`,
  sources: [
    ...falSources("alibaba/wan-3.0/text-to-video"),
    { label: "fal.ai — alibaba/wan-3.0/image-to-video (schema)", url: "https://fal.ai/models/alibaba/wan-3.0/image-to-video/api", checked: WAN_CHECKED },
    { label: "fal.ai — alibaba/wan-3.0/reference-to-video (schema)", url: "https://fal.ai/models/alibaba/wan-3.0/reference-to-video/api", checked: WAN_CHECKED },
  ],
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص · إطار أول (start_image_url) · أول وأخير (+ end_image_url) · مراجع (reference_image_urls ≤ 10، reference_video_urls ≤ 5 ومجموعها ≤ 15 ث بـ16 فريم فأعلى، reference_audio_urls ≤ 5 ومجموعها ≤ 15 ث)." },
    { item: "الدقة والمدة", status: "verified", note: "480p · 720p · 1080p؛ حتى 30 ثانية في مرة واحدة." },
    { item: "النسب", status: "verified", note: "16:9 · 4:3 · 1:1 · 3:4 · 9:16 (و adaptive في الإطارات)." },
    { item: "الصوت المرجعي", status: "unverified", note: "التوثيق يذكر الحقل وحدوده فقط، لا يقول هل يطابق الشفاه أو يستخدم الصوت إيقاعًا؛ تُجرَّب أولًا." },
    { item: "السعر", status: "verified", note: "$0.05 · $0.10 · $0.20 للثانية (480p · 720p · 1080p)، وثواني الفيديو المرجعي تُحسب زيادة (صفحة fal)." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── PixVerse V7 (on fal.ai, 2026-12-15) ─────────────────────────────
// Checked on 2026-12-15: fal's schemas and prices of pixverse/v7/{text,image,reference}-to-video (see config/jawad/pixverse-v7.ts).
// 3–60 s in one pass, 480p · 720p · 1080p · 2K, sound included in the price, timing cues down to a tenth of a second in the
// prompt, references named «@image1» / «@video1» / «@audio1». A task on fal's queue, followed like Wan 3.0's. Live for everyone.

const pv7Modes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "من صورة", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false, prompt: { label: "وش يتحرك؟ (اختياري)", placeholder: "مثال: الكاميرا تقرّب ببطء والشخص يبتسم" } },
  {
    id: "omni_reference",
    label: "مراجع (صور، فيديو، صوت)",
    refStyle: "references",
    refs: { image: { min: 0, max: 30 }, video: { min: 0, max: 5, totalMaxMs: 30_000 }, audio: { min: 0, max: 5, totalMaxMs: 30_000 } },
    needsOneOf: ["image", "video"],
    promptRequired: true,
  },
];
const pv7Files: GeneratorDef["files"] = {
  image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
  video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 3000, maxMs: 30_000 },
  audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 3000, maxMs: 30_000 },
};
const pv7Sources = ["text-to-video", "image-to-video", "reference-to-video"].flatMap((p) => [
  { label: `fal.ai — pixverse/v7/${p} (schema)`, url: `https://fal.ai/models/pixverse/v7/${p}/api`, checked: PV7_CHECKED },
  { label: `fal.ai — pixverse/v7/${p} (price)`, url: `https://fal.ai/models/pixverse/v7/${p}`, checked: PV7_CHECKED },
]);
const pixverseV7: GeneratorDef = {
  id: PV7_ID,
  name: "PixVerse V7",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "PixVerse (fal.ai)" },
  model: { id: `${PV7_BASE}/text-to-video`, family: "PixVerse V7", version: "7" },
  api: { name: "fal.ai queue", endpoint: `POST ${PV7_BASE}/text-to-video · image-to-video · reference-to-video`, tracking: "async", progress: "none", cancel: "none" },
  modes: pv7Modes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: PV7_RATIOS.map((r) => ({ value: r, label: r, ...(ASPECT_HINT[r] ? { hint: ASPECT_HINT[r] } : {}) })) },
    { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: PV7_RESOLUTIONS.map((r) => ({ value: r, label: PV7_RES_LABEL[r] })) },
    { key: "duration", label: "المدة", kind: "int", min: PV7_MIN_S, max: PV7_MAX_S, default: 5, unit: "ثانية" },
    { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "موسيقى ومؤثرات وكلام يولّدها النموذج (بدون سعر زيادة)" },
  ],
  files: pv7Files,
  prompt: {
    label: "البرومبت",
    placeholder: "صف المشهد والحركة والكاميرا… وتقدر تحدد التوقيت: «عند الثانية 2.3 الكاميرا تقرّب» (مع المراجع: «الشخص في @image1 يمشي»)",
    max: PV7_PROMPT_BYTES,
    bytes: true,
    arabic: true,
    arabicNote: "حد الوصف عند PixVerse ٢٠٤٨ بايت: الحرف العربي بايتان، فيكفي حوالي ١٠٠٠ حرف.",
  },
  priceKeys: PV7_RESOLUTIONS.map((r) => ({ key: `sec:${r}`, label: `كل ثانية · ${PV7_RES_LABEL[r]}`, defaultCenti: centiFor(PV7_SECOND_USD[r]), basis: `سعر fal المنشور: $${PV7_SECOND_USD[r]} للثانية (${PV7_RES_LABEL[r]})، والصوت داخل السعر` })),
  modeFor(style, refs) {
    if (!refs.length) return pv7Modes[0];
    return style === "references" ? pv7Modes[2] : pv7Modes[1];
  },
  rules(d, mode) {
    const notes: string[] = ["من ٣ إلى ٦٠ ثانية بلقطة وحدة (الـ٦٠ ثانية للحين تجريبية عند PixVerse).", "تقدر تكتب التوقيت داخل الوصف لين عُشر الثانية."];
    const issues: Issue[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "auto", reason: "النسبة تتبع الصورة" } };
      notes.push("في وضع الصورة يتبع الفيديو نسبة الصورة.");
    }
    if (mode.id === "omni_reference") {
      notes.push("في المراجع، اكتب في البرومبت @image1 و@video1 و@audio1 بترتيب رفعها لتحدد دور كل مرجع.");
      if (d.refs.some((r) => r.kind === "video")) notes.push("⚠️ ثواني الفيديوهات المرجعية تُحسب على السعر زيادة عن ثواني الناتج (الصور والأصوات المرجعية مجانًا).");
    }
    // (the byte limit, on the prompt with its style/taste/brand added, is checked by the engine: prompt.bytes)
    return { options: opt(pixverseV7.options, states), issues, notes };
  },
  price(d, mode, table) {
    const res = pv7Res(d.settings.resolution);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const references = mode.id === "omni_reference";
    const out = pv7Sec(d.settings);
    const lines = [{ label: `${out} ث · ${PV7_RES_LABEL[res]}`, centi: per * out }];
    const extra = pv7BilledSec(d.settings, d.refs, references) - out;
    if (extra > 0) lines.push({ label: `فيديو مرجعي ${extra} ث`, centi: per * extra });
    return total(lines, pixverseV7.costUsd(d, mode));
  },
  costUsd: (d, mode) => pv7Usd(d.settings, d.refs, mode.id === "omni_reference"),
  refLabel: (kind, n) => `@${pv7RefName(kind, n)}`,
  sources: pv7Sources,
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص (text-to-video) · صورة (image-to-video: image_url، والنسبة من الصورة) · مراجع (reference-to-video: image_references و video_references و audio_references بأسماء ref_name تُذكر @name في الوصف؛ مطلوب مرجع صورة أو فيديو واحد على الأقل)." },
    { item: "الدقة والمدة", status: "verified", note: "480p · 720p · 1080p · 2k؛ من 3 إلى 60 ثانية؛ generate_audio_switch يشغّل الصوت (موسيقى ومؤثرات وكلام)." },
    { item: "النسب", status: "verified", note: "16:9 · 4:3 · 3:2 · 21:9 · 1:1 · 9:16 · 3:4 · 2:3." },
    { item: "حد الوصف", status: "verified", note: "٢٠٤٨ بايت UTF-8؛ الحرف العربي بايتان." },
    { item: "السعر", status: "verified", note: "$0.03552 · $0.07104 · $0.14208 · $0.26640 للثانية (480p · 720p · 1080p · 2K)؛ الصوت والصور والأصوات المرجعية بلا زيادة؛ في المراجع تُحسب ثواني الفيديو المرجعي مع الناتج والمجموع يُقرّب للأعلى (صفحات fal)." },
    { item: "عدد المراجع", status: "unverified", note: "fal لا ينشر حدًا للصور؛ نسمح بـ٣٠ صورة و٥ فيديوهات و٥ أصوات حسب ما تذكره PixVerse، وكل فيديو أو صوت ٣–٣٠ ث ومجموعها ≤ ٣٠ ث." },
    { item: "٦٠ ثانية", status: "unverified", note: "مصادر تذكر أن ٦٠ ثانية للحين تجريبية والمستقر ٣٠؛ إن فشل طلب طويل لا يُخصم." },
    { item: "الصوت المرجعي", status: "unverified", note: "التوثيق يقول إنه يضبط الإيقاع والحركة؛ لا يقول هل يطابق الشفاه؛ يُجرَّب أولًا." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Alibaba · Happy Wan (on fal.ai) ─────────────────────────────
// Checked on 2026-12-08: fal's schemas of alibaba/happy-wan/{text,image,reference}-to-video and {edit,extend}-video (the
// model Higgsfield launched on 2026-12-07, also called HappyWan / Wan 4.0). Priced like Wan 3.0, per second by resolution
// ($0.05 · $0.10 · $0.20); every input video's seconds (references, the clip to edit or extend) are billed on top at the
// same rate. 2–45 s in one pass. Two cards like Kling 4.0: making a video, and «تعديل فيديو» (edit or extend a clip).
// fal's 50 % launch discount (until 2026-12-14) is not counted: the full price is. The Prime tier is not added.
// A task on fal's queue, followed like Wan 3.0's. Hidden until the owner enables them.

export const HAPPY_WAN_ID = "happy-wan";
export const HAPPY_WAN_EDIT_ID = "happy-wan-edit";
export const HAPPY_WAN_SECOND_USD: Record<string, number> = { "480p": 0.05, "720p": 0.1, "1080p": 0.2 };
const HAPPY_WAN_CHECKED = "2026-12-08";
/** The output length sent: 2 to 45 seconds. */
export const happyWanSec = (d: { settings: Settings }) => Math.max(2, Math.min(45, Math.round(Number(d.settings.duration) || 5)));
/** Seconds of every input video together (billed in addition to the output). */
export const happyWanVideoSec = (refs: { kind: string; durationMs?: number | null }[]) =>
  Math.ceil(refs.filter((r) => r.kind === "video").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000 - 1e-9);
/** Seconds of the clip being edited (the first video): the edit comes back the same length. */
const happyWanSourceSec = (refs: { kind: string; durationMs?: number | null }[]) => Math.ceil((refs.find((r) => r.kind === "video")?.durationMs ?? 0) / 1000 - 1e-9);
const happyWanRes = (d: { settings: Settings }) => (HAPPY_WAN_SECOND_USD[String(d.settings.resolution)] != null ? String(d.settings.resolution) : "720p");
const happyWanPriceKeys: GeneratorDef["priceKeys"] = ["480p", "720p", "1080p"].map((r) => ({
  key: `sec:${r}`,
  label: `كل ثانية · ${RES_LABEL[r]}`,
  defaultCenti: centiFor(HAPPY_WAN_SECOND_USD[r]),
  basis: `سعر fal المنشور: ${HAPPY_WAN_SECOND_USD[r]} للثانية (${r})، وثواني الفيديو الداخل بنفس السعر`,
}));
const happyWanSources = (paths: string[]) =>
  paths.flatMap((p) => [
    { label: `fal.ai — alibaba/happy-wan/${p} (schema)`, url: `https://fal.ai/models/alibaba/happy-wan/${p}/api`, checked: HAPPY_WAN_CHECKED },
    { label: `fal.ai — alibaba/happy-wan/${p} (price)`, url: `https://fal.ai/models/alibaba/happy-wan/${p}`, checked: HAPPY_WAN_CHECKED },
  ]);
const happyWanFiles: GeneratorDef["files"] = {
  image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
  video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 2000, maxMs: 45_000, minFps: 24, maxFps: 60 },
  audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 2000, maxMs: 45_000 },
};
const happyWanResOption = { key: "resolution", label: "الدقة", kind: "choice" as const, ltr: true, default: "720p", values: ["480p", "720p", "1080p"].map((r) => ({ value: r, label: RES_LABEL[r] })) };
const happyWanAudioOption = { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool" as const, default: true, hint: "مؤثرات وموسيقى وكلام يولّدها النموذج" };
const happyWanVerifyTail: GeneratorDef["verification"] = [
  { item: "السعر", status: "verified", note: "$0.05 · $0.10 · $0.20 للثانية (480p · 720p · 1080p)، وثواني كل فيديو داخل تُحسب زيادة بنفس السعر؛ الصور والصوت بلا سعر (صفحة fal). خصم fal ٥٠٪ لين 2026-12-14 غير محسوب." },
  { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
];

const happyWanModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: true },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: true },
  {
    id: "omni_reference",
    label: "مراجع (صور، فيديو، صوت)",
    refStyle: "references",
    refs: { image: { min: 0, max: 10 }, video: { min: 0, max: 5, totalMaxMs: 45_000 }, audio: { min: 0, max: 5, totalMaxMs: 45_000 } },
    needsOneOf: ["image", "video", "audio"],
    promptRequired: true,
  },
];

const happyWan: GeneratorDef = {
  id: HAPPY_WAN_ID,
  name: "Happy Wan",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Alibaba Wan (fal.ai)" },
  model: { id: "alibaba/happy-wan/text-to-video", family: "Happy Wan (Wan 4.0)", version: "1" },
  api: { name: "fal.ai queue", endpoint: "POST alibaba/happy-wan/text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: happyWanModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: RATIO_VALUES },
    happyWanResOption,
    { key: "duration", label: "المدة", kind: "int", min: 2, max: 45, default: 5, unit: "ثانية" },
    happyWanAudioOption,
  ],
  files: happyWanFiles,
  prompt: {
    label: "البرومبت",
    placeholder: "Describe the scene, the motion and the camera… (with references: «the person in Image 1 walks past Video 1»)",
    max: 4000,
    arabic: true,
  },
  priceKeys: [...happyWanPriceKeys, DIRECTOR_PRICE_LINE],
  modeFor(style, refs) {
    if (!refs.length) return happyWanModes[0];
    if (style === "references") return happyWanModes[3];
    return refs.length >= 2 ? happyWanModes[2] : happyWanModes[1];
  },
  rules(d, mode) {
    const notes: string[] = ["حتى ٤٥ ثانية بلقطة وحدة."];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
      notes.push("في وضع الإطارات يتبع الفيديو نسبة صورة الإطار الأول.");
    }
    if (mode.id === "omni_reference") {
      notes.push("في المراجع، اكتب في البرومبت «Image 1» و«Video 1» و«Audio 1» بترتيب رفعها لتحدد دور كل مرجع.");
      if (d.refs.some((r) => r.kind === "video")) notes.push("⚠️ ثواني الفيديوهات المرجعية تُحسب على السعر زيادة عن ثواني الناتج.");
    }
    return { options: opt(happyWan.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const res = happyWanRes(d);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const sec = happyWanSec(d);
    const lines = [{ label: `${sec} ث · ${RES_LABEL[res] ?? res}`, centi: per * sec }];
    const refSec = mode.id === "omni_reference" ? happyWanVideoSec(d.refs) : 0;
    if (refSec) lines.push({ label: `فيديو مرجعي ${refSec} ث`, centi: per * refSec });
    return total(lines, happyWan.costUsd(d, mode));
  },
  costUsd(d, mode) {
    return (happyWanSec(d) + (mode.id === "omni_reference" ? happyWanVideoSec(d.refs) : 0)) * HAPPY_WAN_SECOND_USD[happyWanRes(d)];
  },
  refLabel: (kind, n) => `${kind[0].toUpperCase()}${kind.slice(1)} ${n}`,
  sources: happyWanSources(["text-to-video", "image-to-video", "reference-to-video"]),
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص · إطار أول (start_image_url) · أول وأخير (+ end_image_url) · مراجع (reference_image_urls ≤ 50 ونسمح بـ10، reference_video_urls ≤ 10 كل واحد 2–45 ث و24–60 فريم ومجموعها ≤ 45 ث ونسمح بـ5، reference_audio_urls ≤ 10 wav/mp3 كل واحد 2–45 ث ومجموعها ≤ 45 ث ونسمح بـ5)." },
    { item: "الدقة والمدة", status: "verified", note: "480p · 720p · 1080p؛ من 2 إلى 45 ثانية في مرة واحدة؛ audio يشغّل الصوت أو يطفيه." },
    { item: "النسب", status: "verified", note: "21:9 · 16:9 · 4:3 · 1:1 · 3:4 · 9:16 (و adaptive في الإطارات)." },
    { item: "الصوت المرجعي", status: "verified", note: "ملف لكل جملة، والبرومبت يناديه قبل الجملة في لقطتها: with the voice of Audio 1: «…». قسناه على مقطع 30 ثانية فيه صيحتين (29 ديسمبر 2026): كل صيحة طلعت بصوتها وفي وقتها، والفم يسكر على الميم والباء وينفتح على المد." },
    ...happyWanVerifyTail,
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

const happyWanEditMode: ModeDef = {
  id: "video_edit",
  label: "تعديل فيديو",
  refStyle: "references",
  refs: { video: { min: 1, max: 4, totalMaxMs: 45_000 }, image: { min: 0, max: 10 }, audio: { min: 0, max: 5, totalMaxMs: 45_000 } },
  promptRequired: true,
  prompt: { label: "التعديل", placeholder: "مثال: حوّل المشهد لكرتون بيكسار · كمّل اللقطة والشخص يمشي للباب" },
};
/** «عدّل المقطع» returns the clip changed (same length); «كمّل المقطع» returns only the new segment after it. */
export const happyWanEditTask = (d: { settings: Settings }) => (d.settings.task === "extend" ? "extend" : "edit");

const happyWanEdit: GeneratorDef = {
  id: HAPPY_WAN_EDIT_ID,
  name: "Happy Wan · تعديل فيديو",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Alibaba Wan (fal.ai)" },
  model: { id: "alibaba/happy-wan/edit-video", family: "Happy Wan (Wan 4.0)", version: "1 edit" },
  api: { name: "fal.ai queue", endpoint: "POST alibaba/happy-wan/edit-video · extend-video", tracking: "async", progress: "none", cancel: "none" },
  modes: [happyWanEditMode],
  options: [
    {
      key: "task",
      label: "وش تبي",
      kind: "choice",
      default: "edit",
      values: [
        { value: "edit", label: "عدّل المقطع", hint: "يرجع نفس المقطع بنفس طوله بعد التعديل" },
        { value: "extend", label: "كمّل المقطع", hint: "يرجع الجزء الجديد بعد نهاية المقطع" },
      ],
    },
    happyWanResOption,
    { key: "duration", label: "طول الجزء الجديد", kind: "int", min: 2, max: 45, default: 5, unit: "ثانية" },
    happyWanAudioOption,
  ],
  files: happyWanFiles,
  prompt: { label: "التعديل", placeholder: "مثال: غيّر لبس الشخص في Video 1 للي في Image 1 · خلّ الجو مطر", max: 4000, arabic: true },
  priceKeys: happyWanPriceKeys,
  modeFor: () => happyWanEditMode,
  rules(d) {
    const extend = happyWanEditTask(d) === "extend";
    const states: Partial<Record<string, Partial<OptionState>>> = extend ? {} : { duration: { hidden: true } };
    const issues: Issue[] = [];
    const notes = extend
      ? ["ارفع المقطع (Video 1) واكتب وش يصير بعده: يرجع لك الجزء الجديد بس، والمقطع الأصلي ما ينضاف له.", "⚠️ ثواني المقطع الأصلي (وأي فيديو مرجعي ثاني) تُحسب على السعر زيادة عن الجزء الجديد."]
      : [
          "ارفع المقطع (Video 1) واكتب التعديل: يرجع لك نفس المقطع بنفس طوله بعد التعديل.",
          "الصور «Image 1» و«Image 2»… والفيديوهات الإضافية «Video 2»… والأصوات «Audio 1»… بترتيب رفعها.",
          "السعر: ثواني المقطع × ٢ (الداخل + الناتج) بسعر الثانية، وأي فيديو مرجعي ثاني زيادة.",
        ];
    if (extend && d.refs.some((r) => r.kind !== "video")) issues.push({ field: "refs", message: "«كمّل المقطع» يقبل فيديوهات بس؛ شيل الصور والأصوات أو اختر «عدّل المقطع»." });
    return { options: opt(happyWanEdit.options, states), issues, notes };
  },
  price(d, mode, table) {
    if (!d.refs.some((r) => r.kind === "video" && r.durationMs)) return { ok: false, reason: "أضف الفيديو اللي تبي تعدّله أولًا." };
    const res = happyWanRes(d);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const inSec = happyWanVideoSec(d.refs);
    const outSec = happyWanEditTask(d) === "extend" ? happyWanSec(d) : happyWanSourceSec(d.refs);
    return total(
      [
        { label: `${outSec} ث ناتج · ${RES_LABEL[res] ?? res}`, centi: per * outSec },
        { label: `${inSec} ث الفيديو الداخل`, centi: per * inSec },
      ],
      happyWanEdit.costUsd(d, mode),
    );
  },
  costUsd(d) {
    const outSec = happyWanEditTask(d) === "extend" ? happyWanSec(d) : happyWanSourceSec(d.refs);
    return (outSec + happyWanVideoSec(d.refs)) * HAPPY_WAN_SECOND_USD[happyWanRes(d)];
  },
  refLabel: (kind, n) => `${kind[0].toUpperCase()}${kind.slice(1)} ${n}`,
  sources: happyWanSources(["edit-video", "extend-video"]),
  verification: [
    { item: "تعديل", status: "verified", note: "edit-video: prompt + video_url (Video 1) + reference_video_urls ≤ 9 (Video 2…، المجموع ≤ 45 ث) + reference_image_urls ≤ 50 + reference_audio_urls ≤ 10؛ الناتج بطول المقطع الأصلي." },
    { item: "تكملة", status: "verified", note: "extend-video: prompt + video_url + reference_video_urls + duration (2–45 ث للجزء الجديد)؛ بلا صور ولا أصوات؛ الناتج الجزء الجديد بس." },
    { item: "الدقة", status: "verified", note: "480p · 720p · 1080p؛ audio يشغّل الصوت أو يطفيه." },
    ...happyWanVerifyTail,
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Meta · Muse Video 2 (on fal.ai, 2026-12-16) ─────────────────────────────
// Checked on 2026-12-18: fal's schemas and price of meta/muse-video-2/* (see config/jawad/muse-video-2.ts). 720p, 4–30 s,
// sound always made with the picture; references named «@Image1» / «@Video1» / «@Audio1». Two generators like Happy Wan:
// making a video (text · first frame · up to 20 image + 5 audio references) and changing or continuing a clip. Live for everyone.

const mv2Files: GeneratorDef["files"] = {
  image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
  video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 4000, maxMs: 30_000 },
  audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 1000, maxMs: 30_000 },
};
const mv2Sources = (paths: string[]) =>
  paths.flatMap((p) => [
    { label: `fal.ai — meta/muse-video-2/${p} (schema)`, url: `https://fal.ai/models/meta/muse-video-2/${p}/api`, checked: MV2_CHECKED },
    { label: `fal.ai — meta/muse-video-2/${p} (price)`, url: `https://fal.ai/models/meta/muse-video-2/${p}`, checked: MV2_CHECKED },
  ]);
const mv2RatioOption: GeneratorDef["options"][number] = { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: MV2_RATIOS.map((r) => ({ value: r, label: r, ...(ASPECT_HINT[r] ? { hint: ASPECT_HINT[r] } : {}) })) };
const mv2DurationOption: GeneratorDef["options"][number] = { key: "duration", label: "المدة", kind: "int", min: MV2_MIN_S, max: MV2_MAX_S, default: 5, unit: "ثانية" };
const mv2PriceKeys: GeneratorDef["priceKeys"] = [{ key: "sec:720p", label: "كل ثانية · 720p", defaultCenti: centiFor(MV2_SECOND_USD), basis: `سعر fal المنشور: $${MV2_SECOND_USD} للثانية (720p)، والصوت داخل السعر` }];
const mv2Verify: GeneratorDef["verification"] = [
  { item: "الدقة والمدة", status: "verified", note: "720p بس؛ من 4 إلى 30 ثانية؛ الصوت (حوار ومؤثرات وموسيقى) يطلع دايمًا مع الفيديو، بلا مفتاح." },
  { item: "النسب", status: "verified", note: "16:9 · 9:16 · 1:1 · 4:3 · 3:4 · 21:9." },
  { item: "السعر", status: "verified", note: "$0.08 لكل ثانية ناتج؛ في التعديل والتكملة + $0.08 لكل ثانية من الفيديو الداخل (التكملة ترسل آخر ٣٠ ث بس). الصور والأصوات المرجعية بلا زيادة. عرض fal بنص السعر لين ١ يناير ٢٠٢٧ ما دخلناه في سعرنا." },
  { item: "حد الوصف", status: "unverified", note: "fal ما ينشر حدًا؛ نسمح بـ٤٠٠٠ حرف." },
];

const mv2Modes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "من صورة", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: true, prompt: { label: "وش يتحرك؟", placeholder: "مثال: الكاميرا تقرّب والشخص يقول «هلا والله»" } },
  { id: "omni_reference", label: "مراجع (صور، صوت)", refStyle: "references", refs: { image: { min: 0, max: 20 }, audio: { min: 0, max: 5 } }, needsOneOf: ["image"], promptRequired: true },
];
const museVideo2: GeneratorDef = {
  id: MV2_ID,
  name: "Muse Video 2",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Meta (fal.ai)" },
  model: { id: `${MV2_BASE}/text-to-video`, family: "Meta Muse Video", version: "2" },
  api: { name: "fal.ai queue", endpoint: `POST ${MV2_BASE}/text-to-video · image-to-video · reference-to-video`, tracking: "async", progress: "none", cancel: "none" },
  modes: mv2Modes,
  options: [mv2RatioOption, mv2DurationOption],
  files: mv2Files,
  prompt: { label: "البرومبت", placeholder: "صف المشهد والحركة والكاميرا والحوار… (مع المراجع: «الشخص في @Image1 يقول: \"…\"»)", max: 4000, arabic: true },
  priceKeys: mv2PriceKeys,
  modeFor(style, refs) {
    if (!refs.length) return mv2Modes[0];
    return style === "references" ? mv2Modes[2] : mv2Modes[1];
  },
  rules(d, mode) {
    const notes: string[] = ["من ٤ إلى ٣٠ ثانية بدقة 720p، والصوت (حوار ومؤثرات وموسيقى) يطلع مع الفيديو دايمًا.", "الحوار حطه بين علامات تنصيص واذكر مين يقوله."];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "auto", reason: "النسبة تتبع الصورة" } };
      notes.push("في وضع الصورة تصير الصورة أول لقطة، والنسبة تتبعها.");
    }
    if (mode.id === "omni_reference") notes.push("لين ٢٠ صورة مرجعية (شخصيات، منتجات، أماكن) و٥ أصوات؛ اكتب في البرومبت @Image1 و@Audio1 بترتيب رفعها، والمراجع بدون سعر زيادة.");
    return { options: opt(museVideo2.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const per = table["sec:720p"];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const out = mv2Sec(d.settings);
    return total([{ label: `${out} ث · 720p`, centi: per * out }], museVideo2.costUsd(d, mode));
  },
  costUsd: (d) => mv2Usd(d.settings),
  refLabel: (kind, n) => `@${mv2RefName(kind, n)}`,
  sources: mv2Sources(["text-to-video", "image-to-video", "reference-to-video"]),
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص (text-to-video) · صورة أولى (image-to-video: image_url، والنسبة الأقرب للصورة) · مراجع (reference-to-video: reference_image_urls ≤ 20 و reference_audio_urls ≤ 5، تُذكر @Image1 و@Audio1 بالترتيب)." },
    ...mv2Verify,
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

const mv2EditMode: ModeDef = {
  id: "video_edit",
  label: "تعديل أو تكملة فيديو",
  refStyle: "references",
  refs: { video: { min: 1, max: 5, totalMaxMs: 30_000 }, image: { min: 0, max: 20 }, audio: { min: 0, max: 5 } },
  promptRequired: true,
  prompt: { label: "وش تبي؟", placeholder: "مثال: حوّل @Video1 لستايل بيكسار · كمّل اللقطة والشخص يفتح الباب" },
};
const museVideo2Edit: GeneratorDef = {
  id: MV2_EDIT_ID,
  name: "Muse Video 2 · تعديل وتكملة",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Meta (fal.ai)" },
  model: { id: `${MV2_BASE}/video-to-video`, family: "Meta Muse Video", version: "2 edit" },
  api: { name: "fal.ai queue", endpoint: `POST ${MV2_BASE}/video-to-video · continue-video`, tracking: "async", progress: "none", cancel: "none" },
  modes: [mv2EditMode],
  options: [
    {
      key: "task",
      label: "وش تبي",
      kind: "choice",
      default: "edit",
      values: [
        { value: "edit", label: "عدّل المقطع", hint: "ستايل، تضيف أو تشيل أو تبدّل شي، مؤثرات، كاميرا" },
        { value: "extend", label: "كمّل المقطع", hint: "يكمّل من آخر لقطة ويرجع الجزء الجديد بس" },
      ],
    },
    { ...mv2RatioOption, default: "auto", values: [{ value: "auto", label: "مثل المقطع" }, ...(mv2RatioOption.kind === "choice" ? mv2RatioOption.values : [])] },
    mv2DurationOption,
  ],
  files: mv2Files,
  prompt: { label: "التعديل", placeholder: "مثال: غيّر لبس الشخص في @Video1 للي في @Image1 · وبعدها «Hard cut to» مكان جديد", max: 4000, arabic: true },
  priceKeys: mv2PriceKeys,
  modeFor: () => mv2EditMode,
  rules(d) {
    const extend = mv2Task(d.settings) === "extend";
    const issues: Issue[] = [];
    const notes = extend
      ? ["ارفع المقطع (@Video1، ٤ ثواني أو أكثر) واكتب وش يصير بعده بس: يرجع لك الجزء الجديد، ويبدأ من آخر لقطة.", "لنقلة لمكان ثاني اكتب «Hard cut to» والمكان.", "⚠️ ثواني المقطع الداخل (آخر ٣٠ ث منه) تُحسب على السعر زيادة عن الجزء الجديد."]
      : ["ارفع المقطع (@Video1)، ولك لين ٥ مقاطع كل واحد ٤ ثواني أو أكثر ومجموعها ٣٠ ث، واكتب وش يتغير.", "الصور @Image1… والأصوات @Audio1… بترتيب رفعها.", "⚠️ ثواني المقاطع الداخلة تُحسب على السعر زيادة عن ثواني الناتج."];
    if (extend && d.refs.filter((r) => r.kind === "video").length > 1) issues.push({ field: "refs", message: "«كمّل المقطع» يكمّل مقطع واحد؛ شيل الفيديوهات الزايدة." });
    return { options: opt(museVideo2Edit.options, {}), issues, notes };
  },
  price(d, mode, table) {
    if (!d.refs.some((r) => r.kind === "video" && r.durationMs)) return { ok: false, reason: "أضف المقطع أولًا." };
    const per = table["sec:720p"];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const out = mv2Sec(d.settings);
    const inSec = mv2InputSec(d.settings, d.refs);
    return total(
      [
        { label: `${out} ث ناتج · 720p`, centi: per * out },
        { label: `${inSec} ث الفيديو الداخل`, centi: per * inSec },
      ],
      museVideo2Edit.costUsd(d, mode),
    );
  },
  costUsd: (d) => mv2EditUsd(d.settings, d.refs),
  refLabel: (kind, n) => `@${mv2RefName(kind, n)}`,
  sources: mv2Sources(["video-to-video", "continue-video"]),
  verification: [
    { item: "تعديل", status: "verified", note: "video-to-video: prompt + video_urls ≤ 5 (كل واحد ≥ 4 ث، المجموع ≤ 30 ث، يتحول لـ 24 fps) + reference_image_urls ≤ 20 + reference_audio_urls ≤ 5؛ duration طول الناتج." },
    { item: "تكملة", status: "verified", note: "continue-video: prompt (وش يصير بعدها بس) + video_url (≥ 4 ث، آخر ٣٠ ث بس تنرسل) + مراجع صور وأصوات؛ الناتج الجزء الجديد بس." },
    ...mv2Verify,
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Sand AI · MAGI-2.5 (2026-12-28) ─────────────────────────────
// Checked on 2027-01-01 (see config/jawad/magi-2-5.ts and src/lib/jawad/server/magi.ts). 1080p, 4–30 s, sound made with the
// picture. Two generators like Muse Video 2: making a video (text · first/last frame · references) and changing or continuing a clip.

const magiFiles: GeneratorDef["files"] = {
  image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB - 1, minSide: 16, maxSide: 10_000 },
  video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minMs: 2000, maxMs: 30_000 },
  audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 2000, maxMs: 30_000 },
};
const magiDuration: GeneratorDef["options"][number] = { key: "duration", label: "المدة", kind: "int", min: MAGI_MIN_S, max: MAGI_MAX_S, default: 5, unit: "ثانية" };
const magiAudio: GeneratorDef["options"][number] = { key: "audio", label: "صوت مع الفيديو", kind: "bool", default: true, hint: "حوار ومؤثرات وموسيقى يولّدها النموذج، بنفس السعر" };
const magiPriceKeys: GeneratorDef["priceKeys"] = [{ key: "sec:1080p", label: "كل ثانية · 1080p", defaultCenti: centiFor(MAGI_SECOND_USD), basis: `سعر المزوّد الأول المنشور: $${MAGI_SECOND_USD} للثانية (1080p)، والصوت والمراجع داخل السعر. المزوّد الاحتياطي $${MAGI_PARTNER_USD.p2} للثانية.` }];
const magiSources: GeneratorDef["sources"] = [
  { label: "MAGI-2.5 (partner API 1)", url: "https://docs.higgsfield.ai/docs/models/magi-2-5", checked: MAGI_CHECKED },
  { label: "MAGI-2.5 (partner API 2)", url: "https://wavespeed.ai/docs/docs-api/sand-ai/magi-2.5/reference-to-video", checked: MAGI_CHECKED },
];
const magiVerify: GeneratorDef["verification"] = [
  { item: "الدقة والمدة", status: "verified", note: "1080p بس؛ من 4 إلى 30 ثانية." },
  { item: "السعر", status: "verified", note: `$${MAGI_PARTNER_USD.p1} للثانية عند المزوّد الأول و$${MAGI_PARTNER_USD.p2} عند الاحتياطي؛ المراجع والصوت بلا زيادة. سعر الموقع على الأول، والتكلفة الفعلية تتسجل حسب اللي سوّى الفيديو.` },
  { item: "أسماء المراجع", status: "unverified", note: "@image_1 و@video_1 و@audio_1 موثّقة عند الاحتياطي بس؛ الأول ما ينشر صيغة التسمية." },
  { item: "العربي", status: "unverified", note: "ما فيه دعم منشور للحوار العربي." },
];
const magiModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: true },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: true },
  {
    id: "omni_reference",
    label: "مراجع (صور، فيديو، صوت)",
    refStyle: "references",
    refs: { image: { min: 0, max: MAGI_MAX_IMAGES }, video: { min: 0, max: MAGI_MAX_VIDEOS, totalMaxMs: 30_000 }, audio: { min: 0, max: MAGI_MAX_AUDIOS, totalMaxMs: 30_000 } },
    promptRequired: true,
  },
];
const magi25: GeneratorDef = {
  id: MAGI_ID,
  name: "MAGI-2.5",
  output: "video",
  defaultSection: "video",
  provider: { id: "sand", label: "Sand AI" },
  model: { id: "sand-ai/magi-2.5", family: "MAGI", version: "2.5" },
  api: { name: "MAGI-2.5", endpoint: "text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: magiModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: MAGI_RATIOS.map((r) => ({ value: r, label: r, ...(ASPECT_HINT[r] ? { hint: ASPECT_HINT[r] } : {}) })) },
    magiDuration,
    magiAudio,
  ],
  files: magiFiles,
  prompt: { label: "البرومبت", placeholder: "صف المشهد والحركة والكاميرا والصوت… (مع المراجع: «الشخص في @image_1 يمشي…»)", max: MAGI_PROMPT_MAX, arabic: true },
  priceKeys: magiPriceKeys,
  modeFor(style, refs) {
    if (!refs.length) return magiModes[0];
    if (style === "references") return magiModes[3];
    return refs.length >= 2 ? magiModes[2] : magiModes[1];
  },
  rules(d, mode) {
    const notes: string[] = ["من ٤ إلى ٣٠ ثانية بدقة 1080p."];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "auto", reason: "النسبة تتبع الصورة" } };
      notes.push("النسبة تتبع صورة البداية.");
    }
    if (mode.id === "omni_reference") notes.push("لين ٥٠ صورة و١٠ فيديوهات (٣٠ ث مجموعها) و١٠ أصوات (٣٠ ث مجموعها)، بدون سعر زيادة. اكتب في البرومبت @image_1 و@video_1 و@audio_1 بترتيب رفعها.");
    return { options: opt(magi25.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const per = table["sec:1080p"];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const out = magiSec(d.settings);
    return total([{ label: `${out} ث · 1080p`, centi: per * out }], magi25.costUsd(d, mode));
  },
  costUsd: (d) => magiUsd(d.settings),
  refLabel: (kind, n) => `@${magiRefName(kind, n)}`,
  sources: magiSources,
  verification: [{ item: "الأوضاع", status: "verified", note: "نص · إطار أول (وأخير) · مراجع: صور ≤ 50، فيديو ≤ 10، صوت ≤ 10." }, ...magiVerify],
  notes: ["ينرسل للمزوّد الأول؛ إذا رصيد المنصة عنده خلص أو مفتاحه مرفوض ينرسل للاحتياطي بروحه. ما يتكرر الإرسال إذا ما تأكدنا من وصول الطلب."],
};

const magiEditMode: ModeDef = {
  id: "video_edit",
  label: "تعديل أو تكملة فيديو",
  refStyle: "references",
  refs: { video: { min: 1, max: 1 }, image: { min: 0, max: MAGI_MAX_IMAGES }, audio: { min: 0, max: MAGI_MAX_AUDIOS, totalMaxMs: 30_000 } },
  promptRequired: true,
  prompt: { label: "وش تبي؟", placeholder: "مثال: بدّل لبس الشخص في @video_1 للي في @image_1 · كمّل اللقطة والشخص يفتح الباب" },
};
const magi25Edit: GeneratorDef = {
  id: MAGI_EDIT_ID,
  name: "MAGI-2.5 · تعديل وتكملة",
  output: "video",
  defaultSection: "video",
  provider: { id: "sand", label: "Sand AI" },
  model: { id: "sand-ai/magi-2.5/edit", family: "MAGI", version: "2.5 edit" },
  api: { name: "MAGI-2.5", endpoint: "video-edit · video-extension", tracking: "async", progress: "none", cancel: "none" },
  modes: [magiEditMode],
  options: [
    {
      key: "task",
      label: "وش تبي",
      kind: "choice",
      default: "edit",
      values: [
        { value: "edit", label: "عدّل المقطع", hint: "ستايل، لبس، إضاءة، تضيف أو تبدّل شي" },
        { value: "extend", label: "كمّل المقطع", hint: "جزء جديد بعد المقطع أو قبله" },
      ],
    },
    {
      key: "direction",
      label: "وين الجزء الجديد",
      kind: "choice",
      default: "forward",
      values: [
        { value: "forward", label: "بعد المقطع" },
        { value: "backward", label: "قبل المقطع" },
      ],
    },
    { ...magiDuration, label: "مدة الجزء الجديد" },
    magiAudio,
  ],
  files: magiFiles,
  prompt: { label: "التعديل", placeholder: "مثال: خلّ المشهد بالليل والمطر ينزل، والباقي مثل ما هو", max: MAGI_PROMPT_MAX, arabic: true },
  priceKeys: magiPriceKeys,
  modeFor: () => magiEditMode,
  rules(d) {
    const extend = magiTask(d.settings) === "extend";
    const notes = extend
      ? ["ارفع المقطع (من ٢ إلى ٣٠ ثانية) واكتب وش يصير في الجزء الجديد بس.", "غالبًا يرجع لك الجزء الجديد وحده، وأحيانًا يرجع المقطع كامل والجزء الجديد مركّب معه.", "السعر على ثواني الجزء الجديد بس."]
      : ["ارفع المقطع (من ٢ إلى ٣٠ ثانية) واكتب وش يتغير ووش يبقى. الناتج بطول المقطع ونسبته.", "المقطع اسمه @video_1 والصور @image_1… بترتيب رفعها.", "السعر على ثواني المقطع، وأقلها ٤ ثواني."];
    return { options: opt(magi25Edit.options, extend ? {} : { direction: { hidden: true }, duration: { hidden: true } }), issues: [], notes };
  },
  price(d, mode, table) {
    if (!d.refs.some((r) => r.kind === "video" && r.durationMs)) return { ok: false, reason: "أضف المقطع أولًا." };
    const per = table["sec:1080p"];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const sec = magiEditSec(d.settings, d.refs);
    return total([{ label: `${sec} ث · 1080p`, centi: per * sec }], magi25Edit.costUsd(d, mode));
  },
  costUsd: (d) => magiEditUsd(d.settings, d.refs),
  refLabel: (kind, n) => `@${magiRefName(kind, n)}`,
  sources: magiSources,
  verification: [
    { item: "تعديل", status: "verified", note: "مقطع واحد + صور ≤ 50؛ الأصوات المرجعية يقبلها المزوّد الأول بس، فمعها ما فيه احتياطي. الناتج بطول المقطع." },
    { item: "تكملة", status: "verified", note: "المزوّد الأول يرجّع الجزء الجديد بس ويقبل مراجع؛ الاحتياطي يرجّع المقطع كامل مركّب وما يقبل مراجع." },
    ...magiVerify,
  ],
  notes: magi25.notes,
};

// ───────────────────────────── Google · Gemini Omni Flash 1.1 (on fal.ai) ─────────────────────────────
// Checked on 2026-10-25: fal's schemas of google/gemini-omni-flash/v1.1/{text,image,reference}-to-video. Priced per second
// of output by resolution ($0.03 · $0.10 · $0.15 · $0.30), the same as Google's own API at 720p (~$0.10, 5,792 tokens a
// second at $17.50 per million) — fal publishes every resolution and is already our provider for Kling and Wan. Its
// sound is native and always on. A task on fal's queue, followed like Kling's. Hidden until the owner enables it.

export const OMNI_SECOND_USD: Record<string, number> = { "360p": 0.03, "720p": 0.1, "1080p": 0.15, "4k": 0.3 };
const OMNI_RES_LABEL: Record<string, string> = { "360p": "360p", "720p": "720p", "1080p": "1080p", "4k": "4K" };
const omniSec = (d: { settings: Settings }) => Math.max(3, Math.min(10, Math.round(Number(d.settings.duration) || 8)));

const omniModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: false },
  {
    id: "omni_reference",
    label: "مراجع (صور وفيديو)",
    refStyle: "references",
    refs: { image: { min: 0, max: 10 }, video: { min: 0, max: 3 } },
    needsOneOf: ["image", "video"],
    promptRequired: true,
  },
];

const geminiOmni: GeneratorDef = {
  id: "gemini-omni",
  name: "Gemini Omni",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Google Gemini Omni (fal.ai)" },
  model: { id: "google/gemini-omni-flash/v1.1/text-to-video", family: "Gemini Omni Flash", version: "1.1" },
  api: { name: "fal.ai queue", endpoint: "POST google/gemini-omni-flash/v1.1/text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: omniModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: RATIO_VALUES.filter((r) => ["16:9", "9:16"].includes(r.value)) },
    { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: ["360p", "720p", "1080p", "4k"].map((r) => ({ value: r, label: OMNI_RES_LABEL[r], ...(r === "360p" ? { hint: "مسودة سريعة" } : {}) })) },
    { key: "duration", label: "المدة", kind: "int", min: 3, max: 10, default: 8, unit: "ثانية" },
  ],
  files: {
    image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 },
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 1000, maxMs: 3000 },
  },
  prompt: {
    label: "البرومبت",
    placeholder: "Describe the scene, the motion, the camera and the sound… (with references: «the person in <IMAGE_REF_0> walks past <VIDEO_REF_0>»)",
    max: 4000,
    arabic: true,
  },
  priceKeys: [
    ...["360p", "720p", "1080p", "4k"].map((r) => ({
      key: `sec:${r}`,
      label: `كل ثانية · ${OMNI_RES_LABEL[r]}`,
      defaultCenti: centiFor(OMNI_SECOND_USD[r]),
      basis: `سعر fal المنشور: ${OMNI_SECOND_USD[r]} للثانية (${r})، والصوت بلا رسوم إضافية`,
    })),
    DIRECTOR_PRICE_LINE,
  ],
  modeFor(style, refs) {
    if (!refs.length) return omniModes[0];
    if (style === "references") return omniModes[3];
    return refs.length >= 2 ? omniModes[2] : omniModes[1];
  },
  rules(d, mode) {
    const notes: string[] = ["الصوت مدمج وشغّال دايمًا (ما فيه زر لإيقافه): اكتب في البرومبت «no music» أو «no voice» لو ما تبيه."];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") notes.push("في وضع الإطارات يتبع الفيديو صورتك: النسبة تُرسل مع الطلب.");
    if (mode.id === "omni_reference") notes.push("في المراجع، اكتب في البرومبت <IMAGE_REF_0> و<VIDEO_REF_0> بترتيب رفعها (تبدأ من صفر) لتحدد دور كل مرجع. الفيديو المرجعي حتى ٣ ثواني.");
    return { options: opt(geminiOmni.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const res = String(d.settings.resolution);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const sec = omniSec(d);
    return total([{ label: `${sec} ث · ${OMNI_RES_LABEL[res] ?? res}`, centi: per * sec }], geminiOmni.costUsd(d, mode));
  },
  costUsd(d) {
    return omniSec(d) * (OMNI_SECOND_USD[String(d.settings.resolution)] ?? OMNI_SECOND_USD["720p"]);
  },
  // the model reads the references by their place in each list, from zero
  refLabel: (kind, n) => `<${kind.toUpperCase()}_REF_${n - 1}>`,
  sources: [
    ...falSources("google/gemini-omni-flash/v1.1/text-to-video"),
    { label: "fal.ai — google/gemini-omni-flash/v1.1/image-to-video (schema)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.1/image-to-video/api", checked: OMNI_CHECKED },
    { label: "fal.ai — google/gemini-omni-flash/v1.1/reference-to-video (schema)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.1/reference-to-video/api", checked: OMNI_CHECKED },
    { label: "Google AI for developers — Gemini API pricing (Omni Flash)", url: "https://ai.google.dev/gemini-api/docs/pricing", checked: OMNI_CHECKED },
  ],
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص · إطار أول (image_url) · أول وأخير (+ end_image_url) · مراجع (image_urls، reference_video_urls ≤ 3 كل واحد ≤ 3 ثواني)." },
    { item: "الدقة", status: "verified", note: "360p · 720p · 1080p · 4K." },
    { item: "النسب", status: "verified", note: "16:9 · 9:16 فقط." },
    { item: "المدة", status: "unverified", note: "التوثيق يذكر الافتراضي 8 ثوان وأمثلته حتى 10؛ ما يذكر حدًا أقصى، فالحد هنا 3–10 وتُراجع بالتجربة." },
    { item: "الصوت", status: "verified", note: "صوت مدمج متزامن بلا رسوم إضافية، وما فيه خيار لإيقافه." },
    { item: "السعر", status: "verified", note: "$0.03 · $0.10 · $0.15 · $0.30 للثانية (360p · 720p · 1080p · 4K) من صفحة fal؛ وعند Google مباشرة تقريبًا $0.10 للثانية بـ720p." },
    { item: "الوجوه الحقيقية", status: "unverified", note: "التوثيق ما يذكر قيودًا على وجوه الأشخاص؛ تُجرَّب أولًا." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Google · Gemini Omni Flash 1.2 (on fal.ai) ─────────────────────────────
// Checked on 2026-11-06: fal's schemas of google/gemini-omni-flash/v1.2/{text,image,reference}-to-video — 3–15 s
// (at most 10 with an end image), 360p · 720p · 1080p · 4K, 16:9 · 9:16, up to 10 reference pictures and 3 reference
// videos of ≤ 15 s each. fal's pages: $0.0273 · $0.0819 · $0.1229 · $0.2457 a second, native sound included, the
// references not billed (Google's own API quotes ~$0.07 a second at 720p; fal is our Omni provider). Google Cloud's
// model page: gemini-omni-1.2-flash, the same limits, no audio input. Its own generator beside 1.1 (kept as it is).
// Hidden until the owner enables it.

export const OMNI12_ID = "gemini-omni-1-2";
export const OMNI12_SECOND_USD: Record<string, number> = { "360p": 0.0273, "720p": 0.0819, "1080p": 0.1229, "4k": 0.2457 };
const OMNI12_CHECKED = "2026-11-06";
/** The length sent to Omni 1.2: 3–15 s, at most 10 between a first and a last frame. */
export const omni12Sec = (d: { settings: Settings; refs?: { role: string }[] }) => {
  const lastFrame = (d.refs ?? []).some((r) => r.role === "last_frame");
  return Math.max(3, Math.min(lastFrame ? 10 : 15, Math.round(Number(d.settings.duration) || 8)));
};

const geminiOmni12: GeneratorDef = {
  id: OMNI12_ID,
  name: "Gemini Omni 1.2",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Google Gemini Omni (fal.ai)" },
  model: { id: "google/gemini-omni-flash/v1.2/text-to-video", family: "Gemini Omni Flash", version: "1.2" },
  api: { name: "fal.ai queue", endpoint: "POST google/gemini-omni-flash/v1.2/text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: omniModes,
  options: [
    geminiOmni.options[0],
    geminiOmni.options[1],
    { key: "duration", label: "المدة", kind: "int", min: 3, max: 15, default: 8, unit: "ثانية" },
  ],
  files: {
    image: geminiOmni.files.image,
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 1000, maxMs: 15000 },
  },
  prompt: geminiOmni.prompt,
  priceKeys: [
    ...["360p", "720p", "1080p", "4k"].map((r) => ({
      key: `sec:${r}`,
      label: `كل ثانية · ${OMNI_RES_LABEL[r]}`,
      defaultCenti: centiFor(OMNI12_SECOND_USD[r]),
      basis: `سعر fal المنشور: ${OMNI12_SECOND_USD[r]} للثانية (${r})، والصوت والمراجع بلا رسوم إضافية`,
    })),
    DIRECTOR_PRICE_LINE,
  ],
  modeFor: geminiOmni.modeFor,
  rules(d, mode) {
    const notes: string[] = ["الصوت مدمج وشغّال دايمًا (ما فيه زر لإيقافه): اكتب في البرومبت «no music» أو «no voice» لو ما تبيه.", "حتى ١٥ ثانية في مرة وحدة."];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") notes.push("في وضع الإطارات يتبع الفيديو صورتك: النسبة تُرسل مع الطلب.");
    if (mode.id === "first_last_frame") {
      states.duration = { max: 10 };
      notes.push("بين إطار أول وأخير: المدة حتى ١٠ ثواني.");
    }
    if (mode.id === "omni_reference") notes.push("في المراجع، اكتب في البرومبت <IMAGE_REF_0> و<VIDEO_REF_0> بترتيب رفعها (تبدأ من صفر) لتحدد دور كل مرجع. حتى ١٠ صور و٣ فيديوهات، كل فيديو حتى ١٥ ثانية.");
    return { options: opt(geminiOmni12.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const res = String(d.settings.resolution);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const sec = omni12Sec(d);
    return total([{ label: `${sec} ث · ${OMNI_RES_LABEL[res] ?? res}`, centi: per * sec }], geminiOmni12.costUsd(d, mode));
  },
  costUsd(d) {
    return omni12Sec(d) * (OMNI12_SECOND_USD[String(d.settings.resolution)] ?? OMNI12_SECOND_USD["720p"]);
  },
  refLabel: geminiOmni.refLabel,
  sources: [
    { label: "fal.ai — google/gemini-omni-flash/v1.2/text-to-video (schema, endpoints)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/text-to-video/api", checked: OMNI12_CHECKED },
    { label: "fal.ai — google/gemini-omni-flash/v1.2/text-to-video (price)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/text-to-video", checked: OMNI12_CHECKED },
    { label: "fal.ai — google/gemini-omni-flash/v1.2/image-to-video (schema)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/image-to-video/api", checked: OMNI12_CHECKED },
    { label: "fal.ai — google/gemini-omni-flash/v1.2/reference-to-video (schema)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/reference-to-video/api", checked: OMNI12_CHECKED },
    { label: "Google Cloud — Gemini Omni 1.2 Flash (model page: limits)", url: "https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/omni-1-2-flash", checked: OMNI12_CHECKED },
  ],
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص · إطار أول (image_url) · أول وأخير (+ end_image_url) · مراجع (image_urls ≤ 10، reference_video_urls ≤ 3 كل واحد ≤ 15 ثانية)." },
    { item: "الدقة", status: "verified", note: "360p · 720p · 1080p · 4K." },
    { item: "النسب", status: "verified", note: "16:9 · 9:16 فقط." },
    { item: "المدة", status: "verified", note: "3–15 ثانية (minimum 3 وmaximum 15 في مخطط fal)، وحتى 10 مع إطار أخير (fal وGoogle)." },
    { item: "الصوت", status: "verified", note: "صوت مدمج متزامن بلا رسوم إضافية، وما فيه خيار لإيقافه؛ Google: الصوت المرجعي غير مدعوم." },
    { item: "السعر", status: "verified", note: "$0.0273 · $0.0819 · $0.1229 · $0.2457 للثانية (360p · 720p · 1080p · 4K) من صفحات fal، والمراجع بلا رسوم؛ Google يذكر نحو $0.07 بـ720p عنده مباشرة." },
    { item: "طول الفيديو المرجعي", status: "unverified", note: "مخطط fal يقبل حتى 15 ثانية لكل فيديو، وإعلان Google يذكر مقاطع حركة حتى 3 ثوانٍ؛ نقبل ما يقبله fal وتُجرَّب الأطول أولًا." },
    { item: "تعديل مقطع جاهز", status: "unverified", note: "fal فيه نقطة v1.2/edit (فيديو ≤ 15 ثانية + تعليمات)؛ غير معروضة هنا بعد." },
    { item: "الوجوه الحقيقية", status: "unverified", note: "التوثيق ما يذكر قيودًا على وجوه الأشخاص؛ تُجرَّب أولًا." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Gemini Omni 1.2 · تعديل فيديو (fal.ai) ─────────────────────────────
// Checked on 2026-11-07: fal's google/gemini-omni-flash/v1.2/edit (schema: prompt + video_url of at most 15 s +
// resolution 360p/720p/1080p/4k, default 720p; output one video) and its model page (billed per second of the edited
// output video, by resolution, at the same rates as v1.2 generation). The edited video keeps the length of the one
// sent, so the price follows the reference's length. Its own card beside Omni 1.2, so its single mode (one video and
// a plain instruction) never mixes with the reference mode. Hidden until the owner enables it.

export const OMNI12_EDIT_ID = "gemini-omni-1-2-edit";
export const OMNI12_EDIT_MAX_MS = 15_000;
/** Seconds billed for an edit: the reference video's length (at least 1 s, at most 15). */
export const omni12EditSec = (refs: { kind: string; durationMs?: number | null }[]) => {
  const ms = refs.find((r) => r.kind === "video")?.durationMs ?? 0;
  return Math.max(1, Math.min(OMNI12_EDIT_MAX_MS / 1000, Math.ceil(ms / 1000 - 0.05)));
};
const omni12EditMode: ModeDef = {
  id: "video_edit",
  label: "تعديل فيديو",
  refStyle: "references",
  refs: { video: { min: 1, max: 1 } },
  promptRequired: true,
  prompt: { label: "التعديل", placeholder: "مثال: خلّ المشهد بالليل تحت ضوء القمر · غيّر الجو لمطر · خلّ لبسه أحمر" },
};

const geminiOmni12Edit: GeneratorDef = {
  id: OMNI12_EDIT_ID,
  name: "Gemini Omni 1.2 · تعديل فيديو",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Google Gemini Omni (fal.ai)" },
  model: { id: "google/gemini-omni-flash/v1.2/edit", family: "Gemini Omni Flash", version: "1.2 edit" },
  api: { name: "fal.ai queue", endpoint: "POST google/gemini-omni-flash/v1.2/edit", tracking: "async", progress: "none", cancel: "none" },
  modes: [omni12EditMode],
  options: [geminiOmni.options[1]],
  files: {
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 100 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 1000, maxMs: OMNI12_EDIT_MAX_MS },
  },
  prompt: { label: "التعديل", placeholder: "مثال: خلّ المشهد بالليل تحت ضوء القمر", max: 4000, arabic: true },
  priceKeys: ["360p", "720p", "1080p", "4k"].map((r) => ({
    key: `sec:${r}`,
    label: `كل ثانية · ${OMNI_RES_LABEL[r]}`,
    defaultCenti: centiFor(OMNI12_SECOND_USD[r]),
    basis: `سعر fal المنشور لنقطة التعديل: ${OMNI12_SECOND_USD[r]} لكل ثانية من الفيديو المعدّل (${r})`,
  })),
  modeFor: () => omni12EditMode,
  rules() {
    return {
      options: opt(geminiOmni12Edit.options),
      issues: [],
      notes: [
        "ارفع فيديو (حتى ١٥ ثانية) واكتب التعديل بالكلام: يرجع لك نفس المقطع بنفس طوله بعد التعديل.",
        "أطول من ١٥ ثانية؟ افتح المرجع واضغط «قص» وخذ الجزء اللي تبيه.",
        "الصوت يرجع مع الفيديو. السعر بالثانية حسب طول المقطع والدقة.",
      ],
    };
  },
  price(d, _mode, table) {
    const res = String(d.settings.resolution);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    if (!d.refs.some((r) => r.kind === "video" && r.durationMs)) return { ok: false, reason: "أضف الفيديو اللي تبي تعدّله أولًا." };
    const sec = omni12EditSec(d.refs);
    return total([{ label: `${sec} ث · ${OMNI_RES_LABEL[res] ?? res}`, centi: per * sec }], geminiOmni12Edit.costUsd(d, omni12EditMode));
  },
  costUsd(d) {
    return omni12EditSec(d.refs) * (OMNI12_SECOND_USD[String(d.settings.resolution)] ?? OMNI12_SECOND_USD["720p"]);
  },
  sources: [
    { label: "fal.ai — google/gemini-omni-flash/v1.2/edit (schema: prompt, video_url ≤ 15 s, resolution)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/edit/api", checked: "2026-11-07" },
    { label: "fal.ai — google/gemini-omni-flash/v1.2/edit (price per second of the edited video)", url: "https://fal.ai/models/google/gemini-omni-flash/v1.2/edit", checked: "2026-11-07" },
  ],
  verification: [
    { item: "المدخلات", status: "verified", note: "prompt (تعليمات بسيطة) + video_url (حتى 15 ثانية) + resolution (360p · 720p · 1080p · 4K، الافتراضي 720p)." },
    { item: "السعر", status: "verified", note: "بالثانية من الفيديو المعدّل حسب الدقة: $0.0273 · $0.0819 · $0.1229 · $0.2457." },
    { item: "طول الناتج", status: "unverified", note: "نفترض أنه بطول الفيديو المرسل؛ التكلفة الفعلية تُسجَّل مع كل مهمة." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── Seedance وجه واقعي (Seedance 2.5 with the person's own face) ─────────────────────────────
// Through a partner whose API accepts a real face as a reference (keys: HIGGSFIELD_API). Its name is never shown to
// users: the card says «Seedance». Prices per second are ceilings until the owner checks the partner's console.

/** USD per output second by resolution (ceiling: the partner's published «from $0.206/s» scaled like ModelArk's sizes). */
export const REALFACE_SECOND_USD: Record<string, number> = { "480p": 0.206, "720p": 0.45, "1080p": 1.1 };
/** Seedance 2.0 the same way (from $0.141/s): references only (up to 9 images, 3 videos, 3 sounds), 4–15 s. */
export const REALFACE_20_SECOND_USD: Record<string, number> = { "480p": 0.141, "720p": 0.31, "1080p": 0.75 };
const realFacePer = (d: { settings: Settings }) => (d.settings.version === "2.0" ? REALFACE_20_SECOND_USD : REALFACE_SECOND_USD);
const realFaceSec = (d: { settings: Settings }) => Math.max(4, Math.min(d.settings.version === "2.0" ? 15 : 30, Math.round(Number(d.settings.duration) || 5)));
const REALFACE_CHECKED = "2026-10-21";

const realFaceModes: ModeDef[] = [
  { id: "first_frame", label: "صورتك كإطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: false },
  {
    id: "omni_reference",
    label: "صور الشخص مراجع",
    refStyle: "references",
    refs: { image: { min: 0, max: 30 }, video: { min: 0, max: 10, totalMaxMs: 30_000 }, audio: { min: 0, max: 10, totalMaxMs: 30_000 } },
    needsOneOf: ["image", "video", "audio"],
    promptRequired: false,
  },
];

const seedanceRealFace: GeneratorDef = {
  id: "seedance-real-face",
  name: "Seedance وجه واقعي",
  output: "video",
  defaultSection: "video",
  provider: { id: "realface", label: "Seedance" },
  model: { id: "seedance-2.5-real-face", family: "Seedance 2.5", version: "real-face" },
  api: { name: "Seedance (real face)", endpoint: "POST bytedance/seedance-2.5/image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "queued-only" },
  modes: realFaceModes,
  options: [
    {
      key: "version", label: "الإصدار", kind: "choice", ltr: true, default: "2.5",
      values: [
        { value: "2.5", label: "2.5", hint: "حتى 30 ثانية، كل الأوضاع" },
        { value: "2.0", label: "2.0", hint: "أرخص، حتى 15 ثانية، المراجع فقط" },
      ],
    },
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "9:16", values: RATIO_VALUES },
    { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: ["480p", "720p", "1080p"].map((r) => ({ value: r, label: RES_LABEL[r] })) },
    { key: "duration", label: "المدة", kind: "int", min: 4, max: 30, default: 5, unit: "ثانية" },
    { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "حوار ومؤثرات وموسيقى يولّدها النموذج" },
  ],
  files: {
    image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB - 1, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5 },
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 2000, maxMs: 30_000 },
    audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 2000, maxMs: 30_000 },
  },
  prompt: {
    label: "البرومبت",
    placeholder: "صف ما يفعله الشخص، والمكان، والكاميرا… (اختياري)",
    max: 32000,
    arabic: true,
    advise: { maxWords: 1000, maxCjk: 500, note: "البرومبت طويل؛ قد يركّز المولد على الأهم ويتجاهل بعض التفاصيل." },
  },
  priceKeys: [
    ...["480p", "720p", "1080p"].map((r) => ({
      key: `sec:${r}`,
      label: `2.5 · كل ثانية · ${RES_LABEL[r]}`,
      defaultCenti: centiFor(REALFACE_SECOND_USD[r]),
      basis: `سقف تقديري $${REALFACE_SECOND_USD[r]} للثانية: راجعه بسعر لوحة المزوّد وعدّله هنا`,
    })),
    ...["480p", "720p", "1080p"].map((r) => ({
      key: `v20:sec:${r}`,
      label: `2.0 · كل ثانية · ${RES_LABEL[r]}`,
      defaultCenti: centiFor(REALFACE_20_SECOND_USD[r]),
      basis: `سقف تقديري ${REALFACE_20_SECOND_USD[r]} للثانية: راجعه بسعر لوحة المزوّد وعدّله هنا`,
    })),
    DIRECTOR_PRICE_LINE,
  ],
  modeFor(style, refs) {
    if (style === "frames" || !refs.length) return refs.length >= 2 ? realFaceModes[1] : realFaceModes[0];
    return realFaceModes[2];
  },
  rules(d, mode) {
    const notes = [REALFACE_WARNING, "للوجه الواقعي: ارفع صورة واضحة من الأمام بإضاءة جيدة، لك أنت أو لشخص أعطاك إذنه."];
    if (String(d.settings.resolution) === "480p") notes.push(`⚠️ ${REALFACE_LOW_RES}`);
    const issues: Issue[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    const v20 = d.settings.version === "2.0";
    if (v20) states.duration = { max: 15 };
    if (v20 && mode.refStyle === "frames") issues.push({ field: "version", message: "الإطار الأول متاح في 2.5 فقط؛ مع 2.0 اختر «صور الشخص مراجع»." });
    if (v20) {
      const n = (k: string) => d.refs.filter((r) => r.kind === k).length;
      if (n("image") > 9 || n("video") > 3 || n("audio") > 3) issues.push({ field: "refs", message: "2.0 يقبل حتى 9 صور و3 فيديوهات و3 أصوات؛ اختر 2.5 لأكثر." });
      if (n("image") + n("video") === 0 && n("audio") > 0) issues.push({ field: "refs", message: "2.0 يحتاج صورة أو فيديو مع الصوت." });
    }
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
      notes.push("في وضع الإطارات يتبع الفيديو نسبة صورة الإطار الأول.");
    }
    return { options: opt(seedanceRealFace.options, states), issues, notes };
  },
  price(d, mode, table) {
    const res = String(d.settings.resolution);
    const sec = realFaceSec(d);
    const per = table[`${d.settings.version === "2.0" ? "v20:" : ""}sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    // its own profit (10٪): the line is scaled so the videos' margin on it gives that
    return total([{ label: `${d.settings.version === "2.0" ? "2.0" : "2.5"} · ${sec} ث · ${RES_LABEL[res] ?? res}`, centi: Math.ceil(per * sec) }], seedanceRealFace.costUsd(d, mode));
  },
  costUsd(d) {
    const per = realFacePer(d);
    return realFaceSec(d) * (per[String(d.settings.resolution)] ?? per["720p"]);
  },
  refLabel: (kind, n) => `@${kind}${n}`,
  sources: [
    { label: "Seedance 2.5 — reference to video (partner API)", url: "https://docs.higgsfield.ai/docs/models/seedance-2-5/reference-to-video", checked: REALFACE_CHECKED },
    { label: "Seedance 2.5 — image to video (partner API)", url: "https://open.higgsfield.ai/models/bytedance/seedance-2.5/image-to-video/api-reference", checked: REALFACE_CHECKED },
    { label: "Requests: statuses, cancel, retention (partner API)", url: "https://docs.higgsfield.ai/docs/concepts/requests", checked: REALFACE_CHECKED },
  ],
  verification: [
    { item: "الأوضاع", status: "verified", note: "إطار أول (image_url) · إطار أول وأخير (+ end_image_url) · مراجع متعددة (image_urls ≤ 30، video_urls ≤ 10، audio_urls ≤ 10، المجموع ≤ 50)." },
    { item: "الدقة والمدة", status: "verified", note: "480p · 720p · 1080p؛ 2.5 من 4 إلى 30 ثانية، 2.0 من 4 إلى 15." },
    { item: "2.0", status: "verified", note: "reference-to-video فقط: image_urls ≤ 9، video_urls ≤ 3، audio_urls ≤ 3، والصوت وحده لا يكفي." },
    { item: "النسب", status: "verified", note: "في المراجع: 16:9 · 4:3 · 1:1 · 3:4 · 9:16 · 21:9؛ في الإطارات تتبع الصورة." },
    { item: "الوجه الواقعي", status: "unverified", note: "التوثيق لا يذكر شروطًا للوجوه؛ الرفض يصل كحالة nsfw من الفحص." },
    { item: "السعر", status: "unverified", note: "لا يذكره التوثيق؛ السقف هنا تقديري من «from $0.206/s»." },
    { item: "الإلغاء", status: "verified", note: "ممكن فقط والطلب في الطابور." },
    { item: "الحفظ", status: "verified", note: "رابط الفيديو يبقى 7 أيام على الأقل؛ ننسخه فورًا إلى تخزيننا." },
  ],
  notes: ["فيديو بوجه الشخص الحقيقي: لك، أو لمن أعطاك إذنه."],
};

// ───────────────────────────── Seedance 2.0 (fal.ai) · «Seedance 2.0 وجه واقعي» ─────────────────────────────
// The owner's order, 11 December 2026: Seedance 2.0 from fal.ai in the studio, to make videos with a real face (the
// partner behind «Seedance وجه واقعي» is off since 29 November). Checked on 2026-12-11: fal's pages and OpenAPI schemas
// of bytedance/seedance-2.0/{text,image,reference}-to-video. fal bills tokens = height × width × seconds × 24 / 1024 at
// $0.014 per 1,000 (480p–1080p), and a reference video's seconds count with the output's. Whether fal accepts a real
// person's face is not written anywhere: the owner tries it first. A task on fal's queue, followed like Wan's. Hidden
// until the owner enables it.

export const SEEDANCE_FAL_ID = "fal-seedance-2-0";
/** Per second of output, from fal's token price (480p 864×496 → $0.141; 720p $0.3024–0.3034 on fal's pages; 1080p $0.682), rounded up. */
export const SEEDANCE_FAL_SECOND_USD: Record<string, number> = { "480p": 0.15, "720p": 0.31, "1080p": 0.69 };
const SEEDANCE_FAL_CHECKED = "2026-12-11";
/** The output length sent: 4 to 15 seconds. */
export const seedanceFalSec = (d: { settings: Settings }) => Math.max(4, Math.min(15, Math.round(Number(d.settings.duration) || 5)));
/** Seconds of the reference videos together (fal counts them with the output). */
const seedanceFalVideoSec = (refs: { kind: string; durationMs?: number | null }[]) =>
  Math.ceil(refs.filter((r) => r.kind === "video").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000 - 1e-9);
const seedanceFalRes = (d: { settings: Settings }) => (SEEDANCE_FAL_SECOND_USD[String(d.settings.resolution)] != null ? String(d.settings.resolution) : "720p");

const seedanceFalModes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "صورتك كإطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: true },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: true },
  {
    id: "omni_reference",
    label: "صور الشخص مراجع",
    refStyle: "references",
    refs: { image: { min: 0, max: 9 }, video: { min: 0, max: 3, totalMaxMs: 15_000 }, audio: { min: 0, max: 3, totalMaxMs: 15_000 } },
    needsOneOf: ["image", "video"],
    promptRequired: true,
  },
];

const seedanceFal: GeneratorDef = {
  id: SEEDANCE_FAL_ID,
  name: "Seedance 2.0 وجه واقعي",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "ByteDance Seedance (fal.ai)" },
  model: { id: "bytedance/seedance-2.0/text-to-video", family: "Seedance 2.0", version: "fal" },
  api: { name: "fal.ai queue", endpoint: "POST bytedance/seedance-2.0/text-to-video · image-to-video · reference-to-video", tracking: "async", progress: "none", cancel: "none" },
  modes: seedanceFalModes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "9:16", values: RATIO_VALUES },
    { key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: "720p", values: ["480p", "720p", "1080p"].map((r) => ({ value: r, label: RES_LABEL[r] })) },
    { key: "duration", label: "المدة", kind: "int", min: 4, max: 15, default: 5, unit: "ثانية" },
    { key: "audio", label: "صوت متزامن مع الفيديو", kind: "bool", default: true, hint: "حوار ومؤثرات وموسيقى يولّدها النموذج" },
  ],
  files: {
    image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB - 1, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5 },
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 50 * MB, minSide: 300, maxSide: 6000, minAspect: 0.4, maxAspect: 2.5, minMs: 2000, maxMs: 15_000 },
    audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB, minMs: 2000, maxMs: 15_000 },
  },
  prompt: {
    label: "البرومبت",
    placeholder: "صف ما يفعله الشخص، والمكان، والكاميرا… (مع المراجع: «الشخص في @Image1 يمشي…»)",
    max: 4000,
    arabic: true,
  },
  priceKeys: [
    ...["480p", "720p", "1080p"].map((r) => ({
      key: `sec:${r}`,
      label: `كل ثانية · ${RES_LABEL[r]}`,
      defaultCenti: centiFor(SEEDANCE_FAL_SECOND_USD[r]),
      basis: `سعر fal المنشور: تقريبًا $${SEEDANCE_FAL_SECOND_USD[r]} للثانية (${r})، وثواني الفيديو المرجعي بنفس السعر`,
    })),
    DIRECTOR_PRICE_LINE,
  ],
  modeFor(style, refs) {
    if (!refs.length) return seedanceFalModes[0];
    if (style === "references") return seedanceFalModes[3];
    return refs.length >= 2 ? seedanceFalModes[2] : seedanceFalModes[1];
  },
  rules(d, mode) {
    const notes = ["للوجه الواقعي: ارفع صورة واضحة من الأمام بإضاءة جيدة، لك أنت أو لشخص أعطاك إذنه."];
    if (String(d.settings.resolution) === "480p") notes.push(`⚠️ ${REALFACE_LOW_RES}`);
    const issues: Issue[] = [];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "adaptive", reason: "النسبة تتبع صورة الإطار الأول" } };
      notes.push("في وضع الإطارات يتبع الفيديو نسبة صورة الإطار الأول.");
    }
    if (mode.id === "omni_reference") {
      notes.push("في المراجع، اكتب في البرومبت «@Image1» و«@Video1» و«@Audio1» بترتيب رفعها لتحدد دور كل مرجع.");
      if (d.refs.length > 12) issues.push({ field: "refs", message: "Seedance 2.0 يقبل ١٢ مرجع بالكثير (صور وفيديو وصوت مع بعض)." });
      if (d.refs.some((r) => r.kind === "video")) notes.push("⚠️ ثواني الفيديوهات المرجعية تُحسب على السعر زيادة عن ثواني الناتج.");
    }
    return { options: opt(seedanceFal.options, states), issues, notes };
  },
  price(d, mode, table) {
    const res = seedanceFalRes(d);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "سعر هذه الدقة غير محدد بعد." };
    const sec = seedanceFalSec(d);
    const lines = [{ label: `${sec} ث · ${RES_LABEL[res] ?? res}`, centi: per * sec }];
    const refSec = mode.id === "omni_reference" ? seedanceFalVideoSec(d.refs) : 0;
    if (refSec) lines.push({ label: `فيديو مرجعي ${refSec} ث`, centi: per * refSec });
    return total(lines, seedanceFal.costUsd(d, mode));
  },
  costUsd(d, mode) {
    return (seedanceFalSec(d) + (mode.id === "omni_reference" ? seedanceFalVideoSec(d.refs) : 0)) * SEEDANCE_FAL_SECOND_USD[seedanceFalRes(d)];
  },
  refLabel: (kind, n) => `@${kind[0].toUpperCase()}${kind.slice(1)}${n}`,
  sources: ["text-to-video", "image-to-video", "reference-to-video"].flatMap((p) => [
    { label: `fal.ai — bytedance/seedance-2.0/${p} (schema)`, url: `https://fal.ai/models/bytedance/seedance-2.0/${p}/api`, checked: SEEDANCE_FAL_CHECKED },
    { label: `fal.ai — bytedance/seedance-2.0/${p} (price)`, url: `https://fal.ai/models/bytedance/seedance-2.0/${p}`, checked: SEEDANCE_FAL_CHECKED },
  ]),
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص · إطار أول (image_url) · أول وأخير (+ end_image_url) · مراجع (image_urls ≤ 9، video_urls ≤ 3 مجموعها 2–15 ث، audio_urls ≤ 3 مجموعها ≤ 15 ث، الكل ≤ 12، والصوت وحده ما يكفي)." },
    { item: "الدقة والمدة", status: "verified", note: "480p · 720p · 1080p (وفيه 4K ما أضفناه)؛ المدة نص من \"4\" إلى \"15\"؛ generate_audio يشغّل الصوت أو يطفيه." },
    { item: "النسب", status: "verified", note: "21:9 · 16:9 · 4:3 · 1:1 · 3:4 · 9:16 (و auto في الإطارات)." },
    { item: "الوجه الواقعي", status: "unverified", note: "صفحات fal ما تذكر شي عن صور الأشخاص الحقيقيين؛ يجربه المالك أول." },
    { item: "السعر", status: "verified", note: "توكنات = الطول × العرض × الثواني × 24 / 1024 بسعر $0.014 لكل 1000 (720p تقريبًا $0.30 للثانية، 1080p $0.68)؛ ثواني الفيديو المرجعي تنحسب مع الناتج. الصوت بدون زيادة." },
    { item: "الإلغاء", status: "verified", note: "لا نلغي طلبًا أُرسل؛ نتابعه حتى ينتهي." },
  ],
  notes: ["فيديو بوجه الشخص الحقيقي: لك، أو لمن أعطاك إذنه.", "مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا."],
};

// ───────────────────────────── OpenAI · GPT-4o mini TTS ─────────────────────────────

const VOICES = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"];

const ttsMode: ModeDef = { id: "text_to_speech", label: "نص إلى كلام", refStyle: "none", refs: {}, promptRequired: true };

const miniTts: GeneratorDef = {
  id: "openai-gpt-4o-mini-tts",
  name: "GPT-4o mini TTS",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "openai", label: "OpenAI" },
  model: { id: "gpt-4o-mini-tts-2025-12-15", family: "gpt-4o-mini-tts", version: "2025-12-15" },
  api: { name: "OpenAI Audio API (speech)", endpoint: "POST /v1/audio/speech", tracking: "sync", progress: "none", cancel: "none" },
  modes: [ttsMode],
  options: [
    { key: "voice", label: "الصوت", kind: "choice", ltr: true, default: "marin", values: VOICES.map((v) => ({ value: v, label: v, hint: v === "marin" || v === "cedar" ? "الأفضل جودة" : undefined })) },
    {
      key: "format", label: "صيغة الملف", kind: "choice", ltr: true, default: "mp3",
      values: [
        { value: "mp3", label: "MP3" },
        { value: "wav", label: "WAV" },
        { value: "opus", label: "Opus" },
        { value: "aac", label: "AAC" },
        { value: "flac", label: "FLAC" },
      ],
    },
  ],
  files: {},
  prompt: { label: "النص المنطوق", placeholder: "اكتب الكلام كما سيُنطق حرفيًا…", max: 1800, arabic: true },
  extraText: { key: "instructions", label: "وصف الأداء (اختياري)", placeholder: "مثال: صوت هادئ ودافئ، بإيقاع بطيء…", max: 300 },
  priceKeys: [
    {
      key: "chars:1k",
      label: "كل ١٠٠٠ حرف (النص + وصف الأداء)",
      // OpenAI's own published per-character speech price (tts-1-hd: $30 / 1M characters)
      defaultCenti: centiFor((1000 * 30) / 1e6),
      basis: "بسعر OpenAI المنشور لنموذج الصوت عالي الجودة tts-1-hd ($30 لكل مليون حرف)؛ توكنات الصوت لكل ثانية غير موثّقة لهذا النموذج",
    },
  ],
  modeFor: () => ttsMode,
  rules: () => ({ options: opt(miniTts.options), issues: [], notes: ["الأصوات محسّنة للإنجليزية؛ النطق العربي مدعوم لكن جودته تختلف حسب الصوت."] }),
  price(d, _mode, table) {
    const per = table["chars:1k"];
    if (per == null) return { ok: false, reason: "سعر توليد الصوت لم يُحدد بعد (تكلفة المزوّد للثانية غير موثّقة)." };
    const k = Math.max(1, Math.ceil((d.prompt.length + d.instructions.length) / 1000));
    return total([{ label: `${k} × ١٠٠٠ حرف`, centi: k * per }], null);
  },
  costUsd: () => null,
  sources: [
    { label: "OpenAI — Text to speech guide (voices, formats, languages)", url: "https://developers.openai.com/api/docs/guides/text-to-speech", checked: CHECKED },
    { label: "OpenAI — Pricing (gpt-4o-mini-tts tokens; tts-1-hd $30 / 1M characters)", url: "https://developers.openai.com/api/docs/pricing", checked: CHECKED },
    { label: "OpenAI — Create speech (input ≤ 4096 chars, instructions)", url: "https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create", checked: CHECKED },
    { label: "OpenAI — GPT-4o mini TTS model (2000 input tokens, prices)", url: "https://developers.openai.com/api/docs/models/gpt-4o-mini-tts", checked: CHECKED },
  ],
  verification: [
    { item: "الأصوات", status: "verified", note: "13 صوتًا مدمجًا؛ marin وcedar الأفضل جودة." },
    { item: "وصف الأداء", status: "verified", note: "instructions حقل منفصل عن النص المنطوق." },
    { item: "الصيغ", status: "verified", note: "mp3 · opus · aac · flac · wav (pcm مستبعد لأنه بلا ترويسة)." },
    { item: "الطول", status: "verified", note: "حد النموذج 2000 توكن للمدخل؛ نقبل حتى 1800 حرف نصًا و300 حرف وصفًا." },
    { item: "اللغة", status: "verified", note: "يتبع لغات Whisper ومنها العربية؛ لا يوجد معامل لغة (تُستنتج من النص)." },
    { item: "السرعة", status: "unverified", note: "speed موثّق للنقطة عمومًا دون تأكيد لهذا النموذج؛ غير معروض." },
    { item: "معدل العينة", status: "unverified", note: "موثّق فقط لـ pcm (24kHz)؛ غير معروض." },
    { item: "السعر", status: "unverified", note: "$0.60/مليون توكن نص و$12/مليون توكن صوت، لكن توكنات الصوت لكل ثانية غير موثّقة؛ نسعّر افتراضيًا بسعر OpenAI المنشور لـ tts-1-hd ($30/مليون حرف)." },
  ],
  notes: ["يجب إخبار المستمع أن الصوت مولّد بالذكاء الاصطناعي (سياسة OpenAI)."],
};

// ───────────────────────────── ElevenLabs · Eleven v4 · Sound effects v2 · Music v2.5 ─────────────────────────────
// Checked on 2026-10-05 against ElevenLabs' models page, API reference, pay-as-you-go API pricing and the official
// JS SDK 2.70.0 (released with Eleven v4 on 2026-09-28).

const EL_CHECKED = "2026-10-05";
/** USD (pay-as-you-go API, regular price, not the launch discount): v4 per 1K characters · SFX, music, voice isolator per minute. */
export const ELEVEN_PRICE = { v4PerKChars: 0.08, sfxPerMin: 0.12, musicPerMin: 0.15, isolatorPerMin: 0.12 };
/**
 * Voice design: three spoken previews of up to 1,000 characters each (no separate API price is published; a ceiling
 * at the v4 speech rate). Saving a voice costs nothing at ElevenLabs but takes one of the account's voice slots.
 */
export const VOICE_DESIGN_USD = (3 * 1000 * ELEVEN_PRICE.v4PerKChars) / 1000;
/**
 * «النطق الدقيق»: Claude Opus 5.5 vowels the words of an Arabic text that need it (USD per 1,000 characters, a
 * ceiling with its thinking: about 1.5K input tokens at $4/M and 2K output tokens at $20/M).
 */
export const DICTION_USD_PER_K = 0.05;
/** Whether a request's text goes through «النطق الدقيق» (an Arabic text, and a mode other than «كما كتبت»). */
export const dictionOf = (d: { settings: Settings; prompt: string }): Diction => {
  const m = String(d.settings[DICTION_KEY] ?? "off") as Diction;
  return m !== "off" && mostlyArabic(d.prompt) ? m : "off";
};
/** Price keys of the voice library (on the Eleven v4 generator): designing a voice, and copying one from a recording. */
export const VOICE_DESIGN_KEY = "voice:design";
export const VOICE_CLONE_KEY = "voice:clone";
/**
 * A voice in a request: «p:<id>» one of ElevenLabs' ready voices, «v:<uuid>» one the person saved in their library.
 * George is in ElevenLabs' own examples and in every account's default voices.
 */
export const ELEVEN_VOICE = /^(p:[A-Za-z0-9]{16,32}|v:[0-9a-f-]{36})$/;
/** Any voice the film maker's cast may take: one of ElevenLabs' ready voices or one of the person's library. */
export const ANY_VOICE = /^(p:[A-Za-z0-9]{16,32}|v:[0-9a-f-]{36})$/;
/** «c:<id>»: a voice kept in the site's own ElevenLabs account (made or saved at elevenlabs.io). Offered to the owner only. */
export const ACCOUNT_VOICE = /^c:[A-Za-z0-9]{16,32}$/;
export const ELEVEN_DEFAULT_VOICE = "p:JBFqnCBsd6RMkjVDRZzb";
const AUDIO_REF = { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 15 * MB };
const elSources = (extra: { label: string; url: string }[]) => [
  { label: "ElevenLabs — Models (eleven_v4, eleven_ttv_v3, eleven_text_to_sound_v2, music_v2_5)", url: "https://elevenlabs.io/docs/overview/models", checked: EL_CHECKED },
  { label: "ElevenLabs — API pricing (pay as you go)", url: "https://elevenlabs.io/pricing/api", checked: EL_CHECKED },
  ...extra.map((x) => ({ ...x, checked: EL_CHECKED })),
];

const v4Mode: ModeDef = { id: "text_to_speech", label: "نص إلى كلام", refStyle: "none", refs: {}, promptRequired: true };
const elevenV4: GeneratorDef = {
  id: "elevenlabs-eleven-v4",
  name: "Eleven v4",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs" },
  model: { id: "eleven_v4", family: "Eleven v4", version: "2026-09-28" },
  api: { name: "ElevenLabs Text to Speech API", endpoint: "POST /v1/text-to-speech/{voice_id}", tracking: "sync", progress: "none", cancel: "none" },
  modes: [v4Mode],
  options: [
    { key: "voice", label: "الصوت", kind: "choice", ltr: true, default: ELEVEN_DEFAULT_VOICE, values: [{ value: ELEVEN_DEFAULT_VOICE, label: "George" }], accepts: ELEVEN_VOICE, picker: "voice" },
    {
      key: "stability", label: "الأداء", kind: "choice", default: "0.5",
      values: [
        { value: "0", label: "معبّر", hint: "انفعال أكثر" },
        { value: "0.5", label: "طبيعي" },
        { value: "1", label: "ثابت", hint: "إلقاء متّزن" },
      ],
    },
    { key: DICTION_KEY, label: "دقة النطق العربي", kind: "choice", default: "precise", values: DICTION_VALUES },
  ],
  files: {},
  prompt: { label: "النص المنطوق", placeholder: "اكتب الكلام كما سيُنطق… شكّل الكلمة اللي تبي نطقها بالضبط (أنتِ، لكِ). وجّه الأداء بوسوم مثل [whispers] أو [laughs].", max: 5000, arabic: true },
  priceKeys: [
    { key: "chars:1k", label: "كل ١٠٠٠ حرف", defaultCenti: centiFor(ELEVEN_PRICE.v4PerKChars), basis: `سعر ElevenLabs المنشور لـ Eleven v4: $${ELEVEN_PRICE.v4PerKChars} لكل ١٠٠٠ حرف (السعر العادي، لا خصم الإطلاق)` },
    { key: VOICE_DESIGN_KEY, label: "تصميم صوت بالوصف (٣ عينات)", defaultCenti: centiFor(VOICE_DESIGN_USD), basis: `سقف: ٣ عينات × ١٠٠٠ حرف بسعر الكلام ($${ELEVEN_PRICE.v4PerKChars}/١٠٠٠)؛ لا يوجد سعر منفصل منشور لتصميم الأصوات` },
    { key: VOICE_CLONE_KEY, label: "نسخ صوت من تسجيل (للمرة)", defaultCenti: 500, basis: "سعر ثابت حدّده المالك (5 نقدات): النسخ الفوري بلا تكلفة لدى ElevenLabs لكنه يشغل خانة صوت في الحساب" },
    { key: "diction:1k", label: "النطق الدقيق (كل ١٠٠٠ حرف عربي)", defaultCenti: centiFor(DICTION_USD_PER_K), basis: `تقدير: Claude Opus 5.5 يشكّل الكلمات الملتبسة ($4/$20 لكل مليون توكن دخل/خرج) ≈ $${DICTION_USD_PER_K} لكل ١٠٠٠ حرف مع التفكير` },
  ],
  modeFor: () => v4Mode,
  rules(d) {
    const notes = ["وجّه الأداء بوسوم بين قوسين مثل [whispers] و[laughs] و[shouts]؛ يتكلم أكثر من ٩٠ لغة منها العربية."];
    const mode = String(d.settings[DICTION_KEY] ?? "precise");
    if (mostlyArabic(d.prompt)) {
      if (mode === "off" && hasMarks(d.prompt)) notes.unshift("«كما كتبت»: ElevenLabs يتجاهل الحركات غالبًا (مثل أنتِ ← أنتَ). «دقيق» يضمن نطقها.");
      else if (mode === "precise") notes.unshift("«دقيق»: Claude يشكّل الكلمات اللي يتغيّر نطقها بالحركات (حركاتك تبقى كما هي، والمؤنث يمشي على كل الكلام)، وتوصل لـ ElevenLabs بكتابتها الصوتية (IPA)، الطريقة الرسمية لضبط النطق في Eleven v4. تشوفها في «التفاصيل».");
      else if (mode === "spelled") notes.unshift("«كتابة صوتية»: نفس التشكيل، لكن نهاية المؤنث تُكتب حرفًا (أنتِ ← أنتي، لكِ ← لكي) والباقي بحركاته. جرّبها إذا صوتك ما ضبط مع «دقيق».");
    }
    return { options: opt(elevenV4.options), issues: [], notes };
  },
  price(d, _mode, table) {
    const per = table["chars:1k"];
    if (per == null) return { ok: false, reason: "سعر الكلام لم يُحدد بعد." };
    const k = Math.max(1, Math.ceil(d.prompt.length / 1000));
    const lines = [{ label: `${k} × ١٠٠٠ حرف`, centi: k * per }];
    if (dictionOf(d) !== "off") {
      const dp = table["diction:1k"];
      if (dp == null) return { ok: false, reason: "سعر النطق الدقيق لم يُحدد بعد." };
      lines.push({ label: `النطق الدقيق · ${k} × ١٠٠٠ حرف`, centi: k * dp });
    }
    return total(lines, elevenV4.costUsd(d, v4Mode));
  },
  costUsd: (d) => (Math.max(1, d.prompt.length) / 1000) * (ELEVEN_PRICE.v4PerKChars + (dictionOf(d) !== "off" ? DICTION_USD_PER_K : 0)),
  sources: elSources([
    { label: "ElevenLabs — Create speech (voice_id, model_id, voice_settings, output_format)", url: "https://elevenlabs.io/docs/api-reference/text-to-speech/convert" },
    { label: "ElevenLabs — Design a voice (eleven_ttv_v3, reference audio, prompt strength)", url: "https://elevenlabs.io/docs/api-reference/text-to-voice/design" },
    { label: "ElevenLabs — Create a voice from a preview", url: "https://elevenlabs.io/docs/api-reference/text-to-voice/create" },
    { label: "ElevenLabs — Eleven v4 (help center)", url: "https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/what-is-eleven-v4" },
    { label: "ElevenLabs — Best practices: IPA with Eleven v4 (/…/ inline)", url: "https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices" },
    { label: "ElevenLabs — Pronunciation dictionaries (IPA in languages other than English needs eleven_v4)", url: "https://elevenlabs.io/docs/eleven-api/guides/how-to/text-to-speech/pronunciation-dictionaries" },
  ]),
  verification: [
    { item: "النموذج", status: "verified", note: "eleven_v4 أحدث نموذج كلام (أُطلق 28 سبتمبر 2026)، حد 10,000 حرف للطلب؛ نقبل حتى 5,000." },
    { item: "الأصوات", status: "verified", note: "أصوات ElevenLabs الجاهزة في الحساب + الأصوات المحفوظة في مكتبة الشخص (مصمّمة بالوصف أو منسوخة من تسجيل)." },
    { item: "تصميم الصوت", status: "verified", note: "POST /v1/text-to-voice/design بنموذج eleven_ttv_v3 (الأحدث) يرجع عينات؛ مع مرجع صوتي (reference_audio_base64) وقوة الوصف prompt_strength." },
    { item: "الأداء", status: "verified", note: "voice_settings.stability: الأقل أكثر تعبيرًا والأعلى أثبت (الافتراضي 0.5)؛ نرسل 0 أو 0.5 أو 1." },
    { item: "الصيغة", status: "verified", note: "mp3_44100_128 (الافتراضي)." },
    { item: "النطق العربي", status: "verified", note: "Eleven v4 يقرأ IPA بين شرطتين «/…/» داخل النص لضبط نطق كلمة، وفي غير الإنجليزية لازم eleven_v4. language_code (ISO 639-1) يفرض اللغة على النموذج وقراءة الأرقام؛ نرسل «ar» للنص العربي." },
    { item: "الحركات", status: "unverified", note: "لا تذكر ElevenLabs الحركات العربية؛ ولاحظنا أنها تُتجاهل غالبًا. لذلك «النطق الدقيق» يرسل الكلمات المشكّلة بنطقها الصوتي بدل الاعتماد على الحركات. جودة IPA قد تختلف من صوت لصوت (توصية ElevenLabs: جرّب صوتك)، و«كتابة صوتية» بديل." },
    { item: "السعر", status: "verified", note: `$${ELEVEN_PRICE.v4PerKChars} لكل ١٠٠٠ حرف (عليه خصم إطلاق مؤقت حتى 12 أكتوبر؛ نسعّر بالسعر العادي).` },
    { item: "سعر تصميم الصوت", status: "unverified", note: "غير منشور منفصلًا؛ نسعّره بسقف ٣ عينات × ١٠٠٠ حرف بسعر الكلام." },
  ],
  notes: ["يجب إخبار المستمع أن الصوت مولّد بالذكاء الاصطناعي.", "لا يُنسخ صوت شخص إلا بإذنه."],
};

const sfxMode: ModeDef = { id: "text_to_sfx", label: "مؤثر من الوصف", refStyle: "none", refs: {}, promptRequired: true };
const elevenSfx: GeneratorDef = {
  id: "elevenlabs-sfx-v2",
  name: "ElevenLabs Sound Effects",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs" },
  model: { id: "eleven_text_to_sound_v2", family: "Text to Sound", version: "v2" },
  api: { name: "ElevenLabs Sound Effects API", endpoint: "POST /v1/sound-generation", tracking: "sync", progress: "none", cancel: "none" },
  modes: [sfxMode],
  options: [
    { key: "duration", label: "المدة", kind: "int", min: 1, max: 30, default: 5, unit: "ثانية" },
    {
      key: "influence", label: "الالتزام بالوصف", kind: "choice", default: "0.3",
      values: [
        { value: "0.3", label: "حر", hint: "تنوع أكثر" },
        { value: "0.6", label: "متوازن" },
        { value: "0.9", label: "حرفي", hint: "يتبع الوصف بدقة" },
      ],
    },
    { key: "loop", label: "مؤثر يتكرر بسلاسة (لوب)", kind: "bool", default: false, hint: "للخلفيات: مطر، رياح، زحام…" },
  ],
  files: {},
  prompt: { label: "وصف المؤثر", placeholder: "مثال: خطوات على أرض حجرية في ممر واسع، صدى خفيف، ليلًا… (الإنجليزية أدق)", max: 2000, arabic: true },
  priceKeys: [{ key: "sec", label: "كل ثانية", defaultCenti: centiFor(ELEVEN_PRICE.sfxPerMin / 60), basis: `سعر ElevenLabs المنشور للمؤثرات: $${ELEVEN_PRICE.sfxPerMin} للدقيقة` }],
  modeFor: () => sfxMode,
  rules: () => ({
    options: opt(elevenSfx.options),
    issues: [],
    notes: ["الوصف بالإنجليزية يعطي نتائج أدق؛ المؤثرات بلا كلام ولا موسيقى.", "عندك فيديو؟ «الفصل الذكي» يصنع مؤثراته في أماكنها، وموسيقاه، ويفصل حواره."],
  }),
  price(d, _mode, table) {
    const per = table.sec;
    if (per == null) return { ok: false, reason: "سعر المؤثرات لم يُحدد بعد." };
    const sec = Number(d.settings.duration) || 5;
    return total([{ label: `${sec} ث`, centi: sec * per }], elevenSfx.costUsd(d, sfxMode));
  },
  costUsd: (d) => ((Number(d.settings.duration) || 5) * ELEVEN_PRICE.sfxPerMin) / 60,
  sources: elSources([{ label: "ElevenLabs — Create sound effect (text, duration_seconds 0.5–30, loop, prompt_influence)", url: "https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert" }]),
  verification: [
    { item: "النموذج", status: "verified", note: "eleven_text_to_sound_v2، النموذج الوحيد للمؤثرات." },
    { item: "المدة", status: "verified", note: "0.5–30 ثانية؛ نرسل مدة محددة (1–30) ليكون السعر معروفًا." },
    { item: "اللوب والالتزام بالوصف", status: "verified", note: "loop (v2 فقط) وprompt_influence من 0 إلى 1 (الافتراضي 0.3)." },
    { item: "المراجع", status: "verified", note: "واجهة المؤثرات لا تقبل صوتًا مرجعيًا؛ المرجع يُستعمل كما هو من «مكتبة الأعمال»." },
    { item: "السعر", status: "verified", note: `$${ELEVEN_PRICE.sfxPerMin} للدقيقة.` },
  ],
  notes: [],
};

/** How a reference song is used: inspired by it, learning from it closely, or keeping it (Eleven Music's condition strength). */
export const MUSIC_REF_USE: Record<string, { label: string; strength: "low" | "medium" | "high" | "xhigh" }> = {
  inspire: { label: "يستوحي منه", strength: "low" },
  learn: { label: "يتعلّم منه", strength: "high" },
  same: { label: "يستخدمه نفسه", strength: "xhigh" },
};
/** The part of a reference song the music is conditioned on (Eleven Music's audio reference is about 30 seconds). */
export const MUSIC_REF_MS = 30_000;
const musicModes: ModeDef[] = [
  { id: "text_to_music", label: "من الوصف", refStyle: "none", refs: {}, promptRequired: true },
  { id: "music_reference", label: "بمقطع مرجعي", refStyle: "references", refs: { audio: { min: 1, max: 1 } }, promptRequired: true },
];
const elevenMusic: GeneratorDef = {
  id: "elevenlabs-music-v2-5",
  name: "Eleven Music v2.5",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs" },
  model: { id: "music_v2_5", family: "Eleven Music", version: "2.5" },
  api: { name: "ElevenLabs Music API", endpoint: "POST /v1/music · POST /v1/music/plan · POST /v1/music/upload", tracking: "sync", progress: "none", cancel: "none" },
  modes: musicModes,
  options: [
    { key: "duration", label: "المدة", kind: "int", min: 10, max: 300, step: 5, default: 60, unit: "ثانية" },
    { key: "instrumental", label: "بدون غناء (آلات فقط)", kind: "bool", default: false },
    {
      key: "refUse", label: "المقطع المرجعي", kind: "choice", default: "inspire",
      values: Object.entries(MUSIC_REF_USE).map(([value, x]) => ({ value, label: x.label })),
    },
  ],
  files: { audio: { ...AUDIO_REF, minMs: 5_000, maxMs: 60_000 } },
  prompt: { label: "وصف المقطوعة", placeholder: "الأسلوب والآلات والإيقاع والمزاج… والكلمات إن أردت غناءً (الإنجليزية أدق للأسلوب).", max: 4000, arabic: true },
  priceKeys: [
    { key: "sec", label: "كل ثانية من المقطوعة", defaultCenti: centiFor(ELEVEN_PRICE.musicPerMin / 60), basis: `سعر ElevenLabs المنشور للموسيقى: $${ELEVEN_PRICE.musicPerMin} للدقيقة` },
    { key: "ref:sec", label: "كل ثانية من المقطع المرجعي (رفعه)", defaultCenti: centiFor(ELEVEN_PRICE.musicPerMin / 60), basis: "رفع مقطع لـ Eleven Music بسعر توليد المقطوعة نفسه (وثيقة Upload music)" },
  ],
  modeFor: (_style, refs) => (refs.some((r) => r.kind === "audio") ? musicModes[1] : musicModes[0]),
  rules(d, mode) {
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.id !== "music_reference") states.refUse = { hidden: true };
    const notes = mode.id === "music_reference" ? [`يُبنى على أول ${MUSIC_REF_MS / 1000} ثانية من المقطع المرجعي: «يستوحي» بحرية، «يتعلّم» بقرب، «يستخدمه نفسه» بأقرب ما يمكن.`] : [];
    void d;
    return { options: opt(elevenMusic.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const per = table.sec;
    if (per == null) return { ok: false, reason: "سعر الموسيقى لم يُحدد بعد." };
    const sec = Number(d.settings.duration) || 60;
    const lines = [{ label: `${sec} ث`, centi: sec * per }];
    if (mode.id === "music_reference") {
      const rk = table["ref:sec"];
      if (rk == null) return { ok: false, reason: "سعر المقطع المرجعي لم يُحدد بعد." };
      const refSec = Math.ceil(d.refs.filter((r) => r.kind === "audio").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000);
      lines.push({ label: `${refSec} ث مرجع`, centi: refSec * rk });
    }
    return total(lines, elevenMusic.costUsd(d, mode));
  },
  costUsd(d, mode) {
    const sec = Number(d.settings.duration) || 60;
    const refSec = mode.id === "music_reference" ? d.refs.filter((r) => r.kind === "audio").reduce((s, r) => s + (r.durationMs ?? 0), 0) / 1000 : 0;
    return ((sec + refSec) * ELEVEN_PRICE.musicPerMin) / 60;
  },
  sources: elSources([
    { label: "ElevenLabs — Compose music (prompt or composition_plan, music_length_ms 3,000–600,000, music_v2_5)", url: "https://elevenlabs.io/docs/api-reference/music/compose" },
    { label: "ElevenLabs — Upload music (song_id; billed like a generation)", url: "https://elevenlabs.io/docs/api-reference/music/upload" },
    { label: "ElevenLabs — Composition plans (chunks, styles, conditioning)", url: "https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans" },
  ]),
  verification: [
    { item: "النموذج", status: "verified", note: "music_v2_5 أحدث نماذج Eleven Music." },
    { item: "المدة", status: "verified", note: "3 ثوانٍ إلى 10 دقائق في الواجهة البرمجية؛ نقدم 10–300 ثانية." },
    { item: "بدون غناء", status: "verified", note: "force_instrumental مع الوصف؛ ومع المرجع يُطلب في الخطة نفسها." },
    { item: "المقطع المرجعي", status: "verified", note: "يُرفع (POST /v1/music/upload → song_id)، ثم تُبنى خطة من الوصف (POST /v1/music/plan) ويُربط أول مقطع بالمرجع (conditioning_ref) بقوة low/high/xhigh." },
    { item: "إتاحة المرجع", status: "unverified", note: "بعض وثائق ElevenLabs تقصر رفع المقاطع على حسابات المؤسسات؛ إن رفضه المزوّد تُعاد النقود وتظهر رسالة واضحة." },
    { item: "السعر", status: "verified", note: `$${ELEVEN_PRICE.musicPerMin} للدقيقة، والرفع بسعر التوليد نفسه.` },
  ],
  notes: ["احترم حقوق المقاطع المرجعية: ElevenLabs يفحص المرفوع، وإن وجد محتوى محميًّا يرفضه ويحتسب نصف التكلفة."],
};

// ───────────────────────────── «الفصل الذكي» · ElevenLabs + Claude ─────────────────────────────

/**
 * Claude Opus 5.5 watching one video and planning its music and effects, at its ceiling: up to 60 frames (≤ 512 px,
 * ~400 tokens each) and the texts (~5,000 tokens) × $4/M + up to 20,000 output tokens (thinking included) × $20/M.
 */
export const SPLIT_CLAUDE_USD = ((VIDEO_SFX.framesMax * 400 + 5_000) * 4 + 20_000 * 20) / 1e6;
const videoMsOf = (refs: RefMeta[]) => refs.find((r) => r.kind === "video")?.durationMs ?? 0;
const splitMode: ModeDef = {
  id: SMART_SPLIT_MODE,
  label: "من فيديو",
  refStyle: "references",
  refs: { video: { min: 1, max: 1 } },
  promptRequired: false,
  prompt: { label: "توجيه إضافي", placeholder: "مثال: موسيقى عربية هادئة بالعود · ركّز على صوت السيوف · بدون أصوات خطوات" },
};
/** Price keys: one per track, per second of video. */
const STEM_KEY = { dialogue: "dialogue:sec", music: "music:sec", sfx: "sfx:sec" } as const;
const smartSplit: GeneratorDef = {
  id: SMART_SPLIT_ID,
  name: "الفصل الذكي",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs · Claude" },
  model: { id: "smart-split-v1", family: "Voice Isolator · Eleven Music v2.5 · Sound Effects v2 · Claude Opus 5.5", version: "2026-10-05" },
  api: {
    name: "ElevenLabs (Voice Isolator, Eleven Music, Sound Effects) + Claude Messages API",
    endpoint: "POST /v1/audio-isolation · POST /v1/music · POST /v1/sound-generation",
    tracking: "sync",
    progress: "none",
    cancel: "none",
  },
  modes: [splitMode],
  options: [
    { key: "dialogue", label: "الحوار", kind: "bool", default: true, hint: "يُفصل من صوت الفيديو نفسه" },
    { key: "music", label: "الموسيقى", kind: "bool", default: true, hint: "تُصنع جديدة على مقاس مشاهده، بلا غناء" },
    { key: "sfx", label: "المؤثرات الصوتية", kind: "bool", default: true, hint: "تُصنع كل واحدة في لحظتها" },
  ],
  files: { video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minMs: VIDEO_SFX.minMs, maxMs: VIDEO_SFX.maxMs } },
  prompt: { label: "توجيه إضافي", placeholder: "مثال: موسيقى عربية هادئة بالعود · ركّز على صوت السيوف", max: 2000, arabic: true },
  priceKeys: [
    { key: STEM_KEY.dialogue, label: "الحوار · كل ثانية من الفيديو", defaultCenti: centiFor(ELEVEN_PRICE.isolatorPerMin / 60), basis: `سعر ElevenLabs المنشور لعزل الصوت: $${ELEVEN_PRICE.isolatorPerMin} للدقيقة` },
    { key: STEM_KEY.music, label: "الموسيقى · كل ثانية من الفيديو", defaultCenti: 100, basis: `مثل المؤثرات (0.30 ريال لكل 30 ثانية): Claude يشاهد ويخطط الأقسام + Eleven Music $${ELEVEN_PRICE.musicPerMin}/دقيقة` },
    {
      key: STEM_KEY.sfx,
      label: "المؤثرات · كل ثانية من الفيديو",
      defaultCenti: 100,
      basis: `تكلفة ثابتة حدّدها المالك (0.30 ريال لكل 30 ثانية). التكلفة القصوى لفيديو 30 ثانية: Claude ‏$${SPLIT_CLAUDE_USD.toFixed(2)} + مؤثرات حتى ${30 + VIDEO_SFX.eventsTotalSec} ثانية × $${ELEVEN_PRICE.sfxPerMin}/دقيقة`,
    },
  ],
  modeFor: () => splitMode,
  rules(d) {
    return {
      options: opt(smartSplit.options),
      issues: stemsOf(d.settings).length ? [] : [{ field: "sfx", message: "اختر مسارًا واحدًا على الأقل: الحوار أو الموسيقى أو المؤثرات." }],
      notes: [
        "يرجع لك كل مسار في ملف منفصل بطول الفيديو بالضبط: الحوار، والموسيقى، والمؤثرات.",
        "الحوار يُفصل من صوت الفيديو نفسه (لازم يكون فيه صوت). الموسيقى والمؤثرات تُصنع من جديد: يشاهد Claude الفيديو ويخطط لها على مشاهده ولحظاته.",
        `الفيديو حتى ${Math.floor(VIDEO_SFX.maxMs / 1000)} ثانية. الموسيقى بلا غناء، والمؤثرات بلا كلام.`,
      ],
    };
  },
  price(d, _mode, table) {
    const stems = stemsOf(d.settings);
    if (!stems.length) return { ok: false, reason: "اختر مسارًا واحدًا على الأقل." };
    const ms = videoMsOf(d.refs);
    if (!ms) return { ok: false, reason: "أضف الفيديو أولًا." };
    const sec = videoSfxSeconds(ms);
    const lines: { label: string; centi: number }[] = [];
    for (const st of stems) {
      const per = table[STEM_KEY[st]];
      if (per == null) return { ok: false, reason: `سعر «${STEM_LABEL[st]}» لم يُحدد بعد.` };
      lines.push({ label: `${STEM_LABEL[st]} · ${sec} ث`, centi: sec * per });
    }
    return total(lines, smartSplit.costUsd(d, splitMode));
  },
  costUsd(d) {
    const sec = videoMsOf(d.refs) / 1000;
    const s = d.settings;
    return (
      (needsFrames(s) ? SPLIT_CLAUDE_USD : 0) +
      (s.dialogue ? (sec * ELEVEN_PRICE.isolatorPerMin) / 60 : 0) +
      (s.music ? (Math.max(sec, VIDEO_SFX.musicMinMs / 1000) * ELEVEN_PRICE.musicPerMin) / 60 : 0) +
      (s.sfx ? ((sec + VIDEO_SFX.eventsTotalSec) * ELEVEN_PRICE.sfxPerMin) / 60 : 0)
    );
  },
  sources: [
    ...elSources([
      { label: "ElevenLabs — Audio isolation (POST /v1/audio-isolation)", url: "https://elevenlabs.io/docs/api-reference/audio-isolation/convert" },
      { label: "ElevenLabs — Voice isolator (accepts video: MP4, MOV…; up to 500MB and 1 hour)", url: "https://elevenlabs.io/docs/capabilities/voice-isolator" },
      { label: "ElevenLabs — Compose music (composition_plan, respect_sections_durations, output_format pcm_*)", url: "https://elevenlabs.io/docs/api-reference/music/compose" },
      { label: "ElevenLabs — Composition plans (chunks of 3–120 s, styles)", url: "https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans" },
      { label: "ElevenLabs — Create sound effect (duration_seconds, loop, output_format pcm_*)", url: "https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert" },
    ]),
    { label: "Claude — Vision (images in a message)", url: "https://platform.claude.com/docs/en/build-with-claude/vision", checked: EL_CHECKED },
    { label: "Claude — Structured outputs (JSON schema)", url: "https://platform.claude.com/docs/en/build-with-claude/structured-outputs", checked: EL_CHECKED },
  ],
  verification: [
    { item: "الحوار", status: "verified", note: `يُرسل الفيديو نفسه إلى POST /v1/audio-isolation (يقبل MP4 وMOV حتى 500MB وساعة)؛ $${ELEVEN_PRICE.isolatorPerMin} للدقيقة. نرفض الفيديو الذي بلا مسار صوت قبل أي خصم.` },
    { item: "صيغة الحوار", status: "unverified", note: "صيغة الناتج غير موثّقة؛ نقرأ الملف كما وصل (MP3 أو WAV أو OGG) ونحفظه بصيغته." },
    { item: "الموسيقى", status: "verified", note: "يشاهد Claude الفيديو ويقسم الموسيقى أقسامًا تتبع مشاهده (3 ثوانٍ على الأقل لكل قسم)؛ تُرسل composition_plan إلى Eleven Music (music_v2_5) مع respect_sections_durations، ويُقص الناتج على طول الفيديو." },
    { item: "بلا غناء", status: "unverified", note: "force_instrumental لا يُستعمل مع الخطة؛ نطلب الآلات فقط بالأنماط (instrumental) ونمنع الغناء بالأنماط السالبة." },
    { item: "المؤثرات", status: "verified", note: `Claude يرى حتى ${VIDEO_SFX.framesMax} لقطة بوقت كل منها ويرجع حتى ${VIDEO_SFX.eventsMax} مؤثرًا بلحظته ومدته وارتفاعه + صوت خلفية؛ يُصنع كل واحد بمدة محددة ويُركّب على طول الفيديو.` },
    { item: "صيغة التركيب", status: "unverified", note: "نطلب pcm_48000 للموسيقى والمؤثرات (الوثيقة تقصر pcm_44100 وحدها على خطة Pro)، وإن رفضها الحساب نكمل بـ pcm_24000. الناتج WAV أحادي 48kHz." },
  ],
  notes: [],
};

function total(lines: { label: string; centi: number }[], usd: number | null): PriceResult {
  const centi = lines.reduce((s, l) => s + l.centi, 0);
  return { ok: true, coins: coinsOf(centi), lines, usdCeiling: usd };
}


// ───────── «صوت الجواد»: the site's own voice engine (open models, Arabic, free voiceprints) ─────────

export const JAWAD_VOICE_ID = "jawad-voice";
/** The person's own recording only (no ready voices): a voice of their library (v:), or a recording made just now for
 * this one reading and never kept as a voice (u:, one of their uploads, cleaned by «Claude Code» first). */
export const JAWAD_VOICE = /^[vu]:[0-9a-f-]{36}$/;
export const JAWAD_CLONE_KEY = "voice:clone";
/** VoiceStudio on our own server: about $0.02 per 1,000 characters (an L4 at ~$1/h, an estimate); the voiceprint costs its transcription. */
export const JAWAD_VOICE_PRICE = { perKChars: 0.02, cloneUsd: 0.02 };
const jvMode: ModeDef = { id: "text_to_speech", label: "نص إلى كلام", refStyle: "none", refs: {}, promptRequired: true };
const jawadVoice: GeneratorDef = {
  id: JAWAD_VOICE_ID,
  name: "صوت الجواد",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "jawad", label: "محرك الجواد (VoiceStudio)" },
  model: { id: "voicestudio", family: "VoiceStudio", version: "2026" },
  api: { name: "VOICESTUDIO_URL (VoiceStudio on our own server) · OpenAI-compatible API", endpoint: "POST VOICESTUDIO_URL/v1/audio/speech · POST VOICESTUDIO_URL/profiles", tracking: "async", progress: "none", cancel: "none" },
  modes: [jvMode],
  options: [
    { key: "voice", label: "الصوت", kind: "choice", ltr: true, default: "", values: [], accepts: JAWAD_VOICE, picker: "voice" },
    { key: "speed", label: "السرعة", kind: "choice", default: "1", values: [{ value: "0.85", label: "أبطأ" }, { value: "1", label: "عادية" }, { value: "1.15", label: "أسرع" }] },
  ],
  files: {},
  prompt: { label: "النص المنطوق", placeholder: "اكتب الكلام كما سيُنطق، بالعربي (مشكّل أو بلا تشكيل)…", max: 4000, arabic: true },
  priceKeys: [
    { key: "chars:1k", label: "كل ١٠٠٠ حرف", defaultCenti: centiFor(JAWAD_VOICE_PRICE.perKChars), basis: `تقدير تشغيل VoiceStudio على خادمنا: نحو $${JAWAD_VOICE_PRICE.perKChars} لكل ١٠٠٠ حرف (كرت L4 بنحو دولار للساعة)` },
    { key: JAWAD_CLONE_KEY, label: "بصمة صوت من تسجيل (للمرة)", defaultCenti: centiFor(JAWAD_VOICE_PRICE.cloneUsd), basis: "لا نسخ عند مزوّد: التسجيل يُحفظ في مكتبتك ويُكتب ما قيل فيه مرة واحدة (كلفة الكتابة فقط)" },
  ],
  modeFor: () => jvMode,
  rules(d) {
    const notes = ["محرك الموقع نفسه: صوتك من تسجيل ١٠ ثوانٍ فأكثر، بلا حد لعدد الأصوات وبلا رسوم نسخ."];
    if (!d.settings.voice) notes.unshift("خذ بصمة صوتك أولًا (🎙️ بصمة صوتك) ثم اختره هنا؛ هذا المحرك يتكلم بأصوات مكتبتك فقط.");
    return { options: opt(jawadVoice.options), issues: [], notes };
  },
  price(d, _mode, table) {
    const per = table["chars:1k"];
    if (per == null) return { ok: false, reason: "سعر الكلام لم يُحدد بعد." };
    const k = Math.max(1, Math.ceil(d.prompt.length / 1000));
    return total([{ label: `${k} × ١٠٠٠ حرف`, centi: k * per }], jawadVoice.costUsd(d, jvMode));
  },
  costUsd: (d) => (Math.max(1, d.prompt.length) / 1000) * JAWAD_VOICE_PRICE.perKChars,
  sources: [
    { label: "VoiceStudio — open-source local-first voice studio (cloning, design, dubbing; OpenAI-compatible /v1/audio/speech)", url: "https://github.com/debpalash/VoiceStudio", checked: "2026-10-19" },
  ],
  verification: [
    { item: "VoiceStudio", status: "unverified", note: "يعمل عندما يُضبط VOICESTUDIO_URL (خادم VoiceStudio) وVOICESTUDIO_KEY، واختياريًا VOICESTUDIO_ENGINE؛ لم يُجرَّب صوته الخليجي بعد." },
    { item: "السعر", status: "unverified", note: `تقدير: $${JAWAD_VOICE_PRICE.perKChars} لكل ١٠٠٠ حرف بسعر ساعة الخادم.` },
  ],
  notes: ["يجب إخبار المستمع أن الصوت مولّد بالذكاء الاصطناعي.", "لا تُؤخذ بصمة صوت شخص إلا بإذنه."],
};

// ───────────── «أدوات الصورة»: امسح بالفرشاة · وسّع الصورة · ارفع الدقة (fal.ai) ─────────────
// Edits of ONE picture (a result of «أعمالي» or an upload) through the same job, price, refund and «أعمالي» as any
// generation. They are opened from «🖼️ أدوات الصورة» (a picture's card in «أعمالي», or a picture loaded in the studio),
// never from the generator list. Hidden until the owner turns them on. The costs and their sources are in
// config/jawad/image-tools.ts (each provider's own model page, checked on IMAGE_TOOLS_CHECKED).

const toolSources = (slug: string, price: string) => [
  { label: `fal.ai — ${slug} (schema)`, url: `https://fal.ai/models/${slug}/api`, checked: IMAGE_TOOLS_CHECKED },
  { label: `fal.ai — ${slug} (price: ${price})`, url: `https://fal.ai/models/${slug}`, checked: IMAGE_TOOLS_CHECKED },
];
const TOOL_IMAGE_FILE = { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB, minSide: 64, maxSide: 8192 };
const TRANSLATE_KEY = "translate";
const translateLine = { key: TRANSLATE_KEY, label: "كتابة الوصف بالإنجليزية (Claude Haiku)", defaultCenti: centiFor(IMAGE_TOOL_USD.translate), basis: `سقف Claude Haiku 5.5: ٢٠٠٠ توكن دخل × $0.10/مليون + ١٠٠٠ توكن خرج × $0.50/مليون = $${IMAGE_TOOL_USD.translate}` };
/** The picture being edited: the first picture of the request. */
const pictureOf = (d: { refs: RefMeta[] }) => d.refs.find((r) => r.kind === "image");
/** The translation's price line, when the description is not plain English. */
const translated = (d: { prompt: string }, table: Record<string, number | null>, lines: { label: string; centi: number }[]): string | null => {
  if (!needsEnglish(d.prompt)) return null;
  const t = table[TRANSLATE_KEY];
  if (t == null) return "سعر كتابة الوصف بالإنجليزية غير محدد بعد.";
  lines.push({ label: "الوصف بالإنجليزية", centi: t });
  return null;
};

/** Price key of «✨ تحديد ذكي» (SAM 3 on the picture, and Claude Haiku naming what to select in English). */
export const SMART_SELECT_KEY = "select";
export const INPAINT_ACTIONS = ["remove", "replace"] as const;
const inpaintMode: ModeDef = {
  id: "image_inpaint",
  label: "عدّل جزء من الصورة",
  refStyle: "references",
  refs: { image: { min: 2, max: 2 } },
  promptRequired: false,
  prompt: { label: "بدّله بـ…", placeholder: "مثال: كوب قهوة أبيض · سماء وقت الغروب · شجرة نخل" },
};
const imageInpaint: GeneratorDef = {
  id: IMG_INPAINT_ID,
  name: "امسح بالفرشاة · عدّل هالجزء",
  output: "image",
  defaultSection: "images",
  provider: { id: "fal", label: "fal.ai (إزالة الأشياء · FLUX.1 Fill [pro])" },
  model: { id: IMAGE_TOOL_MODELS.erase, family: "Object Removal · FLUX.1 Fill [pro]", version: "fal" },
  api: { name: "fal.ai queue", endpoint: `POST ${IMAGE_TOOL_MODELS.erase} · POST ${IMAGE_TOOL_MODELS.fill}`, tracking: "sync", progress: "none", cancel: "none" },
  modes: [inpaintMode],
  options: [
    {
      key: "action", label: "وش تبي بالجزء المحدد؟", kind: "choice", default: "remove",
      values: [
        { value: "remove", label: "امسحه", hint: "يختفي ويتعبّى مكانه طبيعي" },
        { value: "replace", label: "بدّله بـ…", hint: "يتبدّل باللي تكتبه" },
      ],
    },
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "بدّله بـ…", placeholder: "مثال: كوب قهوة أبيض", max: 1000, arabic: true },
  priceKeys: [
    { key: "erase", label: "امسحه (للصورة)", defaultCenti: centiFor(IMAGE_TOOL_USD.erase), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.erase} بأعلى جودة (best_quality): $${IMAGE_TOOL_USD.erase} للصورة` },
    { key: "fill:mp", label: "بدّله (كل ميجابكسل)", defaultCenti: centiFor(IMAGE_TOOL_USD.fillPerMp), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.fill}: $${IMAGE_TOOL_USD.fillPerMp} لكل ميجابكسل (يُقرّب للأعلى)؛ نرسل الصورة حتى ٤ ميجابكسل` },
    translateLine,
    { key: SMART_SELECT_KEY, label: "✨ تحديد ذكي (للمرة)", defaultCenti: centiFor(IMAGE_TOOL_USD.sam + IMAGE_TOOL_USD.translate), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.sam}: $${IMAGE_TOOL_USD.sam} للطلب + سقف Claude Haiku لكتابة الشيء بالإنجليزية` },
  ],
  modeFor: () => inpaintMode,
  rules(d) {
    const issues: Issue[] = [];
    const pics = d.refs.filter((r) => r.kind === "image");
    if (pics.length >= 2) {
      const why = maskProblem(pics[0], pics[1]);
      if (why) issues.push({ field: "refs", message: why });
    }
    if (d.settings.action === "replace" && !d.prompt.trim()) issues.push({ field: "prompt", message: "اكتب وش تبي يصير مكان الجزء المحدد." });
    return {
      options: opt(imageInpaint.options),
      issues,
      notes: [
        "لوّن بالفرشاة على الجزء اللي تبي تغيّره، أو «✨ تحديد ذكي» واكتب اسمه.",
        "«امسحه»: يختفي ويتعبّى مكانه كأنه ما كان. «بدّله بـ…»: يُرسم مكانه اللي تكتبه.",
        "ما يتغيّر شي برا المنطقة اللي حددتها.",
      ],
    };
  },
  price(d, _mode, table) {
    const pic = pictureOf(d);
    if (!pic?.width || !pic.height) return { ok: false, reason: "أضف الصورة أولًا." };
    const lines: { label: string; centi: number }[] = [];
    if (d.settings.action === "replace") {
      const per = table["fill:mp"];
      if (per == null) return { ok: false, reason: "سعر التبديل غير محدد بعد." };
      const mp = fillMegapixels(pic.width, pic.height);
      lines.push({ label: `بدّله · ${mp} ميجابكسل`, centi: mp * per });
      const why = translated(d, table, lines);
      if (why) return { ok: false, reason: why };
    } else {
      const per = table.erase;
      if (per == null) return { ok: false, reason: "سعر المسح غير محدد بعد." };
      lines.push({ label: "امسحه", centi: per });
    }
    return total(lines, imageInpaint.costUsd(d, inpaintMode));
  },
  costUsd(d) {
    const pic = pictureOf(d);
    if (d.settings.action !== "replace") return IMAGE_TOOL_USD.erase;
    if (!pic?.width || !pic.height) return null;
    return fillMegapixels(pic.width, pic.height) * IMAGE_TOOL_USD.fillPerMp + (needsEnglish(d.prompt) ? IMAGE_TOOL_USD.translate : 0);
  },
  sources: [
    ...toolSources(IMAGE_TOOL_MODELS.erase, "$0.024 best quality"),
    ...toolSources(IMAGE_TOOL_MODELS.fill, "$0.05 / megapixel"),
    ...toolSources(IMAGE_TOOL_MODELS.sam, "$0.005 / request"),
  ],
  verification: [
    { item: "المسح", status: "verified", note: "image_url + mask_url (الأبيض = يُمسح) + model (best_quality) + mask_expansion (0–50، الافتراضي 15)." },
    { item: "التبديل", status: "verified", note: "FLUX.1 Fill [pro]: prompt + image_url + mask_url بنفس المقاس؛ $0.05 لكل ميجابكسل يُقرّب للأعلى." },
    { item: "اتجاه الماسك في FLUX Fill", status: "unverified", note: "الصفحة ما تقول صراحةً؛ نرسل الأبيض على الجزء اللي يُعدّل (عُرف FLUX Fill)، ونركّب الناتج داخل التحديد فقط." },
    { item: "خارج التحديد", status: "verified", note: "نركّب الناتج على الأصل داخل التحديد (مع حافة ناعمة)؛ باقي الصورة بكسلاتها الأصلية." },
    { item: "الحجم", status: "verified", note: "نرسل حتى ٤ ميجابكسل ونرجّع الجزء المعدّل على مقاس الأصل." },
  ],
  notes: ["طلب متزامن: يرجع بالصورة ونحفظها في «أعمالي» كنتيجة جديدة؛ الأصل يبقى."],
};

const outpaintMode: ModeDef = {
  id: "image_outpaint",
  label: "وسّع الصورة",
  refStyle: "references",
  refs: { image: { min: 1, max: 1 } },
  promptRequired: false,
  prompt: { label: "وش يضيف في الجوانب؟ (اختياري)", placeholder: "مثال: شارع بالليل وأضواء · بحر وسماء صافية" },
};
const imageOutpaint: GeneratorDef = {
  id: IMG_OUTPAINT_ID,
  name: "وسّع الصورة",
  output: "image",
  defaultSection: "images",
  provider: { id: "fal", label: "fal.ai (Bria Expand)" },
  model: { id: IMAGE_TOOL_MODELS.expand, family: "Bria Expand", version: "fal" },
  api: { name: "fal.ai queue", endpoint: `POST ${IMAGE_TOOL_MODELS.expand}`, tracking: "sync", progress: "none", cancel: "none" },
  modes: [outpaintMode],
  options: [
    { key: "shape", label: "الشكل الجديد", kind: "choice", ltr: false, default: "9:16", values: OUTPAINT_SHAPES.map((s) => ({ value: s, label: OUTPAINT_SHAPE_LABEL[s], hint: OUTPAINT_SHAPE_HINT[s] })) },
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "وش يضيف في الجوانب؟ (اختياري)", placeholder: "مثال: شارع بالليل وأضواء", max: 1000, arabic: true },
  priceKeys: [
    { key: "expand", label: "توسيع صورة", defaultCenti: centiFor(IMAGE_TOOL_USD.expand), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.expand}: $${IMAGE_TOOL_USD.expand} للصورة` },
    translateLine,
  ],
  modeFor: () => outpaintMode,
  rules(d) {
    const pic = pictureOf(d);
    const disabledValues: Record<string, string> = {};
    if (pic?.width && pic.height) for (const s of OUTPAINT_SHAPES) if (!outpaintPlan(pic.width, pic.height, s)) disabledValues[s] = `الصورة أصلًا بشكل ${OUTPAINT_SHAPE_LABEL[s]}؛ اختر شكل ثاني أو «${OUTPAINT_SHAPE_LABEL.all}».`;
    return {
      options: opt(imageOutpaint.options, { shape: { disabledValues } }),
      issues: [],
      notes: ["الصورة تبقى في نصّها كما هي، والباقي يُرسم حولها يكمّلها.", "تقدر تكتب وش تبي يطلع في الجوانب، أو تتركه يكمّل لحاله."],
    };
  },
  price(d, _mode, table) {
    if (!pictureOf(d)?.width) return { ok: false, reason: "أضف الصورة أولًا." };
    const per = table.expand;
    if (per == null) return { ok: false, reason: "سعر التوسيع غير محدد بعد." };
    const lines = [{ label: `وسّع إلى ${OUTPAINT_SHAPE_LABEL[String(d.settings.shape) as OutpaintShape] ?? d.settings.shape}`, centi: per }];
    const why = translated(d, table, lines);
    if (why) return { ok: false, reason: why };
    return total(lines, imageOutpaint.costUsd(d, outpaintMode));
  },
  costUsd: (d) => IMAGE_TOOL_USD.expand + (needsEnglish(d.prompt) ? IMAGE_TOOL_USD.translate : 0),
  sources: toolSources(IMAGE_TOOL_MODELS.expand, "$0.04 / generation"),
  verification: [
    { item: "المدخلات", status: "verified", note: "image_url + canvas_size (أقل من 5000×5000) + original_image_size + original_image_location + prompt (إنجليزي، اختياري) + negative_prompt." },
    { item: "السعر", status: "verified", note: "$0.04 للصورة مهما كان المقاس." },
    { item: "اللغة", status: "verified", note: "الوصف بالإنجليزية فقط؛ الوصف العربي يكتبه Claude Haiku بالإنجليزية أولًا." },
  ],
  notes: ["طلب متزامن: يرجع بالصورة الموسّعة ونحفظها في «أعمالي» كنتيجة جديدة."],
};

const upscaleMode: ModeDef = { id: "image_upscale", label: "ارفع الدقة", refStyle: "references", refs: { image: { min: 1, max: 1 } }, promptRequired: false };
const imageUpscale: GeneratorDef = {
  id: IMG_UPSCALE_ID,
  name: "ارفع دقة الصورة",
  output: "image",
  defaultSection: "images",
  provider: { id: "fal", label: "fal.ai (SeedVR2 · Topaz)" },
  model: { id: IMAGE_TOOL_MODELS.seedvr, family: "SeedVR2 · Topaz Standard V2", version: "fal" },
  api: { name: "fal.ai queue", endpoint: `POST ${IMAGE_TOOL_MODELS.seedvr} · POST ${IMAGE_TOOL_MODELS.topaz}`, tracking: "sync", progress: "none", cancel: "none" },
  modes: [upscaleMode],
  options: [
    { key: "factor", label: "كم ضعف؟", kind: "choice", ltr: true, default: "2", values: [{ value: "2", label: "×2" }, { value: "4", label: "×4" }] },
    {
      key: "engine", label: "المحرك", kind: "choice", default: "seedvr",
      values: [
        { value: "seedvr", label: "اقتصادي", hint: "SeedVR2: حاد وطبيعي، أرخص بكثير" },
        { value: "topaz", label: "Topaz", hint: "أدق في الوجوه والكتابة" },
      ],
    },
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "—", placeholder: "", max: 0, arabic: false },
  priceKeys: [
    { key: "seedvr:mp", label: "اقتصادي · كل ميجابكسل من الناتج", defaultCenti: centiFor(IMAGE_TOOL_USD.seedvrPerMp), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.seedvr}: $${IMAGE_TOOL_USD.seedvrPerMp} لكل ميجابكسل (نحسبه على الناتج، الأكبر)` },
    ...IMAGE_TOOL_USD.topaz.map((t) => ({ key: `topaz:${t.upToMp}`, label: `Topaz · ناتج حتى ${t.upToMp} ميجابكسل`, defaultCenti: centiFor(t.usd), basis: `سعر fal المنشور لـ ${IMAGE_TOOL_MODELS.topaz}: $${t.usd} لصورة ناتجها حتى ${t.upToMp} ميجابكسل` })),
  ],
  modeFor: () => upscaleMode,
  rules(d) {
    const pic = pictureOf(d);
    const engine = (d.settings.engine === "topaz" ? "topaz" : "seedvr") as UpscaleEngine;
    const disabledValues: Record<string, string> = {};
    const issues: Issue[] = [];
    if (pic?.width && pic.height) {
      for (const f of ["2", "4"]) if (upscaleUsd(pic.width, pic.height, Number(f), engine) == null) disabledValues[f] = `الناتج يصير أكبر من ${UPSCALE_MAX_MP} ميجابكسل${f === "4" ? "؛ اختر ×2" : ""}.`;
      if (Object.keys(disabledValues).length === 2) issues.push({ field: "refs", message: "الصورة كبيرة أصلًا؛ ما نقدر نرفع دقتها أكثر." });
    }
    return { options: opt(imageUpscale.options, { factor: { disabledValues } }), issues, notes: ["يكبّر الصورة ×2 أو ×4 ويوضّح تفاصيلها بدون ما يغيّر محتواها.", "«اقتصادي» يكفي أغلب الصور؛ Topaz أدق في الوجوه والكتابة الصغيرة."] };
  },
  price(d, _mode, table) {
    const pic = pictureOf(d);
    if (!pic?.width || !pic.height) return { ok: false, reason: "أضف الصورة أولًا." };
    const factor = Number(d.settings.factor) || 2;
    const mp = upscaledMp(pic.width, pic.height, factor);
    if (mp > UPSCALE_MAX_MP + 1e-9) return { ok: false, reason: `الناتج أكبر من ${UPSCALE_MAX_MP} ميجابكسل.` };
    if (d.settings.engine === "topaz") {
      const tier = topazTier(mp);
      const per = tier ? table[`topaz:${tier.upToMp}`] : null;
      if (!tier || per == null) return { ok: false, reason: "سعر Topaz لهذا المقاس غير محدد بعد." };
      return total([{ label: `Topaz ×${factor} · حتى ${tier.upToMp} ميجابكسل`, centi: per }], imageUpscale.costUsd(d, upscaleMode));
    }
    const per = table["seedvr:mp"];
    if (per == null) return { ok: false, reason: "سعر رفع الدقة غير محدد بعد." };
    const units = Math.max(1, Math.ceil(mp - 1e-9));
    return total([{ label: `×${factor} · ${units} ميجابكسل`, centi: units * per }], imageUpscale.costUsd(d, upscaleMode));
  },
  costUsd(d) {
    const pic = pictureOf(d);
    if (!pic?.width || !pic.height) return null;
    return upscaleUsd(pic.width, pic.height, Number(d.settings.factor) || 2, d.settings.engine === "topaz" ? "topaz" : "seedvr");
  },
  sources: [...toolSources(IMAGE_TOOL_MODELS.seedvr, "$0.001 / megapixel"), ...toolSources(IMAGE_TOOL_MODELS.topaz, "$0.08 ≤24MP · $0.16 ≤48MP · $0.32 ≤96MP")],
  verification: [
    { item: "SeedVR2", status: "verified", note: "image_url + upscale_mode (factor) + upscale_factor + output_format (png)؛ $0.001 لكل ميجابكسل." },
    { item: "ميجابكسل SeedVR2", status: "unverified", note: "الصفحة ما تقول هل السعر على المدخل أو الناتج؛ نحسبه على الناتج (الأكبر) كسقف." },
    { item: "Topaz", status: "verified", note: "model «Standard V2» + upscale_factor + output_format (png)؛ $0.08 حتى 24 ميجابكسل، $0.16 حتى 48، $0.32 حتى 96." },
    { item: "الحد", status: "unverified", note: `لا يذكر المزوّدان حدًا أعلى للمقاس؛ نوقف عند ${UPSCALE_MAX_MP} ميجابكسل للناتج.` },
  ],
  notes: ["طلب متزامن: يرجع بالصورة المكبّرة ونحفظها في «أعمالي» كنتيجة جديدة."],
};

// ───────────── Nano Banana 3 · its tools: upscale · layers · SVG · cutouts · depth maps · picture from a video ─────────────
// One generator each (the same job, price, hold/refund and «أعمالي» as any generation); the request each sends is built in
// src/lib/jawad/server/nano-banana-3.ts. Every price is the token bill of config/jawad/nano-banana-3.ts: a picture at the
// tier asked, plus the stated allowances (reasoning, an SVG's code, a video read as input).

type Nb3Draft = Parameters<GeneratorDef["price"]>[0];
type Nb3Part = { key: string; label: string; n: number };
type Nb3ExtraKey = "ref" | "think" | "svg" | "videoin";

const NB3_EXTRA_KEYS: Record<Nb3ExtraKey, { label: string; usd: number; basis: string }> = {
  ref: { label: "كل صورة أو مرجع داخل", usd: NB3_REF_USD, basis: "دخل fal $1.764 للمليون توكن؛ بدل ١٢٠٠ توكن للصورة الداخلة (بدل لا رقم منشور)" },
  think: { label: "التفكير العميق (thinking = high)", usd: NB3_THINKING_ALLOWANCE_USD, basis: "خرج النص والتفكير $8.823 للمليون توكن؛ بدل ٢٥٠٠ توكن (بدل لا رقم منشور)" },
  svg: { label: "كود ملف SVG", usd: NB3_SVG_CODE_USD, basis: "خرج النص $8.823 للمليون توكن؛ بدل ٢٠٬٠٠٠ توكن لملف SVG بطبقات ونص حي (بدل لا رقم منشور)" },
  videoin: { label: "قراءة الفيديو", usd: NB3_VIDEO_IN_USD, basis: "دخل fal $1.764 للمليون توكن؛ بدل ١٨٬٠٠٠ توكن لفيديو حتى ١٥ ميجابايت (بدل لا رقم منشور)" },
};

const nb3Tier = (d: Nb3Draft, fallback: string) => (NB3_TIERS as readonly string[]).includes(String(d.settings.resolution)) ? String(d.settings.resolution) : fallback;
const nb3Images = (d: Nb3Draft) => d.refs.filter((r) => r.kind === "image").length;

function nb3Tool(spec: {
  id: string;
  name: string;
  model: string;
  family: string;
  mode: ModeDef;
  options: GeneratorDef["options"];
  files: GeneratorDef["files"];
  prompt: GeneratorDef["prompt"];
  extraText?: GeneratorDef["extraText"];
  tiers: readonly string[];
  extras: Nb3ExtraKey[];
  /** what the request is made of, or why it cannot be priced yet */
  parts: (d: Nb3Draft) => Nb3Part[] | string;
  usd: (d: Nb3Draft) => number;
  check?: (d: Nb3Draft) => Issue[];
  notes: string[];
  verification: GeneratorDef["verification"];
}): GeneratorDef {
  const def: GeneratorDef = {
    id: spec.id,
    name: spec.name,
    output: "image",
    defaultSection: "images",
    provider: { id: "fal", label: "Google (fal.ai)" },
    model: { id: spec.model, family: spec.family, version: "fal" },
    api: { name: "fal.ai queue", endpoint: `POST ${spec.model}`, tracking: "sync", progress: "none", cancel: "none" },
    modes: [spec.mode],
    options: spec.options,
    files: spec.files,
    prompt: spec.prompt,
    ...(spec.extraText ? { extraText: spec.extraText } : {}),
    priceKeys: [
      ...spec.tiers.map((t) => ({ key: `pic:${t}`, label: `صورة ناتجة · ${t}`, defaultCenti: centiFor(nb3PictureUsd(t)), basis: `خرج الصورة $35.294 للمليون توكن (${t}) + بدل نص $${NB3_TEXT_ALLOWANCE_USD}` })),
      ...spec.extras.map((k) => ({ key: k, label: NB3_EXTRA_KEYS[k].label, defaultCenti: centiFor(NB3_EXTRA_KEYS[k].usd), basis: NB3_EXTRA_KEYS[k].basis })),
    ],
    modeFor: () => spec.mode,
    rules: (d) => ({ options: opt(def.options), issues: spec.check?.(d) ?? [], notes: spec.notes }),
    price(d, _mode, table) {
      const parts = spec.parts(d);
      if (typeof parts === "string") return { ok: false, reason: parts };
      const lines: { label: string; centi: number }[] = [];
      for (const p of parts) {
        if (p.n <= 0) continue;
        const per = table[p.key];
        if (per == null) return { ok: false, reason: "سعر هذا الإعداد غير محدد بعد." };
        lines.push({ label: p.label, centi: p.n * per });
      }
      return total(lines, spec.usd(d));
    },
    costUsd: (d) => spec.usd(d),
    sources: nb3Sources(spec.model),
    verification: [{ item: "السعر", status: "verified", note: "fal يحاسب بالتوكن: دخل $1.764 للمليون، خرج الصورة $35.294، خرج النص والتفكير $8.823؛ عدد توكنات الصورة 1K = 1,120 · 2K = 1,680 · 4K = 3,780 · 8K = 11,340." }, ...spec.verification],
    notes: ["طلب متزامن: يرجع بالنتيجة ونحفظها في «أعمالي» كنتيجة جديدة؛ الأصل يبقى."],
  };
  return def;
}

const nb3Resolution = (values: readonly string[], dflt: string): GeneratorDef["options"][number] => ({ key: "resolution", label: "الدقة", kind: "choice", ltr: true, default: dflt, values: values.map((v) => ({ value: v, label: v })) });
const nb3AspectAuto = (dflt: string): GeneratorDef["options"][number] => ({ key: "aspect", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: dflt, values: ["auto", ...NB3_ASPECTS].map((a) => ({ value: a, label: a === "auto" ? "تلقائي" : a, ...(ASPECT_HINT[a] ? { hint: ASPECT_HINT[a] } : {}) })) });
const NB3_NO_PROMPT = { label: "—", placeholder: "", max: 0, arabic: false };
const nb3ImageOnly = (id: string, label: string, max: number): ModeDef => ({ id, label, refStyle: "references", refs: { image: { min: 1, max } }, promptRequired: false });

// ① ارفع الدقة (upsample): 1–14 pictures, 2K · 4K · 8K, one result per picture in order
const nb3UpscaleMode = nb3ImageOnly("nb3_upscale", "كبّر الصور", NB3_UPSCALE_MAX_IMAGES);
const nb3Upscale = nb3Tool({
  id: NB3_UPSCALE_ID,
  name: "كبّر الصور · Nano Banana 3",
  model: NB3_MODELS.upsample,
  family: "Nano Banana 3 Upsample",
  mode: nb3UpscaleMode,
  options: [nb3Resolution(["2K", "4K", "8K"], "2K")],
  files: { image: TOOL_IMAGE_FILE },
  prompt: NB3_NO_PROMPT,
  tiers: ["2K", "4K", "8K"],
  extras: ["ref"],
  parts: (d) => {
    const n = nb3Images(d);
    if (!n) return "أضف الصور أولًا.";
    const t = nb3Tier(d, "2K");
    return [{ key: `pic:${t}`, label: `${n} × صورة مكبّرة ${t}`, n }, { key: "ref", label: `${n} × صورة داخلة`, n }];
  },
  usd: (d) => nb3ToolUsd(NB3_UPSCALE_ID, d.settings, { images: nb3Images(d) || 1 }),
  check: (d) => (d.settings.resolution === "8K" && d.refs.some((r) => r.kind === "image" && r.width && r.height && r.width * r.height < 3_000_000) ? [{ field: "refs", message: "8K يحتاج صورة بدقة 2K على الأقل (حوالي ٤ ميجابكسل)؛ اختر 2K أو 4K للصور الصغيرة." }] : []),
  notes: ["يكبّر الصورة ويوضّح تفاصيلها وملمسها مع الحفاظ على تكوينها ونسبتها.", "تقدر ترفع حتى ١٤ صورة بطلب واحد، وتطلع النتائج بنفس ترتيبها.", "8K ملفه ضخم؛ 4K يكفي أغلب الاستخدام."],
  verification: [
    { item: "المدخلات", status: "verified", note: "image_urls (١–١٤) + resolution (2K · 4K · 8K) + output_format (png)؛ ناتج واحد لكل صورة بالترتيب." },
    { item: "حد 8K", status: "verified", note: "8K يتطلب صورة مدخلة بمستوى 2K على الأقل." },
    { item: "عتبة «2K»", status: "unverified", note: "fal لا ينشر عدد البكسلات للمستوى؛ نحذّر تحت ٣ ميجابكسل (مساحة 2K ≈ ٤ ميجابكسل)." },
    nb3AllowanceNote,
  ],
});

// ② افصل الطبقات (layer-decomposition): 3–6 aligned PNG layers, the clean background first
const nb3LayersMode: ModeDef = { ...nb3ImageOnly("nb3_layers", "افصل الطبقات", 1), prompt: { label: "تعليمات إضافية (اختياري)", placeholder: "مثال: لا تدخل النصوص في طبقات العناصر" } };
const nb3Layers = nb3Tool({
  id: NB3_LAYERS_ID,
  name: "افصل الصورة طبقات · Nano Banana 3",
  model: NB3_MODELS.layers,
  family: "Nano Banana 3 Layer Decomposition",
  mode: nb3LayersMode,
  options: [
    { key: "layers", label: "عدد الطبقات", kind: "int", min: NB3_LAYER_MIN, max: NB3_LAYER_MAX, default: 4, unit: "طبقات" },
    nb3Resolution(NB3_TIERS, "2K"),
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "تعليمات إضافية (اختياري)", placeholder: "مثال: لا تدخل النصوص في طبقات العناصر", max: 1000, arabic: true },
  extraText: { key: "instructions", label: "أوصاف الطبقات (اختياري، كل سطر طبقة)", placeholder: "السطر الأول: الخلفية فقط\nالثاني: الشخص\nالثالث: النص\n(من ٣ إلى ٦ أسطر)", max: 600 },
  tiers: NB3_TIERS,
  extras: ["ref", "think"],
  parts: (d) => {
    if (!nb3Images(d)) return "أضف الصورة أولًا.";
    const t = nb3Tier(d, "2K");
    const n = layerCount(d.settings, d.instructions);
    return [{ key: `pic:${t}`, label: `${n} × طبقة ${t}`, n }, { key: "ref", label: "الصورة الداخلة", n: 1 }, { key: "think", label: "التفكير العميق", n: 1 }];
  },
  usd: (d) => nb3ToolUsd(NB3_LAYERS_ID, d.settings, { instructions: d.instructions }),
  check: (d) => {
    const lines = (d.instructions ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
    return lines.length && (lines.length < NB3_LAYER_MIN || lines.length > NB3_LAYER_MAX) ? [{ field: "instructions", message: `أوصاف الطبقات من ${NB3_LAYER_MIN} إلى ${NB3_LAYER_MAX} أسطر (السطر الأول الخلفية)؛ أو اتركها فاضية واختر العدد.` }] : [];
  },
  notes: ["يفصل الصورة لطبقات PNG شفافة بنفس المقاس: الخلفية نظيفة في الطبقة الأولى ثم كل عنصر بطبقته.", "تقدر تكتب وصف كل طبقة بالترتيب (السطر الأول الخلفية)، أو تحدد العدد وتتركه يقرر.", "الطبقات صور وليست متجهات؛ راجع ترتيبها قبل التركيب، وخلفية الطبقة الأولى قد تختلف عن الأصل."],
  verification: [
    { item: "المدخلات", status: "verified", note: "image_url + num_layers (٣–٦، الافتراضي ٤) أو layers (أوصاف مرتبة ٣–٦ تتجاوز العدد) + prompt + resolution (الافتراضي 2K) + thinking_level (الافتراضي high)." },
    { item: "المخرجات", status: "verified", note: "layers: صور PNG بمقاس الصورة كاملًا بترتيب z (الفهرس ٠ = الخلفية المرمّمة، والباقي RGBA شفاف)." },
    { item: "سعر الطبقات", status: "unverified", note: "fal لا يوضح هل تُحسب كل طبقة صورة خرج مستقلة؛ نحسب كل طبقة بسعر صورة بالمستوى المختار + بدل تفكير عميق (سقف)." },
  ],
});

// ③ SVG بطبقات (svg-layering): an editable SVG with live text, plus a flat PNG preview
const nb3SvgMode: ModeDef = { id: "nb3_svg", label: "صمّم SVG بطبقات", refStyle: "references", refs: { image: { min: 0, max: NB3_SVG_MAX_REFS } }, promptRequired: true };
const nb3Svg = nb3Tool({
  id: NB3_SVG_ID,
  name: "تصميم SVG بطبقات · Nano Banana 3",
  model: NB3_MODELS.svg,
  family: "Nano Banana 3 SVG Layering",
  mode: nb3SvgMode,
  options: [nb3AspectAuto("1:1"), nb3Resolution(NB3_TIERS, "1K")],
  files: { image: IMAGE_FILE },
  prompt: { label: "وصف التصميم", placeholder: "مثال: بوستر لمهرجان جاز بألوان دافئة، والعنوان «ليالي الجاز»…", max: 5000, arabic: true },
  tiers: NB3_TIERS,
  extras: ["svg", "ref"],
  parts: (d) => {
    const t = nb3Tier(d, "1K");
    return [{ key: `pic:${t}`, label: `معاينة PNG ${t}`, n: 1 }, { key: "svg", label: "ملف SVG بطبقاته", n: 1 }, { key: "ref", label: `${nb3Images(d)} × مرجع`, n: nb3Images(d) }];
  },
  usd: (d) => nb3ToolUsd(NB3_SVG_ID, d.settings, { refs: nb3Images(d) }),
  notes: ["يصمّم بوسترًا أو شعارًا أو بانرًا بملف SVG تعدّل كل عنصر فيه والنص يبقى نصًا حيًا تغيّره وتترجمه بدون إعادة توليد.", "يرجع ملف SVG ومعه معاينة PNG مسطحة، ونحفظ الاثنين.", "أضف حتى ١٤ صورة مرجعية لتوجيه الشكل."],
  verification: [
    { item: "المدخلات", status: "verified", note: "prompt + image_urls (حتى ١٤) + aspect_ratio + resolution (الافتراضي 1K) + thinking_level (medium) + system_prompt." },
    { item: "المخرجات", status: "verified", note: "svg: ملف مكتفٍ بنفسه (image/svg+xml)، و preview_image: PNG مسطح." },
    { item: "كود الـSVG", status: "unverified", note: `طول الكود يتغير بالتصميم؛ نضيف بدل ${NB3_SVG_CODE_USD}$ (٢٠٬٠٠٠ توكن نص) سقفًا.` },
  ],
});

// ④ قصّ العناصر (segment): transparent PNG cutouts of what is named
const nb3CutoutMode: ModeDef = { ...nb3ImageOnly("nb3_cutout", "قصّ العناصر", 1), prompt: { label: "وش تقص؟ (اختياري)", placeholder: "كل سطر عنصر: الشخص · الكرسي · الكلب. اتركه فاضي ويقص العنصر الرئيسي." } };
const nb3Cutout = nb3Tool({
  id: NB3_CUTOUT_ID,
  name: "قصّ العناصر بخلفية شفافة · Nano Banana 3",
  model: NB3_MODELS.segment,
  family: "Nano Banana 3 Segment",
  mode: nb3CutoutMode,
  options: [
    { key: "placement", label: "مكان العنصر في الصورة الناتجة", kind: "choice", default: "original", values: [{ value: "original", label: "مكانه الأصلي", hint: "نفس موضعه في الصورة" }, { value: "centered", label: "بالنص", hint: "العنصر في وسط الصورة" }] },
    nb3Resolution(NB3_TIERS, "2K"),
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "وش تقص؟ (اختياري)", placeholder: "كل سطر عنصر: الشخص · الكرسي · الكلب", max: 1000, arabic: true },
  tiers: NB3_TIERS,
  extras: ["ref", "think"],
  parts: (d) => {
    if (!nb3Images(d)) return "أضف الصورة أولًا.";
    const t = nb3Tier(d, "2K");
    const n = Math.max(1, cutoutObjects(d.prompt).length);
    return [{ key: `pic:${t}`, label: `${n} × قصّة ${t}`, n }, { key: "ref", label: "الصورة الداخلة", n: 1 }, { key: "think", label: "التفكير العميق", n: n > 1 ? 1 : 0 }];
  },
  usd: (d) => nb3ToolUsd(NB3_CUTOUT_ID, d.settings, { prompt: d.prompt }),
  notes: ["يقص العناصر اللي تسميها (حتى ١٢) كصور PNG شفافة، واحدة لكل عنصر.", "اتركه فاضي ويقص العنصر الرئيسي في الصورة."],
  verification: [
    { item: "المدخلات", status: "verified", note: "image_url + objects (أسماء العناصر) أو prompt + placement (original · centered) + resolution (الافتراضي 2K) + thinking_level." },
    { item: "المخرجات", status: "verified", note: "images: قصّات PNG شفافة." },
    { item: "الصورة المعلّمة", status: "unverified", note: "نقطة fal تقبل marked_image_url (صورة معلّم عليها)؛ لم نضف رفعها، والتحديد يتم بالأسماء." },
    { item: "عدد القصّات", status: "unverified", note: "نفترض قصّة لكل عنصر مسمّى (وإلا قصّة واحدة) ونحسب كلًا بسعر صورة بالمستوى المختار." },
  ],
});

// ⑤ خرائط العمق والاتجاهات (dense-perception): one map aligned 1:1 with the picture
const nb3DepthMode: ModeDef = { ...nb3ImageOnly("nb3_depth", "خريطة من الصورة", 1), prompt: { label: "العنصر المطلوب (اختياري)", placeholder: "للفصل بالألوان: مثال «السيارات»" } };
const nb3Depth = nb3Tool({
  id: NB3_DEPTH_ID,
  name: "خرائط العمق والاتجاهات · Nano Banana 3",
  model: NB3_MODELS.perception,
  family: "Nano Banana 3 Dense Perception",
  mode: nb3DepthMode,
  options: [
    { key: "task", label: "نوع الخريطة", kind: "choice", default: "metric_depth", values: NB3_DEPTH_TASKS.map((t) => ({ value: t, label: NB3_DEPTH_LABEL[t as Nb3DepthTask] })) },
    nb3Resolution(NB3_TIERS, "2K"),
  ],
  files: { image: TOOL_IMAGE_FILE },
  prompt: { label: "العنصر المطلوب (اختياري)", placeholder: "للفصل بالألوان: مثال «السيارات»", max: 500, arabic: true },
  tiers: NB3_TIERS,
  extras: ["ref", "think"],
  parts: (d) => {
    if (!nb3Images(d)) return "أضف الصورة أولًا.";
    const t = nb3Tier(d, "2K");
    return [{ key: `pic:${t}`, label: `خريطة ${t}`, n: 1 }, { key: "ref", label: "الصورة الداخلة", n: 1 }, { key: "think", label: "التفكير العميق", n: 1 }];
  },
  usd: (d) => nb3ToolUsd(NB3_DEPTH_ID, d.settings),
  notes: ["يطلّع خريطة بنفس مقاس صورتك: عمق، أو اتجاه الأسطح، أو فصل كل عنصر بلون.", "تنفع للمؤثرات والتحرير: ضبابية عمق، إضاءة، فصل عناصر."],
  verification: [
    { item: "المدخلات", status: "verified", note: "image_url + task (metric_depth · surface_normals · instance_segmentation) + target + prompt + resolution (الافتراضي 2K) + thinking_level (high)." },
    { item: "المخرجات", status: "verified", note: "image: خريطة PNG واحدة مطابقة 1:1 للمدخل." },
  ],
});

// ⑥ صورة من فيديو (video-to-image): a picture built from a clip (and pictures), prompt required
const nb3VideoMode: ModeDef = { id: "nb3_video", label: "صورة من فيديو", refStyle: "references", refs: { video: { min: 1, max: 1 }, image: { min: 0, max: NB3_VIDEO_MAX_REFS } }, promptRequired: true };
const nb3Video = nb3Tool({
  id: NB3_VIDEO_ID,
  name: "صورة من فيديو · Nano Banana 3",
  model: NB3_MODELS.video,
  family: "Nano Banana 3 Video to Image",
  mode: nb3VideoMode,
  options: [
    nb3AspectAuto("auto"),
    nb3Resolution(NB3_TIERS, "1K"),
    { key: "count", label: "عدد الصور", kind: "int", min: 1, max: 4, default: 1, unit: "صورة" },
  ],
  files: { video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: NB3_VIDEO_MAX_BYTES, minMs: 500, maxMs: 120_000 }, image: IMAGE_FILE },
  prompt: { label: "وش تبي من الفيديو؟", placeholder: "مثال: ارسم دليل ألوان للمنتج الظاهر في الفيديو، أو لقطة غلاف…", max: 5000, arabic: true },
  tiers: NB3_TIERS,
  extras: ["videoin", "ref"],
  parts: (d) => {
    if (!d.refs.some((r) => r.kind === "video")) return "أضف الفيديو أولًا.";
    const t = nb3Tier(d, "1K");
    const n = Math.max(1, Math.min(4, Math.round(Number(d.settings.count) || 1)));
    return [{ key: `pic:${t}`, label: `${n} × صورة ${t}`, n }, { key: "videoin", label: "قراءة الفيديو", n: 1 }, { key: "ref", label: `${nb3Images(d)} × مرجع`, n: nb3Images(d) }];
  },
  usd: (d) => nb3ToolUsd(NB3_VIDEO_ID, d.settings, { refs: nb3Images(d) }),
  notes: ["يشوف الفيديو (حتى ١٥ ميجابايت) ويسوي لك صورة منه: لقطة غلاف، دليل منتج، رسم مبني على اللي صار فيه.", "تقدر تضيف حتى ١٤ صورة مرجعية تساعده."],
  verification: [
    { item: "المدخلات", status: "verified", note: "prompt + video_url (حتى ١٥ ميجابايت) + image_urls (حتى ١٤) + aspect_ratio + resolution (الافتراضي 1K) + num_images (١–٤) + thinking_level (medium)." },
    { item: "مدة الفيديو", status: "unverified", note: "fal يحدد الحجم (١٥ ميجابايت) لا المدة؛ نقبل حتى دقيقتين." },
    { item: "قراءة الفيديو", status: "unverified", note: `عدد توكنات الفيديو يختلف بطوله؛ نضيف بدل ${NB3_VIDEO_IN_USD}$ (١٨٬٠٠٠ توكن دخل) سقفًا.` },
  ],
});

// ───────────── «أدوات الصوت»: دبلجة · غيّر الصوت · حرّك الشفايف (ElevenLabs · fal.ai) ─────────────
// Generators of the «صوت» kind that work on the person's own file (a video, a recording, or a photo with a sound):
// the same job, price, hold/refund and «أعمالي» as any generation, priced by the file's real length before anything
// runs. Hidden until the owner turns each on. The costs and their sources are in config/jawad/voice-tools.ts.

const VT_VIDEO = (maxMs: number) => ({ mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minMs: VOICE_TOOL_MIN_MS, maxMs });
const VT_AUDIO = (maxMs: number) => ({ mimes: ["audio/mpeg", "audio/wav"], maxBytes: 200 * MB, minMs: VOICE_TOOL_MIN_MS, maxMs });
const vtSources = (extra: { label: string; url: string }[]) => extra.map((x) => ({ ...x, checked: VOICE_TOOLS_CHECKED }));
/** The one file a dub or a voice change works on: the video, else the recording. */
const sourceOf = (refs: RefMeta[]) => refs.find((r) => r.kind === "video") ?? refs.find((r) => r.kind === "audio");
/** Nothing is written for these tools: the box says so instead of asking for a description. */
const NO_TEXT = { label: "ما يحتاج كتابة", placeholder: "هالأداة تشتغل على ملفك وإعداداتك؛ اللي تكتبه هنا ما يُرسل." };
const noTextPrompt = { ...NO_TEXT, max: 2000, arabic: true };
const oneSource = (refs: RefMeta[]): Issue[] =>
  refs.some((r) => r.kind === "video") && refs.some((r) => r.kind === "audio") ? [{ field: "refs", message: "أضف ملف واحد بس: الفيديو أو التسجيل." }] : [];
const consentOption = (label: string) => ({ key: CONSENT_KEY, label, kind: "bool" as const, default: false, hint: "ما نغيّر صوت أو وجه أحد بدون إذنه، ولا أصوات مشاهير." });
const consentIssue = (s: Settings): Issue[] => (s[CONSENT_KEY] === true ? [] : [{ field: CONSENT_KEY, message: CONSENT_MISSING }]);

const dubMode: ModeDef = { id: "dub", label: "دبلجة ملف", refStyle: "references", refs: { video: { min: 0, max: 1 }, audio: { min: 0, max: 1 } }, needsOneOf: ["video", "audio"], promptRequired: false, prompt: NO_TEXT };
const dubbing: GeneratorDef = {
  id: DUB_ID,
  name: "دبلجة",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs Dubbing" },
  model: { id: "dubbing_v1", family: "ElevenLabs Dubbing", version: "v1 (dubbing resource API)" },
  api: { name: "ElevenLabs Dubbing API", endpoint: "POST /v1/dubbing · GET /v1/dubbing/{dubbing_id} · GET /v1/dubbing/{dubbing_id}/audio/{language_code}", tracking: "async", progress: "none", cancel: "none" },
  modes: [dubMode],
  options: [
    { key: "lang", label: "دبلجه إلى", kind: "choice", default: "en", values: DUB_LANGS.map((l) => ({ value: l.code, label: l.label })) },
    { key: "speakers", label: "كم واحد يتكلم؟", kind: "choice", default: "auto", values: DUB_SPEAKERS.map((v) => ({ value: v, label: v === "auto" ? "تلقائي" : v })) },
    { key: "keepBackground", label: "خلّ الموسيقى والمؤثرات", kind: "bool", default: true, hint: "تبقى خلفية المقطع تحت الأصوات الجديدة؛ طفّها للخطب والكلام بدون خلفية." },
  ],
  files: { video: VT_VIDEO(VOICE_TOOL_MAX_MS.dub), audio: VT_AUDIO(VOICE_TOOL_MAX_MS.dub) },
  prompt: noTextPrompt,
  priceKeys: [{ key: "sec", label: "كل ثانية من الملف (للغة وحدة)", defaultCenti: centiFor(VOICE_TOOL_USD.dubPerMin / 60), basis: `سعر ElevenLabs المنشور للدبلجة (Dubbing v1 بدون علامة مائية): $${VOICE_TOOL_USD.dubPerMin} لكل دقيقة من الملف الأصلي` }],
  modeFor: () => dubMode,
  rules(d) {
    return {
      options: opt(dubbing.options),
      issues: oneSource(d.refs),
      notes: [
        "يترجم الكلام للغة اللي تختارها ويقوله بنفس أصوات المتكلمين، ونفس طول المقطع.",
        `فيديو أو تسجيل حتى ${VOICE_TOOL_MAX_MS.dub / 60_000} دقائق. ترجع لك نسخة الفيديو المدبلجة والصوت المدبلج لحاله.`,
        "الشفايف ما تتحرك مع اللغة الجديدة؛ إذا تبيها تتحرك ودّ الفيديو المدبلج لـ«حرّك الشفايف».",
      ],
    };
  },
  price(d, _mode, table) {
    const src = sourceOf(d.refs);
    if (!src?.durationMs) return { ok: false, reason: "أضف الفيديو أو التسجيل أولًا." };
    const per = table.sec;
    if (per == null) return { ok: false, reason: "سعر الدبلجة لم يُحدد بعد." };
    const sec = billedSeconds(src.durationMs);
    return total([{ label: `دبلجة · ${sec} ث`, centi: sec * per }], dubbing.costUsd(d, dubMode));
  },
  costUsd(d) {
    const src = sourceOf(d.refs);
    return src?.durationMs ? (billedSeconds(src.durationMs) * VOICE_TOOL_USD.dubPerMin) / 60 : null;
  },
  sources: vtSources([
    { label: "ElevenLabs — API pricing (Dubbing v1: $0.33/min with watermark, $0.50/min without; v2 $2.20/min)", url: "https://elevenlabs.io/pricing/api" },
    { label: "ElevenLabs — Dub a video or an audio file (POST /v1/dubbing: target_lang, num_speakers 0 = auto, drop_background_audio, watermark)", url: "https://elevenlabs.io/docs/api-reference/dubbing/create" },
    { label: "ElevenLabs — Get dubbing (status, target_languages, error)", url: "https://elevenlabs.io/docs/api-reference/dubbing/get" },
    { label: "ElevenLabs — Get dubbed file (MP3 or MP4)", url: "https://elevenlabs.io/docs/api-reference/dubbing/audio/get" },
    { label: "ElevenLabs — Dubbing (all audio and video types; replace the original's audio track with the dubbed audio)", url: "https://elevenlabs.io/docs/capabilities/dubbing" },
    { label: "ElevenLabs — Create dubbing project (the newer API: dubbing_v2 by default, FLAC output; not used)", url: "https://elevenlabs.io/docs/api-reference/dubbing/create-project" },
  ]),
  verification: [
    { item: "الطلب", status: "verified", note: "POST /v1/dubbing (multipart): file + target_lang (ISO 639-1) + num_speakers (0 = تلقائي) + drop_background_audio + watermark=false؛ يرجع dubbing_id ثم نتابع GET /v1/dubbing/{id} حتى «dubbed»." },
    { item: "الصوت لا الفيديو", status: "verified", note: "نرسل صوت الفيديو فقط (نطلعه على خادمنا بدون إعادة ترميز) ونركّب الصوت المدبلج على الفيديو الأصلي بنفسنا، وهذا اللي تنصح فيه ElevenLabs للإنتاج؛ فما فيه علامة مائية على الفيديو." },
    { item: "النموذج والسعر", status: "unverified", note: `لا تذكر صفحة POST /v1/dubbing رقم النموذج؛ نسعّر بسعر Dubbing v1 بدون علامة ($${VOICE_TOOL_USD.dubPerMin}/دقيقة). الواجهة الأحدث (/v1/dubbing/project) افتراضها v2 بـ $2.20/دقيقة ولا نستخدمها. تأكد من فاتورة أول تجربة.` },
    { item: "التقريب", status: "unverified", note: "الصفحة تقول «لكل دقيقة» ولا تذكر التقريب؛ نحسب بالثانية مقرّبة للأعلى." },
    { item: "صيغة الناتج", status: "verified", note: "GET /v1/dubbing/{id}/audio/{lang} يرجع MP3 للصوت؛ لو رجع MP4 نطلع صوته." },
  ],
  notes: ["الدبلجة تنسخ أصوات المتكلمين: دبلج بس مقاطع تملكها أو عندك إذن أصحابها."],
};

const voiceChangeMode: ModeDef = { id: "voice_change", label: "غيّر صوت ملف", refStyle: "references", refs: { video: { min: 0, max: 1 }, audio: { min: 0, max: 1 } }, needsOneOf: ["video", "audio"], promptRequired: false, prompt: NO_TEXT };
const voiceChanger: GeneratorDef = {
  id: VOICE_CHANGE_ID,
  name: "غيّر الصوت",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "elevenlabs", label: "ElevenLabs Voice Changer" },
  model: { id: VOICE_CHANGE_MODEL, family: "Voice Changer (speech to speech)", version: "sts v2" },
  api: { name: "ElevenLabs Voice Changer API", endpoint: "POST /v1/voice-changer/{voice_id}", tracking: "sync", progress: "none", cancel: "none" },
  modes: [voiceChangeMode],
  options: [
    { key: "voice", label: "الصوت الجديد", kind: "choice", ltr: true, default: ELEVEN_DEFAULT_VOICE, values: [{ value: ELEVEN_DEFAULT_VOICE, label: "George" }], accepts: ELEVEN_VOICE, picker: "voice" },
    { key: "denoise", label: "نظّف الخلفية قبل التحويل", kind: "bool", default: false, hint: "يشيل الضجة والموسيقى من التسجيل الأصلي (أنظف للكلام)." },
    consentOption(CONSENT_VOICE),
  ],
  files: { video: VT_VIDEO(VOICE_TOOL_MAX_MS.voiceChange), audio: VT_AUDIO(VOICE_TOOL_MAX_MS.voiceChange) },
  prompt: noTextPrompt,
  priceKeys: [{ key: "sec", label: "كل ثانية من الملف", defaultCenti: centiFor(VOICE_TOOL_USD.voiceChangePerMin / 60), basis: `سعر ElevenLabs المنشور لمغيّر الصوت: $${VOICE_TOOL_USD.voiceChangePerMin} للدقيقة` }],
  modeFor: () => voiceChangeMode,
  rules(d) {
    return {
      options: opt(voiceChanger.options),
      issues: [...oneSource(d.refs), ...consentIssue(d.settings)],
      notes: [
        "نفس كلامك ونفس طريقة إلقائك، بصوت ثاني: من أصواتك في «مكتبتي» أو أصوات ElevenLabs الجاهزة.",
        `تسجيل أو فيديو حتى ${VOICE_TOOL_MAX_MS.voiceChange / 60_000} دقائق. لو كان فيديو يرجع لك الفيديو بالصوت الجديد والصوت لحاله.`,
      ],
    };
  },
  price(d, _mode, table) {
    const src = sourceOf(d.refs);
    if (!src?.durationMs) return { ok: false, reason: "أضف التسجيل أو الفيديو أولًا." };
    const per = table.sec;
    if (per == null) return { ok: false, reason: "سعر تغيير الصوت لم يُحدد بعد." };
    const sec = billedSeconds(src.durationMs);
    return total([{ label: `غيّر الصوت · ${sec} ث`, centi: sec * per }], voiceChanger.costUsd(d, voiceChangeMode));
  },
  costUsd(d) {
    const src = sourceOf(d.refs);
    return src?.durationMs ? (billedSeconds(src.durationMs) * VOICE_TOOL_USD.voiceChangePerMin) / 60 : null;
  },
  sources: vtSources([
    { label: "ElevenLabs — API pricing (Voice Changer $0.12/min)", url: "https://elevenlabs.io/pricing/api" },
    { label: "ElevenLabs — Voice changer (POST /v1/voice-changer/{voice_id}: audio, model_id, remove_background_noise, output_format)", url: "https://elevenlabs.io/docs/api-reference/speech-to-speech/convert" },
    { label: "ElevenLabs — Voice changer capability (eleven_multilingual_sts_v2, 5-minute segments)", url: "https://elevenlabs.io/docs/overview/capabilities/voice-changer" },
  ]),
  verification: [
    { item: "النموذج", status: "verified", note: "eleven_multilingual_sts_v2 (المنصوح به، متعدد اللغات)؛ أقصى مقطع ٥ دقائق." },
    { item: "الأصوات", status: "verified", note: "أصوات ElevenLabs الجاهزة (ليست أصوات مشاهير) + أصوات الشخص في «مكتبتي»؛ لا نعرض مكتبة الأصوات العامة." },
    { item: "الفيديو", status: "verified", note: "نطلع صوت الفيديو على خادمنا بدون إعادة ترميز ونرسله، ثم نركّب الصوت الجديد (MP3) على نفس الفيديو." },
    { item: "صيغ الدخل", status: "unverified", note: "الصفحة ما تذكر الصيغ المقبولة؛ نرسل MP3 أو WAV أو صوت الفيديو (AAC في M4A)." },
  ],
  notes: ["يجب إخبار المستمع أن الصوت مولّد بالذكاء الاصطناعي.", "لا يُغيَّر صوت شخص إلا بإذنه."],
};

const lipsyncVideoMode: ModeDef = { id: "lipsync_video", label: "فيديو وجه + صوت", refStyle: "references", refs: { video: { min: 1, max: 1 }, audio: { min: 1, max: 1 } }, promptRequired: false, prompt: NO_TEXT };
const lipsyncPhotoMode: ModeDef = { id: "lipsync_photo", label: "صورة + صوت", refStyle: "references", refs: { image: { min: 1, max: 1 }, audio: { min: 1, max: 1 } }, promptRequired: false, prompt: NO_TEXT };
const LS_KEY = { veed: "veed:sec", sync2: "sync2:sec", sync2pro: "sync2pro:sec", kling: "kling:sec", omnihuman: "omnihuman:sec" } as const;
const LS_LABEL = { veed: "اقتصادي", sync2: "احترافي", sync2pro: "الأدق", kling: "اقتصادي", omnihuman: "الأعلى جودة" } as const;
const lipsync: GeneratorDef = {
  id: LIPSYNC_ID,
  name: "حرّك الشفايف",
  output: "audio",
  defaultSection: "audio",
  provider: { id: "fal", label: "fal.ai (VEED Lipsync · Sync Lipsync 2 · Kling AI Avatar · OmniHuman 1.5)" },
  model: { id: LIPSYNC_MODELS.veed, family: "VEED Lipsync · Sync lipsync-2 / 2-pro · Kling AI Avatar v2 · OmniHuman v1.5", version: "fal" },
  api: { name: "fal.ai queue", endpoint: `POST ${LIPSYNC_MODELS.veed} · POST ${LIPSYNC_MODELS.sync2} · POST ${LIPSYNC_MODELS.kling} · POST ${LIPSYNC_MODELS.omnihuman}`, tracking: "async", progress: "none", cancel: "none" },
  modes: [lipsyncVideoMode, lipsyncPhotoMode],
  options: [
    {
      key: "engine", label: "الجودة", kind: "choice", default: "veed",
      values: [
        { value: "veed", label: LS_LABEL.veed, hint: "VEED: سريع وأرخص بكثير" },
        { value: "sync2", label: LS_LABEL.sync2, hint: "Sync lipsync-2: أدق في الأسنان والملامح" },
        { value: "sync2pro", label: LS_LABEL.sync2pro, hint: "Sync lipsync-2-pro: للقطات القريبة" },
      ],
    },
    {
      key: "photoEngine", label: "الجودة", kind: "choice", default: "kling",
      values: [
        { value: "kling", label: LS_LABEL.kling, hint: "Kling AI Avatar" },
        { value: "omnihuman", label: LS_LABEL.omnihuman, hint: "OmniHuman 1.5: حركة رأس وجسم أطبع" },
      ],
    },
    consentOption(CONSENT_FACE),
  ],
  files: {
    video: { mimes: ["video/mp4", "video/quicktime"], maxBytes: 200 * MB, minMs: VOICE_TOOL_MIN_MS, maxMs: VOICE_TOOL_MAX_MS.lipsync, minSide: 128 },
    audio: { mimes: ["audio/mpeg", "audio/wav"], maxBytes: 50 * MB, minMs: VOICE_TOOL_MIN_MS, maxMs: Math.max(VOICE_TOOL_MAX_MS.lipsync, VOICE_TOOL_MAX_MS.talking) },
    image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 20 * MB, minSide: 256, maxSide: 8192 },
  },
  prompt: noTextPrompt,
  priceKeys: [
    { key: LS_KEY.veed, label: "فيديو · اقتصادي (كل ثانية)", defaultCenti: centiFor(VOICE_TOOL_USD.lipsync.veed), basis: `سعر fal المنشور لـ ${LIPSYNC_MODELS.veed}: $0.40 للدقيقة` },
    { key: LS_KEY.sync2, label: "فيديو · احترافي (كل ثانية)", defaultCenti: centiFor(VOICE_TOOL_USD.lipsync.sync2), basis: `سعر fal المنشور لـ ${LIPSYNC_MODELS.sync2} (lipsync-2): $3 للدقيقة` },
    { key: LS_KEY.sync2pro, label: "فيديو · الأدق (كل ثانية)", defaultCenti: centiFor(VOICE_TOOL_USD.lipsync.sync2pro), basis: "سعر fal المنشور لـ fal-ai/sync-lipsync/v2/pro (lipsync-2-pro): $5 للدقيقة" },
    { key: LS_KEY.kling, label: "صورة · اقتصادي (كل ثانية)", defaultCenti: centiFor(VOICE_TOOL_USD.talking.kling), basis: `سعر fal المنشور لـ ${LIPSYNC_MODELS.kling}: $${VOICE_TOOL_USD.talking.kling} للثانية` },
    { key: LS_KEY.omnihuman, label: "صورة · الأعلى جودة (كل ثانية)", defaultCenti: centiFor(VOICE_TOOL_USD.talking.omnihuman), basis: `سعر fal المنشور لـ ${LIPSYNC_MODELS.omnihuman}: $${VOICE_TOOL_USD.talking.omnihuman} للثانية (720p)` },
  ],
  modeFor: (_style, refs) => (refs.some((r) => r.kind === "image") ? lipsyncPhotoMode : lipsyncVideoMode),
  rules(d, mode) {
    const photo = mode.id === lipsyncPhotoMode.id;
    const issues: Issue[] = consentIssue(d.settings);
    const audio = d.refs.find((r) => r.kind === "audio");
    const limit = photo ? VOICE_TOOL_MAX_MS.talking : VOICE_TOOL_MAX_MS.lipsync;
    if (audio?.durationMs && audio.durationMs > limit) issues.push({ field: "refs", message: `الصوت أطول من ${limit / 1000} ثانية؛ قصّره أو اختر صوت أقصر.` });
    return {
      options: opt(lipsync.options, photo ? { engine: { hidden: true } } : { photoEngine: { hidden: true } }),
      issues,
      notes: photo
        ? ["صورة وجه واضح من الأمام + صوت (من «أعمالي» أو ترفعه) ← فيديو يتكلم فيه الوجه بنفس الصوت، وطوله طول الصوت.", `الصوت حتى ${VOICE_TOOL_MAX_MS.talking / 1000} ثانية.`]
        : ["فيديو فيه وجه واضح + صوت (من «أعمالي» أو ترفعه) ← نفس الفيديو والفم يتحرك مع الصوت الجديد.", `الفيديو والصوت حتى ${VOICE_TOOL_MAX_MS.lipsync / 1000} ثانية؛ السعر على الأطول منهم.`, "تبي صورة بدل الفيديو؟ أضف صورة وصوت ويصير فيديو يتكلم."],
    };
  },
  price(d, mode, table) {
    const photo = mode.id === lipsyncPhotoMode.id;
    const audio = d.refs.find((r) => r.kind === "audio");
    const video = d.refs.find((r) => r.kind === "video");
    if (!audio?.durationMs || (!photo && !video?.durationMs)) return { ok: false, reason: photo ? "أضف الصورة والصوت أولًا." : "أضف الفيديو والصوت أولًا." };
    const engine = photo ? talkingEngine(d.settings.photoEngine) : lipsyncEngine(d.settings.engine);
    const per = table[LS_KEY[engine]];
    if (per == null) return { ok: false, reason: "سعر هذي الجودة لم يُحدد بعد." };
    const sec = lipsyncSeconds({ videoMs: video?.durationMs, audioMs: audio.durationMs, photo });
    return total([{ label: `${photo ? "صورة تتكلم" : "حرّك الشفايف"} · ${LS_LABEL[engine]} · ${sec} ث`, centi: sec * per }], lipsync.costUsd(d, mode));
  },
  costUsd(d, mode) {
    const audio = d.refs.find((r) => r.kind === "audio");
    if (!audio?.durationMs) return null;
    return lipsyncUsd({ videoMs: d.refs.find((r) => r.kind === "video")?.durationMs, audioMs: audio.durationMs, photo: mode.id === lipsyncPhotoMode.id, settings: d.settings });
  },
  sources: vtSources([
    { label: "fal.ai — veed/lipsync (video_url + audio_url; $0.40/min)", url: "https://fal.ai/models/veed/lipsync" },
    { label: "fal.ai — fal-ai/sync-lipsync/v2 (model lipsync-2 | lipsync-2-pro, sync_mode; $3/min)", url: "https://fal.ai/models/fal-ai/sync-lipsync/v2" },
    { label: "fal.ai — fal-ai/sync-lipsync/v2/pro ($5/min)", url: "https://fal.ai/models/fal-ai/sync-lipsync/v2/pro" },
    { label: "fal.ai — fal-ai/kling-video/ai-avatar/v2/standard (image_url + audio_url; $0.0562/s)", url: "https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/standard" },
    { label: "fal.ai — fal-ai/bytedance/omnihuman/v1.5 (image_url + audio_url, 720p up to 60 s; $0.16/s)", url: "https://fal.ai/models/fal-ai/bytedance/omnihuman/v1.5" },
    { label: "fal.ai — fal-ai/latentsync (compared: $0.20 up to 40 s, then $0.005/s)", url: "https://fal.ai/models/fal-ai/latentsync" },
  ]),
  verification: [
    { item: "الفيديو", status: "verified", note: "VEED: video_url + audio_url. Sync: video_url + audio_url + model (lipsync-2 / lipsync-2-pro) + sync_mode (cut_off، وbounce لما الصوت أطول من الفيديو)." },
    { item: "الصورة", status: "verified", note: "Kling AI Avatar v2 Standard: image_url + audio_url (+ prompt). OmniHuman 1.5: image_url + audio_url + resolution 720p (حتى ٦٠ ثانية صوت)." },
    { item: "الثواني المحسوبة", status: "unverified", note: "VEED وSync يسعّرون «لكل دقيقة فيديو» ولا يقولون أي الطولين؛ نحسب على الأطول من الفيديو والصوت كسقف. الصورة: على طول الصوت (OmniHuman يذكره)." },
    { item: "الحدود", status: "unverified", note: `حدود VEED وKling للطول غير منشورة؛ نوقف عند ${VOICE_TOOL_MAX_MS.lipsync / 1000} ثانية.` },
  ],
  notes: ["لا يُحرّك وجه شخص إلا بإذنه، ولا وجوه مشاهير."],
};


// ───────────────────────────── Kuaishou · Kling 4.5 (fal.ai «kling/v4.5-preview», December 2026) ─────────────────────────────
// Checked on 2026-12-20 (see config/jawad/kling45.ts): text, first frame, first and last frame; 3–45 s; 480p draft or 1080p;
// no sound. A 480p draft can be turned into the same shot at 1080p («اعتمد بـ1080p», the second generator, never a studio
// card: the draft's own button starts it). Live for everyone (the owner's order, 20 December 2026).

const k45Sources = (paths: string[]) =>
  paths.flatMap((p) => [
    { label: `fal.ai — ${K45_BASE}/${p} (schema)`, url: `https://fal.ai/models/${K45_BASE}/${p}/api`, checked: K45_CHECKED },
    { label: `fal.ai — ${K45_BASE}/${p} (price)`, url: `https://fal.ai/models/${K45_BASE}/${p}`, checked: K45_CHECKED },
  ]);
const k45Modes: ModeDef[] = [
  { id: "text_to_video", label: "من النص", refStyle: "none", refs: {}, promptRequired: true },
  { id: "first_frame", label: "إطار أول", refStyle: "frames", refs: { image: { min: 1, max: 1 } }, roles: ["first_frame"], promptRequired: false },
  { id: "first_last_frame", label: "إطار أول وأخير", refStyle: "frames", refs: { image: { min: 2, max: 2 } }, roles: ["first_frame", "last_frame"], promptRequired: false },
];
const k45Files: GeneratorDef["files"] = { image: { mimes: ["image/png", "image/jpeg", "image/webp"], maxBytes: 30 * MB, minSide: 300, maxSide: 8192, minAspect: 0.4, maxAspect: 2.5 } };
const k45Verify: GeneratorDef["verification"] = [
  { item: "الدقة والمدة", status: "verified", note: "480p (مسودة) أو 1080p؛ من 3 إلى 45 ثانية؛ بلا صوت." },
  { item: "السعر", status: "verified", note: `480p: $${K45_USD["480p"]} للثانية · 1080p: $${K45_USD["1080p"]} للثانية · اعتماد المسودة بـ1080p: $${K45_USD["1080p"]} للثانية.` },
  { item: "الصوت والمراجع", status: "verified", note: "المخطط ما فيه صوت ولا negative prompt ولا صور مرجعية؛ الصور بس إطار أول وأخير." },
];
const kling45: GeneratorDef = {
  id: K45_ID,
  name: "Kling 4.5",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Kuaishou Kling (fal.ai)" },
  model: { id: `${K45_BASE}/text-to-video`, family: "Kling 4.5", version: "4.5 preview" },
  api: { name: "fal.ai queue", endpoint: `POST ${K45_BASE}/text-to-video · image-to-video`, tracking: "async", progress: "none", cancel: "none" },
  modes: k45Modes,
  options: [
    { key: "ratio", label: "نسبة الأبعاد", kind: "choice", ltr: true, default: "16:9", values: K45_RATIOS.map((r) => ({ value: r, label: r, ...(ASPECT_HINT[r] ? { hint: ASPECT_HINT[r] } : {}) })) },
    {
      key: "resolution",
      label: "الجودة",
      kind: "choice",
      ltr: true,
      default: "480p",
      values: [
        { value: "480p", label: "مسودة 480p", hint: "رخيصة: لو عجبتك تعتمدها بـ1080p بنفس اللقطة" },
        { value: "1080p", label: "1080p", hint: "النهائي مباشرة" },
      ],
    },
    { key: "duration", label: "المدة", kind: "int", min: K45_MIN_S, max: K45_MAX_S, default: 5, unit: "ثانية" },
  ],
  files: k45Files,
  prompt: {
    label: "البرومبت",
    placeholder: "Describe the scene, the motion and the camera… (with frames: @image_1 is the first, @image_2 the last)",
    max: 6000,
    arabic: false,
    arabicNote: "Kling يفهم الإنجليزية أفضل؛ اكتب البرومبت بالإنجليزية.",
  },
  priceKeys: (["480p", "1080p"] as const).map((r) => ({ key: `sec:${r}`, label: `كل ثانية · ${r}`, defaultCenti: centiFor(K45_USD[r]), basis: `سعر fal المنشور: $${K45_USD[r]} للثانية (${r})` })),
  modeFor(_style, refs) {
    if (!refs.length) return k45Modes[0];
    return refs.length >= 2 ? k45Modes[2] : k45Modes[1];
  },
  rules(d, mode) {
    const notes: string[] = [
      "من ٣ إلى ٤٥ ثانية في مرة وحدة، وبدون صوت (ركّب الصوت في المونتاج).",
      `ابدأ بمسودة 480p رخيصة؛ لو عجبتك اضغط «اعتمد بـ1080p» عليها خلال ${K45_DRAFT_DAYS} يوم وتطلع نفس اللقطة بالجودة الكاملة.`,
    ];
    const states: Partial<Record<string, Partial<OptionState>>> = {};
    if (mode.refStyle === "frames") {
      states.ratio = { fixed: { value: "auto", reason: "النسبة تتبع الصورة" } };
      notes.push("الصورة الأولى @image_1 والأخيرة @image_2، والفيديو يتبع شكلها.");
    }
    if (hasArabic(d.prompt)) notes.push(kling45.prompt.arabicNote!);
    return { options: opt(kling45.options, states), issues: [], notes };
  },
  price(d, mode, table) {
    const res = k45Res(d.settings);
    const per = table[`sec:${res}`];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const sec = k45Sec(d.settings);
    return total([{ label: `${sec} ث · ${res === "480p" ? "مسودة 480p" : "1080p"}`, centi: per * sec }], kling45.costUsd(d, mode));
  },
  costUsd: (d) => k45Usd(d.settings),
  refLabel: (_kind, n) => `@image_${n}`,
  sources: k45Sources(["text-to-video", "image-to-video"]),
  verification: [
    { item: "الأوضاع", status: "verified", note: "نص (text-to-video: aspect_ratio) · إطار أول و/أو أخير (image-to-video: start_image_url، end_image_url، الشكل يتبع الصورة)." },
    ...k45Verify,
  ],
  notes: ["مهمة في طابور fal: نتابعها حتى يجهز الفيديو وننسخه إلى تخزيننا. المسودة 480p ترجع draft_id نحفظه للاعتماد."],
};

const k45FinalMode: ModeDef = { id: "draft_final", label: "اعتماد المسودة بـ1080p", refStyle: "none", refs: {}, promptRequired: false };
const kling45Final: GeneratorDef = {
  id: K45_FINAL_ID,
  name: "Kling 4.5 · اعتماد بـ1080p",
  output: "video",
  defaultSection: "video",
  provider: { id: "fal", label: "Kuaishou Kling (fal.ai)" },
  model: { id: `${K45_BASE}/draft-to-video`, family: "Kling 4.5", version: "4.5 draft-to-video" },
  api: { name: "fal.ai queue", endpoint: `POST ${K45_BASE}/draft-to-video`, tracking: "async", progress: "none", cancel: "none" },
  modes: [k45FinalMode],
  options: [{ key: "duration", label: "المدة", kind: "int", min: K45_MIN_S, max: K45_MAX_S, default: 5, unit: "ثانية" }],
  files: {},
  prompt: { label: "ملاحظة", placeholder: "", max: 200, arabic: true },
  priceKeys: [{ key: "sec:1080p", label: "كل ثانية · 1080p", defaultCenti: centiFor(K45_USD["1080p"]), basis: `سعر fal المنشور لـ draft-to-video: $${K45_USD["1080p"]} للثانية` }],
  modeFor: () => k45FinalMode,
  rules() {
    return { options: opt(kling45Final.options, {}), issues: [], notes: ["نفس اللقطة بالضبط بدقة 1080p، بدون برومبت جديد."] };
  },
  price(d, mode, table) {
    const per = table["sec:1080p"];
    if (per == null) return { ok: false, reason: "السعر غير محدد بعد." };
    const sec = k45Sec(d.settings);
    return total([{ label: `${sec} ث · 1080p`, centi: per * sec }], kling45Final.costUsd(d, mode));
  },
  costUsd: (d) => k45FinalUsd(d.settings),
  sources: k45Sources(["draft-to-video"]),
  verification: [{ item: "الاعتماد", status: "verified", note: "draft-to-video: draft_id من نتيجة 480p لنفس الحساب، خلال 14 يوم؛ الناتج 1080p." }, ...k45Verify],
  notes: ["يبدأ من زر «اعتمد بـ1080p» تحت المسودة، مو من بطاقة في الاستوديو؛ المدة والمسودة تنقرا من المسودة نفسها."],
};

export { PV7_ID, MV2_ID, MV2_EDIT_ID };
export { K45_ID, K45_FINAL_ID };
export { NB3_ID, NB3_UPSCALE_ID, NB3_LAYERS_ID, NB3_SVG_ID, NB3_CUTOUT_ID, NB3_DEPTH_ID, NB3_VIDEO_ID };
export const GENERATORS: GeneratorDef[] = [gptImage2, gptImage26, nanoBanana3, nanoBananaPro, nanoBanana2, nanoBanana, flux2Pro, ideogram3, seedreamLite, seedance("2.5"), seedance("2.0"), seedanceRealFace, seedanceFal, kling3, kling4, kling4Edit, kling4Flash, kling4FlashEdit, wan3, pixverseV7, museVideo2, museVideo2Edit, magi25, magi25Edit, kling45, kling45Final, happyWan, happyWanEdit, geminiOmni, geminiOmni12, geminiOmni12Edit, miniTts, elevenV4, jawadVoice, elevenSfx, elevenMusic, smartSplit, imageInpaint, imageOutpaint, imageUpscale, nb3Upscale, nb3Layers, nb3Svg, nb3Cutout, nb3Depth, nb3Video, dubbing, voiceChanger, lipsync];
export const generatorById = (id: string) => GENERATORS.find((g) => g.id === id);

/** The settings a generator starts with. */
export const defaultSettings = (g: GeneratorDef): Settings => Object.fromEntries(g.options.map((o) => [o.key, o.default]));

export type { RefMeta };
