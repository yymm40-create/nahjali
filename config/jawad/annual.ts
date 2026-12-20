// «الخطة السنوية» (the owner, 21 December 2026: «الخطة السنوية ١٢٠٠ سعرها»): paid ONCE for a year. Every month, on the day of
// the purchase, 125 riyals of balance land in the wallet (1500 over the year, for 1200). What is not spent of a month does NOT
// carry over («النقاط اللي ماتنصرف ماتنتقل الشهر اللي بعده»): when the next month lands (and when the year ends) what is left of
// the month before is taken back. The plan's balance is counted as spent FIRST, before the person's own top-ups. It is spent
// anywhere on the site, the robots too, at the site's usual prices. The gift: 3 days of «أنمي سريع» — Kling 4.5 at 480p in
// «ستوديو الأنمي», 130 seconds every 12 hours, free, with no slow lane after it («ان ببلاش لكن في حد»). No refund.
// Pure (the page, the server and tests/jawad/annual.test.ts).

export const ANNUAL = {
  key: "annual",
  path: "/jawad-ai/annual",
  name: "الخطة السنوية",
  /** what is paid once (riyals) */
  priceSar: 1200,
  /** what lands every month (riyals of balance) */
  monthlySar: 125,
  months: 12,
  /** the gift: the hidden pass of «لامحدود» (config/jawad/unlimited.ts) and how long it runs from the payment */
  giftPass: "anime-kling45-480",
  giftHours: 72,
  giftFastSec: 130,
} as const;

/** What the year gives in all (riyals). */
export const ANNUAL_TOTAL_SAR = ANNUAL.monthlySar * ANNUAL.months;
/** How much less than the balance it gives (percent, whole). */
export const ANNUAL_SAVE_PCT = Math.round((1 - ANNUAL.priceSar / ANNUAL_TOTAL_SAR) * 100);

/**
 * The moment month `n` (0-based) of a purchase lands: the same day of the month and the same hour as the payment, `n` months
 * later; a day the month does not have (the 31st) falls on its last day. `n = months` is the end of the year.
 */
export function annualMonthAt(paidAtMs: number, n: number): number {
  const d = new Date(paidAtMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}

/** The months that have landed by `now` (0 … months). */
export function annualMonthsDue(paidAtMs: number, now: number): number {
  let n = 0;
  while (n < ANNUAL.months && annualMonthAt(paidAtMs, n) <= now) n++;
  return n;
}

/**
 * What is left of one month's balance to take back when it ends: the month's balance less what was spent since it landed (the
 * plan's balance is spent first), never below zero and never more than the wallet holds.
 */
export const annualLeftover = (grantedHalalas: number, spentHalalas: number, balanceHalalas: number) =>
  Math.max(0, Math.min(grantedHalalas - Math.max(0, spentHalalas), balanceHalalas));

/** The prices shown before buying: one generation each, at the settings named (the live price table quotes them). */
export const ANNUAL_SAMPLES: { generatorId: string; label: string; settings: Record<string, string | number | boolean> }[] = [
  { generatorId: "openai-gpt-image-2", label: "صورة GPT Image 2 (جودة متوسطة)", settings: { quality: "medium", resolution: "std", count: 1 } },
  { generatorId: "openai-gpt-image-2-6", label: "صورة GPT Image 2.6 (جودة عالية)", settings: { quality: "high", count: 1 } },
  { generatorId: "google-nano-banana-3", label: "صورة Nano Banana 3 (2K)", settings: { resolution: "2K", count: 1 } },
  { generatorId: "kling-4.5", label: "فيديو أنمي Kling 4.5 · ١٠ ثواني 480p", settings: { resolution: "480p", duration: 10, ratio: "9:16" } },
  { generatorId: "wan-3-0", label: "فيديو Wan 3.0 · ١٠ ثواني 480p", settings: { resolution: "480p", duration: 10, ratio: "9:16", audio: true } },
  { generatorId: "happy-wan", label: "فيديو Happy Wan · ١٠ ثواني 720p", settings: { resolution: "720p", duration: 10, ratio: "9:16", audio: true } },
  { generatorId: "byteplus-seedance-2-0", label: "فيديو Seedance 2.0 · ١٠ ثواني 480p", settings: { resolution: "480p", duration: 10, ratio: "9:16", audio: true } },
  { generatorId: "byteplus-seedance-2-5", label: "فيديو Seedance 2.5 · ١٠ ثواني 720p", settings: { resolution: "720p", duration: 10, ratio: "9:16", audio: true } },
];

/** The terms, word for word on the page. */
export const ANNUAL_TERMS = [
  "تدفع مرة وحدة بالسنة، وما فيه تجديد تلقائي.",
  "كل شهر ينزل لك رصيد ١٢٥ بنفس يوم شرائك، ١٢ شهر.",
  "رصيد الشهر للشهر نفسه: اللي ما ينصرف منه ما ينتقل للشهر اللي بعده. ورصيد الخطة ينصرف قبل رصيدك اللي شحنته بنفسك، فشحنك ما يضيع.",
  "تصرف الرصيد على كل شي في الموقع: الصور والفيديو والروبوتات وصانع الأفلام وصانع المحتوى وغيرها، بنفس أسعار الموقع.",
  "الهدية: ٣ أيام أنمي سريع ببلاش في «ستوديو الأنمي» على Kling 4.5 بدقة 480p، ١٣٠ ثانية كل ١٢ ساعة، تبدأ من وقت الشراء. بعد الـ١٣٠ ثانية التوليد بالسعر العادي من رصيدك لين تتجدد. وإخراج 1080p بالسعر العادي.",
  "ما فيه استرداد بعد الدفع.",
];
