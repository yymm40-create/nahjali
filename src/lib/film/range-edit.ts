// «✂️ عدّل قطعة» on a film take: the person marks one or more time ranges of a generated video, writes what to change in
// each (with pictures if they like), and each range is cut out, re-made by HappyWan's «تعديل فيديو» (fal
// alibaba/happy-wan/edit-video: the same piece back, the same length, edited) and laid back in its place, so the rest of
// the take and its timing stay untouched. Pure: shared by the page, the server and the tests.

import { videoCostUsd, type VideoResolution } from "@config/film";

export const RANGE_EDIT = {
  /** HappyWan's edit takes a clip of 2–45 s (its schema, checked 2026-12-08): a shorter range is widened to 2 s. */
  minSec: 2,
  maxSec: 45,
  /** ranges in one request */
  maxEdits: 6,
  /** pictures per range (sent as «Image 1»…) */
  maxRefs: 5,
  noteMax: 600,
  /** HappyWan's edit model on fal */
  model: "alibaba/happy-wan/edit-video",
} as const;

export interface RangeEditDraft {
  from: number;
  to: number;
  note: string;
}

export interface RangeEditPlanned extends RangeEditDraft {
  /** widened to the model's shortest clip */
  padded: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A range kept inside the video; one shorter than the model's minimum is widened around its middle to the minimum (and
 * moved back inside the video). Null when the video itself is shorter than the minimum or the range is empty.
 */
export function padRange(from: number, to: number, videoSec: number, minSec: number = RANGE_EDIT.minSec): { from: number; to: number; padded: boolean } | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || !(videoSec >= minSec)) return null;
  let a = Math.max(0, Math.min(from, to));
  let b = Math.min(videoSec, Math.max(from, to));
  if (!(b > a)) return null;
  if (b - a >= minSec - 1e-9) return { from: r1(a), to: r1(b), padded: false };
  const mid = (a + b) / 2;
  a = Math.max(0, mid - minSec / 2);
  b = a + minSec;
  if (b > videoSec) {
    b = videoSec;
    a = videoSec - minSec;
  }
  // rounded outwards, so it never ends shorter than the minimum
  return { from: Math.floor(a * 10) / 10, to: Math.min(r1(videoSec), Math.ceil(b * 10 - 1e-6) / 10), padded: true };
}

/** All the ranges checked together: each padded, in time order, none overlapping, each with its note. */
export function planRanges(drafts: RangeEditDraft[], videoSec: number): { ok: true; ranges: RangeEditPlanned[] } | { ok: false; error: string } {
  if (!drafts.length) return { ok: false, error: "حدّد قطعة وحدة على الأقل." };
  if (drafts.length > RANGE_EDIT.maxEdits) return { ok: false, error: `أكثر شي ${RANGE_EDIT.maxEdits} تعديلات في المرة.` };
  if (!(videoSec >= RANGE_EDIT.minSec)) return { ok: false, error: `الفيديو أقصر من ${RANGE_EDIT.minSec} ثواني.` };
  if (videoSec > RANGE_EDIT.maxSec + 0.5) return { ok: false, error: `الفيديو أطول من ${RANGE_EDIT.maxSec} ثانية.` };
  const out: RangeEditPlanned[] = [];
  for (const d of drafts) {
    const note = String(d.note ?? "").trim().slice(0, RANGE_EDIT.noteMax);
    if (!note) return { ok: false, error: "اكتب وش تبي يتغيّر في كل قطعة." };
    const p = padRange(Number(d.from), Number(d.to), videoSec);
    if (!p) return { ok: false, error: "قطعة فاضية أو برّا الفيديو." };
    out.push({ ...p, note });
  }
  out.sort((x, y) => x.from - y.from);
  for (let i = 1; i < out.length; i++) {
    if (out[i].from < out[i - 1].to - 1e-9) return { ok: false, error: `القطعتين ${fmtSec(out[i - 1].from)}–${fmtSec(out[i - 1].to)} و${fmtSec(out[i].from)}–${fmtSec(out[i].to)} متداخلة؛ ادمجها بتعديل واحد.` };
  }
  return { ok: true, ranges: out };
}

/** Seconds of one piece as HappyWan bills them (whole seconds, at least the minimum). */
export const pieceSeconds = (r: { from: number; to: number }) => Math.max(RANGE_EDIT.minSec, Math.ceil(r.to - r.from - 1e-9));

/**
 * USD of the edits: HappyWan's edit pricing — each piece's seconds × 2 (the clip sent in + the clip made) at the
 * per-second rate of the take's quality — through the film maker's own video cost (videoCostUsd).
 */
export const rangeEditUsd = (ranges: { from: number; to: number }[], resolution: VideoResolution) =>
  ranges.reduce((sum, r) => sum + videoCostUsd("happy-wan", resolution, pieceSeconds(r), pieceSeconds(r)), 0);

export type SpliceSegment = { src: "original"; from: number; to: number; at: number } | { src: "edit"; index: number; at: number; length: number };

/**
 * How the new take is put together: the original's own seconds between the edited pieces, each edited piece in the
 * exact place (and length) of the range it replaces. `at` = where the segment starts in the new take.
 */
export function splicePlan(videoSec: number, ranges: { from: number; to: number }[]): SpliceSegment[] {
  const sorted = ranges.map((r, index) => ({ ...r, index })).sort((a, b) => a.from - b.from);
  const out: SpliceSegment[] = [];
  let t = 0;
  for (const r of sorted) {
    if (r.from > t + 1e-6) out.push({ src: "original", from: t, to: r.from, at: t });
    out.push({ src: "edit", index: r.index, at: r.from, length: r.to - r.from });
    t = r.to;
  }
  if (videoSec > t + 1e-6) out.push({ src: "original", from: t, to: videoSec, at: t });
  return out;
}

/** What HappyWan is asked for one piece: the person's words, and the rest of the clip kept as it is. */
export function rangeEditPrompt(note: string, refs: number, sheets = 0) {
  const names = (from: number, n: number) => Array.from({ length: n }, (_, i) => `Image ${from + i}`).join(", ");
  const pics = refs > 0 ? ` Use ${names(1, refs)} as the reference for what to change.` : "";
  const look = sheets > 0 ? ` ${names(refs + 1, sheets)} are the film's own character and place sheets: keep everyone and everything looking like them.` : "";
  return `${note.trim()}\n\nEdit Video 1 only as asked above.${pics}${look} Keep everything else exactly as it is: the same people, faces, place, camera, motion, timing and length.`;
}

export const fmtSec = (s: number) => `${r1(s).toFixed(1)}`;
