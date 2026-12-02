// «الاشتراكات» (the owner, 29 November 2026): weekly and monthly plans of GENERATIONS, not points. Every plan gives a
// daily «fast» share that starts again every day at midnight Riyadh time (what is not used that day does not carry over),
// then — so the person never stops — a free «slow» lane the same size (each generation waits before it is sent, the
// waits of «لامحدود»; a video goes on a cheaper model), and after that the usual price from the wallet. A plan covers its
// generators wherever they are used: the studio, every robot's chat that asks جواد, the film maker, the smart student,
// حيدرة كت…, and the button says «مجاني». Renewed by hand (a reminder two days before the end). Pure (pages and server).

import { typicalReplyUsd, CLAUDE_MODELS, type ClaudeModelKey } from "@config/claude-models";
import type { UnlimitedPass } from "./unlimited";

export const SUBSCRIPTIONS = {
  path: "/jawad-ai/subscriptions",
  /** the day starts at midnight in Riyadh (UTC+3) */
  dayOffsetMs: 3 * 3600_000,
  /** the reminder shows this long before a plan ends */
  remindMs: 48 * 3600_000,
  /** what a plan covers: pictures at medium (or low) quality and standard size; videos at 480p, up to 10 seconds */
  image: { quality: ["low", "medium"], resolution: ["std"] },
  video: { resolution: ["480p"], maxSec: 10 },
  /** the free replies with «الخفيف» after the robots' share is used, each day */
  robotSlowReplies: 100,
} as const;

export type SubPeriod = "week" | "month";
export const PERIOD_DAYS: Record<SubPeriod, number> = { week: 7, month: 30 };
export const PERIOD_LABEL: Record<SubPeriod, string> = { week: "أسبوعي", month: "شهري" };

export const GPT2 = "openai-gpt-image-2";
export const GPT26 = "openai-gpt-image-2-6";
export const WAN = "wan-3-0";
export const S20 = "byteplus-seedance-2-0";
export const S25 = "byteplus-seedance-2-5";

export interface SubPlan {
  key: string;
  name: string;
  group: "images" | "video" | "all" | "robots" | "carousel";
  /** the plan works ONLY in this part of the site (the owner: the carousel plan works only in «صانع المحتوى») */
  only?: "content";
  /** a clear notice shown on the plan's card */
  notice?: string;
  /** shown first and larger in its group */
  basic?: boolean;
  line: string;
  price: Record<SubPeriod, number>;
  /** pictures a day (fast), and as many again slow, on these generators */
  images?: { daily: number; generators: string[] };
  /** seconds of video a day (fast) on `fast`, and as many again slow on `slow` (the cheaper ones) */
  video?: { daily: number; fast: string[]; slow: string[] };
  /** Claude's robots: a day's share of real usage (USD, shown as «about N replies» of `per`), on these minds */
  robots?: { replies: number; per: ClaudeModelKey; models: ClaudeModelKey[] };
}

/** The plan groups in the order the page and the home's offer block show them. */
export const SUB_GROUPS: { key: SubPlan["group"]; title: string; icon: string }[] = [
  { key: "images", title: "صانع الصور", icon: "🖼️" },
  { key: "video", title: "صانع الفيديو", icon: "🎬" },
  { key: "all", title: "الشامل", icon: "✨" },
  { key: "robots", title: "الروبوتات", icon: "🤖" },
  { key: "carousel", title: "باقة الكاروسيل", icon: "🎠" },
];

const IMAGES = [GPT2, GPT26];

/** The owner's plans (29 November 2026). */
export const SUB_PLANS: SubPlan[] = [
  { key: "img", name: "صانع الصور", group: "images", basic: true, line: "١٠ صور GPT Image (2 أو 2.6) يوميًا", price: { week: 19, month: 79 }, images: { daily: 10, generators: IMAGES } },
  { key: "img-pro", name: "صانع الصور برو", group: "images", line: "٣٠ صورة GPT Image (2 أو 2.6) يوميًا", price: { week: 59, month: 229 }, images: { daily: 30, generators: IMAGES } },
  { key: "vid-wan", name: "صانع الفيديو · Wan 3.0", group: "video", line: "٦٠ ثانية فيديو يوميًا (بصوت، الأرخص)", price: { week: 99, month: 389 }, video: { daily: 60, fast: [WAN], slow: [WAN] } },
  { key: "vid-s20", name: "صانع الفيديو · Seedance 2.0", group: "video", basic: true, line: "٦٠ ثانية فيديو يوميًا (حركة قوية وثابتة)", price: { week: 139, month: 549 }, video: { daily: 60, fast: [S20, WAN], slow: [WAN] } },
  { key: "vid-s25", name: "صانع الفيديو · Seedance 2.5", group: "video", line: "٦٠ ثانية فيديو يوميًا (الأقوى، بصوت متزامن)", price: { week: 209, month: 829 }, video: { daily: 60, fast: [S25, S20, WAN], slow: [S20, WAN] } },
  { key: "all", name: "الشامل", group: "all", basic: true, line: "٣٠ صورة + ٦٠ ثانية فيديو على أي فرع يوميًا", price: { week: 245, month: 959 }, images: { daily: 30, generators: IMAGES }, video: { daily: 60, fast: [S25, S20, WAN], slow: [S20, WAN] } },
  { key: "bot-lite", name: "الروبوتات · الرشيق الاقتصادي", group: "robots", basic: true, line: "حوالي ٨ ردود مع «الرشيق» يوميًا (أرخص باقة، للطلاب)", price: { week: 19, month: 55 }, robots: { replies: 8, per: "sonnet", models: ["sonnet"] } },
  { key: "bot-sonnet", name: "الروبوتات · الرشيق", group: "robots", basic: true, line: "حوالي ٢٠ رد مع «الرشيق» يوميًا", price: { week: 39, month: 159 }, robots: { replies: 20, per: "sonnet", models: ["sonnet"] } },
  { key: "bot-opus", name: "الروبوتات · الأصيل", group: "robots", basic: true, line: "حوالي ٢٠ رد مع «الأصيل» يوميًا", price: { week: 79, month: 309 }, robots: { replies: 20, per: "opus", models: ["opus", "sonnet", "fable"] } },
  { key: "bot-pro-sonnet", name: "الروبوتات برو · الرشيق", group: "robots", line: "حوالي ٥٠ رد مع «الرشيق» يوميًا", price: { week: 99, month: 389 }, robots: { replies: 50, per: "sonnet", models: ["sonnet"] } },
  { key: "bot-pro-opus", name: "الروبوتات برو · الأصيل", group: "robots", line: "حوالي ٥٠ رد مع «الأصيل» يوميًا", price: { week: 199, month: 779 }, robots: { replies: 50, per: "opus", models: ["opus", "sonnet", "fable"] } },

  { key: "carousel", name: "باقة الكاروسيل", group: "carousel", basic: true, only: "content", notice: "⚠️ هذي الباقة تشتغل في «صانع المحتوى» بس، وما تغطي أي قسم ثاني.", line: "١٠ صور GPT Image + حوالي ٢٠ رد مع «الرشيق» يوميًا، لكاروسيلاتك في صانع المحتوى", price: { week: 59, month: 219 }, images: { daily: 10, generators: IMAGES }, robots: { replies: 20, per: "sonnet", models: ["sonnet"] } },
];

// ───────── «مب عرض واحد عرضين!!» (the owner, 2 December 2026): 15% off every weekly and monthly plan for 3 days ─────────
// The price is decided HERE, on the server, from the clock: the checkout's amount, the payment's check and every page that shows
// a price ask `subPrice`, so the discount ends by itself and what is charged is always what was shown. `startsAt` is the moment
// the offer went live; change it (and only it) to run the offer again.
export const SUB_OFFER = {
  startsAt: "2026-12-02T10:13:00+03:00",
  hours: 72,
  percent: 15,
  headline: "مب عرض واحد عرضين!!",
  /** the offers page, to put in the ad */
  path: "/jawad-ai/offers",
  /** a payment started inside the offer may still land this long after it ends (card confirmation, 3-D Secure) */
  graceMs: 20 * 60_000,
} as const;

/** The server's clock for pages (a function outside the component, so rendering stays pure). */
export const subNow = () => Date.now();
export const subOfferStart = () => Date.parse(SUB_OFFER.startsAt);
export const subOfferEnd = () => subOfferStart() + SUB_OFFER.hours * 3600_000;
export const subOfferOn = (now = Date.now()) => now >= subOfferStart() && now < subOfferEnd();

/** A plan's price in halalas: `now` is the clock the offer is judged by; `was` is the full price while the offer is on. */
export function subPrice(plan: SubPlan, period: SubPeriod, now = Date.now()): { halalas: number; was: number | null } {
  const full = plan.price[period] * 100;
  return subOfferOn(now) ? { halalas: Math.round((full * (100 - SUB_OFFER.percent)) / 100), was: full } : { halalas: full, was: null };
}
/** Was this offer price (halalas) really the offer's for this plan, and was it paid inside the offer (plus the grace)? */
export const subOfferPaidOk = (plan: SubPlan, period: SubPeriod, amount: number, paidAt: number) =>
  amount === Math.round((plan.price[period] * 100 * (100 - SUB_OFFER.percent)) / 100) && paidAt >= subOfferStart() && paidAt <= subOfferEnd() + SUB_OFFER.graceMs;

export const subPlan = (key: string) => SUB_PLANS.find((p) => p.key === key) ?? null;
export const isSubPeriod = (v: unknown): v is SubPeriod => v === "week" || v === "month";

/** A robots plan's day, in USD of real usage: its replies × one typical reply of the mind it is counted in. */
export const robotDailyUsd = (r: NonNullable<SubPlan["robots"]>) => r.replies * typicalReplyUsd(CLAUDE_MODELS.find((m) => m.key === r.per)!);

/** The Riyadh day a moment falls in (a number that changes at midnight Riyadh time). */
export const subDay = (now = Date.now()) => Math.floor((now + SUBSCRIPTIONS.dayOffsetMs) / 86_400_000);
/** When the next Riyadh day starts. */
export const nextDayAt = (now = Date.now()) => (subDay(now) + 1) * 86_400_000 - SUBSCRIPTIONS.dayOffsetMs;

/** Seconds as the person reads them: up to 100 in seconds, more in minutes (the owner: «امن نعدي ال١٠٠ ثانية … بالدقائق»). */
export const secondsText = (s: number) => (s > 100 ? `${Math.round((s / 60) * 10) / 10} دقيقة` : `${s} ثانية`);

// ───────── the plans as «لامحدود» passes: the studio and every page that knows passes show «مجاني» from them ─────────

/**
 * One generator of one plan as a pass (key `sub:<plan>:<generator>`): the same shape the passes of «لامحدود» have, so
 * every place that already asks «does a pass cover this?» answers for the plans too.
 */
export function subPass(key: string): UnlimitedPass | null {
  const [tag, planKey, generatorId] = key.split(":");
  if (tag !== "sub" || !planKey || !generatorId) return null;
  const p = subPlan(planKey);
  if (!p) return null;
  if (p.images?.generators.includes(generatorId)) {
    return { key, kind: "image", generatorId, name: p.name, match: { quality: [...SUBSCRIPTIONS.image.quality], resolution: [...SUBSCRIPTIONS.image.resolution] }, price24: 0, line: p.line, sample: {}, sub: true };
  }
  if (p.video && (p.video.fast.includes(generatorId) || p.video.slow.includes(generatorId))) {
    return { key, kind: "video", generatorId, name: p.name, quality: "480p", match: { resolution: [...SUBSCRIPTIONS.video.resolution] }, price24: 0, line: p.line, sample: {}, maxSec: SUBSCRIPTIONS.video.maxSec, sub: true };
  }
  return null;
}

/** The generators a plan covers (fast or slow), as pass keys. */
export const subPassKeys = (p: SubPlan) => [...new Set([...(p.images?.generators ?? []), ...(p.video?.fast ?? []), ...(p.video?.slow ?? [])])].map((g) => `sub:${p.key}:${g}`);
