// «سعر الدورة»: whoever has the course open on his account writes, once, the code the owner said in it, and from then on every
// video he makes in «ستوديو الأنمي» costs him the generator's cost + 40٪ instead of the usual price (the owner, 31 December
// 2026: «حط معلومات حق كل مولد مع سعره فالجواد بربح ٤٠٪ لحاضرين الدورة»). Pictures, replies and voices stay as they are.
// • It never goes under the cost, and it never stacks: what is free (the free film, the course's trial, «لامحدود», a plan)
//   stays free, and an account that pays the bare cost already keeps that.
// • What the button says is what is taken: the page sends the price it showed, and nothing above it leaves the wallet.
// Pure: the numbers and the words. The server is src/lib/film/course-price.ts; tests/film/course-price.test.ts tries it all.
// The code itself is NEVER written here or anywhere in the repository (it is public): the owner sets it in /admin.

import { coinStr, courseHalalas, getPricing, type Pricing } from "./coins";
import { videoCostUsd, type VideoModel, type VideoResolution } from "./film";

/** What the studio shows of it. */
export interface CoursePriceView {
  /** the code can be written · the prices are on · the owner stopped them · the course is not open on the account any more */
  state: "enter" | "on" | "stopped" | "closed";
  /** the course's own page */
  link: string;
  /** (on) what every price is built from now, so the page shows the very amount that is taken */
  pricing?: Pricing;
  /** (on) the longest video, in seconds, a running pass or plan makes free on each generator while its balance lasts */
  passes?: Partial<Record<VideoModel, number>>;
  /** (on) nothing is ever taken from this account (the owner's own, an open one) */
  free?: true;
}

export const COURSE_PRICE_SAYS = {
  atCost: "سعرك الحين أقل من سعر الدورة، فما تحتاج هالكود.",
  same: "هذا نص كود التجربة المجانية. اختر كود ثاني عشان الموقع يفرّق بينهم.",
  /** the price went up since the page showed it: nothing is taken before he sees the new one */
  higher: (now: number) => `السعر صار ${coinStr(now)}، أعلى من اللي ظهر لك، فما بدأ التوليد ولا انخصم سعره. إذا موافق اضغط مرة ثانية.`,
} as const;

/** The length every price of the lesson is for, in seconds; its plan video is as long. */
export const FILMED_SECONDS = 15;
/**
 * The prices filmed in the course's last lesson, in halalas: the video alone, and with its plan video (null: the generator
 * takes none). The lesson is filmed and cannot change, so a price that moves away from it is shown to the owner in /admin.
 */
export const FILMED_PRICES: { model: VideoModel; resolution: VideoResolution; alone: number; plan: number | null }[] = [
  { model: "happy-wan", resolution: "480p", alone: 450, plan: 850 },
  { model: "pixverse-v7", resolution: "480p", alone: 300, plan: 600 },
  { model: "wan-3.0", resolution: "480p", alone: 450, plan: 850 },
  { model: "seedance-2.0", resolution: "480p", alone: 600, plan: 1150 },
  { model: "seedance-2.5", resolution: "480p", alone: 850, plan: 1700 },
  { model: "kling-4.5", resolution: "480p", alone: 450, plan: null },
  { model: "kling-4", resolution: "720p", alone: 1300, plan: null },
];

/** Each filmed price beside what the site takes for it now. */
export const filmedNow = (p: Pricing = getPricing()) =>
  FILMED_PRICES.map((x) => {
    const now = (plan: number) => courseHalalas(videoCostUsd(x.model, x.resolution, FILMED_SECONDS, plan), p);
    return { ...x, aloneNow: now(0), planNow: x.plan === null ? null : now(FILMED_SECONDS) };
  });
