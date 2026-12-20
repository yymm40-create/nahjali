// «لامحدود · UNLIMITED» (the owner, 25–26 November 2026; ALWAYS on sale since 14 December 2026): a pass for ONE generator
// (and, for video, ONE quality) for 12 hours, a day, 3 days or a week. Every 12 hours (a «cycle», counted from the payment) the
// pass has a limit — video seconds or pictures, fast first, then slow — and starts again full in the next cycle.
//   • fast: what the cycle's fast balance covers (130 seconds of video, 20 pictures, never more than the cycle's limit) goes at once.
//   • slow: the rest of the cycle's limit goes ONE AFTER ANOTHER, each waiting after the one before (video 10 → 15 → 20 → 25
//     minutes and stays at 25; pictures 3 → 6 → 9 → 12) — never many at once (the film maker sent dozens together before).
//   • over the cycle's limit: paid as usual until the next cycle.
// The owner's prices (14 December 2026): the cost of a person who uses the WHOLE limit every day, less 10% for a day and 12
// hours, less 20% for 3 days and a week (the week's daily limit is smaller) — whoever uses less leaves the margin. No refund.
// Usage is counted from the person's own jobs (src/lib/jawad/server/unlimited.ts); a failed or cancelled job never counts.
import { subPass } from "./subscriptions";
import { REALFACE_ID, REALFACE_OFF } from "./realface";

export const UNLIMITED = {
  path: "/jawad-ai/unlimited",
  /** the first offer's 72 hours on sale (kept for the record: the passes are always on sale now) */
  startsAt: "2026-11-26T12:30:00+03:00",
  hours: 72,
  /** one fast/slow cycle */
  cycleHours: 12,
  /** the longest video a pass makes (longer ones are paid as usual) */
  maxVideoSec: 15,
  fast: { video: 130, image: 20 },
  /** what one 12-hour cycle covers in all (fast + slow), by the pass's length: a week's is smaller */
  limit: { short: { video: 160, image: 30 }, week: { video: 125, image: 23 }, month: { video: 88, image: 16 } },
  /** minutes a slow generation waits after the one before it in the cycle (the last repeats) */
  holdMinutes: { video: [10, 15, 20, 25], image: [3, 6, 9, 12] },
} as const;

export type UnlimitedKind = "video" | "image";
/** 12 hours, a day, 3 days, a week or a month (30 days) */
export type UnlimitedHours = 12 | 24 | 72 | 168 | 720;
export const UNLIMITED_HOURS: readonly UnlimitedHours[] = [12, 24, 72, 168, 720];
export const isUnlimitedHours = (h: unknown): h is UnlimitedHours => UNLIMITED_HOURS.includes(Number(h) as UnlimitedHours);
/** The pass's length in words. */
export const hoursLabel = (h: number) => (h === 12 ? "١٢ ساعة" : h === 24 ? "يوم كامل" : h === 72 ? "٣ أيام" : h === 168 ? "أسبوع" : h === 720 ? "شهر" : `${h} ساعة`);

/**
 * One cycle's limit (seconds of video or pictures) for a pass of this length. `scale` is the pass's longest video over 15
 * seconds (a 30-second pass has twice the limit, and costs twice as much: the same ~10 videos a cycle, the same margin).
 */
export const cycleLimit = (kind: UnlimitedKind, hours: number, scale = 1) => Math.round((hours >= 720 ? UNLIMITED.limit.month : hours >= 168 ? UNLIMITED.limit.week : UNLIMITED.limit.short)[kind] * scale);
/** One cycle's fast balance: the fast balance (scaled the same way), never more than the cycle's limit. */
export const cycleFast = (kind: UnlimitedKind, hours: number, scale = 1) => Math.min(Math.round(UNLIMITED.fast[kind] * scale), cycleLimit(kind, hours, scale));

export interface UnlimitedPass {
  /** stable id, kept with every purchase and job */
  key: string;
  kind: UnlimitedKind;
  generatorId: string;
  name: string;
  /** the quality the pass is for (video), shown on the page */
  quality?: string;
  /** what the settings must be for a job to fall under the pass */
  match: Record<string, readonly string[]>;
  /** price of the 24-hour pass in riyals (the 12-hour one is half, rounded up) */
  price24: number;
  /** price of 3 days and of a week, in riyals (none: not sold for that long) */
  price72?: number;
  price168?: number;
  price720?: number;
  best?: boolean;
  /** one line under the name */
  line: string;
  /** the settings the page uses to quote the usual price of one generation */
  sample: Record<string, string | number | boolean>;
  /** the longest video it covers (seconds; UNLIMITED.maxVideoSec when missing) */
  maxSec?: number;
  /** one generator of a weekly / monthly plan (config/jawad/subscriptions.ts), not a pass of «لامحدود» */
  sub?: boolean;
  /** never sold: only given (the annual plan's gift) */
  hidden?: boolean;
  /** its limits are this many times the 15-second pass's, whatever its longest video (default: longest video / 15) */
  scale?: number;
}

/** The owner's prices (14 December 2026): a day, 3 days, a week (the 12 hours are half the day). Real face is off (no new prices). */
const ALL_PASSES: UnlimitedPass[] = [
  { key: "seedance25-720", kind: "video", generatorId: "byteplus-seedance-2-5", name: "Seedance 2.5", quality: "720p", match: { resolution: ["720p"] }, price24: 249, price72: 669, price168: 1219, price720: 4489, best: true, line: "أقوى مولّد فيديو سينمائي، بصوت متزامن", sample: { resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance25-1080", kind: "video", generatorId: "byteplus-seedance-2-5", name: "Seedance 2.5", quality: "1080p", match: { resolution: ["1080p"] }, price24: 619, price72: 1639, price168: 2989, price720: 11039, line: "أعلى دقة لأقوى مولّد سينمائي، بصوت متزامن", sample: { resolution: "1080p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance25-480", kind: "video", generatorId: "byteplus-seedance-2-5", name: "Seedance 2.5", quality: "480p", match: { resolution: ["480p"] }, price24: 119, price72: 299, price168: 539, price720: 1999, line: "نفس القوة بدقة أخف وسعر أقل", sample: { resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "happywan-1080", kind: "video", generatorId: "happy-wan", name: "Happy Wan", quality: "1080p", match: { resolution: ["1080p"] }, price24: 219, price72: 579, price168: 1049, price720: 3889, line: "Wan 4.0 الجديد بصوت، بدقة 1080p", sample: { resolution: "1080p", duration: 15, ratio: "9:16", audio: true } },
  { key: "happywan-720", kind: "video", generatorId: "happy-wan", name: "Happy Wan", quality: "720p", match: { resolution: ["720p"] }, price24: 109, price72: 289, price168: 529, price720: 1949, line: "Wan 4.0 الجديد بصوت", sample: { resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "happywan-480", kind: "video", generatorId: "happy-wan", name: "Happy Wan", quality: "480p", match: { resolution: ["480p"] }, price24: 59, price72: 149, price168: 269, price720: 979, line: "Wan 4.0 الجديد بسعر خفيف", sample: { resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "pixverse7-480-30", kind: "video", generatorId: "pixverse-v7", name: "PixVerse V7", quality: "480p", match: { resolution: ["480p"] }, maxSec: 30, price24: 79, price72: 219, price168: 379, price720: 1379, line: "فيديو لين ٣٠ ثانية بسعر خفيف، بصوت", sample: { resolution: "480p", duration: 30, ratio: "9:16", audio: true } },
  { key: "pixverse7-480-60", kind: "video", generatorId: "pixverse-v7", name: "PixVerse V7", quality: "480p", match: { resolution: ["480p"] }, maxSec: 60, price24: 159, price72: 439, price168: 759, price720: 2759, line: "دقيقة كاملة بلقطة وحدة بسعر خفيف، بصوت", sample: { resolution: "480p", duration: 60, ratio: "9:16", audio: true } },
  { key: "pixverse7-1080-30", kind: "video", generatorId: "pixverse-v7", name: "PixVerse V7", quality: "1080p", match: { resolution: ["1080p"] }, maxSec: 30, price24: 319, price72: 819, price168: 1499, price720: 5519, line: "فيديو لين ٣٠ ثانية بدقة 1080p، بصوت", sample: { resolution: "1080p", duration: 30, ratio: "9:16", audio: true } },
  { key: "pixverse7-1080-60", kind: "video", generatorId: "pixverse-v7", name: "PixVerse V7", quality: "1080p", match: { resolution: ["1080p"] }, maxSec: 60, price24: 639, price72: 1639, price168: 2999, price720: 11029, line: "دقيقة كاملة بدقة 1080p بلقطة وحدة، بصوت", sample: { resolution: "1080p", duration: 60, ratio: "9:16", audio: true } },
  { key: "realface25-720", kind: "video", generatorId: "seedance-real-face", name: "Seedance وجه واقعي 2.5", quality: "720p", match: { version: ["2.5"], resolution: ["720p"] }, price24: 449, line: "وجهك أنت في الفيديو بشكل واقعي", sample: { version: "2.5", resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "realface25-480", kind: "video", generatorId: "seedance-real-face", name: "Seedance وجه واقعي 2.5", quality: "480p", match: { version: ["2.5"], resolution: ["480p"] }, price24: 199, line: "وجهك أنت في الفيديو بشكل واقعي", sample: { version: "2.5", resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance20-720", kind: "video", generatorId: "byteplus-seedance-2-0", name: "Seedance 2.0", quality: "720p", match: { resolution: ["720p"] }, price24: 169, price72: 439, price168: 799, price720: 2939, line: "حركة قوية وثابتة", sample: { resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance20-480", kind: "video", generatorId: "byteplus-seedance-2-0", name: "Seedance 2.0", quality: "480p", match: { resolution: ["480p"] }, price24: 79, price72: 209, price168: 369, price720: 1369, line: "حركة قوية بسعر خفيف", sample: { resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance20-1080", kind: "video", generatorId: "byteplus-seedance-2-0", name: "Seedance 2.0", quality: "1080p", match: { resolution: ["1080p"] }, price24: 409, price72: 1079, price168: 1969, price720: 7269, line: "حركة قوية بدقة 1080p", sample: { resolution: "1080p", duration: 15, ratio: "9:16", audio: true } },
  { key: "seedance20-4k", kind: "video", generatorId: "byteplus-seedance-2-0", name: "Seedance 2.0", quality: "4K", match: { resolution: ["4k"] }, price24: 839, price72: 2239, price168: 4089, price720: 15089, line: "أعلى دقة ممكنة: 4K", sample: { resolution: "4k", duration: 15, ratio: "9:16", audio: true } },
  { key: "realface20-720", kind: "video", generatorId: "seedance-real-face", name: "Seedance وجه واقعي 2.0", quality: "720p", match: { version: ["2.0"], resolution: ["720p"] }, price24: 329, line: "وجهك في الفيديو على 2.0", sample: { version: "2.0", resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "realface20-480", kind: "video", generatorId: "seedance-real-face", name: "Seedance وجه واقعي 2.0", quality: "480p", match: { version: ["2.0"], resolution: ["480p"] }, price24: 149, line: "وجهك في الفيديو على 2.0", sample: { version: "2.0", resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "wan30-720", kind: "video", generatorId: "wan-3-0", name: "Wan 3.0", quality: "720p", match: { resolution: ["720p"] }, price24: 109, price72: 289, price168: 529, price720: 1949, line: "سريع ورخيص، ممتاز للتجارب", sample: { resolution: "720p", duration: 15, ratio: "9:16", audio: true } },
  { key: "wan30-480", kind: "video", generatorId: "wan-3-0", name: "Wan 3.0", quality: "480p", match: { resolution: ["480p"] }, price24: 59, price72: 149, price168: 269, price720: 979, line: "أرخص فيديو لامحدود", sample: { resolution: "480p", duration: 15, ratio: "9:16", audio: true } },
  { key: "gpt26", kind: "image", generatorId: "openai-gpt-image-2-6", name: "GPT Image 2.6", match: { quality: ["low", "medium", "high"] }, price24: 19, price72: 29, price168: 59, price720: 189, best: true, line: "أذكى مولّد صور، والكتابة العربية فيه مضبوطة", sample: { quality: "high", count: 1 } },
  { key: "gpt2", kind: "image", generatorId: "openai-gpt-image-2", name: "GPT Image 2", match: { quality: ["low", "medium"], resolution: ["std"] }, price24: 19, price72: 29, price168: 59, price720: 189, line: "صور دقيقة وسريعة، بجودة متوسطة", sample: { quality: "medium", resolution: "std", count: 1 } },
  { key: "nano3-2k", kind: "image", generatorId: "google-nano-banana-3", name: "Nano Banana 3", quality: "1K + 2K", match: { resolution: ["1K", "2K"] }, price24: 19, price72: 39, price168: 69, price720: 229, line: "أحدث مولّد صور من Google، بدقة 1K و2K", sample: { resolution: "2K", count: 1 } },
  { key: "nano3-4k", kind: "image", generatorId: "google-nano-banana-3", name: "Nano Banana 3", quality: "4K", match: { resolution: ["4K"] }, price24: 29, price72: 79, price168: 139, price720: 489, line: "نفس المولّد بدقة 4K العالية", sample: { resolution: "4K", count: 1 } },
  { key: "nanopro", kind: "image", generatorId: "google-nano-banana-pro", name: "Nano Banana Pro", match: { resolution: ["1K", "2K"] }, price24: 39, price72: 89, price168: 149, price720: 539, line: "أفضل تعديل للصور وتثبيت الشخصيات (1K و2K)", sample: { resolution: "2K", count: 1 } },
];

/**
 * «أنمي سريع»: the annual plan's gift (config/jawad/annual.ts) — Kling 4.5 at 480p in «ستوديو الأنمي» and wherever Kling 4.5 is
 * made. Never sold; given with no slow lane (130 seconds every 12 hours, then paid as usual).
 */
const ANIME_GIFT_PASS: UnlimitedPass = { key: "anime-kling45-480", kind: "video", generatorId: "kling-4.5", name: "أنمي سريع · Kling 4.5", quality: "480p", match: { resolution: ["480p"] }, price24: 0, hidden: true, scale: 1, line: "هدية الخطة السنوية: أنمي سريع ببلاش", sample: { resolution: "480p", duration: 10, ratio: "9:16" } };

/** The longest video a generator makes (seconds): the options a person can pick above 15, and the price grows with them. */
const LONGER: Record<string, number[]> = { "byteplus-seedance-2-5": [30], "wan-3-0": [30], "happy-wan": [30, 45] };
/** A price rounded up to a number ending in 9. */
const nine = (x: number) => Math.ceil((x + 1) / 10) * 10 - 1;
/** The passes for videos longer than 15 seconds: the same pass with a longer video, a limit and a price in proportion. */
const LONG_PASSES: UnlimitedPass[] = ALL_PASSES.flatMap((p) =>
  (LONGER[p.generatorId] ?? []).map((sec) => {
    const k = sec / UNLIMITED.maxVideoSec;
    return { ...p, key: `${p.key}-${sec}`, maxSec: sec, best: false, price24: nine(p.price24 * k), ...(p.price72 ? { price72: nine(p.price72 * k) } : {}), ...(p.price168 ? { price168: nine(p.price168 * k) } : {}), ...(p.price720 ? { price720: nine(p.price720 * k) } : {}), sample: { ...p.sample, duration: sec }, line: `${p.line} · فيديو لين ${sec} ثانية` };
  }),
);
ALL_PASSES.push(...LONG_PASSES, ANIME_GIFT_PASS);
/** How many times the 15-second pass a pass is (its limits and its price are in proportion). */
export const passScale = (p: UnlimitedPass) => p.scale ?? (p.kind === "video" ? (p.maxSec ?? UNLIMITED.maxVideoSec) / UNLIMITED.maxVideoSec : 1);

/** The passes on sale (none for a generator the owner turned off). */
export const UNLIMITED_PASSES: UnlimitedPass[] = ALL_PASSES.filter((p) => !p.hidden && !(REALFACE_OFF && p.generatorId === REALFACE_ID));
/** Any pass by its key (one already bought stays readable); `forSale` only those still sold. */
export const unlimitedPass = (key: string, forSale = false): UnlimitedPass | null =>
  key.startsWith("sub:") ? (forSale ? null : subPass(key)) : ((forSale ? UNLIMITED_PASSES : ALL_PASSES).find((p) => p.key === key) ?? null);
/** The price of a pass for this long in riyals, or null when it is not sold for that long. */
export const passPrice = (p: UnlimitedPass, hours: number): number | null =>
  hours === 12 ? Math.ceil(p.price24 / 2) : hours === 24 ? p.price24 : hours === 72 ? (p.price72 ?? null) : hours === 168 ? (p.price168 ?? null) : hours === 720 ? (p.price720 ?? null) : null;
/** The lengths this pass is sold for. */
export const passHours = (p: UnlimitedPass): UnlimitedHours[] => UNLIMITED_HOURS.filter((h) => passPrice(p, h) != null);

export const unlimitedStart = () => Date.parse(UNLIMITED.startsAt);
export const unlimitedEnd = () => unlimitedStart() + UNLIMITED.hours * 3600_000;
/** Always on sale since 14 December 2026 (the first offer was 72 hours). */
export function unlimitedPhase(now = Date.now()): "before" | "open" | "over" {
  void now;
  return "open";
}

/** Does a job with these settings fall under this pass? (generator, its quality, and a video no longer than the pass allows) */
export function passCovers(p: UnlimitedPass, generatorId: string, settings: Record<string, unknown>): boolean {
  if (p.generatorId !== generatorId) return false;
  for (const [k, allowed] of Object.entries(p.match)) if (!allowed.includes(String(settings[k] ?? ""))) return false;
  if (p.kind === "video" && Number(settings.duration ?? 0) > (p.maxSec ?? UNLIMITED.maxVideoSec)) return false;
  if (String(settings.format ?? "") === "gif") return false;
  // a plan's pictures are pictures (GPT Image 2.6's SVG drawing is priced on its own)
  if (p.sub && String(settings.format ?? "png") !== "png") return false;
  return true;
}

/** The wait of a slow generation after the one before it: the n-th slow one in its cycle (0-based). */
export const holdFor = (kind: UnlimitedKind, n: number) => {
  const list = UNLIMITED.holdMinutes[kind];
  return list[Math.min(n, list.length - 1)] * 60_000;
};

/** How much of the fast balance one job takes: its seconds (video) or its pictures. */
export const fastUnits = (kind: UnlimitedKind, settings: Record<string, unknown>) =>
  kind === "video" ? Math.max(1, Math.round(Number(settings.duration ?? 5) || 5)) : Math.max(1, Math.round(Number(settings.count ?? 1) || 1));
