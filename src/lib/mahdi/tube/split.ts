// «المهدي تيوب» — splitting. The owner's rule (10 December 2026): a short clip is at most 3 minutes and a long one at
// most one hour; anything longer is split into parts under one project. The split is virtual (seconds of the same
// source), in near-equal whole seconds, and the owner may move the cuts before saving. Pure.

import type { PartSpan, TubeKind } from "./types";
import { TUBE_LIMITS } from "./types";

/** The longest part of each kind, in seconds. */
export const TUBE_MAX = { short: 180, long: 3600 } as const;

/** How many parts a stretch of `lengthSec` needs at least. */
export const partsNeeded = (lengthSec: number, kind: TubeKind) => Math.max(1, Math.ceil(Math.floor(lengthSec) / TUBE_MAX[kind]));

/**
 * The automatic split of a stretch that starts at `from` and lasts `lengthSec`: `ceil(length / max)` parts of near-equal
 * whole seconds (the longer ones first), one after the other with no gap. `count` asks for more parts than needed (the
 * owner's «زد جزء»); fewer than needed is never given. Nothing shorter than a second: an empty list.
 */
export function splitParts(lengthSec: number, kind: TubeKind, from = 0, count?: number): PartSpan[] {
  const length = Math.floor(lengthSec);
  const start = Math.max(0, Math.floor(from));
  if (!Number.isFinite(length) || length < 1) return [];
  const n = Math.min(length, TUBE_LIMITS.maxParts, Math.max(partsNeeded(length, kind), Math.floor(count ?? 0)));
  const base = Math.floor(length / n);
  const extra = length - base * n;
  const out: PartSpan[] = [];
  let at = start;
  for (let i = 0; i < n; i++) {
    const len = base + (i < extra ? 1 : 0);
    out.push({ partNo: i + 1, startSec: at, endSec: at + len });
    at += len;
  }
  return out;
}

/**
 * What is wrong with a list of parts, in the owner's words, or null: in order and never over each other, inside the
 * source, each at least a second and at most the kind's limit. The server asks the same question again before saving.
 */
export function checkParts(parts: readonly Pick<PartSpan, "startSec" | "endSec">[], kind: TubeKind, durationSec: number): string | null {
  if (!parts.length) return "ما في أجزاء.";
  if (parts.length > TUBE_LIMITS.maxParts) return `الأجزاء كثيرة: أكثر شي ${TUBE_LIMITS.maxParts} جزء.`;
  if (!Number.isInteger(durationSec) || durationSec < 1) return "طول المقطع غير معروف.";
  const max = TUBE_MAX[kind];
  let prevEnd = 0;
  for (let i = 0; i < parts.length; i++) {
    const { startSec: s, endSec: e } = parts[i];
    const name = parts.length > 1 ? `الجزء ${i + 1}` : "المقطع";
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0) return `${name}: وقت غير صحيح.`;
    if (e - s < 1) return `${name}: لازم نهايته بعد بدايته.`;
    if (e > durationSec) return `${name}: يتعدّى نهاية المقطع (${fmtClock(durationSec)}).`;
    if (i > 0 && s < prevEnd) return `${name}: يبدأ قبل ما يخلص اللي قبله.`;
    if (e - s > max) return `${name}: أطول من ${kind === "short" ? "3 دقايق" : "ساعة"} (${fmtClock(e - s)}).`;
    prevEnd = e;
  }
  return null;
}

/** «الجزء 2 من 3»; a project of one part has no part name (it shows as a plain video). */
export const partTitle = (n: number, total: number) => (total <= 1 ? "" : `الجزء ${n} من ${total}`);

/** «جزءان» · «3 أجزاء» · «12 جزء» (nothing for a single part). */
export function partsLabel(n: number): string {
  if (n <= 1) return "";
  if (n === 2) return "جزءان";
  return n <= 10 ? `${n} أجزاء` : `${n} جزء`;
}

const two = (n: number) => String(n).padStart(2, "0");

/** Seconds as a clock: 0:45 · 12:05 · 1:02:03. */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

const DIGITS: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

/** A typed time (90 · 1:30 · 1:02:03, Arabic digits too) as seconds, or null when it is not a time. */
export function parseClock(raw: string): number | null {
  const s = raw.trim().replace(/[٠-٩]/g, (d) => DIGITS[d]).replace(/[٫.،]/g, ":");
  if (!/^\d{1,5}(:\d{1,2}){0,2}$/.test(s)) return null;
  const bits = s.split(":").map(Number);
  if (bits.length > 1 && bits.slice(1).some((b) => b > 59)) return null;
  const sec = bits.reduce((sum, b) => sum * 60 + b, 0);
  return sec <= TUBE_LIMITS.maxDuration ? sec : null;
}

/** A length in words for a card: «45 ث» · «12 د» · «1 س 20 د». */
export function fmtLength(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} ث`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} د`;
  return m % 60 ? `${Math.floor(m / 60)} س ${m % 60} د` : `${m / 60} س`;
}
