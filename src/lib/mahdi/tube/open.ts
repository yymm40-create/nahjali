// «المهدي تيوب» open to everyone (the owner, 11 December 2026: «حط عدد مشاهدات، والكل يحق له يرفع مقاطع»): the
// view count's wording, who may change a project, the daily limit, the size of a member's file and the reports. Pure.

import type { TubeProject } from "./types";

const DIGITS = "٠١٢٣٤٥٦٧٨٩";
const ar = (s: string) => s.replace(/\d/g, (d) => DIGITS[Number(d)]).replace(".", "٫");

/** One decimal at most, without a trailing «٫٠» (1.0 → «١», 1.25 → «١٫٢»). */
const short = (n: number) => ar(String(Math.floor(n * 10) / 10));

/** The number of views in short Arabic: «١٢٣», «١٫٢ ألف», «٣ مليون». */
export function fmtViews(n: number): string {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 1000) return ar(String(v));
  if (v < 1_000_000) return `${short(v / 1000)} ألف`;
  return `${short(v / 1_000_000)} مليون`;
}

/** The watch screen's line: «بدون مشاهدات» at 0, else «١٢٣ مشاهدة». */
export const viewsLine = (n: number) => (n > 0 ? `${fmtViews(n)} مشاهدة` : "بدون مشاهدات");
/** A card's piece: nothing at 0. */
export const viewsChip = (n: number) => (n > 0 ? `${fmtViews(n)} مشاهدة` : "");

/** A view counts once the part has really played this long (seconds). */
export const VIEW_AFTER_SEC = 3;

export const TUBE_OPEN = {
  /** new projects a member may add in 24 hours (the owner has no limit) */
  perDay: 10,
  /** a member's uploaded file: 500 MB (the owner keeps 4 GB) */
  memberBytes: 500 * 1024 ** 2,
  ownerBytes: 4 * 1024 ** 3,
  /** this many reports hide a project until the owner looks */
  hideAt: 5,
  reason: 200,
} as const;

/** The biggest file this person may upload. */
export const maxBytesFor = (admin: boolean) => (admin ? TUBE_OPEN.ownerBytes : TUBE_OPEN.memberBytes);
/** «حتى 500 ميجا» / «حتى 4 جيجا». */
export const maxBytesLabel = (admin: boolean) => (admin ? "4 جيجا" : "500 ميجا");

/** May this person add one more project, having added `addedToday` in the last 24 hours? */
export const canAddMore = (addedToday: number, admin: boolean) => admin || addedToday < TUBE_OPEN.perDay;

/** May this person edit or delete the project? Its uploader, or the owner. */
export const canManage = (p: { createdBy: string | null }, userId: string, admin: boolean) => admin || (!!p.createdBy && p.createdBy === userId);

/** Does this many reports hide the project? */
export const hiddenByReports = (count: number) => count >= TUBE_OPEN.hideAt;

/** A report's words: trimmed, at most 200 characters (may be empty). */
export const cleanReason = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, TUBE_OPEN.reason) : "");

export type TubeSort = "new" | "views";
export const tubeSortOf = (raw: string | null | undefined): TubeSort => (raw === "views" ? "views" : "new");

/** «الأكثر مشاهدة»: the most viewed first (the list's own order breaks ties); «الأحدث» keeps the list as it came. */
export function sortTube<T extends Pick<TubeProject, "views">>(list: readonly T[], sort: TubeSort): T[] {
  if (sort !== "views") return [...list];
  return list.map((p, i) => ({ p, i })).sort((a, b) => b.p.views - a.p.views || a.i - b.i).map((x) => x.p);
}
