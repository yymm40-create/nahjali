// The sharing loop (25 December 2026): a person shares a finished work by its permanent link; whoever opens it without an account
// presses «اصنع مثلها مجانًا» and lands on the front page with the try box filled from that work; the link and the button carry
// the maker's ?ref=, so whoever joins is the maker's invite («ادعُ واربح», config/referral.ts). Pure (the pages, the server and
// the tests share it).

import { refName } from "@config/referral";
import { cleanIdea } from "./guest-try";
import { isGalleryKind, isShareSlug, SHARE_BASE, type GalleryKind, type GalleryUse } from "./gallery";
import { JAWAD } from "./brand";

/** What the maker's link gives them now: their username for ?ref=, the percent and for how many days (null: invites are off). */
export interface ShareInvite {
  ref: string;
  percent: number;
  windowDays: number;
}

/** The front page's try box as a shared work opens it: its words, or only its kind when it has none to show. */
export interface TryStart {
  idea: string;
  like: GalleryKind | null;
}

const withRef = (path: string, ref: string | null | undefined) => {
  const name = refName(ref);
  return name ? `${path}${path.includes("?") ? "&" : "?"}ref=${encodeURIComponent(name)}` : path;
};

/** The link the maker sends: the work's page with their own ?ref= (none while invites are off). */
export const shareLink = (origin: string, path: string, invite: Pick<ShareInvite, "ref"> | null) => new URL(withRef(path, invite?.ref), origin).href;

/**
 * A work's own words for the try box. Its references' names («@img1») are dropped: a visitor has none of those pictures. "" when
 * the work has no words to show (a cartoon's are never copied to the gallery).
 */
export function tryWords(work: Pick<GalleryUse, "prompt" | "refNames">): string {
  let s = work.prompt;
  // the longest first: «@img10» is not «@img1» and a zero
  for (const { name } of [...work.refNames].sort((a, b) => b.name.length - a.name.length)) {
    const safe = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`@${safe}(?![\\p{L}\\p{N}_-])`, "giu"), " ");
  }
  return cleanIdea(s) ?? "";
}

/** «اصنع مثلها»: the front page with the box filled from this work, carrying its maker. */
export function recreateHref(work: Pick<GalleryUse, "prompt" | "refNames" | "kind">, ref: string | null): string {
  const words = tryWords(work);
  return withRef(`${JAWAD.base}?${words ? `try=${encodeURIComponent(words)}&` : ""}like=${work.kind}`, ref);
}

/** While the free try is closed: the sign-in page, carrying the maker too. */
export const joinHref = (login: string, ref: string | null) => withRef(login, ref);

/** What the front page's address asks of the try box (null: nothing). */
export function readTryStart(q: Record<string, string | string[] | undefined>): TryStart | null {
  const idea = cleanIdea(q.try) ?? "";
  const like = isGalleryKind(q.like) ? q.like : null;
  return idea || like ? { idea, like } : null;
}

/** The message a maker sends on WhatsApp. */
export const shareText = (kind: GalleryKind, url: string) =>
  `السلام عليكم، ${kind === "video" ? "سويت هذا الفيديو في «الجواد الذكي». شوفه وجرّب تصنع مثله" : "سويت هذي الصورة في «الجواد الذكي». شوفها وجرّب تصنع مثلها"}:\n${url}`;

// ───────── the picture a pasted link shows ─────────

/** WhatsApp leaves out a heavy picture: the preview is a JPEG no longer than this on either side. */
export const COVER_MAX = 1200;
export const coverPath = (slug: string) => `${SHARE_BASE}/${slug}/cover.jpg`;
/** The preview's size for a work of this size (never enlarged); null when the size is not known. */
export function coverSize(w: number | null, h: number | null): { width: number; height: number } | null {
  if (!w || !h) return null;
  const k = Math.min(1, COVER_MAX / Math.max(w, h));
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

// ───────── the owner's count (/admin/stats) ─────────

/** view: a visitor opened a shared work · press: pressed «اصنع مثلها» on it */
export type ShareEvent = "view" | "press";
export interface ShareDay {
  rev: number;
  view: number;
  press: number;
}
export const SHARE_DAY_PREFIX = "share-loop:";
export const shareDayKey = (day: string) => `${SHARE_DAY_PREFIX}${day}`;

/** What a shared page sent, checked. */
export function readShareEvent(raw: unknown): ShareEvent | null {
  const b = (raw && typeof raw === "object" ? raw : {}) as { event?: unknown; slug?: unknown };
  return isShareSlug(b.slug) && (b.event === "view" || b.event === "press") ? b.event : null;
}

export const tallyShares = (days: readonly Partial<ShareDay>[]) => days.reduce<{ views: number; presses: number }>((n, d) => ({ views: n.views + (Number(d.view) || 0), presses: n.presses + (Number(d.press) || 0) }), { views: 0, presses: 0 });
