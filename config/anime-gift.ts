// «هدية ستوديو الأنمي» (the owner, 24 December 2026, promised in the studio's reel): «عرض يسوي فيلم واحد بـ٤ شخصيات، مدة
// أقصى ١٥ ثانية، تكون بهابي وان فقط، جودة ٤٨٠» — every person makes ONE free film while the offer runs: 24 hours from the
// moment the owner opens it (/admin → «🎁 هدية ستوديو الأنمي»), for everyone together.
// The rules, the numbers and the words. Pure: the server (src/lib/film/anime-gift.ts), the pages and
// tests/film/anime-gift.test.ts. Nothing here is trusted from a page: the server checks every step with `giftRefusal`.

import { VIDEO_MODELS, videoCostUsd, type VideoModel, type VideoResolution } from "./film";
import type { AnimeScene, AnimeState } from "./film-anime-studio";

export const ANIME_GIFT = {
  /** how long the offer runs once opened */
  hours: 24,
  model: "happy-wan" as VideoModel,
  resolution: "480p" as VideoResolution,
  /** the whole film, in seconds */
  seconds: 15,
  characters: 4,
  /** the film is one generation; one that failed does not count, but a film is not tried without end */
  videos: 1,
  videoTries: 4,
  /** the elements' pictures: the four characters, their places and things, and a couple drawn again */
  pictures: 10,
  pictureTries: 20,
  /** the writing (the script, the reading into scenes, the director's prompt), in dollars of real use for one film */
  claudeUsd: 1.5,
  /** how many free films in one offer when the owner does not say otherwise, and the most the switch takes */
  films: 100,
  maxFilms: 5000,
  /** free films from one device, and from one address (a home, or a phone network many people share) */
  perDevice: 1,
  perAddress: 15,
  /** the cookie that tells one device from another (a random number, nothing about the person) */
  cookie: "jw_anime_device",
} as const;

/** The limits a free work is held to: this gift's, or the course's trial (config/course-trial.ts). */
export interface GiftLimits {
  model: VideoModel;
  resolution: VideoResolution;
  seconds: number;
  characters: number;
  videos: number;
  videoTries: number;
  pictures: number;
  pictureTries: number;
  claudeUsd: number;
}

/** The most one free film can cost the platform, in dollars: the video, every picture, and the whole of the writing. */
export const GIFT_FILM_MAX_USD = videoCostUsd(ANIME_GIFT.model, ANIME_GIFT.resolution, ANIME_GIFT.seconds) + ANIME_GIFT.pictures * 0.12 + ANIME_GIFT.claudeUsd;

/** The offer as the owner opened it. `start` names it: the films counted are this offer's. */
export interface GiftOffer {
  start: string;
  end: string;
  /** how many free films in all */
  films: number;
}
export function readOffer(v: unknown): GiftOffer | null {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const at = (x: unknown) => (typeof x === "string" && Number.isFinite(Date.parse(x)) ? x : null);
  const start = at(o.start), end = at(o.end), films = Math.floor(Number(o.films));
  return start && end && films > 0 ? { start, end, films } : null;
}
export const offerOpen = (o: GiftOffer | null, now = Date.now()): o is GiftOffer => !!o && now >= Date.parse(o.start) && now < Date.parse(o.end);

/** Why something is not part of the free film. */
export type GiftWhy = "over" | "used" | "full" | "device" | "busy" | "model" | "resolution" | "seconds" | "characters" | "one" | "takes" | "scenes" | "plan" | "pictures" | "writing" | "sound";

const MODEL = VIDEO_MODELS[ANIME_GIFT.model].label;
/** One clear line for each (what follows it on the page is the button that goes on from the wallet). */
export const GIFT_WHY: Record<GiftWhy, string> = {
  over: "انتهى عرض الفيلم المجاني.",
  used: "استخدمت فيلمك المجاني من قبل، ولكل شخص فيلم واحد.",
  full: "خلصت الأفلام المجانية في هذا العرض.",
  device: "انصنع فيلم مجاني من هذا الجهاز أو من نفس الشبكة، ولكل شخص فيلم واحد.",
  busy: "ما قدرنا نتأكد من فيلمك المجاني الحين. جرّب بعد شوي.",
  model: `الفيلم المجاني على ${MODEL} بس.`,
  resolution: `الفيلم المجاني بجودة ${ANIME_GIFT.resolution} بس.`,
  seconds: `الفيلم المجاني أقصاه ${ANIME_GIFT.seconds} ثانية.`,
  characters: `الفيلم المجاني لين ${ANIME_GIFT.characters} شخصيات.`,
  one: "استخدمت توليد فيلمك المجاني، وهو توليد واحد.",
  takes: "الفيلم المجاني محاولة وحدة، اختر «محاولة» وحدة.",
  scenes: "الفيلم المجاني توليد واحد لكل المشاهد: ولّده من «المخرج الذكي» بخيار «توليد واحد».",
  plan: "«التخطيط بالكود» مو من ضمن الفيلم المجاني.",
  pictures: `خلصت صور فيلمك المجاني (${ANIME_GIFT.pictures} صور).`,
  writing: "خلصت كتابة فيلمك المجاني.",
  sound: "الأصوات الجديدة ومونتاج الصوت مو من ضمن الفيلم المجاني.",
};

/** One step of the film, as the server knows it (`trial`: the person whose course trial covers it). */
export type GiftAsk = { trial?: string } & (
  | { kind: "writing"; usd: number }
  | { kind: "picture"; characters: number }
  | { kind: "video"; model: VideoModel; resolution: string; seconds: number; characters: number; takes: number; plan: boolean }
);

/** What this film used already (a failed step counts only as a try). */
export interface GiftUsed {
  videos: number;
  videoTries: number;
  pictures: number;
  pictureTries: number;
  claudeUsd: number;
}
export const NOTHING_USED: GiftUsed = { videos: 0, videoTries: 0, pictures: 0, pictureTries: 0, claudeUsd: 0 };

/** Null when the step is free; else why it is not. */
export function giftRefusal(offer: GiftOffer | null, ask: GiftAsk, used: GiftUsed, now = Date.now(), G: GiftLimits = ANIME_GIFT): GiftWhy | null {
  if (!offerOpen(offer, now)) return "over";
  if (ask.kind === "writing") return used.claudeUsd + ask.usd > G.claudeUsd ? "writing" : null;
  if (ask.characters > G.characters) return "characters";
  if (ask.kind === "picture") return used.pictures >= G.pictures || used.pictureTries >= G.pictureTries ? "pictures" : null;
  if (ask.model !== G.model) return "model";
  if (ask.resolution !== G.resolution) return "resolution";
  if (!(ask.seconds <= G.seconds)) return "seconds";
  if (ask.plan) return "plan";
  if (ask.takes !== 1) return "takes";
  return used.videos >= G.videos || used.videoTries >= G.videoTries ? "one" : null;
}

/** The characters of a work (each counted once, whatever versions it has). */
export const characterCount = (s: Pick<AnimeState, "elements">) => s.elements.filter((e) => e.kind === "character").length;

const MIN_SCENE = 3;
/**
 * The scenes the director read, held to the free film: one episode on HappyWan, no more scenes than its seconds can hold
 * (the rest joins the last one, so nothing of the story is dropped), and their lengths shortened together to fit.
 */
export function fitGiftScenes(scenes: AnimeScene[], total: number = ANIME_GIFT.seconds): AnimeScene[] {
  const most = Math.max(1, Math.floor(total / MIN_SCENE));
  const kept = scenes.slice(0, most).map((s) => ({ ...s, model: ANIME_GIFT.model, mode: "refs" as const, sound: true }));
  const last = kept[kept.length - 1];
  for (const s of scenes.slice(most)) {
    last.summary = [last.summary, s.summary].filter(Boolean).join("\n").slice(0, 3000);
    last.dialogue = [last.dialogue, s.dialogue].filter(Boolean).join("\n").slice(0, 3000);
    last.elements = [...new Set([...last.elements, ...s.elements])];
    last.refs = [...new Set([...last.refs, ...s.refs])].slice(0, 10);
    last.state_out = s.state_out || last.state_out;
  }
  const ids = new Set(kept.map((s) => s.id));
  for (const s of kept) s.after = s.after.filter((a) => ids.has(a));
  // the longest gives a second at a time until the film fits
  while (kept.reduce((n, s) => n + s.seconds, 0) > total) {
    const longest = kept.reduce((a, b) => (b.seconds > a.seconds ? b : a));
    if (longest.seconds <= MIN_SCENE) break;
    longest.seconds--;
  }
  return kept;
}

/** What the director is told when it reads a free film's story. */
export const giftReadingNote = (total: number = ANIME_GIFT.seconds) =>
  `حدود هذا الفيلم (لا تتعداها): حلقة وحدة، ومجموع ثواني كل المشاهد ${total} ثانية أو أقل، ومن مشهد إلى ٣ مشاهد. لين ${ANIME_GIFT.characters} شخصيات (character)، ومكانين، وغرضين. إذا القصة أطول، خذ منها أقوى لحظة تنفهم بروحها واصنعها. إذا فيها ناس أكثر، خل الأهم شخصيات والباقي ينذكرون بالكلام في المشهد بدون عنصر.`;

/** «الخميس ٩:٣٠ م» in Riyadh, for «العرض لين …». */
export const giftUntil = (end: string) => new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" }).format(new Date(end));

/** What the studio's door says about the gift. */
export interface GiftDoor {
  /** «الخميس ٩:٣٠ م»; null when no offer runs */
  until: string | null;
  /** why this person can't start one now (null: they can) */
  why: GiftWhy | null;
}
/** What a work's page says about it. */
export interface GiftView {
  /** the owner's free film, or the course's trial (all the person's works together) */
  kind: "film" | "trial";
  until: string;
  open: boolean;
  /** the person agreed that what is outside the gift is paid from the wallet */
  pay: boolean;
  videoUsed: boolean;
  picturesLeft: number;
}
