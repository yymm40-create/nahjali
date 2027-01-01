// What a press in «ستوديو الأنمي» takes at «سعر الدورة» (config/course-price.ts), counted on the page from what it shows, so
// the price is on the button before anything is paid. Pure: the server counts it again from its own files and never takes
// more than the page showed; tests/film/course-price.test.ts presses the buttons and finds the very same amounts.

import { characterCount, giftRefusal, NOTHING_USED, type GiftView } from "@config/anime-gift";
import { courseHalalas } from "@config/coins";
import type { CoursePriceView } from "@config/course-price";
import { trialVideoFree } from "@config/course-trial";
import { videoCostUsd, type VideoResolution } from "@config/film";
import { asOne, groupScene, planBlock, toMake, courseSentUsd, sentAs, type AnimeScene, type AnimeState } from "@config/film-anime-studio";
import { personVideosFor, type PersonClip } from "./person-video";

/** What it is counted from: the work's page as it stands (AnimeView). */
export interface QuoteView {
  state: AnimeState;
  pictures: Record<string, { url: string | null }[]>;
  plans?: Record<string, { status: string; meta: Record<string, unknown>; url: string }>;
  clips?: Record<string, PersonClip | undefined>;
  videos: Record<string, { url: string | null; status: string }[]>;
  runs?: Record<string, { id: string; scenes: string[] }[]>;
  again?: Record<string, { id: string; scenes: string[] }[]>;
  gift?: GiftView | null;
  price?: CoursePriceView | null;
}

/** The seconds of the approved plan video that goes with a generation (0: none does), and whether an element's picture is there. */
export const planSecondsOf = (view: Pick<QuoteView, "plans">, s: AnimeScene) => {
  const plan = view.plans?.[s.id];
  const seconds = Math.max(1, Math.round(Number(plan?.meta.seconds ?? (plan?.meta.plan as { duration?: number } | undefined)?.duration ?? 10)));
  return plan?.status === "approved" && plan.url && !planBlock(s, seconds) ? seconds : 0;
};
export const drawnIn = (view: Pick<QuoteView, "pictures">) => (key: string) => (view.pictures[key] ?? []).some((p) => p.url);
export const giftOf = (view: Pick<QuoteView, "gift">) => (view.gift ? (view.gift.pay ? ("paid" as const) : ("free" as const)) : undefined);

/** What «ولّد الحلقة» makes now: its shared generations, or (`by` scenes) every scene without a take of its own (all of them again when none is left). */
export function episodeGens(view: Pick<QuoteView, "state" | "videos" | "runs">, ep: string): AnimeScene[] {
  const { state, videos, runs } = view;
  const episode = state.episodes.find((e) => e.id === ep);
  const own = state.scenes.filter((x) => x.episode === ep);
  if (episode?.by === "scenes") return toMake(own, new Set(own.filter((x) => (videos[x.id] ?? []).some((v) => v.url || v.status === "generating")).map((x) => x.id)));
  return runGens(state, ep, runs?.[ep] ?? []);
}
/** «ولّده مرة ثانية» of a one-generation video: what its scenes are made in now. */
export const againGens = (view: Pick<QuoteView, "state" | "again">, ep: string, key: string) => runGens(view.state, ep, view.again?.[key] ?? []);

function runGens(state: AnimeState, ep: string, runs: { id: string; scenes: string[] }[]): AnimeScene[] {
  const scenes = asOne(state.episodes.find((e) => e.id === ep), state.scenes.filter((x) => x.episode === ep));
  return runs.flatMap((r) => {
    const run = r.scenes.flatMap((id) => scenes.find((x) => x.id === id) ?? []);
    return run.length > 1 ? [groupScene(r.id, run)] : run;
  });
}

export interface Quote {
  /** halalas; 0 when the free film or the course's trial makes the video */
  total: number;
  videos: number;
  /** a running pass or plan covers some of it: free while its balance lasts, at this price after it */
  pass: boolean;
  /** one of these videos is the free one of his trial (or free film): less than this is taken */
  less?: true;
}

/** Is this one generation the free video, of the course's trial or of the free film? (the server decides again) */
function videoFree(view: QuoteView, { s, ref }: { s: AnimeScene; ref: number }, resolution: VideoResolution, takes: number) {
  const { gift } = view;
  if (trialVideoFree(gift, [{ model: s.model, seconds: s.seconds, plan: ref }], resolution, takes)) return true;
  if (gift?.kind !== "film" || !gift.open || gift.videoUsed) return false;
  const now = Date.now();
  const running = { start: new Date(now - 1).toISOString(), end: new Date(now + 60_000).toISOString(), films: 1 };
  return !giftRefusal(running, { kind: "video", model: s.model, resolution, seconds: s.seconds, characters: characterCount(view.state), takes, plan: ref > 0 }, NOTHING_USED, now);
}

/** What «ولّد» takes for these generations at this quality; null: the page shows no price («سعر الدورة» is not on for him). */
export function quoteVideos(view: QuoteView, scenes: AnimeScene[], resolution: VideoResolution, takes = 1): Quote | null {
  const { price } = view;
  if (price?.state !== "on" || !price.pricing) return null;
  const drawn = drawnIn(view);
  const gens = scenes.map((s) => {
    const plan = planSecondsOf(view, s);
    return { s, ref: plan + personVideosFor(view.state, s, view.clips ?? {}, { plan, drawn, free: giftOf(view) === "free" }).seconds };
  });
  const videos = gens.length * takes;
  const free = gens.some((g) => videoFree(view, g, resolution, takes));
  if (free && gens.length === 1) return { total: 0, videos, pass: false };
  return {
    total: gens.reduce((n, { s, ref }) => n + takes * courseHalalas(courseSentUsd(s, resolution, drawn, ref), price.pricing), 0),
    videos,
    pass: gens.some(({ s, ref }) => !ref && sentAs(s, resolution, drawn).durationSec <= (price.passes?.[s.model] ?? 0)),
    ...(free ? { less: true as const } : {}),
  };
}

/** «اعتمد بـ1080p» of a Kling 4.5 draft this long (as finalizeKlingDraft makes it). */
export function quoteFinal(view: Pick<QuoteView, "price">, seconds: number): Quote | null {
  const { price } = view;
  if (price?.state !== "on" || !price.pricing) return null;
  return { total: courseHalalas(videoCostUsd("kling-4.5", "1080p", Math.max(3, Math.min(45, Math.round(seconds || 5)))), price.pricing), videos: 1, pass: false };
}
