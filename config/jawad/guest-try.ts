// «تجربة قبل التسجيل» (the owner, December 2026: most visitors left at the sign-in page without seeing anything made):
// on the front page a visitor writes an idea and SEES one picture before signing in; signing in is then for keeping it.
// The switch, the numbers, the words and the pure rules (who may try, what counts); shared by the page and the server,
// no server imports. The server counts and enforces (src/lib/jawad/server/guest-try.ts).

import { JAWAD } from "./brand";

export const GUEST_TRY = {
  /** the master switch: false hides the box and refuses every guest picture */
  on: true,
  /** pictures all visitors together get in one Riyadh day (the bill's ceiling) */
  perDay: 40,
  /** pictures one internet address gets in one Riyadh day, whatever cookies it sends (a phone network puts many people behind one) */
  perIpDay: 3,
  /** tries of one address in a day that gave no picture (refused by the provider, failed) before it is asked to sign in */
  missesPerIpDay: 5,
  /** every try of a day kept, the ones without a picture included: past it the day is over */
  rowsPerDay: 300,
  /** the longest idea (characters) */
  chars: 400,
  /** a picture still «being made» after this is counted as lost */
  staleMs: 6 * 60_000,
  /** days a picture nobody kept stays in the storage, with its words */
  keepDays: 30,
  /** how long the link that carries the picture to sign-in works (it may be opened in another browser) */
  handoffMs: 24 * 3600_000,
  /** the cheapest good settings of GPT Image 2 (the site's own defaults; the upright shape costs less than the square) */
  settings: { aspect: "2:3", resolution: "std", quality: "medium", count: 1 },
  cookie: "gt_guest",
  cookieDays: 365,
  api: "/api/jawad/guest-try",
  /** where signing in comes back to: the picture goes into the account there */
  keep: `${JAWAD.base}/guest-try/keep`,
} as const;

/** The ready ideas under the box: pressing one writes it in the field. */
export const GUEST_IDEAS: { label: string; text: string }[] = [
  { label: "صورة لقصة أطفال", text: "أرنب صغير لابس شنطة مدرسة ويمشي مع أصحابه في حارة قديمة وقت العصر، رسمة قصة أطفال بألوان فرحة" },
  { label: "دعوة مجلس أو مناسبة", text: "بطاقة دعوة مكتوب عليها «حياكم الله في مجلسنا»، فيها فوانيس مضوية ودلة قهوة وورد، شكلها فخم ومرتب" },
  { label: "لقطة من فيلم", text: "لقطة من فيلم: ولد يركض في سوق قديم بالليل تحت المطر، وأنوار المحلات تلمع على الأرض، تصوير سينمائي" },
];

export type TryState = "making" | "ready" | "refused" | "failed";

/** One try, as kept in the day's row. */
export interface Try {
  /** this try */
  t: string;
  /** the visitor (the cookie's id) */
  id: string;
  /** a keyed hash of the address and the day: never the address */
  ip: string;
  at: string;
  s: TryState;
  prompt: string;
  path?: string;
  usd?: number;
  /** failed without an answer from the provider: it may have been paid, so it still counts for the day */
  lost?: boolean;
  /** pressed «احفظها وكمّل» */
  saved?: boolean;
  /** the account it went into */
  user?: string;
}
export interface TryDay {
  rev: number;
  tries: Try[];
  /** its unkept pictures, words and hashes were deleted */
  swept?: boolean;
}

export type GuestTryView =
  | { state: "none" }
  | { state: "making"; prompt: string }
  | { state: "ready"; prompt: string; url: string; keep: string }
  /** `message`: why there is no picture; the visitor may try again */
  | { state: "again"; prompt: string; message: string }
  /** `used`: this visitor's one picture is behind them · `day`: no more today */
  | { state: "over"; why: "used" | "day" };

export const TRY_WORDS = {
  refused: "ما نقدر نرسم هذي الفكرة بالذات. غيّر الكلام شوي وجرّب مرة ثانية، تجربتك ما انحسبت.",
  failed: "ما ضبطت الصورة هالمرة، والغلط من عندنا. جرّب مرة ثانية، تجربتك ما انحسبت.",
  empty: "اكتب فكرتك أول، ولو بكلمتين.",
  used: "استعملت تجربتك المجانية. سجّل دخولك وكمّل اللي تبي تصنعه.",
  day: "خلصت التجارب المجانية لليوم. سجّل دخولك وابدأ الحين، أو ارجع لنا بكرة.",
} as const;

/** The visitor's own words, cleaned: no control or direction characters, single spaces, cut at the limit. Null when nothing is left to draw. */
export function cleanIdea(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw
    .slice(0, 10_000)
    .replace(/[\p{Cc}\s]+/gu, " ")
    .replace(/[\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .trim();
  const cut = [...s].slice(0, GUEST_TRY.chars).join("").trim();
  return /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(cut) ? cut : null;
}

/** The Riyadh day, YYYY-MM-DD. */
export const riyadhDay = (now = Date.now()) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
/** The key of a day's row in jawad_settings. */
export const TRY_PREFIX = "guest-try:";
export const dayKey = (day: string) => `${TRY_PREFIX}${day}`;

/** A visitor's id: the day it began (its row is found by it) and 24 random hex characters. */
const ID = /^(20\d{2})(\d{2})(\d{2})[0-9a-f]{24}$/;
export const isGuestId = (id: string) => ID.test(id);
export const dayOfGuest = (id: string) => id.replace(ID, "$1-$2-$3");

const stale = (t: Try, now: number) => t.s === "making" && now - Date.parse(t.at) > GUEST_TRY.staleMs;
/** Gave no picture, so it does not use up the visitor's one try. */
export const missed = (t: Try, now: number) => t.s === "refused" || t.s === "failed" || stale(t, now);
/** Paid by us (or may have been): counts for the day's cap. */
export const costly = (t: Try, now: number) => !missed(t, now) || Boolean(t.lost) || stale(t, now);

/** The visitor's last try in a day's row. */
export const lastTry = (day: TryDay | null, id: string): Try | null => day?.tries.filter((t) => t.id === id).at(-1) ?? null;

/** Whether this visitor may have a picture now: null, or why not. */
export function tryStop(day: TryDay | null, who: { id: string; ip: string }, now = Date.now()): "used" | "day" | null {
  const tries = day?.tries ?? [];
  if (tries.some((t) => t.id === who.id && !missed(t, now))) return "used";
  const here = tries.filter((t) => t.ip === who.ip);
  if (here.filter((t) => !missed(t, now)).length >= GUEST_TRY.perIpDay) return "day";
  if (here.filter((t) => missed(t, now)).length >= GUEST_TRY.missesPerIpDay) return "day";
  if (tries.length >= GUEST_TRY.rowsPerDay || tries.filter((t) => costly(t, now)).length >= GUEST_TRY.perDay) return "day";
  return null;
}

/** What the owner reads (/admin/stats). */
export interface GuestTryStats {
  /** pressed the button and a picture was started */
  tries: number;
  shown: number;
  refused: number;
  failed: number;
  /** pressed «احفظها وكمّل» */
  saved: number;
  /** signed in and the picture went into the account */
  kept: number;
  usd: number;
}
export function tallyTries(days: TryDay[], since: string | null, now = Date.now()): GuestTryStats {
  const all = days.flatMap((d) => d.tries ?? []).filter((t) => !since || t.at >= since);
  const n = (f: (t: Try) => boolean) => all.filter(f).length;
  return {
    tries: all.length,
    shown: n((t) => t.s === "ready"),
    refused: n((t) => t.s === "refused"),
    failed: n((t) => t.s === "failed" || stale(t, now)),
    saved: n((t) => Boolean(t.saved)),
    kept: n((t) => Boolean(t.user)),
    usd: all.reduce((s, t) => s + (t.usd ?? 0), 0),
  };
}
