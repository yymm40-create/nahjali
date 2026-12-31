// «مكان الدورات» — courses › days › videos, watched but never downloaded. Pure rules shared by the server, the owner's
// uploader and the player (no I/O here). How a video is kept:
//   • the owner's browser cuts it into ~6 s pieces (fragmented MP4, each starts on a key frame) and locks every piece with
//     AES-GCM before it leaves his computer; the pieces sit in a PRIVATE bucket that has no public address at all;
//   • a viewer never gets a file or a link: the player asks the site for one piece at a time, the site opens the piece
//     and locks it again with a key made for THAT viewing session only, and the player feeds it to the video (MSE);
//   • the site hands pieces out no faster than watching needs (so a script takes as long as the video itself), a few
//     viewings at a time per person, a daily cap per lesson, and a moving name tag over the picture that the page notices
//     when it is tampered with.
// None of it can stop a camera pointed at a screen, or a skilled person recording their own screen: only a paid DRM
// service raises that wall further. The owner is told so; see config/jawad/knowledge.ts.

import type { Product } from "./course";

export const LEARN = {
  base: "/jawad-ai/learn",
  adminBase: "/admin/learn",
  /** the private bucket of the locked pieces (never in PUBLIC_BUCKETS, never served by /files) */
  bucket: "learn",
  /** a piece lasts at least this long (a fragment starts on the next key frame after it) */
  segSeconds: 6,
  /** a locked piece can't be bigger than this (a 4K piece of 6 s is ~ 20 MB at the worst) */
  maxSegBytes: 48 * 1024 * 1024,
  /** the owner's file: up to this size (his browser cuts it, nothing big goes through the site's server) */
  maxFileBytes: 6 * 1024 * 1024 * 1024,
  /** viewings alive at once for one person (a new one closes the oldest) */
  maxSessions: 2,
  /** the player says «أنا موجود» this often (seconds); a session silent for `staleAfter` is gone */
  beatEvery: 20,
  staleAfter: 90,
  /** pieces are handed out up to (this many seconds of video ahead of the viewing time) × paceFactor … */
  leadSeconds: 150,
  paceFactor: 2,
  /** … and one person may be served at most this many times a lesson's length in 24 hours */
  dayTimes: 4,
  maxTitle: 120,
  maxSummary: 600,
} as const;

export const PRODUCT_KEYS: Product[] = ["live", "recorded", "combo"];
/** what a course asks of the buyer: any of these products unlocks it (empty = only people the owner adds by email) */
export const cleanUnlock = (v: unknown): Product[] => (Array.isArray(v) ? PRODUCT_KEYS.filter((p) => v.includes(p)) : []);

export interface SegmentInfo {
  /** 1-based; the init piece (ftyp+moov) is number 0 and is not in the list */
  n: number;
  /** seconds from the start of the video */
  start: number;
  dur: number;
  /** size of the locked piece */
  bytes: number;
}

export interface Manifest {
  /** for MediaSource: video/mp4; codecs="avc1.…,mp4a.…" */
  mime: string;
  duration: number;
  initBytes: number;
  segments: SegmentInfo[];
}

export const segmentPath = (lessonId: string, n: number) => `${lessonId}/${n}.bin`;

/** The piece that plays second `t` (the last one whose start is ≤ t); -1 when there are none. */
export function segmentAt(segments: readonly SegmentInfo[], t: number): number {
  if (!segments.length) return -1;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segments[mid].start <= t + 1e-3) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Is this list a usable manifest (consecutive numbers, in time order, no holes)? Used before a lesson is marked ready. */
export function manifestProblem(m: Manifest): string | null {
  if (!m.mime || !/^video\/mp4;\s*codecs="[^"]+"$/.test(m.mime)) return "نوع الفيديو غير مفهوم.";
  if (!(m.duration > 0) || m.duration > 24 * 3600) return "مدة الفيديو غير صحيحة.";
  if (!m.segments.length) return "الفيديو ما انقسم لأجزاء.";
  if (m.segments.length > 10_000) return "الفيديو طويل جدًا.";
  let prev = -1;
  for (let i = 0; i < m.segments.length; i++) {
    const s = m.segments[i];
    if (s.n !== i + 1) return "ترقيم الأجزاء ناقص.";
    if (!(s.dur > 0) || s.start < prev - 1e-6) return "ترتيب الأجزاء في الوقت غير صحيح.";
    if (!(s.bytes > 28) || s.bytes > LEARN.maxSegBytes) return "حجم جزء غير صحيح.";
    prev = s.start;
  }
  return null;
}

/**
 * May the viewer be sent a piece of `segSec` seconds? The site serves the video's time at most `paceFactor` times
 * faster than it passes, with a head start of `leadSeconds` for the first buffering and for seeks.
 */
export function paceAllows(o: { elapsedSec: number; servedSec: number; segSec: number }): boolean {
  return o.servedSec + o.segSec <= Math.max(0, o.elapsedSec) * LEARN.paceFactor + LEARN.leadSeconds;
}

/** Has this person already been served more than the daily share of this lesson? */
export const dayCapReached = (servedSec24h: number, duration: number) => servedSec24h >= LEARN.dayTimes * Math.max(duration, 60);

export function hasAccess(o: { admin: boolean; granted: boolean; unlock: readonly Product[]; owned: readonly Product[] }): boolean {
  if (o.admin || o.granted) return true;
  return o.unlock.some((p) => o.owned.includes(p));
}

/** The name tag on the picture: who is watching (so a leaked recording points to them). */
export function watermarkLabel(email: string | null | undefined, sessionId: string): string {
  const e = (email ?? "").trim();
  const [name, host] = e.split("@");
  const mask = name && host ? `${name.slice(0, 3)}${name.length > 3 ? "…" : ""}@${host}` : "";
  return [mask, sessionId.slice(0, 6).toUpperCase()].filter(Boolean).join(" · ");
}

export const cleanTitle = (v: unknown, max: number = LEARN.maxTitle) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const fmtDuration = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

// —— watching like an episode list: where each person stopped, and what comes next ——

/** where a person stopped in one lesson: the second, whether they reached its end once, and when (ms) */
export interface WatchMark {
  t: number;
  done: boolean;
  at: number;
}
export type WatchMarks = Record<string, WatchMark>;

export function readMark(raw: unknown): WatchMark | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const t = Number(o.t);
  const at = Number(o.at);
  if (o.t == null || !Number.isFinite(t) || t < 0 || t > 24 * 3600 || !Number.isFinite(at) || at <= 0) return null;
  return { t: Math.round(t * 10) / 10, done: o.done === true, at };
}

/** The newer mark of each lesson (this device's own copy beside the account's); reaching the end once is never forgotten. */
export function mergeMarks(a: WatchMarks, b: WatchMarks): WatchMarks {
  const out: WatchMarks = { ...a };
  for (const [id, m] of Object.entries(b)) {
    const old = out[id];
    out[id] = old ? { ...(m.at >= old.at ? m : old), done: m.done || old.done } : m;
  }
  return out;
}

/** The end counts a little before the last second (the goodbye): 15 s, or 5% of a short one. */
export const reachedEnd = (t: number, duration: number) => duration > 0 && t >= duration - Math.min(15, duration * 0.05);

/** How much of a lesson was watched, 0–100 (whoever finished it sees it full). */
export function watchedPercent(m: WatchMark | undefined, duration: number): number {
  if (!m) return 0;
  if (m.done) return 100;
  return duration > 0 ? Math.min(100, Math.max(0, (m.t / duration) * 100)) : 0;
}

/** Where the player starts: where he stopped, or the beginning (just opened, or already at the end). */
export const resumeAt = (m: WatchMark | undefined, duration: number) => (!m || m.t < 5 || reachedEnd(m.t, duration) ? 0 : m.t);

/** «أكمل المشاهدة»: the lesson watched last, or the one after it when it was finished; null = nothing watched, or all of it. */
export function continueWith<L extends { id: string; duration: number }>(lessons: readonly L[], marks: WatchMarks): L | null {
  let last = -1;
  lessons.forEach((l, i) => {
    if (marks[l.id] && (last < 0 || marks[l.id].at > marks[lessons[last].id].at)) last = i;
  });
  if (last < 0) return null;
  const m = marks[lessons[last].id];
  if (!reachedEnd(m.t, lessons[last].duration)) return lessons[last];
  return lessons.slice(last + 1).find((l) => !marks[l.id]?.done) ?? lessons.find((l) => !marks[l.id]?.done) ?? null;
}

/** «حلقة واحدة، حلقتين، ٥ حلقات» */
export const episodesText = (n: number) => (n === 1 ? "حلقة واحدة" : n === 2 ? "حلقتين" : n >= 3 && n <= 10 ? `${n} حلقات` : `${n} حلقة`);

/** «23 دقيقة», «5 دقائق», and past an hour in short: «1 س 5 د» */
export function totalText(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  if (m <= 10) return m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : `${m} دقائق`;
  return m < 60 ? `${m} دقيقة` : `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ""}`;
}

// —— the owner picks many files at once ——

const isPicture = (name: string) => /\.(png|jpe?g|webp)$/i.test(name);
const stem = (name: string) => name.replace(/\.[^.]+$/, "").normalize("NFC").trim();
const western = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
const leading = (name: string) => /^\D{0,12}?(\d{1,3})(?!\d)/.exec(western(stem(name)))?.[1]?.replace(/^0+(?=\d)/, "") ?? null;

/** A title from a file's name: without the extension and the number it starts with («01 - البداية.mp4» → «البداية»). */
export function titleFromFile(name: string): string {
  const base = stem(name).replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return cleanTitle(base.replace(/^[\d٠-٩]{1,3}\s*[-–—.:)]*\s*/, "").trim() || base) || "فيديو";
}

/**
 * The files the owner picked, as episodes in order (1, 2, … 10), each video with its picture when one of the pictures has the same
 * name or the same number («1.mp4» with «1.jpg»). A picture that fits no video is returned apart, so the page can say so.
 */
export function pairEpisodes<F extends { name: string }>(files: readonly F[]): { episodes: { video: F; picture: F | null }[]; left: F[] } {
  const byName = (a: F, b: F) => western(a.name).localeCompare(western(b.name), "ar", { numeric: true });
  const pictures = files.filter((f) => isPicture(f.name));
  const videos = files.filter((f) => !isPicture(f.name)).sort(byName);
  const used = new Set<F>();
  const take = (test: (p: F) => boolean) => {
    const fit = pictures.filter((p) => !used.has(p) && test(p));
    if (fit.length !== 1) return null; // none, or no telling which
    used.add(fit[0]);
    return fit[0];
  };
  const same = videos.map((v) => take((p) => stem(p.name).toLowerCase() === stem(v.name).toLowerCase()));
  const numbers = videos.map((v) => leading(v.name));
  const episodes = videos.map((video, i) => {
    const n = numbers[i];
    const alone = n !== null && numbers.filter((x) => x === n).length === 1;
    return { video, picture: same[i] ?? (alone ? take((p) => leading(p.name) === n) : null) };
  });
  return { episodes, left: pictures.filter((p) => !used.has(p)) };
}

/** How good a frame is as a picture (RGBA of a tiny copy of it): its contrast, less when it is nearly black or nearly white. */
export function frameScore(rgba: ArrayLike<number>): number {
  const n = Math.floor(rgba.length / 4);
  if (!n) return 0;
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    sum += y;
    sq += y * y;
  }
  const mean = sum / n;
  const spread = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return spread * (mean < 30 ? mean / 30 : mean > 235 ? 0.4 : 1);
}
